"use client";

import { useCallback, useEffect, useState } from "react";
import { safeGetJson, safeSetJson } from "@/lib/storage";
import {
  ADDON_PRICE_USD_PER_MONTH,
  type CatalogFeature,
  type FeatureCategory,
  type FeatureEntitlementState,
} from "./catalog";
import {
  MOCK_CATALOG_FEATURES,
  MOCK_PLATFORM_PLANS,
} from "@/data/mock/platform-mock-data";
import { appendPlatformAuditEvent } from "./platform-audit-store";
import type { TenantPlan } from "./types";

export const PLANS_STORAGE_KEY = "zenops_platform_plans_v2";
const PLANS_SYNC_EVENT = "zenops:platform-plans-updated";

export interface PlatformPlanConfig {
  id: TenantPlan;
  name: string;
  tagline: string;
  priceMonthlyUsd: number;
  priceAnnualUsd: number;
  addonPriceUsdPerMonth: number;
  ciLimit: number;
  maxCIsRaw?: number;
  userLimit: number;
  maxConnectors: number;
  maxCustomRoles: number;
  auditRetentionDays: number;
  topologyHops: number;
  gettingStartedSteps: number;
  sodMode: "off" | "relaxed" | "enforce";
  roles: string[];
  popular?: boolean;
}

export interface PersistedPlansState {
  plans: Record<TenantPlan, PlatformPlanConfig>;
  features: CatalogFeature[];
  planFeatures: Record<TenantPlan, string[]>;
  planAddons: Record<TenantPlan, string[]>;
}

function buildInitialPlanFeatures(features: CatalogFeature[]): Record<TenantPlan, string[]> {
  return {
    small: features.filter((f) => f.planEntitlements.small === "on").map((f) => f.id),
    mid: features.filter((f) => f.planEntitlements.mid === "on").map((f) => f.id),
    enterprise: features.filter((f) => f.planEntitlements.enterprise === "on").map((f) => f.id),
  };
}

function buildInitialPlanAddons(features: CatalogFeature[]): Record<TenantPlan, string[]> {
  return {
    small: features.filter((f) => f.planEntitlements.small === "addon").map((f) => f.id),
    mid: features.filter((f) => f.planEntitlements.mid === "addon").map((f) => f.id),
    enterprise: features.filter((f) => f.planEntitlements.enterprise === "addon").map((f) => f.id),
  };
}

function clonePlan(p: PlatformPlanConfig): PlatformPlanConfig {
  return { ...p, roles: [...p.roles] };
}

function getInitialState(): PersistedPlansState {
  const features = MOCK_CATALOG_FEATURES.map((f) => ({
    ...f,
    defaultPlans: [...f.defaultPlans],
    planEntitlements: { ...f.planEntitlements },
  }));
  return {
    plans: {
      small: clonePlan(MOCK_PLATFORM_PLANS.small),
      mid: clonePlan(MOCK_PLATFORM_PLANS.mid),
      enterprise: clonePlan(MOCK_PLATFORM_PLANS.enterprise),
    },
    features,
    planFeatures: buildInitialPlanFeatures(features),
    planAddons: buildInitialPlanAddons(features),
  };
}

function readPlansState(): PersistedPlansState {
  const stored = safeGetJson<PersistedPlansState | null>(PLANS_STORAGE_KEY, null);
  if (
    stored &&
    stored.plans &&
    stored.plans.small &&
    stored.plans.mid &&
    stored.plans.enterprise &&
    Array.isArray(stored.features) &&
    stored.planFeatures
  ) {
    return {
      ...stored,
      planAddons: stored.planAddons || { small: [], mid: [], enterprise: [] },
    };
  }
  const initial = getInitialState();
  safeSetJson(PLANS_STORAGE_KEY, initial);
  return initial;
}

function writePlansState(next: PersistedPlansState) {
  safeSetJson(PLANS_STORAGE_KEY, next);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(PLANS_SYNC_EVENT));
  }
}

export function usePlatformPlans() {
  const [state, setState] = useState<PersistedPlansState | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const sync = useCallback(() => {
    setState(readPlansState());
    setHydrated(true);
  }, []);

  useEffect(() => {
    sync();
    window.addEventListener(PLANS_SYNC_EVENT, sync);
    return () => window.removeEventListener(PLANS_SYNC_EVENT, sync);
  }, [sync]);

  const commit = useCallback((updater: (prev: PersistedPlansState) => PersistedPlansState) => {
    const current = readPlansState();
    const next = updater(current);
    writePlansState(next);
    setState(next);
  }, []);

  const setFeatureInPlan = useCallback(
    (featureId: string, planId: TenantPlan, included: boolean) => {
      commit((prev) => {
        const feat = prev.features.find((f) => f.id === featureId);
        const plan = prev.plans[planId];
        if (!feat || !plan) return prev;

        const currentIds = prev.planFeatures[planId] || [];
        const already = currentIds.includes(featureId);
        if (already === included) return prev;

        const nextIds = included
          ? [...currentIds, featureId]
          : currentIds.filter((id) => id !== featureId);
        const nextAddons = (prev.planAddons[planId] || []).filter((id) => id !== featureId);

        appendPlatformAuditEvent({
          module: "plans",
          action: included ? "plan.feature_added" : "plan.feature_removed",
          target: `${plan.name} · ${feat.name}`,
          summary: `${included ? "Included" : "Removed"} "${feat.name}" ${included ? "in" : "from"} ${plan.name}`,
          beforeValue: already ? "Included" : "Not included",
          afterValue: included ? "Included" : "Not included",
        });

        return {
          ...prev,
          features: prev.features.map((f) =>
            f.id === featureId
              ? {
                  ...f,
                  planEntitlements: {
                    ...f.planEntitlements,
                    [planId]: included ? "on" : "off",
                  },
                }
              : f
          ),
          planFeatures: {
            ...prev.planFeatures,
            [planId]: nextIds,
          },
          planAddons: {
            ...prev.planAddons,
            [planId]: nextAddons,
          },
        };
      });
    },
    [commit]
  );

  const setFeatureEntitlement = useCallback(
    (featureId: string, planId: TenantPlan, nextState: FeatureEntitlementState) => {
      commit((prev) => {
        const feat = prev.features.find((f) => f.id === featureId);
        const plan = prev.plans[planId];
        if (!feat || !plan) return prev;

        const nextOn = (prev.planFeatures[planId] || []).filter((id) => id !== featureId);
        const nextAddon = (prev.planAddons[planId] || []).filter((id) => id !== featureId);
        if (nextState === "on") nextOn.push(featureId);
        else if (nextState === "addon") nextAddon.push(featureId);

        const prevState = feat.planEntitlements[planId] || "off";
        appendPlatformAuditEvent({
          module: "plans",
          action: "plan.entitlement_changed",
          target: `${plan.name} · ${feat.name}`,
          summary: `Changed "${feat.name}" on ${plan.name} from ${prevState} to ${nextState}`,
          beforeValue: prevState,
          afterValue: nextState,
        });

        return {
          ...prev,
          features: prev.features.map((f) =>
            f.id === featureId
              ? {
                  ...f,
                  planEntitlements: {
                    ...f.planEntitlements,
                    [planId]: nextState,
                  },
                }
              : f
          ),
          planFeatures: { ...prev.planFeatures, [planId]: nextOn },
          planAddons: { ...prev.planAddons, [planId]: nextAddon },
        };
      });
    },
    [commit]
  );

  const moveFeatureBetweenColumns = useCallback(
    (featureId: string, fromCol: "unassigned" | TenantPlan, toCol: "unassigned" | TenantPlan) => {
      if (fromCol === toCol) return;
      commit((prev) => {
        const feat = prev.features.find((f) => f.id === featureId);
        if (!feat) return prev;

        const nextPlanFeatures = { ...prev.planFeatures };
        const nextPlanAddons = { ...prev.planAddons };

        if (fromCol !== "unassigned") {
          nextPlanFeatures[fromCol] = (nextPlanFeatures[fromCol] || []).filter(
            (id) => id !== featureId
          );
          nextPlanAddons[fromCol] = (nextPlanAddons[fromCol] || []).filter(
            (id) => id !== featureId
          );
        }
        if (toCol !== "unassigned") {
          const targetList = nextPlanFeatures[toCol] || [];
          if (!targetList.includes(featureId)) {
            nextPlanFeatures[toCol] = [...targetList, featureId];
          }
          nextPlanAddons[toCol] = (nextPlanAddons[toCol] || []).filter(
            (id) => id !== featureId
          );
        }

        const fromLabel = fromCol === "unassigned" ? "Unassigned" : prev.plans[fromCol].name;
        const toLabel = toCol === "unassigned" ? "Unassigned" : prev.plans[toCol].name;

        appendPlatformAuditEvent({
          module: "plans",
          action: "plan.feature_moved",
          target: feat.name,
          summary: `Moved "${feat.name}" from ${fromLabel} to ${toLabel}`,
          beforeValue: fromLabel,
          afterValue: toLabel,
        });

        return {
          ...prev,
          planFeatures: nextPlanFeatures,
          planAddons: nextPlanAddons,
        };
      });
    },
    [commit]
  );

  const updatePlanConfig = useCallback(
    (
      planId: TenantPlan,
      patch: Partial<Pick<PlatformPlanConfig, "priceMonthlyUsd" | "ciLimit" | "userLimit" | "tagline">>
    ) => {
      commit((prev) => {
        const existing = prev.plans[planId];
        if (!existing) return prev;
        const nextPrice = patch.priceMonthlyUsd ?? existing.priceMonthlyUsd;
        const updated: PlatformPlanConfig = {
          ...existing,
          ...patch,
          priceAnnualUsd: nextPrice * 12,
        };

        appendPlatformAuditEvent({
          module: "plans",
          action: "plan.updated",
          target: existing.name,
          summary: `Updated ${existing.name} pricing/limits`,
          beforeValue: `$${existing.priceMonthlyUsd}/mo · ${existing.ciLimit.toLocaleString()} CIs · ${existing.userLimit} users`,
          afterValue: `$${updated.priceMonthlyUsd}/mo · ${updated.ciLimit.toLocaleString()} CIs · ${updated.userLimit} users`,
        });

        return {
          ...prev,
          plans: {
            ...prev.plans,
            [planId]: updated,
          },
        };
      });
    },
    [commit]
  );

  const addFeature = useCallback(
    (input: {
      name: string;
      description: string;
      category: FeatureCategory;
      plans: TenantPlan[];
    }): CatalogFeature => {
      const slug = input.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ".")
        .replace(/^\.+|\.+$/g, "");
      const created: CatalogFeature = {
        id: `feat-${Date.now().toString().slice(-6)}`,
        key: slug || `custom.${Date.now().toString().slice(-4)}`,
        name: input.name.trim(),
        description: input.description.trim(),
        category: input.category,
        defaultPlans: [...input.plans],
        planEntitlements: {
          small: input.plans.includes("small") ? "on" : "off",
          mid: input.plans.includes("mid") ? "on" : "off",
          enterprise: input.plans.includes("enterprise") ? "on" : "off",
        },
      };

      commit((prev) => {
        const nextPlanFeatures = { ...prev.planFeatures };
        input.plans.forEach((p) => {
          nextPlanFeatures[p] = [...(nextPlanFeatures[p] || []), created.id];
        });

        appendPlatformAuditEvent({
          module: "plans",
          action: "feature.created",
          target: created.name,
          summary: `Added catalog feature "${created.name}" (${created.category})`,
          afterValue: input.plans.length > 0 ? input.plans.join(", ") : "Unassigned",
        });

        return {
          ...prev,
          features: [created, ...prev.features],
          planFeatures: nextPlanFeatures,
        };
      });

      return created;
    },
    [commit]
  );

  const updateFeature = useCallback(
    (featureId: string, patch: Partial<Pick<CatalogFeature, "name" | "description" | "category">>) => {
      commit((prev) => {
        const target = prev.features.find((f) => f.id === featureId);
        if (!target) return prev;
        const updated = { ...target, ...patch };

        appendPlatformAuditEvent({
          module: "plans",
          action: "feature.updated",
          target: updated.name,
          summary: `Updated feature metadata for "${updated.name}"`,
          beforeValue: target.name,
          afterValue: updated.name,
        });

        return {
          ...prev,
          features: prev.features.map((f) => (f.id === featureId ? updated : f)),
        };
      });
    },
    [commit]
  );

  const deleteFeature = useCallback(
    (featureId: string) => {
      commit((prev) => {
        const target = prev.features.find((f) => f.id === featureId);
        if (!target) return prev;

        appendPlatformAuditEvent({
          module: "plans",
          action: "feature.deleted",
          target: target.name,
          summary: `Removed feature "${target.name}" from catalog`,
          beforeValue: target.category,
          afterValue: "Deleted",
          severity: "sensitive",
        });

        return {
          ...prev,
          features: prev.features.filter((f) => f.id !== featureId),
          planFeatures: {
            small: prev.planFeatures.small.filter((id) => id !== featureId),
            mid: prev.planFeatures.mid.filter((id) => id !== featureId),
            enterprise: prev.planFeatures.enterprise.filter((id) => id !== featureId),
          },
          planAddons: {
            small: prev.planAddons.small.filter((id) => id !== featureId),
            mid: prev.planAddons.mid.filter((id) => id !== featureId),
            enterprise: prev.planAddons.enterprise.filter((id) => id !== featureId),
          },
        };
      });
    },
    [commit]
  );

  const resetMockData = useCallback(() => {
    const fresh = getInitialState();
    writePlansState(fresh);
    setState(fresh);
    appendPlatformAuditEvent({
      module: "plans",
      action: "plan.catalog_reset",
      target: "All Plans & Features",
      summary: "Reset plans and feature catalog to defaults",
      severity: "sensitive",
    });
  }, []);

  return {
    plans: state?.plans ?? MOCK_PLATFORM_PLANS,
    features: state?.features ?? [],
    planFeatures: state?.planFeatures ?? { small: [], mid: [], enterprise: [] },
    planAddons: state?.planAddons ?? { small: [], mid: [], enterprise: [] },
    addonPriceUsdPerMonth: ADDON_PRICE_USD_PER_MONTH,
    hydrated,
    setFeatureInPlan,
    setFeatureEntitlement,
    moveFeatureBetweenColumns,
    updatePlanConfig,
    addFeature,
    updateFeature,
    deleteFeature,
    resetMockData,
  };
}
