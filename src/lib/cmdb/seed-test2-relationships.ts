import type {
  CIItem,
  CIRelationship,
  CriticalityWeight,
  DirectionType,
  RelationshipType,
} from "../../types/cmdb";

export interface Test2RelationshipSpec {
  id: string;
  parentName: string;
  childName: string;
  relationshipType: RelationshipType;
  direction: DirectionType;
  criticalityWeight: CriticalityWeight;
  source: "manual" | "discovered";
  status: "active" | "pending-review" | "stale";
  confidence?: number;
  daysAgo: number;
  notes: string;
}

/**
 * 4 new Tier 0 Business Service CIs for the TEST2 ZenDev topology.
 * Uses Staging environment, Operational status, Priya Sharma owner,
 * and USD base currency matching ZenDev's tenant fallback currency.
 */
export const TEST2_BUSINESS_SERVICE_CIS: CIItem[] = [
  {
    id: "CI-TEST2-BS-01",
    name: "TEST2-BS-ONLINE-CHECKOUT",
    ciClass: "Business Service",
    description: "Online checkout and payment authorization customer journey for TEST2 staging estate.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Staging",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "Priya Sharma",
    supportGroup: "Digital Channels Engineering",
    vendor: "ZenOps Digital Commerce",
    manufacturer: "ZenOps Corp",
    model: "Tier 0 Business Service",
    serialNumber: "TEST2-BS-CHK-01",
    assetTag: "AT-T2-BS01",
    locationId: "loc-in-bom-dc1",
    location: "India > Mumbai > Mumbai DC1",
    costCenter: "CC-TEST2-COMMERCE",
    revenuePerHour: 450000,
    rtoMinutes: 15,
    rpoMinutes: 5,
    currency: "USD",
    revenueCurrency: "USD",
    revenueSource: "Declared by owner",
    revenueValidFrom: "2026-12-01",
    revenueDeclaredBy: "Priya Sharma",
    revenueDeclaredAt: "2026-12-01",
    businessUnit: "Digital Commerce",
    businessCapability: "Online Checkout",
    company: "ZenDev Software Technologies",
    company_id: "CMP_1001_ZENDEV",
    sys_domain: "zendev.zenops.io",
    dataClassification: "Confidential",
    complianceFlags: ["PCI-DSS", "SOC2"],
    identificationKeys: { fqdn: "checkout-test2.zendev.io" },
    discoverySource: "Manual Provisioning",
    firstDiscovered: "2026-11-01T00:00:00Z",
    lastDiscovered: "2026-12-08T10:00:00Z",
    lastVerified: "2026-12-08T10:00:00Z",
    sourceRanking: 5,
    trustScore: 94,
    scoreComponents: { completeness: 95, freshness: 95, accuracy: 94, reconciliation: 92 },
    scoreReasons: ["TEST2 Business Service baseline"],
    qualityFlags: [],
    attributes: { rto: "15 min", rpo: "5 min" },
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-12-08T10:00:00Z",
  },
  {
    id: "CI-TEST2-BS-02",
    name: "TEST2-BS-CUSTOMER-LOGIN",
    ciClass: "Business Service",
    description: "Customer authentication, session federation, and identity login experience.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Staging",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "Priya Sharma",
    supportGroup: "Identity & Access Management",
    vendor: "ZenOps Identity Platform",
    manufacturer: "ZenOps Corp",
    model: "Tier 0 Business Service",
    serialNumber: "TEST2-BS-LGN-02",
    assetTag: "AT-T2-BS02",
    locationId: "loc-in-blr-dc1",
    location: "India > Bengaluru > Bengaluru DC1",
    costCenter: "CC-TEST2-IAM",
    revenuePerHour: 300000,
    rtoMinutes: 15,
    rpoMinutes: 5,
    currency: "USD",
    revenueCurrency: "USD",
    revenueSource: "Declared by owner",
    revenueValidFrom: "2026-12-01",
    revenueDeclaredBy: "Priya Sharma",
    revenueDeclaredAt: "2026-12-01",
    businessUnit: "Identity & Security",
    businessCapability: "Customer Authentication",
    company: "ZenDev Software Technologies",
    company_id: "CMP_1001_ZENDEV",
    sys_domain: "zendev.zenops.io",
    dataClassification: "Restricted",
    complianceFlags: ["SOC2", "ISO27001"],
    identificationKeys: { fqdn: "login-test2.zendev.io" },
    discoverySource: "Manual Provisioning",
    firstDiscovered: "2026-11-01T00:00:00Z",
    lastDiscovered: "2026-12-08T10:00:00Z",
    lastVerified: "2026-12-08T10:00:00Z",
    sourceRanking: 5,
    trustScore: 93,
    scoreComponents: { completeness: 94, freshness: 94, accuracy: 93, reconciliation: 91 },
    scoreReasons: ["TEST2 Business Service baseline"],
    qualityFlags: [],
    attributes: { rto: "15 min", rpo: "5 min" },
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-12-08T10:00:00Z",
  },
  {
    id: "CI-TEST2-BS-03",
    name: "TEST2-BS-BILLING-INVOICING",
    ciClass: "Business Service",
    description: "Automated enterprise billing, ledger posting, and financial invoice generation.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Staging",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "Priya Sharma",
    supportGroup: "Enterprise Billing & FinOps",
    vendor: "ZenOps FinTech Platform",
    manufacturer: "ZenOps Corp",
    model: "Tier 0 Business Service",
    serialNumber: "TEST2-BS-BIL-03",
    assetTag: "AT-T2-BS03",
    locationId: "loc-us-east-dc1",
    location: "United States > Ashburn > Ashburn DC1",
    costCenter: "CC-TEST2-FIN",
    revenuePerHour: 600000,
    rtoMinutes: 30,
    rpoMinutes: 5,
    currency: "USD",
    revenueCurrency: "USD",
    revenueSource: "Declared by owner",
    revenueValidFrom: "2026-12-01",
    revenueDeclaredBy: "Priya Sharma",
    revenueDeclaredAt: "2026-12-01",
    businessUnit: "FinTech & Payments",
    businessCapability: "Billing & Invoicing",
    company: "ZenDev Software Technologies",
    company_id: "CMP_1001_ZENDEV",
    sys_domain: "zendev.zenops.io",
    dataClassification: "PII / PCI",
    complianceFlags: ["PCI-DSS", "SOC2"],
    identificationKeys: { fqdn: "billing-test2.zendev.io" },
    discoverySource: "Manual Provisioning",
    firstDiscovered: "2026-11-01T00:00:00Z",
    lastDiscovered: "2026-12-08T10:00:00Z",
    lastVerified: "2026-12-08T10:00:00Z",
    sourceRanking: 5,
    trustScore: 95,
    scoreComponents: { completeness: 96, freshness: 95, accuracy: 95, reconciliation: 94 },
    scoreReasons: ["TEST2 Business Service baseline"],
    qualityFlags: [],
    attributes: { rto: "30 min", rpo: "5 min" },
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-12-08T10:00:00Z",
  },
  {
    id: "CI-TEST2-BS-04",
    name: "TEST2-BS-MOBILE-EXPERIENCE",
    ciClass: "Business Service",
    description: "Mobile storefront API orchestration and real-time push notification delivery.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Staging",
    businessCriticality: "Tier 2 - Business Critical",
    owner: "Priya Sharma",
    supportGroup: "Digital Channels Engineering",
    vendor: "ZenOps Mobile Platform",
    manufacturer: "ZenOps Corp",
    model: "Tier 0 Business Service",
    serialNumber: "TEST2-BS-MOB-04",
    assetTag: "AT-T2-BS04",
    locationId: "loc-in-chn-dc1",
    location: "India > Chennai > Chennai DC1",
    costCenter: "CC-TEST2-MOBILE",
    revenuePerHour: 200000,
    rtoMinutes: 30,
    rpoMinutes: 10,
    currency: "USD",
    revenueCurrency: "USD",
    revenueSource: "Declared by owner",
    revenueValidFrom: "2026-12-01",
    revenueDeclaredBy: "Priya Sharma",
    revenueDeclaredAt: "2026-12-01",
    businessUnit: "Digital Commerce",
    businessCapability: "Mobile Engagement",
    company: "ZenDev Software Technologies",
    company_id: "CMP_1001_ZENDEV",
    sys_domain: "zendev.zenops.io",
    dataClassification: "Internal",
    complianceFlags: ["SOC2"],
    identificationKeys: { fqdn: "mobile-test2.zendev.io" },
    discoverySource: "Manual Provisioning",
    firstDiscovered: "2026-11-01T00:00:00Z",
    lastDiscovered: "2026-12-08T10:00:00Z",
    lastVerified: "2026-12-08T10:00:00Z",
    sourceRanking: 5,
    trustScore: 91,
    scoreComponents: { completeness: 92, freshness: 92, accuracy: 91, reconciliation: 89 },
    scoreReasons: ["TEST2 Business Service baseline"],
    qualityFlags: [],
    attributes: { rto: "30 min", rpo: "10 min" },
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-12-08T10:00:00Z",
  },
];

let seq = 0;
function spec(
  parentShort: string,
  relationshipType: RelationshipType,
  childShort: string,
  opts: {
    source?: "manual" | "discovered";
    status?: "active" | "pending-review" | "stale";
    confidence?: number;
    daysAgo?: number;
    criticalityWeight?: CriticalityWeight;
    notes?: string;
  } = {}
): Test2RelationshipSpec {
  seq += 1;
  const id = `rel-test2-${String(seq).padStart(3, "0")}`;
  const direction: DirectionType =
    relationshipType === "Connects to" ? "Bidirectional" : "Downstream";
  return {
    id,
    parentName: `TEST2-${parentShort}`,
    childName: `TEST2-${childShort}`,
    relationshipType,
    direction,
    criticalityWeight: opts.criticalityWeight || "High",
    source: opts.source || "manual",
    status: opts.status || "active",
    confidence: opts.confidence,
    daysAgo: opts.daysAgo ?? 2,
    notes:
      opts.notes ||
      `TEST2 topology edge: TEST2-${parentShort} ${relationshipType} TEST2-${childShort}`,
  };
}

/**
 * Deterministic specification list of all TEST2 seed edges (57 active, 8 pending-review, 3 stale).
 * Resolved dynamically by CI name at load/hydration time so imported dynamic CI IDs always match.
 */
export const TEST2_SEED_RELATIONSHIPS: Test2RelationshipSpec[] = [
  // --- ACTIVE: Business Services -> Applications (Depends on) ---
  spec("BS-ONLINE-CHECKOUT", "Depends on", "APP-CHECKOUT-01", { criticalityWeight: "Critical" }),
  spec("BS-ONLINE-CHECKOUT", "Depends on", "APP-GATEWAY-01", { criticalityWeight: "Critical" }),
  spec("BS-CUSTOMER-LOGIN", "Depends on", "APP-LOGIN-01", { criticalityWeight: "Critical" }),
  spec("BS-CUSTOMER-LOGIN", "Depends on", "APP-GATEWAY-01", { criticalityWeight: "Critical" }),
  spec("BS-BILLING-INVOICING", "Depends on", "APP-LEDGER-01", { criticalityWeight: "Critical" }),
  spec("BS-BILLING-INVOICING", "Depends on", "APP-REPORTING-01", { criticalityWeight: "High" }),
  spec("BS-MOBILE-EXPERIENCE", "Depends on", "APP-MOBILE-API-01", { criticalityWeight: "Critical" }),
  spec("BS-MOBILE-EXPERIENCE", "Depends on", "APP-NOTIFY-01", { criticalityWeight: "High" }),

  // --- ACTIVE: Applications -> Databases / other apps (Depends on) ---
  spec("APP-CHECKOUT-01", "Depends on", "DB-BILLING-01", { criticalityWeight: "Critical" }),
  spec("APP-CHECKOUT-01", "Depends on", "DB-SESSIONS-01", { criticalityWeight: "High" }),
  spec("APP-LOGIN-01", "Depends on", "DB-SESSIONS-01", { criticalityWeight: "Critical" }),
  spec("APP-LEDGER-01", "Depends on", "DB-BILLING-01", { criticalityWeight: "Critical" }),
  spec("APP-LEDGER-01", "Depends on", "DB-AUDIT-01", { criticalityWeight: "High" }),
  spec("APP-REPORTING-01", "Depends on", "DB-REPORTS-01", { criticalityWeight: "Medium" }),
  spec("APP-SEARCH-01", "Depends on", "DB-CATALOG-01", { criticalityWeight: "Medium" }),
  spec("APP-MOBILE-API-01", "Depends on", "DB-CRM-01", { criticalityWeight: "High" }),
  spec("APP-MOBILE-API-01", "Depends on", "APP-GATEWAY-01", { criticalityWeight: "High" }),
  spec("APP-ONBOARDING-01", "Depends on", "DB-HR-01", { criticalityWeight: "Medium" }),
  spec("APP-SCHEDULER-01", "Depends on", "DB-INVENTORY-01", { criticalityWeight: "Medium" }),
  spec("APP-GATEWAY-01", "Depends on", "CLOUD-LOADBALANCER-01", { criticalityWeight: "Critical" }),

  // --- ACTIVE: Applications -> Hosts (Runs on) ---
  spec("APP-CHECKOUT-01", "Runs on", "SRV-MUM-01", { criticalityWeight: "High" }),
  spec("APP-CHECKOUT-01", "Runs on", "SRV-MDR-01", { criticalityWeight: "High", notes: "Active redundant host for checkout failover" }),
  spec("APP-LEDGER-01", "Runs on", "SRV-USE-01", { criticalityWeight: "Critical" }),
  spec("APP-LOGIN-01", "Runs on", "SRV-BLR-01", { criticalityWeight: "Critical" }),
  spec("APP-GATEWAY-01", "Runs on", "CLOUD-EKS-CLUSTER-01", { criticalityWeight: "Critical" }),
  spec("APP-NOTIFY-01", "Runs on", "SRV-CHN-01", { criticalityWeight: "Medium" }),
  spec("APP-REPORTING-01", "Runs on", "SRV-DEL-01", { criticalityWeight: "Medium" }),
  spec("APP-SEARCH-01", "Runs on", "SRV-MUM-01", { criticalityWeight: "Medium" }),
  spec("APP-SCHEDULER-01", "Runs on", "SRV-MDR-01", { criticalityWeight: "Medium" }),
  spec("APP-MOBILE-API-01", "Runs on", "CLOUD-VM-SCALESET-01", { criticalityWeight: "High" }),
  spec("APP-ONBOARDING-01", "Runs on", "SRV-HYD-01", { criticalityWeight: "Medium" }),

  // --- ACTIVE: Databases -> Infrastructure (Hosted on) ---
  spec("DB-INVENTORY-01", "Hosted on", "CLOUD-VPC-01", { criticalityWeight: "Medium" }),
  spec("DB-BILLING-01", "Hosted on", "CLOUD-VPC-01", { criticalityWeight: "Critical" }),
  spec("DB-AUDIT-01", "Hosted on", "CLOUD-VPC-01", { criticalityWeight: "High" }),
  spec("DB-HR-01", "Hosted on", "CLOUD-VPC-01", { criticalityWeight: "Medium" }),
  spec("DB-CRM-01", "Hosted on", "CLOUD-SUBNET-01", { criticalityWeight: "High" }),
  spec("DB-CATALOG-01", "Hosted on", "CLOUD-SUBNET-01", { criticalityWeight: "Medium" }),
  spec("DB-ANALYTICS-01", "Hosted on", "SRV-SIN-01", { criticalityWeight: "Medium" }),
  spec("DB-SESSIONS-01", "Hosted on", "CLOUD-CACHE-CLUSTER-01", { criticalityWeight: "High" }),

  // --- ACTIVE: Servers -> Network (Depends on) ---
  spec("SRV-CHN-01", "Depends on", "NET-SW-CHN-01", { criticalityWeight: "High" }),
  spec("SRV-BLR-01", "Depends on", "NET-SW-BLR-01", { criticalityWeight: "High" }),
  spec("SRV-HYD-01", "Depends on", "NET-RTR-HYD-01", { criticalityWeight: "Medium" }),
  spec("SRV-MUM-01", "Depends on", "NET-RTR-MUM-01", { criticalityWeight: "Critical" }),
  spec("SRV-PUN-01", "Depends on", "NET-SW-PUN-01", { criticalityWeight: "Medium" }),
  spec("SRV-KOL-01", "Depends on", "NET-RTR-KOL-01", { criticalityWeight: "Low" }),
  spec("SRV-SIN-01", "Depends on", "NET-SW-SIN-01", { criticalityWeight: "Medium" }),
  spec("SRV-MDR-01", "Depends on", "NET-LB-MDR-01", { criticalityWeight: "High" }),

  // --- ACTIVE: Cloud internals ---
  spec("CLOUD-EKS-CLUSTER-01", "Depends on", "CLOUD-VPC-01", { criticalityWeight: "Critical" }),
  spec("CLOUD-VPC-01", "Contains", "CLOUD-SUBNET-01", { criticalityWeight: "Critical" }),
  spec("CLOUD-LOADBALANCER-01", "Depends on", "CLOUD-SUBNET-01", { criticalityWeight: "Critical" }),
  spec("CLOUD-LAMBDA-01", "Depends on", "CLOUD-S3-BUCKET-01", { criticalityWeight: "Medium" }),
  spec("CLOUD-NAT-GATEWAY-01", "Depends on", "CLOUD-SECURITY-GROUP-01", { criticalityWeight: "Medium" }),
  spec("CLOUD-CACHE-CLUSTER-01", "Hosted on", "CLOUD-VM-SCALESET-01", { criticalityWeight: "High" }),

  // --- ACTIVE: Network backbone / security ---
  spec("NET-RTR-MUM-01", "Connects to", "NET-LB-MDR-01", { criticalityWeight: "High" }),
  spec("NET-SW-CHN-01", "Connects to", "NET-RTR-HYD-01", { criticalityWeight: "Medium" }),
  spec("NET-RTR-MUM-01", "Connects to", "NET-SW-SIN-01", { criticalityWeight: "Medium" }),
  spec("NET-FW-DEL-01", "Provides to", "SRV-DEL-01", { criticalityWeight: "High" }),

  // --- DISCOVERED (pending-review, lastSeen within last 5 days) ---
  spec("APP-SEARCH-01", "Runs on", "CLOUD-EKS-CLUSTER-01", {
    source: "discovered",
    status: "pending-review",
    confidence: 0.82,
    daysAgo: 1,
    criticalityWeight: "Medium",
  }),
  spec("APP-REPORTING-01", "Depends on", "DB-AUDIT-01", {
    source: "discovered",
    status: "pending-review",
    confidence: 0.74,
    daysAgo: 2,
    criticalityWeight: "Medium",
  }),
  spec("APP-NOTIFY-01", "Depends on", "CLOUD-LAMBDA-01", {
    source: "discovered",
    status: "pending-review",
    confidence: 0.91,
    daysAgo: 1,
    criticalityWeight: "Medium",
  }),
  spec("APP-ONBOARDING-01", "Depends on", "DB-CRM-01", {
    source: "discovered",
    status: "pending-review",
    confidence: 0.68,
    daysAgo: 3,
    criticalityWeight: "Low",
  }),
  spec("DB-REPORTS-01", "Hosted on", "CLOUD-S3-BUCKET-01", {
    source: "discovered",
    status: "pending-review",
    confidence: 0.88,
    daysAgo: 2,
    criticalityWeight: "Medium",
  }),
  spec("APP-SCHEDULER-01", "Depends on", "DB-LOGS-01", {
    source: "discovered",
    status: "pending-review",
    confidence: 0.59,
    daysAgo: 4,
    criticalityWeight: "Low",
  }),
  spec("APP-LEDGER-01", "Runs on", "SRV-PUN-01", {
    source: "discovered",
    status: "pending-review",
    confidence: 0.55,
    daysAgo: 3,
    criticalityWeight: "High",
    notes: "Discovered failover host candidate (adds redundancy for APP-LEDGER-01 if approved)",
  }),
  spec("APP-LOGIN-01", "Runs on", "SRV-SIN-01", {
    source: "discovered",
    status: "pending-review",
    confidence: 0.77,
    daysAgo: 2,
    criticalityWeight: "High",
    notes: "Discovered cross-region auth host candidate (adds redundancy if approved)",
  }),

  // --- STALE (45 to 75 days ago) ---
  spec("DB-LOGS-01", "Hosted on", "SRV-SIN-01", {
    source: "discovered",
    status: "stale",
    confidence: 0.62,
    daysAgo: 52,
    criticalityWeight: "Low",
  }),
  spec("SRV-MDR-01", "Depends on", "NET-RTR-HYD-01", {
    source: "discovered",
    status: "stale",
    confidence: 0.58,
    daysAgo: 64,
    criticalityWeight: "Low",
  }),
  spec("APP-LOGIN-01", "Runs on", "SRV-KOL-01", {
    source: "discovered",
    status: "stale",
    confidence: 0.51,
    daysAgo: 73,
    criticalityWeight: "Low",
  }),
];

/**
 * Looks up a CI by exact case-insensitive name in the provided CI list and resolves its dynamic id.
 */
export function ciIdByName(cis: CIItem[], name: string): string | undefined {
  const target = (name || "").trim().toLowerCase();
  if (!target) return undefined;
  return cis.find((c) => c.name.trim().toLowerCase() === target)?.id;
}

/**
 * Resolves TEST2_SEED_RELATIONSHIPS to concrete CIRelationship objects against real tenant CIs.
 * Edges whose parent or child CI name is missing in the tenant are skipped silently.
 */
export function buildTest2SeedRelationships(
  cis: CIItem[],
  now: Date = new Date()
): CIRelationship[] {
  const byName = new Map<string, CIItem>();
  for (const ci of cis || []) {
    const key = ci.name.trim().toLowerCase();
    if (!byName.has(key)) byName.set(key, ci);
  }

  const resolved: CIRelationship[] = [];
  for (const entry of TEST2_SEED_RELATIONSHIPS) {
    const parent = byName.get(entry.parentName.toLowerCase());
    const child = byName.get(entry.childName.toLowerCase());
    if (!parent || !child) continue;

    const seenIso = new Date(
      now.getTime() - entry.daysAgo * 24 * 60 * 60 * 1000
    ).toISOString();

    resolved.push({
      id: entry.id,
      parentCiId: parent.id,
      parentCiName: parent.name,
      parentCiClass: parent.ciClass,
      childCiId: child.id,
      childCiName: child.name,
      childCiClass: child.ciClass,
      relationshipType: entry.relationshipType,
      direction: entry.direction,
      criticalityWeight: entry.criticalityWeight,
      notes: entry.notes,
      createdAt: seenIso,
      source: entry.source,
      confidence: entry.confidence,
      lastSeen: seenIso,
      status: entry.status,
    });
  }
  return resolved;
}

/**
 * Idempotently merges TEST2 seed edges into an existing relationship array without
 * overwriting or deleting user edges. Deduplicates by edge ID and endpoint+type tuple.
 */
export function mergeTest2Relationships(
  existing: CIRelationship[],
  cis: CIItem[],
  now: Date = new Date()
): CIRelationship[] {
  const additions = buildTest2SeedRelationships(cis, now);
  if (additions.length === 0) return existing;

  const existingIds = new Set(existing.map((r) => r.id));
  const existingTuples = new Set(
    existing.map((r) => `${r.parentCiId}|${r.relationshipType}|${r.childCiId}`)
  );

  const toAppend: CIRelationship[] = [];
  for (const edge of additions) {
    const tuple = `${edge.parentCiId}|${edge.relationshipType}|${edge.childCiId}`;
    if (existingIds.has(edge.id) || existingTuples.has(tuple)) continue;
    existingIds.add(edge.id);
    existingTuples.add(tuple);
    toAppend.push(edge);
  }

  return toAppend.length > 0 ? [...existing, ...toAppend] : existing;
}
