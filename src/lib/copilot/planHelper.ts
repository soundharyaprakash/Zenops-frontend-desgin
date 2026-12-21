import { safeGetJson } from "../storage";
import type { TenantPlan } from "../platform/types";

const PLANS_STORAGE_KEY = "zenops_platform_plans_v2";

export type CopilotFeatureState = "on" | "addon" | "off";

export interface CopilotPlanConfig {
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
  sodMode: string;
}

export interface CopilotCatalogFeature {
  id: string;
  key: string;
  name: string;
  description: string;
  category: string;
  planEntitlements: Record<TenantPlan, CopilotFeatureState>;
}

export interface CopilotPlanSnapshot {
  plans: Record<TenantPlan, CopilotPlanConfig>;
  features: CopilotCatalogFeature[];
  planFeatures: Record<TenantPlan, string[]>;
  planAddons: Record<TenantPlan, string[]>;
}

const FALLBACK_PLANS: Record<TenantPlan, CopilotPlanConfig> = {
  small: {
    id: "small",
    name: "Small Scale",
    tagline: "Know what you own and who owns it",
    priceMonthlyUsd: 49,
    priceAnnualUsd: 588,
    addonPriceUsdPerMonth: 39,
    ciLimit: 500,
    userLimit: 15,
    maxConnectors: 2,
    maxCustomRoles: 2,
    auditRetentionDays: 90,
    topologyHops: 1,
    gettingStartedSteps: 4,
    sodMode: "off",
  },
  mid: {
    id: "mid",
    name: "Mid-level",
    tagline: "Trust your data and link it to ITSM",
    priceMonthlyUsd: 199,
    priceAnnualUsd: 2388,
    addonPriceUsdPerMonth: 39,
    ciLimit: 5000,
    userLimit: 75,
    maxConnectors: 10,
    maxCustomRoles: 10,
    auditRetentionDays: 365,
    topologyHops: 3,
    gettingStartedSteps: 5,
    sodMode: "relaxed",
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    tagline: "Prove governance and control change risk",
    priceMonthlyUsd: 799,
    priceAnnualUsd: 9588,
    addonPriceUsdPerMonth: 39,
    ciLimit: 25000,
    maxCIsRaw: 100000,
    userLimit: 2000,
    maxConnectors: 999,
    maxCustomRoles: 999,
    auditRetentionDays: 2555,
    topologyHops: 5,
    gettingStartedSteps: 6,
    sodMode: "enforce",
  },
};

const FALLBACK_FEATURES: CopilotCatalogFeature[] = [
  {
    id: "feat_core_ci",
    key: "cmdb.inventory",
    name: "Configuration Items Registry",
    description: "Core CI inventory, lifecycle tracking, and schema attributes.",
    category: "Core CMDB",
    planEntitlements: { small: "on", mid: "on", enterprise: "on" },
  },
  {
    id: "feat_services",
    key: "cmdb.services",
    name: "Business Services & Impact",
    description: "Service health, RTO/RPO targets, and revenue exposure.",
    category: "Core CMDB",
    planEntitlements: { small: "on", mid: "on", enterprise: "on" },
  },
  {
    id: "feat_discovery",
    key: "discovery.sources",
    name: "Discovery Sources",
    description: "Automated connector ingestion from AWS, Azure, vCenter, and SCCM.",
    category: "Discovery & IRE",
    planEntitlements: { small: "addon", mid: "on", enterprise: "on" },
  },
  {
    id: "feat_ire",
    key: "ire.console",
    name: "IRE Reconciliation Console",
    description: "Identification and reconciliation simulation and staging promotion.",
    category: "Discovery & IRE",
    planEntitlements: { small: "off", mid: "addon", enterprise: "on" },
  },
  {
    id: "feat_attestation",
    key: "governance.attestation",
    name: "Attestation Campaigns",
    description: "Quarterly owner certification campaigns and grace-period tracking.",
    category: "Governance",
    planEntitlements: { small: "addon", mid: "on", enterprise: "on" },
  },
  {
    id: "feat_audit",
    key: "governance.audit",
    name: "Audit History & Compliance",
    description: "Immutable configuration audit history and compliance export.",
    category: "Governance",
    planEntitlements: { small: "off", mid: "on", enterprise: "on" },
  },
  {
    id: "feat_sso",
    key: "security.sso",
    name: "Enterprise SSO / SCIM",
    description: "SAML 2.0 single sign-on and automated directory group sync.",
    category: "Security",
    planEntitlements: { small: "off", mid: "addon", enterprise: "on" },
  },
];

export function readCopilotPlanSnapshot(): CopilotPlanSnapshot {
  const stored = safeGetJson<{
    plans?: Record<TenantPlan, CopilotPlanConfig>;
    features?: CopilotCatalogFeature[];
    planFeatures?: Record<TenantPlan, string[]>;
    planAddons?: Record<TenantPlan, string[]>;
  } | null>(PLANS_STORAGE_KEY, null);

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
    plans: FALLBACK_PLANS,
    features: FALLBACK_FEATURES,
    planFeatures: {
      small: FALLBACK_FEATURES.filter((f) => f.planEntitlements.small === "on").map((f) => f.id),
      mid: FALLBACK_FEATURES.filter((f) => f.planEntitlements.mid === "on").map((f) => f.id),
      enterprise: FALLBACK_FEATURES.filter((f) => f.planEntitlements.enterprise === "on").map((f) => f.id),
    },
    planAddons: {
      small: FALLBACK_FEATURES.filter((f) => f.planEntitlements.small === "addon").map((f) => f.id),
      mid: FALLBACK_FEATURES.filter((f) => f.planEntitlements.mid === "addon").map((f) => f.id),
      enterprise: FALLBACK_FEATURES.filter((f) => f.planEntitlements.enterprise === "addon").map((f) => f.id),
    },
  };
}

export function getCopilotFeatureState(
  snapshot: CopilotPlanSnapshot,
  feature: CopilotCatalogFeature,
  planId: TenantPlan
): CopilotFeatureState {
  if ((snapshot.planFeatures[planId] || []).includes(feature.id)) return "on";
  if ((snapshot.planAddons[planId] || []).includes(feature.id)) return "addon";
  return feature.planEntitlements?.[planId] || "off";
}
