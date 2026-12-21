"use client";

import { useCallback, useEffect, useState } from "react";
import { safeGetJson, safeSetJson } from "@/lib/storage";
import { PLAN_CATALOG } from "./plans";
import { appendPlatformAuditEvent } from "./platform-audit-store";
import { getPlatformSession } from "./storage";
import { provisionTenantCmdbWorkspace } from "@/lib/cmdb/tenant-cmdb-store";
import {
  MOCK_PLATFORM_TENANT_AUDIT_EVENTS,
  MOCK_PLATFORM_TENANTS,
  MOCK_TENANT_LOGO_COLORS,
} from "@/data/mock/platform-mock-data";
import type {
  Tenant,
  TenantAuditAction,
  TenantAuditEvent,
  TenantFeatureKey,
  TenantPlan,
  TenantStatus,
  WorkspaceMode,
} from "./types";

export const TENANTS_STORAGE_KEY = "zenops_platform_tenants_v2";
const TENANTS_SYNC_EVENT = "zenops:platform-tenants-updated";
export const CMDB_TENANTS_UPDATED_EVENT = "zenops:tenants-updated";

interface PersistedTenantsState {
  tenants: Tenant[];
  auditEvents: TenantAuditEvent[];
}

export const TENANT_LOGO_COLORS = MOCK_TENANT_LOGO_COLORS;
export const SEED_TENANTS: Tenant[] = MOCK_PLATFORM_TENANTS;
export const SEED_AUDIT_EVENTS: TenantAuditEvent[] = MOCK_PLATFORM_TENANT_AUDIT_EVENTS;

function getInitialPersistedState(): PersistedTenantsState {
  return {
    tenants: SEED_TENANTS,
    auditEvents: SEED_AUDIT_EVENTS,
  };
}

function readStateFromStorage(): PersistedTenantsState {
  const stored = safeGetJson<PersistedTenantsState | null>(TENANTS_STORAGE_KEY, null);
  if (stored && Array.isArray(stored.tenants) && stored.tenants.length > 0) {
    return {
      tenants: stored.tenants,
      auditEvents: Array.isArray(stored.auditEvents) ? stored.auditEvents : [],
    };
  }
  const initial = getInitialPersistedState();
  safeSetJson(TENANTS_STORAGE_KEY, initial);
  return initial;
}

function writeStateToStorage(next: PersistedTenantsState) {
  safeSetJson(TENANTS_STORAGE_KEY, next);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(TENANTS_SYNC_EVENT));
    window.dispatchEvent(new CustomEvent(CMDB_TENANTS_UPDATED_EVENT));
  }
}

export function listManagedTenants(): Tenant[] {
  return readStateFromStorage().tenants;
}

export function getManagedTenantByNameOrId(nameOrId: string): Tenant | undefined {
  const q = (nameOrId || "").trim().toLowerCase();
  if (!q) return undefined;
  return listManagedTenants().find(
    (t) =>
      t.id.toLowerCase() === q ||
      t.name.toLowerCase() === q ||
      (t.shortName && t.shortName.toLowerCase() === q) ||
      `${t.subdomain}.zenops.io`.toLowerCase() === q
  );
}

export function grantTenantFeatureOverride(
  tenantId: string,
  featureKey: string,
  reason: string,
  approvedBy = "Self-serve Checkout"
): boolean {
  const current = readStateFromStorage();
  const target = current.tenants.find((t) => t.id === tenantId);
  if (!target) return false;

  const existingOverrides = Array.isArray(target.overrides) ? target.overrides : [];
  const filtered = existingOverrides.filter((o) => o.feature !== featureKey);
  const nextOverrides = [
    ...filtered,
    {
      feature: featureKey,
      effect: "grant" as const,
      reason,
      approvedBy,
    },
  ];

  const evt = buildAuditEvent({
    tenantId: target.id,
    tenantName: target.name,
    action: "feature.toggled",
    summary: `Granted add-on feature: ${featureKey}`,
    beforeValue: "Not granted",
    afterValue: "Granted (add-on)",
    reason,
  });

  writeStateToStorage({
    tenants: current.tenants.map((t) =>
      t.id === tenantId ? { ...t, overrides: nextOverrides } : t
    ),
    auditEvents: [evt, ...current.auditEvents],
  });

  appendPlatformAuditEvent({
    module: "tenants",
    action: "feature.toggled",
    target: target.name,
    tenantId: target.id,
    tenantName: target.name,
    summary: `Granted add-on feature ${featureKey} via customer checkout`,
    afterValue: "Granted",
    severity: "notice",
  });

  return true;
}

export function upgradeTenantPlan(
  tenantId: string,
  nextPlan: TenantPlan,
  resetQuotaToPlanDefault = true
): boolean {
  const current = readStateFromStorage();
  const target = current.tenants.find((t) => t.id === tenantId);
  if (!target || target.plan === nextPlan) return false;

  const oldPlanName = PLAN_CATALOG[target.plan].name;
  const newPlanName = PLAN_CATALOG[nextPlan].name;
  const nextLimit = resetQuotaToPlanDefault
    ? PLAN_CATALOG[nextPlan].defaultCiLimit
    : target.ciLimit;

  const evt = buildAuditEvent({
    tenantId: target.id,
    tenantName: target.name,
    action: "plan.changed",
    summary: `Upgraded subscription plan from ${oldPlanName} to ${newPlanName}`,
    beforeValue: `${oldPlanName} (${target.ciLimit.toLocaleString()} CIs)`,
    afterValue: `${newPlanName} (${nextLimit.toLocaleString()} CIs)`,
  });

  writeStateToStorage({
    tenants: current.tenants.map((t) =>
      t.id === tenantId ? { ...t, plan: nextPlan, ciLimit: nextLimit } : t
    ),
    auditEvents: [evt, ...current.auditEvents],
  });

  appendPlatformAuditEvent({
    module: "tenants",
    action: "plan.changed",
    target: target.name,
    tenantId: target.id,
    tenantName: target.name,
    summary: `Customer upgraded plan from ${oldPlanName} to ${newPlanName}`,
    beforeValue: oldPlanName,
    afterValue: newPlanName,
    severity: "notice",
  });

  return true;
}

function getActorName(): string {
  return getPlatformSession()?.name || "Aisha Rahman";
}

function buildAuditEvent(params: {
  tenantId: string;
  tenantName: string;
  action: TenantAuditAction;
  summary: string;
  beforeValue?: string;
  afterValue?: string;
  reason?: string;
}): TenantAuditEvent {
  return {
    id: `PAUD-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`,
    tenantId: params.tenantId,
    tenantName: params.tenantName,
    action: params.action,
    actor: getActorName(),
    summary: params.summary,
    beforeValue: params.beforeValue,
    afterValue: params.afterValue,
    reason: params.reason,
    timestamp: new Date().toISOString(),
  };
}

export interface CreateTenantInput {
  name: string;
  subdomain: string;
  logoColor: string;
  plan: TenantPlan;
  status: Extract<TenantStatus, "trial" | "active">;
  ciLimit?: number;
  workspaceMode: WorkspaceMode;
  adminName: string;
  adminEmail: string;
}

export function usePlatformTenants() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [auditEvents, setAuditEvents] = useState<TenantAuditEvent[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const syncFromStorage = useCallback(() => {
    const state = readStateFromStorage();
    setTenants(state.tenants);
    setAuditEvents(state.auditEvents);
    setHydrated(true);
  }, []);

  useEffect(() => {
    syncFromStorage();
    const onSync = () => syncFromStorage();
    window.addEventListener(TENANTS_SYNC_EVENT, onSync);
    return () => window.removeEventListener(TENANTS_SYNC_EVENT, onSync);
  }, [syncFromStorage]);

  const commit = useCallback((updater: (prev: PersistedTenantsState) => PersistedTenantsState) => {
    const current = readStateFromStorage();
    const next = updater(current);
    writeStateToStorage(next);
    setTenants(next.tenants);
    setAuditEvents(next.auditEvents);
  }, []);

  const isSubdomainAvailable = useCallback(
    (candidate: string, excludeTenantId?: string): boolean => {
      const normalized = candidate.trim().toLowerCase();
      if (!normalized || !/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(normalized)) {
        return false;
      }
      const reserved = new Set(["www", "api", "app", "admin", "platform", "auth", "login"]);
      if (reserved.has(normalized)) return false;
      return !tenants.some(
        (t) => t.subdomain.toLowerCase() === normalized && t.id !== excludeTenantId
      );
    },
    [tenants]
  );

  const createTenant = useCallback(
    (input: CreateTenantInput): Tenant => {
      const defaultLimit = PLAN_CATALOG[input.plan].defaultCiLimit;
      const ciLimit =
        typeof input.ciLimit === "number" && input.ciLimit > 0 ? input.ciLimit : defaultLimit;
      const initialUsed = input.workspaceMode === "demo" ? Math.min(48, Math.round(ciLimit * 0.04)) : 0;

      const current = readStateFromStorage();
      const maxNum = current.tenants.reduce((max, t) => {
        const m = t.id.match(/(?:CMP|TNT)_?(\d+)/);
        return m ? Math.max(max, Number(m[1])) : max;
      }, 1015);
      const slugCode = input.subdomain
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 8) || "ORG";

      const created: Tenant = {
        id: `CMP_${maxNum + 1}_${slugCode}`,
        name: input.name.trim(),
        subdomain: input.subdomain.trim().toLowerCase(),
        shortName: input.name.trim().split(/\s+/)[0],
        logoColor: input.logoColor,
        plan: input.plan,
        status: input.status,
        ciLimit,
        ciUsed: initialUsed,
        usage: {
          ciCount: initialUsed,
          userCount: 1,
          connectorCount: 0,
          customRoleCount: 0,
        },
        overrides: [],
        adminName: input.adminName.trim(),
        adminEmail: input.adminEmail.trim().toLowerCase(),
        featureOverrides: {},
        createdAt: new Date().toISOString(),
        workspaceMode: input.workspaceMode,
      };

      const provisioned = provisionTenantCmdbWorkspace(created);
      if (provisioned) {
        const seededCount = provisioned.cis.length;
        created.ciUsed = seededCount;
        if (created.usage) {
          created.usage.ciCount = seededCount;
        }
      }

      const evt = buildAuditEvent({
        tenantId: created.id,
        tenantName: created.name,
        action: "tenant.created",
        summary: `Provisioned ${PLAN_CATALOG[created.plan].name} organization (${created.status})`,
        afterValue: `${PLAN_CATALOG[created.plan].name} · ${created.ciLimit.toLocaleString()} CIs`,
      });

      commit((prev) => ({
        tenants: [created, ...prev.tenants],
        auditEvents: [evt, ...prev.auditEvents],
      }));

      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(CMDB_TENANTS_UPDATED_EVENT, { detail: { tenant: created } })
        );
      }

      appendPlatformAuditEvent({
        module: "tenants",
        action: "tenant.created",
        target: created.name,
        tenantId: created.id,
        tenantName: created.name,
        summary: `Provisioned ${PLAN_CATALOG[created.plan].name} organization (${created.status})`,
        afterValue: `${PLAN_CATALOG[created.plan].name} · ${created.ciLimit.toLocaleString()} CIs`,
        severity: "notice",
      });

      return created;
    },
    [commit]
  );

  const changePlan = useCallback(
    (tenantId: string, nextPlan: TenantPlan, resetQuotaToPlanDefault = true) => {
      commit((prev) => {
        const target = prev.tenants.find((t) => t.id === tenantId);
        if (!target || target.plan === nextPlan) return prev;
        const oldPlanName = PLAN_CATALOG[target.plan].name;
        const newPlanName = PLAN_CATALOG[nextPlan].name;
        const nextLimit = resetQuotaToPlanDefault
          ? PLAN_CATALOG[nextPlan].defaultCiLimit
          : target.ciLimit;

        const evt = buildAuditEvent({
          tenantId: target.id,
          tenantName: target.name,
          action: "plan.changed",
          summary: `Changed subscription plan from ${oldPlanName} to ${newPlanName}`,
          beforeValue: `${oldPlanName} (${target.ciLimit.toLocaleString()} CIs)`,
          afterValue: `${newPlanName} (${nextLimit.toLocaleString()} CIs)`,
        });

        return {
          tenants: prev.tenants.map((t) =>
            t.id === tenantId ? { ...t, plan: nextPlan, ciLimit: nextLimit } : t
          ),
          auditEvents: [evt, ...prev.auditEvents],
        };
      });
    },
    [commit]
  );

  const overrideQuota = useCallback(
    (tenantId: string, nextLimit: number) => {
      if (!Number.isFinite(nextLimit) || nextLimit < 100) return;
      commit((prev) => {
        const target = prev.tenants.find((t) => t.id === tenantId);
        if (!target || target.ciLimit === nextLimit) return prev;

        const evt = buildAuditEvent({
          tenantId: target.id,
          tenantName: target.name,
          action: "quota.overridden",
          summary: `Updated CI quota limit from ${target.ciLimit.toLocaleString()} to ${nextLimit.toLocaleString()}`,
          beforeValue: target.ciLimit.toLocaleString(),
          afterValue: nextLimit.toLocaleString(),
        });

        return {
          tenants: prev.tenants.map((t) =>
            t.id === tenantId ? { ...t, ciLimit: nextLimit } : t
          ),
          auditEvents: [evt, ...prev.auditEvents],
        };
      });
    },
    [commit]
  );

  const toggleFeatureOverride = useCallback(
    (tenantId: string, featureKey: TenantFeatureKey, enabled: boolean) => {
      commit((prev) => {
        const target = prev.tenants.find((t) => t.id === tenantId);
        if (!target) return prev;
        const previousVal =
          typeof target.featureOverrides[featureKey] === "boolean"
            ? target.featureOverrides[featureKey]
              ? "Enabled (override)"
              : "Disabled (override)"
            : "Plan default";

        const evt = buildAuditEvent({
          tenantId: target.id,
          tenantName: target.name,
          action: "feature.toggled",
          summary: `${enabled ? "Enabled" : "Disabled"} feature override: ${featureKey}`,
          beforeValue: previousVal,
          afterValue: enabled ? "Enabled" : "Disabled",
        });

        return {
          tenants: prev.tenants.map((t) =>
            t.id === tenantId
              ? {
                  ...t,
                  featureOverrides: {
                    ...t.featureOverrides,
                    [featureKey]: enabled,
                  },
                }
              : t
          ),
          auditEvents: [evt, ...prev.auditEvents],
        };
      });
    },
    [commit]
  );

  const suspendTenant = useCallback(
    (tenantId: string, reason: string) => {
      commit((prev) => {
        const target = prev.tenants.find((t) => t.id === tenantId);
        if (!target || target.status === "suspended") return prev;

        const evt = buildAuditEvent({
          tenantId: target.id,
          tenantName: target.name,
          action: "tenant.suspended",
          summary: `Suspended tenant workspace`,
          beforeValue: target.status,
          afterValue: "suspended",
          reason: reason.trim() || "Administrative suspension",
        });

        return {
          tenants: prev.tenants.map((t) =>
            t.id === tenantId ? { ...t, status: "suspended" } : t
          ),
          auditEvents: [evt, ...prev.auditEvents],
        };
      });
    },
    [commit]
  );

  const reactivateTenant = useCallback(
    (tenantId: string, reason?: string) => {
      commit((prev) => {
        const target = prev.tenants.find((t) => t.id === tenantId);
        if (!target || target.status === "active") return prev;

        const evt = buildAuditEvent({
          tenantId: target.id,
          tenantName: target.name,
          action: "tenant.reactivated",
          summary: `Reactivated tenant workspace`,
          beforeValue: target.status,
          afterValue: "active",
          reason: reason?.trim() || "Workspace restored to active status",
        });

        return {
          tenants: prev.tenants.map((t) =>
            t.id === tenantId ? { ...t, status: "active" } : t
          ),
          auditEvents: [evt, ...prev.auditEvents],
        };
      });
    },
    [commit]
  );

  const deleteTenant = useCallback(
    (tenantId: string): Tenant | null => {
      const current = readStateFromStorage();
      const target = current.tenants.find((t) => t.id === tenantId) || null;
      if (!target) return null;

      const evt = buildAuditEvent({
        tenantId: target.id,
        tenantName: target.name,
        action: "tenant.deleted",
        summary: `Deleted organization ${target.name}`,
        beforeValue: `${target.plan} · ${target.status}`,
        afterValue: "deleted",
      });

      commit((prev) => ({
        tenants: prev.tenants.filter((t) => t.id !== tenantId),
        auditEvents: [evt, ...prev.auditEvents],
      }));

      appendPlatformAuditEvent({
        module: "tenants",
        action: "tenant.deleted",
        target: target.name,
        tenantId: target.id,
        tenantName: target.name,
        summary: `Deleted organization ${target.name}`,
        severity: "sensitive",
      });

      return target;
    },
    [commit]
  );

  const restoreTenant = useCallback(
    (tenant: Tenant) => {
      const evt = buildAuditEvent({
        tenantId: tenant.id,
        tenantName: tenant.name,
        action: "tenant.restored",
        summary: `Restored organization ${tenant.name}`,
        afterValue: tenant.status,
      });

      commit((prev) => {
        if (prev.tenants.some((t) => t.id === tenant.id)) return prev;
        return {
          tenants: [tenant, ...prev.tenants],
          auditEvents: [evt, ...prev.auditEvents],
        };
      });
    },
    [commit]
  );

  const resetMockData = useCallback(() => {
    const fresh = getInitialPersistedState();
    writeStateToStorage(fresh);
    setTenants(fresh.tenants);
    setAuditEvents(fresh.auditEvents);
  }, []);

  return {
    tenants,
    auditEvents,
    hydrated,
    isSubdomainAvailable,
    createTenant,
    deleteTenant,
    restoreTenant,
    changePlan,
    overrideQuota,
    toggleFeatureOverride,
    suspendTenant,
    reactivateTenant,
    resetMockData,
  };
}
