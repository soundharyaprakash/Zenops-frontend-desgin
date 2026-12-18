import { safeGetJson, safeRemoveItem, safeSetJson } from "@/lib/storage";
import type {
  AttestationCampaign,
  BusinessCriticality,
  CIAuditHistory,
  CIClass,
  CIItem,
  CIRelationship,
  DataQualityTask,
  DiscoverySource,
  Environment,
  LifecycleStatus,
  OperationalStatus,
  RelationshipType,
} from "@/types/cmdb";
import type { Tenant, TenantPlan } from "@/lib/platform/types";

export const TENANT_CMDB_BUNDLE_PREFIX = "zenops_cmdb_tenant_data_v1_";

export const BUILTIN_TENANT_IDS = new Set([
  "CMP_1001_ZENDEV",
  "CMP_1009_CHOOSECY",
  "CMP_1015_SPACEZEN",
]);

export function isBuiltinTenant(tenantId: string | undefined | null): boolean {
  if (!tenantId) return false;
  return BUILTIN_TENANT_IDS.has(tenantId.trim().toUpperCase());
}

export interface TenantCmdbBundle {
  tenantId: string;
  tenantName: string;
  domain: string;
  planId: TenantPlan;
  isDemo: boolean;
  generatedAt: string;
  cis: CIItem[];
  relationships: CIRelationship[];
  discoverySources: DiscoverySource[];
  dataQualityTasks: DataQualityTask[];
  attestationCampaigns: AttestationCampaign[];
  auditHistory: CIAuditHistory[];
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seedStr: string): () => number {
  let state = hashSeed(seedStr) || 1;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, items: T[]): T {
  return items[Math.floor(rng() * items.length)];
}

const DEMO_CLASSES: CIClass[] = [
  "Server/VM",
  "Database",
  "Application",
  "Cloud Resource",
  "Network Device",
  "Security Devices",
  "Container/Pod",
  "Business Service",
];

const DEMO_ENVS: Environment[] = [
  "Production",
  "Staging",
  "QA / Test",
  "Development",
  "DR / Disaster Recovery",
];

const DEMO_CRIT: BusinessCriticality[] = [
  "Tier 1 - Mission Critical",
  "Tier 2 - Business Critical",
  "Tier 3 - Business Operational",
  "Tier 4 - Non-Critical",
];

const DEMO_OWNERS = [
  "Platform Infrastructure Team",
  "Core Engineering",
  "Cloud Operations",
  "Database Reliability",
  "Security Operations",
];

const DEMO_GROUPS = [
  "Core Infrastructure & Cloud Ops",
  "Platform Reliability Engineering",
  "Database Administration (DBA)",
  "Network & Security Operations",
];

const DEMO_LOCATIONS = [
  { id: "LOC-AWS-USEAST1", name: "AWS us-east-1" },
  { id: "LOC-AWS-EUWEST1", name: "AWS eu-west-1" },
  { id: "LOC-DC-BLR1", name: "Bengaluru DC-1" },
  { id: "LOC-DC-DXB1", name: "Dubai DC-1" },
];

export function generateTenantDemoDataset(
  tenantId: string,
  tenantName: string,
  domain: string,
  planId: TenantPlan
): TenantCmdbBundle {
  const rng = createRng(tenantId);
  const targetCount = planId === "enterprise" ? 150 : planId === "mid" ? 60 : 25;
  const slug = domain.split(".")[0] || tenantId.toLowerCase();
  const shortCode = slug.toUpperCase().slice(0, 4);
  const nowIso = new Date().toISOString();

  const cis: CIItem[] = [];
  for (let i = 1; i <= targetCount; i++) {
    const ciClass = i <= 4 ? "Business Service" : pick(rng, DEMO_CLASSES);
    const env = i <= 4 ? "Production" : pick(rng, DEMO_ENVS);
    const opStatus: OperationalStatus = rng() > 0.12 ? "Operational" : rng() > 0.5 ? "Degraded" : "Maintenance";
    const lifecycle: LifecycleStatus = rng() > 0.15 ? "Live" : "In Maintenance";
    const crit = pick(rng, DEMO_CRIT);
    const loc = pick(rng, DEMO_LOCATIONS);
    const owner = rng() > 0.1 ? pick(rng, DEMO_OWNERS) : "Unassigned";
    const supportGroup = rng() > 0.08 ? pick(rng, DEMO_GROUPS) : "Unassigned";
    const prefix =
      ciClass === "Business Service"
        ? "svc"
        : ciClass === "Database"
          ? "db"
          : ciClass === "Application"
            ? "app"
            : ciClass === "Cloud Resource"
              ? "cld"
              : ciClass === "Security Devices"
                ? "sec"
                : "srv";

    const id = `CI-${shortCode}-${String(1000 + i)}`;
    const name = `${slug}-${prefix}-${String(i).padStart(3, "0")}`;
    const trust = owner === "Unassigned" || supportGroup === "Unassigned" ? 68 : Math.round(80 + rng() * 19);

    cis.push({
      id,
      name,
      ciClass,
      environment: env,
      lifecycleStatus: lifecycle,
      operationalStatus: opStatus,
      businessCriticality: crit,
      owner,
      supportGroup,
      locationId: loc.id,
      location: loc.name,
      description: `Demo ${ciClass} asset provisioned for ${tenantName}`,
      dataClassification: rng() > 0.6 ? "Confidential" : "Internal",
      complianceFlags: [],
      discoverySource: rng() > 0.4 ? "AWS Cloud Discovery" : "Agentless Scanner",
      sourceRanking: 1,
      firstDiscovered: nowIso,
      lastDiscovered: nowIso,
      lastVerified: nowIso,
      trustScore: trust,
      scoreComponents: {
        completeness: owner === "Unassigned" ? 70 : 95,
        freshness: 94,
        accuracy: 92,
        reconciliation: 90,
      },
      scoreReasons:
        owner === "Unassigned"
          ? ["Missing Owner"]
          : supportGroup === "Unassigned"
            ? ["Unassigned Support Group"]
            : [],
      qualityFlags:
        owner === "Unassigned"
          ? ["Missing Owner"]
          : supportGroup === "Unassigned"
            ? ["Unassigned Support Group"]
            : [],
      identificationKeys: {
        fqdn: `${name}.${domain}`,
        ipAddress: `10.${Math.floor(rng() * 200) + 10}.${Math.floor(rng() * 200)}.${(i % 250) + 1}`,
        serialNumber: `SN-${shortCode}-${10000 + i}`,
      },
      attributes: { tenantId, isDemo: true },
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  const relationships: CIRelationship[] = [];
  const relTypes: RelationshipType[] = ["Depends on", "Runs on", "Hosted on", "Connects to"];
  const edgeLimit = Math.min(cis.length - 1, Math.round(targetCount * 0.8));
  for (let i = 1; i <= edgeLimit; i++) {
    const parent = cis[i % cis.length];
    const child = cis[(i * 3 + 1) % cis.length];
    if (parent.id === child.id) continue;
    relationships.push({
      id: `REL-${shortCode}-${100 + i}`,
      parentCiId: parent.id,
      parentCiName: parent.name,
      parentCiClass: parent.ciClass,
      childCiId: child.id,
      childCiName: child.name,
      childCiClass: child.ciClass,
      relationshipType: pick(rng, relTypes),
      direction: "Downstream",
      criticalityWeight: "Medium",
      numericWeight: 1,
      source: "discovered",
      status: "active",
      lastSeen: nowIso,
      createdAt: nowIso,
    });
  }

  const discoverySources: DiscoverySource[] = [
    {
      id: `SRC-${shortCode}-1`,
      name: `${tenantName} Cloud Connector`,
      type: "Cloud Provider",
      credentialsRef: `vault://${slug}-cloud-ro`,
      scope: "Production & Staging VPCs",
      schedule: "Every 6 hours",
      lastRun: nowIso,
      result: "Success",
      cisDiscovered: cis.length,
      cisUpdated: Math.min(cis.length, 6),
      status: "Active",
    },
  ];

  const dataQualityTasks: DataQualityTask[] = cis
    .filter((c) => c.owner === "Unassigned" || c.supportGroup === "Unassigned")
    .slice(0, 8)
    .map((c, idx) => ({
      id: `DQ-${shortCode}-${100 + idx}`,
      ciId: c.id,
      ciName: c.name,
      ciClass: c.ciClass,
      issueType: c.owner === "Unassigned" ? "Missing Required Ownership" : "Unassigned Support Group",
      proposedFix:
        c.owner === "Unassigned"
          ? "Assign Platform Infrastructure Team as primary owner"
          : "Assign Core Infrastructure & Cloud Ops as support group",
      confidence: 88,
      approver: "CMDB Administrator",
      severity: "Medium",
      status: "Open",
      createdAt: nowIso,
    }));

  const campaignId = `ATC-2026-${shortCode}`;
  const attestationCampaigns: AttestationCampaign[] = [
    {
      id: campaignId,
      name: `${tenantName} Quarterly Ownership Attestation`,
      scope: {
        tenantId,
        ciClasses: [],
        environments: ["Production"],
        excludeLifecycle: ["Retired", "Disposed"],
      },
      scopeSummary: "Production CIs",
      status: "Active",
      dueDate: new Date(Date.now() + 14 * 86400000).toISOString(),
      graceDays: 7,
      createdBy: "Platform Provisioner",
      createdAt: nowIso,
      launchedAt: nowIso,
      items: cis.slice(0, Math.min(8, cis.length)).map((c, idx) => ({
        id: `ATI-${shortCode}-${idx + 1}`,
        campaignId,
        ciId: c.id,
        ciName: c.name,
        ciClass: c.ciClass,
        environment: c.environment,
        assignedOwner: c.owner || "Unassigned",
        ownerSource: "ci_owner",
        status: "Pending",
        outcome: null,
        history: [],
      })),
    },
  ];

  const auditHistory: CIAuditHistory[] = [
    {
      id: `AUD-${shortCode}-1`,
      ciId: tenantId,
      ciName: tenantName,
      fieldChanged: "workspaceMode",
      beforeValue: "Unprovisioned",
      afterValue: `demo (${cis.length} CIs)`,
      changedBy: "Platform Provisioner",
      timestamp: nowIso,
      changeType: "Create",
    },
  ];

  return {
    tenantId,
    tenantName,
    domain,
    planId,
    isDemo: true,
    generatedAt: nowIso,
    cis,
    relationships,
    discoverySources,
    dataQualityTasks,
    attestationCampaigns,
    auditHistory,
  };
}

export const TenantCmdbStore = {
  getKey(tenantId: string): string {
    return `${TENANT_CMDB_BUNDLE_PREFIX}${tenantId}`;
  },
  getBundle(tenantId: string): TenantCmdbBundle | null {
    if (!tenantId || isBuiltinTenant(tenantId)) return null;
    const raw = safeGetJson<TenantCmdbBundle | null>(this.getKey(tenantId), null);
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.cis)) return null;
    return raw;
  },
  saveBundle(bundle: TenantCmdbBundle): void {
    if (isBuiltinTenant(bundle.tenantId)) return;
    safeSetJson(this.getKey(bundle.tenantId), bundle);
  },
  clearBundle(tenantId: string): void {
    if (!tenantId || isBuiltinTenant(tenantId)) return;
    safeRemoveItem(this.getKey(tenantId));
  },
  hasBundle(tenantId: string): boolean {
    return this.getBundle(tenantId) !== null;
  },
};

export function provisionTenantCmdbWorkspace(tenant: Tenant): TenantCmdbBundle | null {
  if (isBuiltinTenant(tenant.id)) return null;
  const domain = `${tenant.subdomain}.zenops.io`;
  if (tenant.workspaceMode === "demo") {
    const bundle = generateTenantDemoDataset(tenant.id, tenant.name, domain, tenant.plan);
    TenantCmdbStore.saveBundle(bundle);
    return bundle;
  }

  const emptyBundle: TenantCmdbBundle = {
    tenantId: tenant.id,
    tenantName: tenant.name,
    domain,
    planId: tenant.plan,
    isDemo: false,
    generatedAt: new Date().toISOString(),
    cis: [],
    relationships: [],
    discoverySources: [],
    dataQualityTasks: [],
    attestationCampaigns: [],
    auditHistory: [
      {
        id: `AUD-${tenant.id}-INIT`,
        ciId: tenant.id,
        ciName: tenant.name,
        fieldChanged: "workspaceMode",
        beforeValue: "Unprovisioned",
        afterValue: tenant.workspaceMode,
        changedBy: "Platform Provisioner",
        timestamp: new Date().toISOString(),
        changeType: "Create",
      },
    ],
  };
  TenantCmdbStore.saveBundle(emptyBundle);
  return emptyBundle;
}
