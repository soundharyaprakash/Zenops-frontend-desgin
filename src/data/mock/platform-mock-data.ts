import type { CatalogFeature } from "@/lib/platform/catalog";
import type { BillingAddon, PaymentStatus } from "@/lib/platform/billing";
import type {
  PlatformAuditEvent,
  PlatformAuditModule,
  PlatformAuditSeverity,
} from "@/lib/platform/platform-audit-store";
import type { PlatformPlanConfig } from "@/lib/platform/plans-store";
import type { SupportRequest, SupportSession } from "@/lib/platform/support-types";
import type { Tenant, TenantAuditEvent, TenantPlan } from "@/lib/platform/types";

// ============================================================================
// PLATFORM ADMIN — TENANTS MOCK DATA
// ============================================================================
export const MOCK_TENANT_LOGO_COLORS: string[] = [
  "#1F6BFF",
  "#19C8F0",
  "#1F845A",
  "#6E5DC6",
  "#B38600",
  "#DC2626",
  "#0F766E",
  "#4338CA",
];

export const MOCK_PLATFORM_TENANTS: Tenant[] = [
  {
    id: "CMP_1001_ZENDEV",
    name: "ZenDev Software Technologies",
    subdomain: "zendev",
    shortName: "ZenDev",
    logoColor: "#1F6BFF",
    plan: "enterprise",
    status: "active",
    ciLimit: 25000,
    ciUsed: 1842,
    usage: {
      ciCount: 1842,
      userCount: 128,
      connectorCount: 14,
      customRoleCount: 6,
    },
    overrides: [],
    notes: "Flagship enterprise workspace — full governance suite.",
    locationId: "BLR-DC1",
    adminName: "Sarah Jenkins",
    adminEmail: "sarah.jenkins@zendev.io",
    featureOverrides: {},
    createdAt: "2024-08-12T00:00:00.000Z",
    workspaceMode: "demo",
  },
  {
    id: "CMP_1009_CHOOSECY",
    name: "Choose My Career",
    subdomain: "choosecy",
    shortName: "ChooseMyCareer",
    logoColor: "#1F845A",
    plan: "mid",
    status: "active",
    ciLimit: 5000,
    ciUsed: 640,
    usage: {
      ciCount: 640,
      userCount: 42,
      connectorCount: 4,
      customRoleCount: 3,
    },
    overrides: [
      {
        feature: "sso.scim",
        effect: "grant",
        reason: "Pilot SSO for HRIS directory sync",
        approvedBy: "support@zenops.io",
      },
    ],
    notes: "Mid-market customer; SSO add-on on trial.",
    locationId: "DXB-DC1",
    adminName: "Priya Sharma",
    adminEmail: "priya@choosemycareer.in",
    featureOverrides: { sso_saml: true },
    createdAt: "2025-02-20T00:00:00.000Z",
    workspaceMode: "demo",
  },
  {
    id: "CMP_1015_SPACEZEN",
    name: "SpaceZen LLC",
    subdomain: "spacezen",
    shortName: "SpaceZen",
    logoColor: "#19C8F0",
    plan: "small",
    status: "trial",
    ciLimit: 500,
    ciUsed: 86,
    usage: {
      ciCount: 86,
      userCount: 6,
      connectorCount: 0,
      customRoleCount: 0,
    },
    overrides: [],
    notes: "Small-scale trial — inventory + ownership focus.",
    locationId: "SIN-DC1",
    adminName: "Elena Rostova",
    adminEmail: "elena@spacezen.io",
    featureOverrides: {},
    createdAt: "2025-11-01T00:00:00.000Z",
    workspaceMode: "demo",
  },
];

export const MOCK_PLATFORM_TENANT_AUDIT_EVENTS: TenantAuditEvent[] = [
  {
    id: "PAUD-1001",
    tenantId: "CMP_1001_ZENDEV",
    tenantName: "ZenDev Software Technologies",
    action: "tenant.created",
    actor: "Aisha Rahman",
    summary: "Provisioned Enterprise workspace with demo CMDB dataset",
    afterValue: "Enterprise (25,000 CIs)",
    timestamp: "2024-08-12T00:00:00.000Z",
  },
  {
    id: "PAUD-1002",
    tenantId: "CMP_1009_CHOOSECY",
    tenantName: "Choose My Career",
    action: "feature.toggled",
    actor: "support@zenops.io",
    summary: "Pilot SSO for HRIS directory sync (sso.scim)",
    beforeValue: "Add-on",
    afterValue: "Granted",
    timestamp: "2025-03-01T10:15:00.000Z",
  },
  {
    id: "PAUD-1003",
    tenantId: "CMP_1015_SPACEZEN",
    tenantName: "SpaceZen LLC",
    action: "tenant.created",
    actor: "Aisha Rahman",
    summary: "Provisioned Small Scale trial workspace",
    afterValue: "Small Scale (500 CIs)",
    timestamp: "2025-11-01T00:00:00.000Z",
  },
];

// ============================================================================
// PLATFORM ADMIN — PLANS & CATALOG MOCK DATA
// ============================================================================
export const MOCK_ADDON_PRICE_USD_PER_MONTH = 39;

const SMALL_ROLES = [
  "CMDB Administrator",
  "CI Owner",
  "Service Desk Agent",
  "Executive / Report Viewer",
];

const MID_ROLES = [
  ...SMALL_ROLES,
  "CMDB Manager",
  "Data Steward",
  "Service Owner",
];

const ENTERPRISE_ROLES = [
  ...MID_ROLES,
  "Discovery / Integration Admin",
  "Change Manager",
  "Incident / Problem Analyst",
  "Auditor",
  "Break-glass Administrator",
];

export const MOCK_PLATFORM_PLANS: Record<TenantPlan, PlatformPlanConfig> = {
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
    roles: SMALL_ROLES,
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
    roles: MID_ROLES,
    popular: true,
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
    roles: ENTERPRISE_ROLES,
  },
};

function makeFeature(
  key: string,
  name: string,
  category: CatalogFeature["category"],
  small: "on" | "addon" | "off",
  mid: "on" | "addon" | "off",
  enterprise: "on" | "addon" | "off",
  description: string
): CatalogFeature {
  const defaultPlans: TenantPlan[] = [];
  if (small === "on") defaultPlans.push("small");
  if (mid === "on") defaultPlans.push("mid");
  if (enterprise === "on") defaultPlans.push("enterprise");
  return {
    id: `feat-${key.replace(/\./g, "-")}`,
    key,
    name,
    description,
    category,
    defaultPlans,
    planEntitlements: { small, mid, enterprise },
  };
}

export const MOCK_CATALOG_FEATURES: CatalogFeature[] = [
  // Core CMDB (7)
  makeFeature("getting.started", "Getting Started", "Core CMDB", "on", "on", "on", "Guided onboarding checklist and initial workspace setup."),
  makeFeature("cmdb.dashboard", "CMDB Dashboard", "Core CMDB", "on", "on", "on", "Executive and role-scoped CMDB estate health metrics."),
  makeFeature("cmdb.cis", "Configuration Items", "Core CMDB", "on", "on", "on", "Unified multi-class CI registry, bulk import, and detail 360 views."),
  makeFeature("cmdb.services", "Business Services", "Core CMDB", "on", "on", "on", "Business service catalog, RTO/RPO targets, and revenue exposure."),
  makeFeature("cmdb.relationships", "Relationships", "Core CMDB", "on", "on", "on", "CI dependency links with criticality weight and staleness tracking."),
  makeFeature("topology.graph", "Topology Graph", "Core CMDB", "addon", "on", "on", "Interactive multi-hop dependency map and blast-radius simulation."),
  makeFeature("env.filter", "Environment Filter", "Core CMDB", "on", "on", "on", "Global environment scoping across Production, Staging, Test, and DR."),
  // Discovery & IRE (4)
  makeFeature("discovery.connectors", "Discovery Sources", "Discovery & IRE", "addon", "on", "on", "Scheduled cloud, Kubernetes, agentless, and SaaS discovery feeds."),
  makeFeature("ire.staging", "Raw Discovery Staging", "Discovery & IRE", "off", "addon", "on", "Isolated staging buffer before promoting records to live CMDB."),
  makeFeature("ire.console", "IRE Test Console", "Discovery & IRE", "off", "addon", "on", "Simulate identification & reconciliation payloads before production."),
  makeFeature("reconciliation.rules", "Reconciliation Rules", "Discovery & IRE", "off", "on", "on", "Priority-ordered identifier attributes and source ranking rules."),
  // Governance (4)
  makeFeature("data.quality", "Data Quality Tasks", "Governance", "on", "on", "on", "Automated hygiene tasks for stale, duplicate, and unowned CIs."),
  makeFeature("attestation", "Attestation Campaigns", "Governance", "off", "on", "on", "Scheduled owner attestation workflows and trust recalculation."),
  makeFeature("audit.history", "Audit History", "Governance", "on", "on", "on", "Immutable before/after change log with actor attribution."),
  makeFeature("itsm.linkage", "ITSM Linkage", "Governance", "addon", "on", "on", "Incident, Problem, and Change record linkage to impacted CIs."),
  // Platform (2)
  makeFeature("class.designer", "Class Hierarchy Designer", "Platform", "off", "addon", "on", "Custom CI class inheritance tree and class-specific attributes."),
  makeFeature("trust.weights", "Trust Score Weights", "Platform", "off", "addon", "on", "Configurable pillar weighting for Freshness, Completeness, and Ownership."),
  // Security (6)
  makeFeature("security.rbac", "RBAC & Security Console", "Security", "off", "on", "on", "Role-based access matrix, policies, and permission audit."),
  makeFeature("security.sod", "SoD Policies", "Security", "off", "addon", "on", "Separation of Duties guardrails and four-eyes enforcement."),
  makeFeature("security.jit", "Temporary / JIT Access", "Security", "off", "addon", "on", "Time-boxed elevated access grants with automatic expiry."),
  makeFeature("security.breakglass", "Break-Glass Access", "Security", "off", "off", "on", "Emergency audited break-glass override with dual custody."),
  makeFeature("sso.scim", "Directory / SSO Group Mapping", "Security", "off", "addon", "on", "SAML 2.0 / OIDC identity federation and SCIM directory sync."),
  makeFeature("org.custom_roles", "Custom Roles", "Security", "addon", "on", "on", "Create organization-specific custom RBAC roles."),
];

// ============================================================================
// PLATFORM ADMIN — SUPPORT TOOLS MOCK DATA
// ============================================================================
export const MOCK_SUPPORT_REQUESTS: SupportRequest[] = [
  {
    id: "SUP-3001",
    tenantId: "CMP_1001_ZENDEV",
    requesterName: "Sarah Jenkins",
    requesterEmail: "sarah.jenkins@zendev.io",
    type: "access",
    scope: "limited_write",
    reason: "Investigating duplicate CI reconciliation rule mismatch on AWS prod accounts.",
    requestedDuration: "1h",
    status: "pending",
    createdAt: "2026-12-18T06:10:00Z",
  },
  {
    id: "SUP-3002",
    tenantId: "CMP_1009_CHOOSECY",
    requesterName: "Priya Sharma",
    requesterEmail: "priya@choosemycareer.in",
    type: "role_escalation",
    scope: "full",
    reason: "Need temporary CMDB Manager privileges to approve quarterly attestation.",
    requestedDuration: "4h",
    status: "pending",
    createdAt: "2026-12-18T05:30:00Z",
    currentRole: "Data Steward",
    requestedRole: "CMDB Manager",
  },
  {
    id: "SUP-3003",
    tenantId: "CMP_1015_SPACEZEN",
    requesterName: "Elena Rostova",
    requesterEmail: "elena@spacezen.io",
    type: "access",
    scope: "read_only",
    reason: "Verify staging discovery payload ingestion latency for Kubernetes connector.",
    requestedDuration: "15m",
    status: "pending",
    createdAt: "2026-12-18T04:45:00Z",
  },
  {
    id: "SUP-3004",
    tenantId: "CMP_1001_ZENDEV",
    requesterName: "David Chen",
    requesterEmail: "david.chen@zendev.io",
    type: "role_escalation",
    scope: "limited_write",
    reason: "Emergency SAML group-mapping adjustment during IdP certificate rotation.",
    requestedDuration: "1h",
    status: "pending",
    createdAt: "2026-12-18T03:20:00Z",
    currentRole: "CI Owner",
    requestedRole: "CMDB Administrator",
  },
  {
    id: "SUP-3005",
    tenantId: "CMP_1009_CHOOSECY",
    requesterName: "Priya Sharma",
    requesterEmail: "priya@choosemycareer.in",
    type: "access",
    scope: "read_only",
    reason: "Audit trail export verification for SOC 2 evidence collection.",
    requestedDuration: "1h",
    status: "approved",
    createdAt: "2026-12-17T14:00:00Z",
    decidedBy: "Aisha Rahman",
    decidedAt: "2026-12-17T14:12:00Z",
    decisionNote: "Approved read-only diagnostic access for SOC 2 export check.",
  },
  {
    id: "SUP-3006",
    tenantId: "CMP_1015_SPACEZEN",
    requesterName: "Elena Rostova",
    requesterEmail: "elena@spacezen.io",
    type: "access",
    scope: "full",
    reason: "Requesting full admin override during trial onboarding.",
    requestedDuration: "8h",
    status: "denied",
    createdAt: "2026-12-16T11:15:00Z",
    decidedBy: "Aisha Rahman",
    decidedAt: "2026-12-16T11:40:00Z",
    decisionNote: "Denied: trial workspaces are scoped to read-only or limited write.",
  },
  {
    id: "SUP-3007",
    tenantId: "CMP_1009_CHOOSECY",
    requesterName: "Arjun Nair",
    requesterEmail: "arjun@choosemycareer.in",
    type: "role_escalation",
    scope: "limited_write",
    reason: "Temporary Data Steward access to clear backlog of duplicate CI tasks.",
    requestedDuration: "4h",
    status: "approved",
    createdAt: "2026-12-15T09:00:00Z",
    decidedBy: "Aisha Rahman",
    decidedAt: "2026-12-15T09:18:00Z",
    decisionNote: "Approved for 4h duplicate remediation sprint.",
    currentRole: "Service Desk Agent",
    requestedRole: "Data Steward",
  },
  {
    id: "SUP-3008",
    tenantId: "CMP_1001_ZENDEV",
    requesterName: "Sarah Jenkins",
    requesterEmail: "sarah.jenkins@zendev.io",
    type: "access",
    scope: "read_only",
    reason: "Check topology blast-radius calculation for BLR-DC1 core payment service.",
    requestedDuration: "15m",
    status: "expired",
    createdAt: "2026-12-14T08:00:00Z",
  },
];

export const MOCK_SUPPORT_SESSIONS: SupportSession[] = [
  {
    id: "SES-9001",
    tenantId: "CMP_1009_CHOOSECY",
    scope: "read_only",
    reason: "SOC 2 audit trail export verification",
    startedAt: "2026-12-17T14:15:00Z",
    expiresAt: "2026-12-17T15:15:00Z",
    status: "ended",
    startedBy: "Aisha Rahman",
    endedAt: "2026-12-17T14:48:00Z",
  },
  {
    id: "SES-9002",
    tenantId: "CMP_1001_ZENDEV",
    scope: "limited_write",
    reason: "IRE staging queue diagnostic check",
    startedAt: "2026-12-15T10:00:00Z",
    expiresAt: "2026-12-15T11:00:00Z",
    status: "expired",
    startedBy: "Aisha Rahman",
  },
  {
    id: "SES-9003",
    tenantId: "CMP_1015_SPACEZEN",
    scope: "read_only",
    reason: "Verified location hierarchy mapping for SIN-DC1",
    startedAt: "2026-12-13T06:20:00Z",
    expiresAt: "2026-12-13T07:20:00Z",
    status: "ended",
    startedBy: "Aisha Rahman",
    endedAt: "2026-12-13T06:51:00Z",
  },
];

// ============================================================================
// PLATFORM ADMIN — BILLING MOCK DATA
// ============================================================================
export const MOCK_BILLING_ADDONS_BY_TENANT: Record<string, BillingAddon[]> = {
  CMP_1001_ZENDEV: [
    { id: "add-ire", label: "Dedicated IRE Worker", monthlyUsd: 39 },
    { id: "add-sup", label: "24/7 Priority Support", monthlyUsd: 39 },
  ],
  CMP_1009_CHOOSECY: [
    { id: "add-sso", label: "SSO / SCIM Directory Sync", monthlyUsd: 39 },
  ],
};

export const MOCK_BILLING_PAYMENT_META: Record<
  string,
  { status: PaymentStatus; daysDelta: number; renewalDay: number }
> = {
  CMP_1001_ZENDEV: { status: "paid", daysDelta: 18, renewalDay: 15 },
  CMP_1009_CHOOSECY: { status: "due", daysDelta: 5, renewalDay: 20 },
  CMP_1015_SPACEZEN: { status: "paid", daysDelta: 10, renewalDay: 1 },
};

// ============================================================================
// PLATFORM ADMIN — SHELL & AUDIT SEED DATA
// ============================================================================
export const MOCK_PLATFORM_NOTIFICATIONS = [
  {
    id: "plat-notif-1",
    title: "Control Plane healthy",
    detail: "All 3 tenant partitions are synced and within SLA.",
    time: "Just now",
  },
  {
    id: "plat-notif-2",
    title: "Demo mode active",
    detail: "Platform Admin shell running with localStorage state.",
    time: "5m ago",
  },
];

export const MOCK_CONTROL_PLANE_SUBSYSTEMS = [
  { name: "Control Plane API", status: "Operational", latency: "18 ms" },
  { name: "Tenant Isolation Router", status: "Operational", latency: "6 ms" },
  { name: "IRE Reconciliation Engine", status: "Operational", latency: "42 ms" },
  { name: "Metering & Billing Bus", status: "Operational", latency: "24 ms" },
];

export function buildMockPlatformAuditEvents(anchorMs: number): PlatformAuditEvent[] {
  const templates: Array<{
    daysAgo: number;
    hour: number;
    module: PlatformAuditModule;
    action: string;
    actor: string;
    target: string;
    summary: string;
    severity: PlatformAuditSeverity;
    tenantId?: string;
    tenantName?: string;
    beforeValue?: string;
    afterValue?: string;
    ip?: string;
  }> = [
    { daysAgo: 0, hour: 9, module: "auth", action: "auth.admin_login", actor: "Aisha Rahman", target: "Control Plane", summary: "Platform admin signed in via demo SSO", severity: "info", ip: "10.24.8.14" },
    { daysAgo: 0, hour: 11, module: "billing", action: "invoice.auto_generated", actor: "Billing Scheduler", target: "ZenDev Software Technologies", summary: "Generated monthly recurring invoice INV-2026-12-0001", severity: "info", tenantId: "CMP_1001_ZENDEV", tenantName: "ZenDev Software Technologies", afterValue: "Open · $877" },
    { daysAgo: 1, hour: 14, module: "support", action: "support.session_started", actor: "Aisha Rahman", target: "ZenDev Software Technologies (SES-9012)", summary: "Started limited_write diagnostic session (1h)", severity: "sensitive", tenantId: "CMP_1001_ZENDEV", tenantName: "ZenDev Software Technologies", afterValue: "limited_write", ip: "10.24.8.14" },
    { daysAgo: 1, hour: 16, module: "support", action: "support.session_ended", actor: "Aisha Rahman", target: "ZenDev Software Technologies (SES-9012)", summary: "Closed diagnostic session after verifying IRE rules", severity: "notice", tenantId: "CMP_1001_ZENDEV", tenantName: "ZenDev Software Technologies", beforeValue: "active", afterValue: "ended" },
    { daysAgo: 2, hour: 10, module: "tenants", action: "quota.overridden", actor: "Aisha Rahman", target: "ZenDev Software Technologies", summary: "Verified Enterprise CI quota allocation", severity: "change", tenantId: "CMP_1001_ZENDEV", tenantName: "ZenDev Software Technologies", beforeValue: "20,000", afterValue: "25,000" },
    { daysAgo: 3, hour: 15, module: "plans", action: "plan.updated", actor: "Aisha Rahman", target: "Mid-level", summary: "Adjusted Mid-level CI quota ceiling", severity: "change", beforeValue: "4,000 CIs", afterValue: "5,000 CIs" },
    { daysAgo: 4, hour: 8, module: "tenants", action: "tenant.created", actor: "Aisha Rahman", target: "SpaceZen LLC", summary: "Provisioned Small Scale trial workspace", severity: "notice", tenantId: "CMP_1015_SPACEZEN", tenantName: "SpaceZen LLC", afterValue: "trial · 500 CIs" },
    { daysAgo: 4, hour: 17, module: "billing", action: "billing.reminder_sent", actor: "Aisha Rahman", target: "Choose My Career", summary: "Sent upcoming renewal notice to priya@choosemycareer.in", severity: "info", tenantId: "CMP_1009_CHOOSECY", tenantName: "Choose My Career" },
    { daysAgo: 5, hour: 12, module: "tenants", action: "feature.toggled", actor: "Aisha Rahman", target: "Choose My Career", summary: "Granted pilot SSO / SCIM override (sso.scim)", severity: "notice", tenantId: "CMP_1009_CHOOSECY", tenantName: "Choose My Career", beforeValue: "Add-on", afterValue: "Granted" },
    { daysAgo: 6, hour: 9, module: "auth", action: "auth.policy_checked", actor: "Control Plane Guard", target: "SSO Federation", summary: "Rotated SAML signing metadata cache", severity: "info", ip: "10.24.0.2" },
    { daysAgo: 7, hour: 13, module: "plans", action: "plan.feature_added", actor: "Aisha Rahman", target: "Enterprise · Break-Glass Access", summary: "Enabled Break-Glass Access on Enterprise", severity: "change", beforeValue: "Not included", afterValue: "Included" },
    { daysAgo: 8, hour: 10, module: "support", action: "support.request_approved", actor: "Aisha Rahman", target: "Choose My Career · Priya Sharma", summary: "Approved read_only access for SOC 2 export verification", severity: "notice", tenantId: "CMP_1009_CHOOSECY", tenantName: "Choose My Career", beforeValue: "pending", afterValue: "approved" },
    { daysAgo: 9, hour: 18, module: "system", action: "system.ire_health_check", actor: "Telemetry Daemon", target: "IRE Pipeline", summary: "Completed nightly cross-tenant index consistency check", severity: "info" },
    { daysAgo: 10, hour: 11, module: "billing", action: "invoice.status_paid", actor: "Aisha Rahman", target: "ZenDev Software Technologies", summary: "Settled monthly invoice and locked ledger entry", severity: "notice", tenantId: "CMP_1001_ZENDEV", tenantName: "ZenDev Software Technologies", beforeValue: "open", afterValue: "paid" },
    { daysAgo: 11, hour: 15, module: "tenants", action: "feature.toggled", actor: "Aisha Rahman", target: "SpaceZen LLC", summary: "Enabled Topology Graph trial preview", severity: "change", tenantId: "CMP_1015_SPACEZEN", tenantName: "SpaceZen LLC", beforeValue: "Add-on", afterValue: "Enabled" },
    { daysAgo: 12, hour: 9, module: "support", action: "support.request_denied", actor: "Aisha Rahman", target: "SpaceZen LLC · Elena Rostova", summary: "Denied full admin override during trial period", severity: "sensitive", tenantId: "CMP_1015_SPACEZEN", tenantName: "SpaceZen LLC", beforeValue: "pending", afterValue: "denied" },
    { daysAgo: 13, hour: 14, module: "billing", action: "invoice.unlocked", actor: "Aisha Rahman", target: "ZenDev Software Technologies", summary: "Unlocked paid invoice to apply enterprise credit", severity: "sensitive", tenantId: "CMP_1001_ZENDEV", tenantName: "ZenDev Software Technologies", beforeValue: "locked", afterValue: "unlocked" },
    { daysAgo: 14, hour: 16, module: "auth", action: "auth.admin_login", actor: "Aisha Rahman", target: "Control Plane", summary: "Platform admin session started", severity: "info", ip: "10.24.8.14" },
    { daysAgo: 15, hour: 10, module: "plans", action: "feature.updated", actor: "Aisha Rahman", target: "Class Hierarchy Designer", summary: "Verified platform feature catalog metadata", severity: "change", afterValue: "Enterprise" },
    { daysAgo: 16, hour: 12, module: "system", action: "system.backup_completed", actor: "Snapshot Worker", target: "Control Plane Store", summary: "Verified encrypted metadata snapshot", severity: "info" },
    { daysAgo: 17, hour: 11, module: "tenants", action: "tenant.created", actor: "Aisha Rahman", target: "Choose My Career", summary: "Provisioned Mid-level workspace", severity: "notice", tenantId: "CMP_1009_CHOOSECY", tenantName: "Choose My Career", afterValue: "active · 5,000 CIs" },
    { daysAgo: 18, hour: 15, module: "support", action: "support.session_expired", actor: "System Timer", target: "ZenDev Software Technologies", summary: "Support session auto-expired after 1h window", severity: "info", tenantId: "CMP_1001_ZENDEV", tenantName: "ZenDev Software Technologies", beforeValue: "active", afterValue: "expired" },
    { daysAgo: 19, hour: 9, module: "billing", action: "invoice.created", actor: "Aisha Rahman", target: "Choose My Career", summary: "Created SSO pilot add-on invoice", severity: "change", tenantId: "CMP_1009_CHOOSECY", tenantName: "Choose My Career", afterValue: "open · $238" },
    { daysAgo: 20, hour: 13, module: "auth", action: "auth.token_revoked", actor: "Security Policy", target: "Legacy API Key", summary: "Revoked expired control-plane automation token", severity: "critical", beforeValue: "active", afterValue: "revoked" },
    { daysAgo: 21, hour: 10, module: "tenants", action: "plan.changed", actor: "Aisha Rahman", target: "ZenDev Software Technologies", summary: "Confirmed Enterprise tier renewal", severity: "change", tenantId: "CMP_1001_ZENDEV", tenantName: "ZenDev Software Technologies", beforeValue: "Mid-level", afterValue: "Enterprise" },
    { daysAgo: 22, hour: 16, module: "plans", action: "plan.feature_moved", actor: "Aisha Rahman", target: "Audit History", summary: "Included Audit History in all tiers", severity: "change", beforeValue: "Mid-level", afterValue: "Small Scale+" },
    { daysAgo: 23, hour: 11, module: "system", action: "system.rate_limit_check", actor: "Edge Gateway", target: "API Ingress", summary: "Verified per-tenant rate limiter thresholds", severity: "info" },
    { daysAgo: 24, hour: 14, module: "billing", action: "invoice.status_void", actor: "Aisha Rahman", target: "SpaceZen LLC", summary: "Voided duplicate draft invoice", severity: "sensitive", tenantId: "CMP_1015_SPACEZEN", tenantName: "SpaceZen LLC", beforeValue: "draft", afterValue: "void" },
    { daysAgo: 25, hour: 9, module: "support", action: "support.request_approved", actor: "Aisha Rahman", target: "Choose My Career · Arjun Nair", summary: "Approved 4h Data Steward role escalation", severity: "notice", tenantId: "CMP_1009_CHOOSECY", tenantName: "Choose My Career", beforeValue: "pending", afterValue: "approved" },
    { daysAgo: 26, hour: 15, module: "auth", action: "auth.admin_login", actor: "Aisha Rahman", target: "Control Plane", summary: "Platform admin signed in", severity: "info", ip: "10.24.8.14" },
    { daysAgo: 27, hour: 10, module: "tenants", action: "tenant.audit_reviewed", actor: "Aisha Rahman", target: "ZenDev Software Technologies", summary: "Reviewed BLR-DC1 partition isolation", severity: "info", tenantId: "CMP_1001_ZENDEV", tenantName: "ZenDev Software Technologies" },
    { daysAgo: 28, hour: 12, module: "system", action: "system.catalog_sync", actor: "Catalog Worker", target: "Plan Entitlements", summary: "Synchronized entitlement cache across partitions", severity: "info" },
    { daysAgo: 29, hour: 11, module: "billing", action: "billing.cycle_closed", actor: "Billing Scheduler", target: "November 2026 Ledger", summary: "Closed monthly billing cycle with 100% reconciliation", severity: "notice" },
    { daysAgo: 1, hour: 10, module: "tenants", action: "quota.checked", actor: "Quota Monitor", target: "ZenDev Software Technologies", summary: "Verified CI usage within Enterprise quota", severity: "info", tenantId: "CMP_1001_ZENDEV", tenantName: "ZenDev Software Technologies" },
    { daysAgo: 1, hour: 12, module: "billing", action: "billing.reminder_sent", actor: "Aisha Rahman", target: "Choose My Career", summary: "Dispatched upcoming invoice reminder", severity: "notice", tenantId: "CMP_1009_CHOOSECY", tenantName: "Choose My Career" },
    { daysAgo: 4, hour: 11, module: "auth", action: "auth.mfa_verified", actor: "Aisha Rahman", target: "Control Plane", summary: "Verified hardware MFA challenge", severity: "info", ip: "10.24.8.14" },
    { daysAgo: 5, hour: 15, module: "support", action: "support.session_started", actor: "Aisha Rahman", target: "SpaceZen LLC", summary: "Started read-only onboarding diagnostic session", severity: "sensitive", tenantId: "CMP_1015_SPACEZEN", tenantName: "SpaceZen LLC" },
    { daysAgo: 8, hour: 14, module: "plans", action: "plan.updated", actor: "Aisha Rahman", target: "Enterprise", summary: "Updated Enterprise user limit to 2,000", severity: "change", beforeValue: "500 users", afterValue: "2,000 users" },
    { daysAgo: 12, hour: 16, module: "tenants", action: "tenant.audit_reviewed", actor: "Aisha Rahman", target: "Choose My Career", summary: "Reviewed DXB-DC1 tenant isolation boundaries", severity: "info", tenantId: "CMP_1009_CHOOSECY", tenantName: "Choose My Career" },
    { daysAgo: 17, hour: 16, module: "billing", action: "invoice.auto_generated", actor: "Billing Scheduler", target: "Choose My Career", summary: "Generated recurring invoice", severity: "info", tenantId: "CMP_1009_CHOOSECY", tenantName: "Choose My Career" },
    { daysAgo: 21, hour: 14, module: "system", action: "system.schema_verified", actor: "Control Plane", target: "CMDB Class Hierarchy", summary: "Verified class schema parity across tenants", severity: "info" },
  ];

  const anchor = new Date(anchorMs);
  return templates.map((t, idx) => {
    const d = new Date(
      Date.UTC(
        anchor.getUTCFullYear(),
        anchor.getUTCMonth(),
        anchor.getUTCDate() - t.daysAgo,
        t.hour,
        (idx * 7) % 60,
        0
      )
    );
    return {
      id: `PA-SEED-${String(1001 + idx)}`,
      module: t.module,
      action: t.action,
      actor: t.actor,
      target: t.target,
      summary: t.summary,
      beforeValue: t.beforeValue,
      afterValue: t.afterValue,
      severity: t.severity,
      timestamp: d.toISOString(),
      tenantId: t.tenantId,
      tenantName: t.tenantName,
      ip: t.ip,
      source: "seed",
    };
  });
}
