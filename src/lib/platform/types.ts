export type TenantPlan = "small" | "mid" | "enterprise";

export type TenantStatus = "trial" | "active" | "suspended";

export type WorkspaceMode = "demo" | "empty" | "import_later";

export type TenantFeatureKey =
  | "ire_reconciliation"
  | "topology_graph"
  | "attestation_campaigns"
  | "copilot_ai"
  | "sso_saml"
  | "custom_rbac"
  | "audit_export";

export type FeatureOverrides = Partial<Record<TenantFeatureKey, boolean>>;

export interface TenantUsage {
  ciCount: number;
  userCount: number;
  connectorCount: number;
  customRoleCount: number;
}

export interface TenantFeatureOverrideRecord {
  feature: string;
  effect: "grant" | "deny";
  reason: string;
  approvedBy: string;
}

export interface Tenant {
  id: string;
  name: string;
  subdomain: string;
  shortName?: string;
  logoColor: string;
  plan: TenantPlan;
  status: TenantStatus;
  ciLimit: number;
  ciUsed: number;
  usage?: TenantUsage;
  overrides?: TenantFeatureOverrideRecord[];
  notes?: string;
  locationId?: string;
  adminName: string;
  adminEmail: string;
  featureOverrides: FeatureOverrides;
  createdAt: string;
  workspaceMode: WorkspaceMode;
}

export type TenantAuditAction =
  | "tenant.created"
  | "tenant.deleted"
  | "tenant.restored"
  | "plan.changed"
  | "quota.overridden"
  | "feature.toggled"
  | "tenant.suspended"
  | "tenant.reactivated";

export interface TenantAuditEvent {
  id: string;
  tenantId: string;
  tenantName: string;
  action: TenantAuditAction;
  actor: string;
  summary: string;
  beforeValue?: string;
  afterValue?: string;
  reason?: string;
  timestamp: string;
}
