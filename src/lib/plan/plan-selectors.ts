import { safeGetJson } from "@/lib/storage";
import { MOCK_CATALOG_FEATURES, MOCK_PLATFORM_PLANS } from "@/data/mock/platform-mock-data";
import {
  ADDON_PRICE_USD_PER_MONTH,
  FEATURE_CATEGORIES,
  type CatalogFeature,
  type FeatureCategory,
  type FeatureEntitlementState,
} from "@/lib/platform/catalog";
import {
  PLANS_STORAGE_KEY,
  type PersistedPlansState,
  type PlatformPlanConfig,
} from "@/lib/platform/plans-store";
import { PLAN_CATALOG, PLAN_ORDER } from "@/lib/platform/plans";
import type { ResolvedEntitlements } from "@/lib/platform/entitlements";
import type { Tenant, TenantPlan } from "@/lib/platform/types";

export interface PlanCatalogSnapshot {
  plans: Record<TenantPlan, PlatformPlanConfig>;
  features: CatalogFeature[];
  planFeatures: Record<TenantPlan, string[]>;
  planAddons: Record<TenantPlan, string[]>;
}

export interface CategorizedFeatureItem {
  feature: CatalogFeature;
  stateForPlan: FeatureEntitlementState;
  enabledForTenant: boolean;
  unlockPlan: TenantPlan | null;
  unlockPlanName: string | null;
  addonPriceUsd: number;
}

export function readPlanCatalogSnapshot(): PlanCatalogSnapshot {
  const stored = safeGetJson<PersistedPlansState | null>(PLANS_STORAGE_KEY, null);
  if (
    stored &&
    stored.plans &&
    Array.isArray(stored.features) &&
    stored.planFeatures &&
    stored.planAddons
  ) {
    return {
      plans: stored.plans,
      features: stored.features,
      planFeatures: stored.planFeatures,
      planAddons: stored.planAddons,
    };
  }

  return {
    plans: MOCK_PLATFORM_PLANS,
    features: MOCK_CATALOG_FEATURES,
    planFeatures: {
      small: MOCK_CATALOG_FEATURES.filter((f) => f.planEntitlements.small === "on").map((f) => f.id),
      mid: MOCK_CATALOG_FEATURES.filter((f) => f.planEntitlements.mid === "on").map((f) => f.id),
      enterprise: MOCK_CATALOG_FEATURES.filter((f) => f.planEntitlements.enterprise === "on").map((f) => f.id),
    },
    planAddons: {
      small: MOCK_CATALOG_FEATURES.filter((f) => f.planEntitlements.small === "addon").map((f) => f.id),
      mid: MOCK_CATALOG_FEATURES.filter((f) => f.planEntitlements.mid === "addon").map((f) => f.id),
      enterprise: MOCK_CATALOG_FEATURES.filter((f) => f.planEntitlements.enterprise === "addon").map((f) => f.id),
    },
  };
}

export function getFeatureStateForPlan(
  snapshot: PlanCatalogSnapshot,
  feature: CatalogFeature,
  planId: TenantPlan
): FeatureEntitlementState {
  if ((snapshot.planFeatures[planId] || []).includes(feature.id)) return "on";
  if ((snapshot.planAddons[planId] || []).includes(feature.id)) return "addon";
  return feature.planEntitlements?.[planId] || "off";
}

export function findUnlockPlan(
  snapshot: PlanCatalogSnapshot,
  feature: CatalogFeature,
  currentPlan: TenantPlan
): TenantPlan | null {
  const currentIdx = PLAN_ORDER.indexOf(currentPlan);
  for (let i = currentIdx + 1; i < PLAN_ORDER.length; i++) {
    const candidate = PLAN_ORDER[i];
    if (getFeatureStateForPlan(snapshot, feature, candidate) === "on") {
      return candidate;
    }
  }
  return null;
}

export function buildTenantFeatureBreakdown(
  snapshot: PlanCatalogSnapshot,
  planId: TenantPlan,
  entitlements: ResolvedEntitlements
) {
  const included: CategorizedFeatureItem[] = [];
  const addons: CategorizedFeatureItem[] = [];
  const locked: CategorizedFeatureItem[] = [];
  const allAddonCatalog: Array<
    CategorizedFeatureItem & { status: "Included" | "Available" | "Requires upgrade" }
  > = [];

  const addonPriceUsd =
    snapshot.plans[planId]?.addonPriceUsdPerMonth ?? ADDON_PRICE_USD_PER_MONTH;

  for (const feature of snapshot.features) {
    const state = getFeatureStateForPlan(snapshot, feature, planId);
    const enabled = entitlements.isEnabled(feature.key);
    const unlockPlan = findUnlockPlan(snapshot, feature, planId);
    const unlockPlanName = unlockPlan
      ? snapshot.plans[unlockPlan]?.name || PLAN_CATALOG[unlockPlan].name
      : null;

    const item: CategorizedFeatureItem = {
      feature,
      stateForPlan: state,
      enabledForTenant: enabled,
      unlockPlan,
      unlockPlanName,
      addonPriceUsd,
    };

    if (enabled || state === "on") {
      included.push(item);
    } else if (state === "addon") {
      addons.push(item);
    } else {
      locked.push(item);
    }

    // For Add-ons tab: show all features that are addon on current plan or any plan, plus locked features
    const isAddonAnywhere = PLAN_ORDER.some(
      (p) => getFeatureStateForPlan(snapshot, feature, p) === "addon"
    );
    if (state === "addon" || isAddonAnywhere || state === "off") {
      const status: "Included" | "Available" | "Requires upgrade" =
        enabled || state === "on"
          ? "Included"
          : state === "addon"
            ? "Available"
            : "Requires upgrade";
      allAddonCatalog.push({ ...item, status });
    }
  }

  const includedByCategory = FEATURE_CATEGORIES.map((category: FeatureCategory) => ({
    category,
    items: included.filter((i) => i.feature.category === category),
  })).filter((g) => g.items.length > 0);

  return {
    included,
    includedByCategory,
    addons,
    locked,
    allAddonCatalog,
  };
}

export function getNextUpgradePlan(currentPlan: TenantPlan): TenantPlan | null {
  if (currentPlan === "small") return "mid";
  if (currentPlan === "mid") return "enterprise";
  return null;
}

export function computeUsageSummary(
  managedTenant: Tenant,
  planConfig: PlatformPlanConfig,
  liveCiCount: number,
  liveConnectorCount: number
) {
  const ciLimit = managedTenant.ciLimit || planConfig.ciLimit || 500;
  const ciUsed = Math.max(liveCiCount, managedTenant.usage?.ciCount ?? managedTenant.ciUsed ?? 0);
  const userLimit = planConfig.userLimit || 15;
  const usersUsed = managedTenant.usage?.userCount ?? 1;
  const connectorLimit = planConfig.maxConnectors || 2;
  const connectorsUsed = Math.max(liveConnectorCount, managedTenant.usage?.connectorCount ?? 0);

  return {
    ciUsed,
    ciLimit,
    ciPct: ciLimit > 0 ? Math.min(100, Math.round((ciUsed / ciLimit) * 100)) : 0,
    usersUsed,
    userLimit,
    usersPct: userLimit > 0 ? Math.min(100, Math.round((usersUsed / userLimit) * 100)) : 0,
    connectorsUsed,
    connectorLimit,
    connectorsPct:
      connectorLimit >= 999
        ? Math.min(100, connectorsUsed * 5)
        : connectorLimit > 0
          ? Math.min(100, Math.round((connectorsUsed / connectorLimit) * 100))
          : 0,
    topologyHops: planConfig.topologyHops || 1,
  };
}
