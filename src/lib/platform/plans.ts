import type { FeatureOverrides, TenantFeatureKey, TenantPlan } from "./types";

export interface PlanDefinition {
  id: TenantPlan;
  name: string;
  tagline: string;
  defaultCiLimit: number;
  ciLimitDisplay: string;
  includedFeatures: TenantFeatureKey[];
}

export interface FeatureDefinition {
  key: TenantFeatureKey;
  label: string;
  description: string;
}

export const FEATURE_CATALOG: FeatureDefinition[] = [
  {
    key: "ire_reconciliation",
    label: "IRE Reconciliation Engine",
    description: "Automated identification & reconciliation rules across discovery sources.",
  },
  {
    key: "topology_graph",
    label: "CI Dependency & Blast Radius",
    description: "Interactive multi-hop topology visualization and failure simulation.",
  },
  {
    key: "attestation_campaigns",
    label: "Attestation Campaigns",
    description: "Scheduled owner verification workflows and trust score attestation.",
  },
  {
    key: "copilot_ai",
    label: "ZenOps Copilot",
    description: "Context-aware CMDB assistant for impact and data-quality insights.",
  },
  {
    key: "sso_saml",
    label: "Enterprise SSO / SAML 2.0",
    description: "Identity provider federation and SCIM directory group sync.",
  },
  {
    key: "custom_rbac",
    label: "Custom RBAC & Four-Eyes",
    description: "Fine-grained permission matrix, SoD policies, and dual-custody approvals.",
  },
  {
    key: "audit_export",
    label: "Immutable Audit & CSV Export",
    description: "Long-retention compliance logs and signed export bundles.",
  },
];

export const PLAN_CATALOG: Record<TenantPlan, PlanDefinition> = {
  small: {
    id: "small",
    name: "Small Scale",
    tagline: "Know what you own and who owns it",
    defaultCiLimit: 500,
    ciLimitDisplay: "500 CIs",
    includedFeatures: ["ire_reconciliation", "topology_graph"],
  },
  mid: {
    id: "mid",
    name: "Mid-level",
    tagline: "Trust your data and link it to ITSM",
    defaultCiLimit: 5000,
    ciLimitDisplay: "5,000 CIs",
    includedFeatures: [
      "ire_reconciliation",
      "topology_graph",
      "attestation_campaigns",
      "copilot_ai",
      "audit_export",
    ],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    tagline: "Prove governance and control change risk",
    defaultCiLimit: 25000,
    ciLimitDisplay: "25,000+ CIs",
    includedFeatures: [
      "ire_reconciliation",
      "topology_graph",
      "attestation_campaigns",
      "copilot_ai",
      "sso_saml",
      "custom_rbac",
      "audit_export",
    ],
  },
};

export const PLAN_ORDER: TenantPlan[] = ["small", "mid", "enterprise"];

export function getPlanMeta(plan: TenantPlan): PlanDefinition {
  return PLAN_CATALOG[plan];
}

export function isFeatureEnabledForTenant(
  plan: TenantPlan,
  overrides: FeatureOverrides,
  featureKey: TenantFeatureKey
): boolean {
  if (typeof overrides[featureKey] === "boolean") {
    return Boolean(overrides[featureKey]);
  }
  return PLAN_CATALOG[plan].includedFeatures.includes(featureKey);
}
