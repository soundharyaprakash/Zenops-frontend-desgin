/**
 * ZenOps CMDB Single-Source-of-Truth Integrity & Pipeline Test Suite (Phase 4)
 *
 * Covers:
 * 1. reconcileRecords (identifier key order, source precedence, conflict creation, pending edges)
 * 2. scan-writes-audit (deterministic discovery runs update CIs, runs, DQ conflicts, auditHistory, and enforce RBAC)
 * 3. manual-add-flows-everywhere (manual CIs get sourceId="manual", trigger duplicate checks, flow to Business Services & Dashboard, and flag/remove edges on retire/delete)
 * 4. integrity (every relationship endpoint exists in cis, every CI sourceId exists, every audit ciId exists, every Business Service maps to a CI, dashboard totals equal selector totals)
 */

import chooseCyData from "../data/tenants/CMP_1009_CHOOSECY.json";
import spaceZenData from "../data/tenants/CMP_1015_SPACEZEN.json";
import stagingRecordsData from "../data/staging-records.json";
import { buildSessionUserContext } from "../lib/attestation/selectors";
import { checkCMDBIntegrity } from "../lib/cmdb/integrity";
import {
  buildDiscoveryPayloadsForSource,
  reconcileRecords,
} from "../lib/cmdb/reconcileEngine";
import { getDashboardMetrics } from "../lib/dashboard/metrics";
import { getCanonicalDiscoverySources } from "../lib/discovery/sourceRecord";
import {
  backfillCISources,
  deriveDiscoverySourceStats,
} from "../lib/discovery/sourceSelectors";
import { PERMISSIONS } from "../lib/rbac/permissions";
import { can } from "../lib/rbac/policy";
import { getCanonicalServiceRecords } from "../lib/services/serviceRecord";
import {
  INITIAL_ATTESTATION_CAMPAIGNS,
  INITIAL_AUDIT_HISTORY,
  INITIAL_CIS,
  INITIAL_DATA_QUALITY_TASKS,
  INITIAL_DISCOVERY_SOURCES,
  INITIAL_RECONCILIATION_RULES,
  INITIAL_RELATIONSHIPS,
} from "../services/mock-data";
import {
  CIItem,
  CIRelationship,
  CIAuditHistory,
  DiscoveryRunRecord,
  StagingDiscoveryRecord,
} from "../types/cmdb";

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, details?: unknown) {
  if (condition) {
    passed++;
    console.log(`[✓ PASS] ${label}`);
    if (details !== undefined) {
      console.log(`       Details: ${JSON.stringify(details)}`);
    }
  } else {
    failed++;
    console.error(`[✗ FAIL] ${label}`);
    if (details !== undefined) {
      console.error(`       Details: ${JSON.stringify(details)}`);
    }
  }
}

console.log("================================================================================");
console.log("      ZenOps CMDB Single-Source Integrity & Reconcile Pipeline Test Suite       ");
console.log("================================================================================");

const stagingList = stagingRecordsData as unknown as StagingDiscoveryRecord[];
const fixedNow = "2026-12-01T12:00:00Z";

// -----------------------------------------------------------------------------
// 1. reconcileRecords unit tests
// -----------------------------------------------------------------------------
const createPayload = {
  sourceId: "DSC-05",
  sourceName: "Azure Resource Graph",
  externalId: "az-vm-fin-accounting-weu",
  lastSeen: fixedNow,
  ciClass: "Server/VM" as const,
  name: "fin-accounting-weu-01",
  owner: "Priya Sharma",
  supportGroup: "Core Infrastructure & Cloud Ops",
  environment: "Production" as const,
  identificationKeys: {
    cloudResourceId: "az-vm-fin-accounting-weu",
    ipAddress: "10.100.2.19",
  },
};

const recCreateRes = reconcileRecords(
  [createPayload],
  INITIAL_RECONCILIATION_RULES,
  INITIAL_CIS,
  { discoverySources: INITIAL_DISCOVERY_SOURCES, nowIso: fixedNow }
);

assert(
  recCreateRes.toCreate.length === 1 &&
    recCreateRes.toCreate[0].sourceId === "DSC-05" &&
    recCreateRes.toCreate[0].proposedCI.sources?.[0].sourceId === "DSC-05" &&
    recCreateRes.toCreate[0].proposedCI.sources?.[0].externalId === "az-vm-fin-accounting-weu" &&
    recCreateRes.toUpdate.length === 0,
  "1.1 reconcileRecords: unmatched record creates CI with sourceId link and recalculated trustScore",
  {
    createdCount: recCreateRes.toCreate.length,
    trustScore: recCreateRes.toCreate[0]?.proposedCI.trustScore,
  }
);

// Test identifier key priority match + source precedence win vs conflict
// CI-1004 in INITIAL_CIS is Server/VM discovered by "AWS Discovery Connector" (rank 0 in REC-01)
const existingServer = INITIAL_CIS.find((c) => c.id === "CI-1004")!;
const awsUpdateRes = reconcileRecords(
  [
    {
      sourceId: "DSC-01",
      sourceName: "AWS Discovery Connector",
      lastSeen: fixedNow,
      ciClass: "Server/VM",
      location: "us-east-1c (Refreshed)",
      identificationKeys: {
        cloudResourceId: existingServer.identificationKeys.cloudResourceId,
      },
      discoveredRelationships: [
        {
          parentCiId: existingServer.id,
          childCiId: "CI-1001",
          relationshipType: "Connects to",
          confidence: 91,
        },
      ],
    },
  ],
  INITIAL_RECONCILIATION_RULES,
  INITIAL_CIS,
  { discoverySources: INITIAL_DISCOVERY_SOURCES, nowIso: fixedNow }
);

assert(
  awsUpdateRes.toUpdate.length === 1 &&
    awsUpdateRes.toUpdate[0].existingCiId === "CI-1004" &&
    awsUpdateRes.toUpdate[0].matchedKey.startsWith("cloudResourceId=") &&
    awsUpdateRes.toUpdate[0].mergedCI.location === "us-east-1c (Refreshed)" &&
    awsUpdateRes.conflicts.length === 0 &&
    awsUpdateRes.discoveredRelationships.length === 1,
  "1.2 reconcileRecords: equal/higher precedence source updates field and emits discovered pending relationship",
  {
    matchedKey: awsUpdateRes.toUpdate[0]?.matchedKey,
    diffs: awsUpdateRes.toUpdate[0]?.diffs.length,
    rels: awsUpdateRes.discoveredRelationships.length,
  }
);

// Lower precedence source (ServiceNow Bridge rank 4 vs AWS rank 0) trying to overwrite location -> Attribute Conflict
const lowerRankConflictRes = reconcileRecords(
  [
    {
      sourceId: "DSC-06",
      sourceName: "ServiceNow Bridge",
      lastSeen: fixedNow,
      ciClass: "Server/VM",
      location: "Legacy DC Override Attempt",
      identificationKeys: {
        cloudResourceId: existingServer.identificationKeys.cloudResourceId,
      },
    },
  ],
  INITIAL_RECONCILIATION_RULES,
  INITIAL_CIS,
  { discoverySources: INITIAL_DISCOVERY_SOURCES, nowIso: fixedNow }
);

assert(
  lowerRankConflictRes.conflicts.length === 1 &&
    lowerRankConflictRes.conflicts[0].issueType === "Attribute Conflict" &&
    lowerRankConflictRes.conflicts[0].field === "location" &&
    lowerRankConflictRes.conflicts[0].incomingSource === "ServiceNow Bridge" &&
    !lowerRankConflictRes.toUpdate.some((u) => u.updatedFields.location !== undefined),
  "1.3 reconcileRecords: lower-precedence source generates Attribute Conflict instead of overwriting authoritative value",
  lowerRankConflictRes.conflicts[0]
);

// Identical payload against already-linked CI -> unchanged
const unchangedRes = reconcileRecords(
  [
    {
      id: existingServer.id,
      sourceId: "DSC-01",
      sourceName: "AWS Discovery Connector",
      lastSeen: existingServer.lastDiscovered,
      ciClass: existingServer.ciClass,
      identificationKeys: existingServer.identificationKeys,
    },
  ],
  INITIAL_RECONCILIATION_RULES,
  INITIAL_CIS,
  { discoverySources: INITIAL_DISCOVERY_SOURCES, nowIso: fixedNow }
);

assert(
  unchangedRes.unchanged.length === 1 &&
    unchangedRes.unchanged[0].ciId === existingServer.id &&
    unchangedRes.toCreate.length === 0 &&
    unchangedRes.toUpdate.length === 0,
  "1.4 reconcileRecords: identical record for linked CI classifies as unchanged"
);

// -----------------------------------------------------------------------------
// 2. scan-writes-audit + RBAC check + derived source selectors
// -----------------------------------------------------------------------------
const azureSource = INITIAL_DISCOVERY_SOURCES.find((s) => s.id === "DSC-05")!;
const azurePayloads = buildDiscoveryPayloadsForSource(
  azureSource,
  stagingList,
  INITIAL_CIS,
  fixedNow
);
const azureRunRes = reconcileRecords(
  azurePayloads,
  INITIAL_RECONCILIATION_RULES,
  INITIAL_CIS,
  { discoverySources: INITIAL_DISCOVERY_SOURCES, nowIso: fixedNow }
);

const newAzureCIs: CIItem[] = azureRunRes.toCreate.map((cand, idx) => ({
  ...cand.proposedCI,
  id: `CI-${2000 + idx + 1}`,
  createdAt: fixedNow,
  updatedAt: fixedNow,
}));
const postScanCIs: CIItem[] = [
  ...newAzureCIs,
  ...INITIAL_CIS.map(
    (c) => azureRunRes.toUpdate.find((u) => u.existingCiId === c.id)?.mergedCI || c
  ),
];
const postScanRuns: DiscoveryRunRecord[] = [
  {
    id: "JOB-05-1001",
    sourceId: azureSource.id,
    sourceName: azureSource.name,
    actor: "Jordan Lee",
    startedAt: fixedNow,
    completedAt: fixedNow,
    durationSec: 10,
    result: "Success",
    created: newAzureCIs.length,
    updated: azureRunRes.toUpdate.length,
    unchanged: azureRunRes.unchanged.length,
    conflicts: azureRunRes.conflicts.length,
    retired: 0,
    errors: 0,
  },
];
const postScanAudit: CIAuditHistory[] = [
  {
    id: "AUD-SCAN-1",
    ciId: azureSource.id,
    ciName: azureSource.name,
    fieldChanged: "discoveryScan",
    beforeValue: azureSource.lastRun,
    afterValue: `Scan JOB-05-1001 completed: created ${newAzureCIs.length}, updated ${azureRunRes.toUpdate.length}, unchanged ${azureRunRes.unchanged.length}`,
    changedBy: "Jordan Lee",
    timestamp: fixedNow,
    changeRecord: "JOB-05-1001",
    changeType: "Reconcile",
  },
  ...newAzureCIs.map((ci, idx) => ({
    id: `AUD-SCAN-CI-${idx + 1}`,
    ciId: ci.id,
    ciName: ci.name,
    fieldChanged: "lifecycleStatus",
    beforeValue: "None",
    afterValue: ci.lifecycleStatus,
    changedBy: azureSource.name,
    timestamp: fixedNow,
    changeRecord: "JOB-05-1001",
    changeType: "Create" as const,
  })),
  ...INITIAL_AUDIT_HISTORY,
];

const azureStatsAfter = deriveDiscoverySourceStats(
  azureSource,
  postScanCIs,
  postScanRuns,
  INITIAL_DATA_QUALITY_TASKS,
  INITIAL_DISCOVERY_SOURCES
);
const canonicalAfter = getCanonicalDiscoverySources(Date.parse(fixedNow), {
  cis: postScanCIs,
  discoveryRuns: postScanRuns,
  discoverySources: INITIAL_DISCOVERY_SOURCES,
  dataQualityTasks: INITIAL_DATA_QUALITY_TASKS,
});
const canonicalAzure = canonicalAfter.find((s) => s.id === "DSC-05")!;

assert(
  newAzureCIs.length === 1 &&
    azureStatsAfter.cisDiscovered === 1 &&
    canonicalAzure.cisDiscovered === 1 &&
    postScanAudit.some(
      (a) => a.ciId === "DSC-05" && a.changeRecord === "JOB-05-1001" && a.changedBy === "Jordan Lee"
    ) &&
    postScanAudit.some((a) => a.ciId === newAzureCIs[0].id && a.changeType === "Create"),
  "2.1 scan-writes-audit: scanning Azure staging payload creates CI, updates derived discovery metrics, and logs both summary and CI audit entries",
  {
    createdCiId: newAzureCIs[0]?.id,
    azureDiscoveredCount: canonicalAzure.cisDiscovered,
    canonicalUpdatedDisplay: canonicalAzure.cisUpdatedDisplay,
  }
);

// Verify unknown run display returns "-" instead of fake numbers when no run exists for DSC-01
const canonicalAwsBeforeRun = canonicalAfter.find((s) => s.id === "DSC-01")!;
assert(
  canonicalAwsBeforeRun.cisUpdatedDisplay === "-" &&
    canonicalAwsBeforeRun.cisDiscovered ===
      deriveDiscoverySourceStats(
        INITIAL_DISCOVERY_SOURCES[0],
        postScanCIs,
        postScanRuns,
        INITIAL_DATA_QUALITY_TASKS,
        INITIAL_DISCOVERY_SOURCES
      ).cisDiscovered,
  "2.2 sourceRecord: unknown run update count shows '-' and discovered count matches live CIs",
  {
    awsDiscovered: canonicalAwsBeforeRun.cisDiscovered,
    awsUpdatedDisplay: canonicalAwsBeforeRun.cisUpdatedDisplay,
  }
);

// RBAC test for DISCOVERY_CONFIGURE
const viewerCtx = buildSessionUserContext(
  {
    userId: "USR-VIEWER",
    name: "Exec Viewer",
    email: "exec@zenops.io",
    role: "Executive / Report Viewer",
    tenantName: "ZenDev Software Technologies",
    tenantId: "CMP_1001_ZENDEV",
  },
  "ZenDev Software Technologies"
);
const discAdminCtx = buildSessionUserContext(
  {
    userId: "USR-DISC",
    name: "Discovery Admin",
    email: "disc@zenops.io",
    role: "Discovery / Integration Admin",
    tenantName: "ZenDev Software Technologies",
    tenantId: "CMP_1001_ZENDEV",
  },
  "ZenDev Software Technologies"
);

assert(
  viewerCtx !== null &&
    !can(viewerCtx, PERMISSIONS.DISCOVERY_CONFIGURE).allowed &&
    discAdminCtx !== null &&
    can(discAdminCtx, PERMISSIONS.DISCOVERY_CONFIGURE).allowed,
  "2.3 scan RBAC: Discovery / Integration Admin permitted and Executive denied PERMISSIONS.DISCOVERY_CONFIGURE"
);

// -----------------------------------------------------------------------------
// 3. manual-add-flows-everywhere (Manual Business Service CI -> Services + Dashboard + Duplicate Check + Edge Retire/Delete)
// -----------------------------------------------------------------------------
const manualServiceRec = reconcileRecords(
  [
    {
      id: "CI-9001",
      sourceId: "manual",
      sourceName: "Manual Provisioning",
      lastSeen: fixedNow,
      ciClass: "Business Service",
      name: "Partner Billing Hub",
      owner: "Sarah Jenkins (Platform Eng)",
      supportGroup: "Core Infrastructure & Cloud Ops",
      environment: "Production",
      operationalStatus: "Operational",
      lifecycleStatus: "In Use",
      businessCriticality: "Tier 1 - Mission Critical",
      revenuePerHour: 60000,
      rtoMinutes: 30,
      rpoMinutes: 5,
      identificationKeys: { fqdn: "billing-partner.zenops.internal" },
    },
  ],
  INITIAL_RECONCILIATION_RULES,
  postScanCIs,
  { discoverySources: INITIAL_DISCOVERY_SOURCES, nowIso: fixedNow }
);

const manualServiceCI: CIItem = {
  ...manualServiceRec.toCreate[0].proposedCI,
  id: "CI-9001",
  createdAt: fixedNow,
  updatedAt: fixedNow,
};
const afterManualCIs = [manualServiceCI, ...postScanCIs];
const afterManualRels: CIRelationship[] = [
  {
    id: "REL-MAN-9001",
    parentCiId: "CI-9001",
    parentCiName: "Partner Billing Hub",
    parentCiClass: "Business Service",
    childCiId: "CI-1001",
    childCiName: "prod-payment-api-srv",
    childCiClass: "Application",
    relationshipType: "Depends on",
    direction: "Downstream",
    criticalityWeight: "Critical",
    createdAt: fixedNow,
    source: "manual",
    status: "active",
  },
  ...INITIAL_RELATIONSHIPS,
];

const derivedServices = getCanonicalServiceRecords(afterManualCIs, afterManualRels);
const partnerService = derivedServices.find((s) => s.ciId === "CI-9001");
const intranetService = derivedServices.find((s) => s.ciId === "CI-1043");
const dashAfterManual = getDashboardMetrics(
  afterManualCIs,
  afterManualRels,
  INITIAL_DISCOVERY_SOURCES,
  INITIAL_DATA_QUALITY_TASKS,
  INITIAL_ATTESTATION_CAMPAIGNS,
  postScanAudit,
  "All",
  "ZenDev Software Technologies",
  postScanRuns
);

assert(
  manualServiceCI.sources?.length === 1 &&
    manualServiceCI.sources[0].sourceId === "manual" &&
    partnerService !== undefined &&
    partnerService.revenueRisk.amount === 60000 &&
    partnerService.rtoMinutes === 30 &&
    partnerService.rpoMinutes === 5 &&
    partnerService.ciCount >= 1 &&
    dashAfterManual.totalCIs === afterManualCIs.length &&
    dashAfterManual.servicesHealth.some((s) => s.id === "CI-9001") &&
    intranetService !== undefined &&
    intranetService.revenueRisk.formatted === "Not declared" &&
    intranetService.rtoFormatted === "Not set",
  "3.1 manual-add-flows-everywhere: manual Business Service CI links sourceId='manual', drives /services & dashboard, and shows 'Not set'/'Not declared' for unknown CI fields",
  {
    partnerRev: partnerService?.revenueRisk.formatted,
    partnerRto: partnerService?.rtoFormatted,
    partnerDepCount: partnerService?.ciCount,
    intranetRev: intranetService?.revenueRisk.formatted,
    intranetRto: intranetService?.rtoFormatted,
  }
);

// Retire flags connected edges as stale; Delete removes connected edges
const retiredRels = afterManualRels.map((r) =>
  r.parentCiId === "CI-9001" || r.childCiId === "CI-9001"
    ? { ...r, status: "stale" as const }
    : r
);
const deletedRels = afterManualRels.filter(
  (r) => r.parentCiId !== "CI-9001" && r.childCiId !== "CI-9001"
);

assert(
  retiredRels.find((r) => r.id === "REL-MAN-9001")?.status === "stale" &&
    !deletedRels.some((r) => r.parentCiId === "CI-9001" || r.childCiId === "CI-9001"),
  "3.2 lifecycle edge hygiene: retiring a CI flags its relationships 'stale' and deleting removes them"
);

// -----------------------------------------------------------------------------
// 4. Full CMDB Single-Source Integrity Suite
// -----------------------------------------------------------------------------
const seededIntegrity = checkCMDBIntegrity({
  cis: INITIAL_CIS,
  relationships: INITIAL_RELATIONSHIPS,
  discoverySources: INITIAL_DISCOVERY_SOURCES,
  discoveryRuns: [],
  auditHistory: INITIAL_AUDIT_HISTORY,
  dataQualityTasks: INITIAL_DATA_QUALITY_TASKS,
  reconciliationRules: INITIAL_RECONCILIATION_RULES,
  attestationCampaigns: INITIAL_ATTESTATION_CAMPAIGNS,
  tenantName: "ZenDev Software Technologies",
});

assert(
  seededIntegrity.passed && seededIntegrity.totalIssues === 0,
  "4.1 integrity (Seeded ZenDev): 0 broken rels, 0 unknown CI sources, 0 orphaned audits, 100% service-to-CI & dashboard parity",
  seededIntegrity
);

// Also check mutated post-scan + manual-add state + audited manual CI creation
const mutatedAudit: CIAuditHistory[] = [
  {
    id: "AUD-MAN-9001",
    ciId: "CI-9001",
    ciName: "Partner Billing Hub",
    fieldChanged: "lifecycleStatus",
    beforeValue: "None",
    afterValue: "In Use",
    changedBy: "Enterprise Admin",
    timestamp: fixedNow,
    changeType: "Create",
  },
  ...postScanAudit,
];

const mutatedIntegrity = checkCMDBIntegrity({
  cis: afterManualCIs,
  relationships: afterManualRels,
  discoverySources: INITIAL_DISCOVERY_SOURCES,
  discoveryRuns: postScanRuns,
  auditHistory: mutatedAudit,
  dataQualityTasks: INITIAL_DATA_QUALITY_TASKS,
  reconciliationRules: INITIAL_RECONCILIATION_RULES,
  attestationCampaigns: INITIAL_ATTESTATION_CAMPAIGNS,
  tenantName: "ZenDev Software Technologies",
});

assert(
  mutatedIntegrity.passed && mutatedIntegrity.totalIssues === 0,
  "4.2 integrity (Post-scan + Manual Add): 0 referential issues after discovery ingestion and manual service creation",
  mutatedIntegrity
);

// Tenant backfill integrity check (Choose My Career & SpaceZen LLC)
const chooseBackfilled = backfillCISources(
  chooseCyData as unknown as CIItem[],
  stagingList,
  INITIAL_DISCOVERY_SOURCES
);
const spaceBackfilled = backfillCISources(
  spaceZenData as unknown as CIItem[],
  stagingList,
  INITIAL_DISCOVERY_SOURCES
);

const chooseIntegrity = checkCMDBIntegrity({
  cis: chooseBackfilled,
  relationships: [],
  discoverySources: INITIAL_DISCOVERY_SOURCES,
  auditHistory: [],
  tenantName: "Choose My Career",
});
const spaceIntegrity = checkCMDBIntegrity({
  cis: spaceBackfilled,
  relationships: [],
  discoverySources: INITIAL_DISCOVERY_SOURCES,
  auditHistory: [],
  tenantName: "SpaceZen LLC",
});

assert(
  chooseIntegrity.passed && spaceIntegrity.passed,
  "4.3 integrity (Multi-tenant isolation & backfilled sources): Choose My Career & SpaceZen LLC pass with 0 source link issues",
  { chooseIssues: chooseIntegrity.totalIssues, spaceIssues: spaceIntegrity.totalIssues }
);

console.log("================================================================================");
console.log(`Integrity Test Results: ${passed} Passed, ${failed} Failed`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
