import type { TenantPlan } from "./types";

export type FeatureCategory =
  | "Core CMDB"
  | "Discovery & IRE"
  | "Governance"
  | "Platform"
  | "Security";

export type FeatureEntitlementState = "on" | "addon" | "off";

export const FEATURE_CATEGORIES: FeatureCategory[] = [
  "Core CMDB",
  "Discovery & IRE",
  "Governance",
  "Platform",
  "Security",
];

export const ADDON_PRICE_USD_PER_MONTH = 39;

export interface CatalogFeature {
  id: string;
  key: string;
  name: string;
  description: string;
  category: FeatureCategory;
  defaultPlans: TenantPlan[];
  planEntitlements: Record<TenantPlan, FeatureEntitlementState>;
}
