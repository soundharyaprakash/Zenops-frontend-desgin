import { safeGetJson } from "@/lib/storage";
import { MOCK_CATALOG_FEATURES, MOCK_PLATFORM_PLANS } from "@/data/mock/platform-mock-data";
import { PLANS_STORAGE_KEY, type PersistedPlansState, type PlatformPlanConfig } from "./plans-store";
import type {
  FeatureOverrides,
  TenantFeatureKey,
  TenantFeatureOverrideRecord,
  TenantPlan,
} from "./types";

export interface ResolvedEntitlements {
  planId: TenantPlan;
  planName: string;
  ciLimit: number;
  maxConnectors: number;
  maxCustomRoles: number;
  topologyHops: number;
  features: Record<string, boolean>;
  isEnabled: (featureKey: string) => boolean;
}

const TENANT_FEATURE_TO_CATALOG_KEYS: Record<TenantFeatureKey, string[]> = {
  ire_reconciliation: ["ire.staging", "ire.console"],
  topology_graph: ["topology.graph"],
  attestation_campaigns: ["attestation", "attestation.campaigns"],
  copilot_ai: ["ai.copilot"],
  sso_saml: ["sso.scim"],
  custom_rbac: ["security.rbac", "org.custom_roles", "rbac.roles"],
  audit_export: ["audit.history"],
};

function readPlansConfig(): {
  plans: Record<TenantPlan, PlatformPlanConfig>;
  planFeatures: Record<TenantPlan, string[]>;
  featuresCatalog: typeof MOCK_CATALOG_FEATURES;
} {
  const stored = safeGetJson<PersistedPlansState | null>(PLANS_STORAGE_KEY, null);
  if (
    stored &&
    stored.plans &&
    stored.planFeatures &&
    Array.isArray(stored.features)
  ) {
    return {
      plans: stored.plans,
      planFeatures: stored.planFeatures,
      featuresCatalog: stored.features,
    };
  }

  return {
    plans: MOCK_PLATFORM_PLANS,
    planFeatures: {
      small: MOCK_CATALOG_FEATURES.filter((f) => f.planEntitlements.small === "on").map((f) => f.id),
      mid: MOCK_CATALOG_FEATURES.filter((f) => f.planEntitlements.mid === "on").map((f) => f.id),
      enterprise: MOCK_CATALOG_FEATURES.filter((f) => f.planEntitlements.enterprise === "on").map((f) => f.id),
    },
    featuresCatalog: MOCK_CATALOG_FEATURES,
  };
}

export function resolveEntitlements(input: {
  planId?: TenantPlan;
  hasManagedRecord?: boolean;
  ciLimitOverride?: number;
  featureOverrides?: FeatureOverrides;
  overrides?: TenantFeatureOverrideRecord[];
}): ResolvedEntitlements {
  const planId: TenantPlan = input.planId || "enterprise";
  const { plans, planFeatures, featuresCatalog } = readPlansConfig();
  const plan = plans[planId] || MOCK_PLATFORM_PLANS[planId];

  // Fail open if tenant has no managed record so customer modules are never lost by accident
  if (input.hasManagedRecord === false) {
    return {
      planId,
      planName: plan.name,
      ciLimit:
        typeof input.ciLimitOverride === "number" && input.ciLimitOverride > 0
          ? input.ciLimitOverride
          : plan.ciLimit,
      maxConnectors: plan.maxConnectors,
      maxCustomRoles: plan.maxCustomRoles,
      topologyHops: plan.topologyHops,
      features: {},
      isEnabled: () => true,
    };
  }

  const includedIds = new Set(planFeatures[planId] || []);
  const features: Record<string, boolean> = {};

  for (const feat of featuresCatalog) {
    features[feat.key] = includedIds.has(feat.id);
    features[feat.id] = includedIds.has(feat.id);
  }

  // Apply boolean TenantFeatureKey overrides from Tenant.featureOverrides
  if (input.featureOverrides) {
    for (const [key, enabled] of Object.entries(input.featureOverrides) as Array<
      [TenantFeatureKey, boolean | undefined]
    >) {
      if (typeof enabled !== "boolean") continue;
      features[key] = enabled;
      const mappedKeys = TENANT_FEATURE_TO_CATALOG_KEYS[key] || [];
      for (const mk of mappedKeys) {
        features[mk] = enabled;
      }
    }
  }

  // Apply explicit grant/deny override records
  if (Array.isArray(input.overrides)) {
    for (const rec of input.overrides) {
      if (!rec?.feature) continue;
      features[rec.feature] = rec.effect === "grant";
    }
  }

  return {
    planId,
    planName: plan.name,
    ciLimit:
      typeof input.ciLimitOverride === "number" && input.ciLimitOverride > 0
        ? input.ciLimitOverride
        : plan.ciLimit,
    maxConnectors: plan.maxConnectors,
    maxCustomRoles: plan.maxCustomRoles,
    topologyHops: plan.topologyHops,
    features,
    isEnabled: (featureKey: string) => {
      if (!(featureKey in features)) return true;
      return Boolean(features[featureKey]);
    },
  };
}
