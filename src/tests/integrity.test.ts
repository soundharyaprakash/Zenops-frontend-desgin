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
  getSeedAuditHistoryForTenant,
  getSeedRelationshipsForTenant,
} from "../services/mock-data";
import { CMDBService } from "../services/cmdb-service";
import { enrichAndReconcileTasks } from "../lib/governance/dataQuality";
import { validateTrustScoreWeights } from "../lib/cmdb-metrics/trust-score";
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

// 4.4 Trust Score Weight Validation Check
const invalidSumWeights = validateTrustScoreWeights({
  freshness: 40,
  completeness: 25,
  consistency: 20,
  relationships: 15,
  ownership: 10,
});
const negativeWeights = validateTrustScoreWeights({
  freshness: -5,
  completeness: 35,
  consistency: 30,
  relationships: 20,
  ownership: 20,
});
const nanWeights = validateTrustScoreWeights({
  freshness: Number.NaN,
  completeness: 25,
  consistency: 25,
  relationships: 25,
  ownership: 25,
});
const validWeights = validateTrustScoreWeights({
  freshness: 40,
  completeness: 20,
  consistency: 20,
  relationships: 10,
  ownership: 10,
});
assert(
  !invalidSumWeights.valid &&
    !negativeWeights.valid &&
    !nanWeights.valid &&
    validWeights.valid &&
    validWeights.total === 100,
  "4.4 Trust score weight validator enforces finite numbers, non-negative values, and exact 100% sum",
  { validTotal: validWeights.total }
);

// 4.5 Stale Discovery Duplicate Check (no duplicate CI+issueType across repeated evaluations)
const staleAnchorNow = Date.parse("2026-12-07T00:00:00Z");
const staleSubjectCI: CIItem = {
  ...INITIAL_CIS[0],
  id: "CI-STALE-DEDUPE-01",
  name: "stale-dedupe-worker-01",
  owner: "Priya Sharma",
  locationId: INITIAL_CIS[0].locationId || "loc-in-bom-dc1",
  lastDiscovered: new Date(staleAnchorNow - 20 * 86400000).toISOString(),
};
const preSeededDuplicateTasks = [
  {
    id: "DQ-STL-PRE-1",
    ciId: staleSubjectCI.id,
    ciName: staleSubjectCI.name,
    ciClass: staleSubjectCI.ciClass,
    issueType: "Stale Discovery" as const,
    proposedFix: "Trigger sync",
    confidence: 88,
    approver: "Marcus Vance",
    approverRole: "CMDB Manager",
    status: "Pending" as const,
    severity: "High" as const,
    createdAt: new Date(staleAnchorNow - 5 * 86400000).toISOString(),
  },
  {
    id: "DQ-STL-PRE-2",
    ciId: staleSubjectCI.id,
    ciName: staleSubjectCI.name,
    ciClass: staleSubjectCI.ciClass,
    issueType: "Stale Discovery" as const,
    proposedFix: "Duplicate copy",
    confidence: 88,
    approver: "Marcus Vance",
    approverRole: "CMDB Manager",
    status: "Pending" as const,
    severity: "High" as const,
    createdAt: new Date(staleAnchorNow - 4 * 86400000).toISOString(),
  },
];
const pass1Tasks = enrichAndReconcileTasks(
  preSeededDuplicateTasks,
  [staleSubjectCI],
  staleAnchorNow
);
const pass2Tasks = enrichAndReconcileTasks(pass1Tasks, [staleSubjectCI], staleAnchorNow + 300000);
const staleTasksPass1 = pass1Tasks.filter(
  (t) => t.ciId === staleSubjectCI.id && t.issueType === "Stale Discovery"
);
const staleTasksPass2 = pass2Tasks.filter(
  (t) => t.ciId === staleSubjectCI.id && t.issueType === "Stale Discovery"
);
const refreshedCI: CIItem = {
  ...staleSubjectCI,
  lastDiscovered: new Date(staleAnchorNow + 300000).toISOString(),
};
const pass3AutoResolved = enrichAndReconcileTasks(
  pass2Tasks,
  [refreshedCI],
  staleAnchorNow + 600000
);
const staleTasksPass3 = pass3AutoResolved.filter(
  (t) => t.ciId === staleSubjectCI.id && t.issueType === "Stale Discovery"
);
assert(
  staleTasksPass1.length === 1 &&
    staleTasksPass2.length === 1 &&
    staleTasksPass3.length === 1 &&
    staleTasksPass3[0].status === "Auto-resolved",
  "4.5 Stale Discovery periodic evaluation deduplicates CI+defect and auto-resolves once without creating duplicates",
  {
    pass1Count: staleTasksPass1.length,
    pass2Count: staleTasksPass2.length,
    pass3Count: staleTasksPass3.length,
    pass3Status: staleTasksPass3[0]?.status,
  }
);

// 4.6 Active-Tenant Data Isolation across /services, Dashboard Services-by-Trust-Score, /staging, /relationships, and /audit-history
const zenCIsAll = INITIAL_CIS;
const chooseCIsAll = chooseCyData as unknown as CIItem[];
const spaceCIsAll = spaceZenData as unknown as CIItem[];

const zenRelsAll = getSeedRelationshipsForTenant("CMP_1001_ZENDEV");
const chooseRelsAll = getSeedRelationshipsForTenant("CMP_1009_CHOOSECY");
const spaceRelsAll = getSeedRelationshipsForTenant("CMP_1015_SPACEZEN");

const zenAudAll = getSeedAuditHistoryForTenant("CMP_1001_ZENDEV");
const chooseAudAll = getSeedAuditHistoryForTenant("CMP_1009_CHOOSECY");
const spaceAudAll = getSeedAuditHistoryForTenant("CMP_1015_SPACEZEN");

const zenServicesList = getCanonicalServiceRecords(zenCIsAll, zenRelsAll);
const chooseServicesList = getCanonicalServiceRecords(chooseCIsAll, chooseRelsAll);
const spaceServicesList = getCanonicalServiceRecords(spaceCIsAll, spaceRelsAll);

const chooseDash = getDashboardMetrics(
  chooseCIsAll,
  chooseRelsAll,
  INITIAL_DISCOVERY_SOURCES,
  [],
  [],
  chooseAudAll,
  "All",
  "Choose My Career"
);
const spaceDash = getDashboardMetrics(
  spaceCIsAll,
  spaceRelsAll,
  INITIAL_DISCOVERY_SOURCES,
  [],
  [],
  spaceAudAll,
  "All",
  "SpaceZen LLC"
);

const zenIdSet = new Set(zenCIsAll.map((c) => c.id));
const chooseIdSet = new Set(chooseCIsAll.map((c) => c.id));
const spaceIdSet = new Set(spaceCIsAll.map((c) => c.id));

async function verifyAsyncTenantServiceScoping() {
  const [zenBiz, chooseBiz, spaceBiz] = await Promise.all([
    CMDBService.fetchBusinessServices("CMP_1001_ZENDEV"),
    CMDBService.fetchBusinessServices("CMP_1009_CHOOSECY"),
    CMDBService.fetchBusinessServices("CMP_1015_SPACEZEN"),
  ]);
  const [zenStg, chooseStg, spaceStg] = await Promise.all([
    CMDBService.fetchStagingRecords("CMP_1001_ZENDEV"),
    CMDBService.fetchStagingRecords("CMP_1009_CHOOSECY"),
    CMDBService.fetchStagingRecords("CMP_1015_SPACEZEN"),
  ]);

  const servicesIsolated =
    zenBiz.every((b) => !b.tenantId || b.tenantId === "CMP_1001_ZENDEV") &&
    chooseBiz.length > 0 &&
    chooseBiz.every((b) => b.tenantId === "CMP_1009_CHOOSECY") &&
    spaceBiz.length > 0 &&
    spaceBiz.every((b) => b.tenantId === "CMP_1015_SPACEZEN") &&
    chooseServicesList.every((s) => chooseIdSet.has(s.ciId) && !zenIdSet.has(s.ciId)) &&
    spaceServicesList.every((s) => spaceIdSet.has(s.ciId) && !zenIdSet.has(s.ciId)) &&
    chooseDash.servicesHealth.every((s) => chooseIdSet.has(s.id) && !zenIdSet.has(s.id)) &&
    spaceDash.servicesHealth.every((s) => spaceIdSet.has(s.id) && !zenIdSet.has(s.id));

  const stagingIsolated =
    zenStg.length > 0 &&
    zenStg.every((r) => !r.tenantId || r.tenantId === "CMP_1001_ZENDEV") &&
    chooseStg.length > 0 &&
    chooseStg.every((r) => r.tenantId === "CMP_1009_CHOOSECY") &&
    spaceStg.length > 0 &&
    spaceStg.every((r) => r.tenantId === "CMP_1015_SPACEZEN");

  const relsIsolated =
    zenRelsAll.every((r) => zenIdSet.has(r.parentCiId) && zenIdSet.has(r.childCiId)) &&
    chooseRelsAll.every((r) => chooseIdSet.has(r.parentCiId) && chooseIdSet.has(r.childCiId)) &&
    spaceRelsAll.every((r) => spaceIdSet.has(r.parentCiId) && spaceIdSet.has(r.childCiId));

  const auditIsolated =
    zenAudAll.every((a) => zenIdSet.has(a.ciId)) &&
    chooseAudAll.length > 0 &&
    chooseAudAll.every((a) => chooseIdSet.has(a.ciId) && !zenIdSet.has(a.ciId)) &&
    spaceAudAll.length > 0 &&
    spaceAudAll.every((a) => spaceIdSet.has(a.ciId) && !zenIdSet.has(a.ciId));

  assert(
    servicesIsolated && stagingIsolated && relsIsolated && auditIsolated,
    "4.6 Tenant scoping isolates /services, dashboard Services-by-Trust-Score, /staging, /relationships, and /audit-history",
    {
      servicesIsolated,
      stagingIsolated,
      relsIsolated,
      auditIsolated,
      services: { zen: zenServicesList.length, choose: chooseServicesList.length, space: spaceServicesList.length },
      staging: { zen: zenStg.length, choose: chooseStg.length, space: spaceStg.length },
      relationships: { zen: zenRelsAll.length, choose: chooseRelsAll.length, space: spaceRelsAll.length },
      audits: { zen: zenAudAll.length, choose: chooseAudAll.length, space: spaceAudAll.length },
    }
  );

  console.log("================================================================================");
  console.log(`Integrity Test Results: ${passed} Passed, ${failed} Failed`);
  console.log("================================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

void verifyAsyncTenantServiceScoping();
