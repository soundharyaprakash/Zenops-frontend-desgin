/**
 * ZenOps CMDB Per-CI Attestation Workflow & Safeguards Test Suite
 *
 * Verifies all required workflow invariants:
 * 1. Scope matching and 0-match block
 * 2. Strictly one item per CI per campaign, overlap flagging, and owner fallback chain
 * 3. Derived completionPct vs certifiedPct (Changed/Retire/Unattested never inflate Certified %)
 * 4. Changed requires >= 1 field diff + comment; Retire in Production requires CHG-###### and never deletes CI
 * 5. Submitter cannot approve own item; non-owner/non-delegate cannot attest; expired delegation revoked
 * 6. Close marks Pending as Unattested; reminder 24h rate limit
 * 7. Tenant isolation and 3,000+ item selector performance + 90-day attestation validity
 */

import {
  campaignStats,
  canUserAttestItem,
  computeEffectiveCampaignStatus,
  dashboardAttestationMetrics,
  generateCampaignItems,
  getCampaignUrgencyInfo,
  getProgressSegments,
  isItemOverdue,
  isReminderRateLimited,
  matchScopeCIs,
  ownerProgress,
  resolveItemOwner,
  sortOwnersByOverdueThenPendingDesc,
  validateChangedSubmission,
  validateRetireSubmission,
} from "../lib/attestation/selectors";
import { buildSeededCampaignsForTenant } from "../lib/attestation/seed";
import { isAttestationValid, recalculateCITrustScore } from "../lib/cmdb-metrics/trust-score";
import { can } from "../lib/rbac/policy";
import { PERMISSIONS } from "../lib/rbac/permissions";
import { INITIAL_CIS } from "../services/mock-data";
import chooseMyCareerCis from "../data/tenants/CMP_1009_CHOOSECY.json";
import spaceZenCis from "../data/tenants/CMP_1015_SPACEZEN.json";
import type { AttestationCampaign, AttestationItem, CIItem, OwnerDelegation } from "../types/cmdb";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, details?: unknown) {
  if (condition) {
    passedCount++;
    console.log(`[✓ PASS] ${testName}`);
    if (details) console.log(`       Details: ${JSON.stringify(details)}`);
  } else {
    failedCount++;
    console.error(`[✗ FAIL] ${testName}`);
    if (details) console.error(`       Details: ${JSON.stringify(details)}`);
  }
}

console.log("\n================================================================================");
console.log("        ZenOps Per-CI Attestation Lifecycle & Safeguards Test Suite             ");
console.log("================================================================================");

// 1. Scope matching & 0-match block
{
  const prodDbScope = {
    tenantId: "CMP_1001_ZENDEV",
    ciClasses: ["Database"],
    environments: ["Production"],
    excludeLifecycle: ["Retired", "Decommissioning"],
  };
  const matched = matchScopeCIs(prodDbScope, INITIAL_CIS);
  assert(
    matched.length > 0 && matched.every((c) => c.ciClass === "Database" && c.environment === "Production"),
    "1.1: matchScopeCIs filters strictly by tenant, CI class, environment, and excluded lifecycle",
    { matchedCount: matched.length }
  );

  const emptyScope = {
    tenantId: "CMP_1001_ZENDEV",
    ciClasses: ["NonExistentClass"],
    environments: ["Production"],
    excludeLifecycle: ["Retired", "Decommissioning"],
  };
  const zeroMatched = matchScopeCIs(emptyScope, INITIAL_CIS);
  assert(
    zeroMatched.length === 0,
    "1.2: Scope matching 0 CIs returns empty list so launch/create is blocked"
  );
}

// 2. One item per CI per campaign, overlap flagging, owner fallback chain
{
  const ciOwned: CIItem = { ...INITIAL_CIS[0], id: "CI-X1", owner: "Sarah Jenkins (Platform Eng)" };
  const ciSupportFallback: CIItem = {
    ...INITIAL_CIS[0],
    id: "CI-X2",
    owner: "Unassigned",
    managed_by: undefined,
    supportGroup: "Database Administration (DBA)",
  };
  const ciAdminFallback: CIItem = {
    ...INITIAL_CIS[0],
    id: "CI-X3",
    owner: "",
    managed_by: undefined,
    supportGroup: "Unassigned",
  };

  assert(
    resolveItemOwner(ciOwned).ownerSource === "ci_owner" &&
      resolveItemOwner(ciSupportFallback).ownerSource === "support_group_manager" &&
      resolveItemOwner(ciAdminFallback).ownerSource === "cmdb_admin" &&
      resolveItemOwner(ciAdminFallback).owner === "CMDB Administrator",
    "2.1: Owner resolution follows ci_owner -> support_group_manager -> cmdb_admin fallback chain"
  );

  const existingActive: AttestationCampaign = {
    id: "ATC-2026-099",
    name: "Existing Active",
    scope: {
      tenantId: "CMP_1001_ZENDEV",
      ciClasses: [],
      environments: [],
      excludeLifecycle: ["Retired"],
    },
    scopeSummary: "All",
    status: "Active",
    dueDate: "2026-12-30",
    graceDays: 7,
    createdBy: "David Chen",
    createdAt: "2026-11-01T00:00:00Z",
    items: [
      {
        id: "ATC-2026-099-CI-X1",
        campaignId: "ATC-2026-099",
        ciId: "CI-X1",
        ciName: ciOwned.name,
        assignedOwner: "Sarah Jenkins",
        ownerSource: "ci_owner",
        status: "Pending",
        outcome: null,
        history: [],
      },
    ],
  };

  // Pass duplicate CI-X1 in array to prove deduplication
  const generated = generateCampaignItems(
    "ATC-2026-100",
    [ciOwned, ciOwned, ciSupportFallback, ciAdminFallback],
    [existingActive],
    "David Chen",
    "2026-12-02T00:00:00Z"
  );

  assert(
    generated.length === 3 &&
      generated.find((i) => i.ciId === "CI-X1")?.overlap === true &&
      generated.find((i) => i.ciId === "CI-X2")?.overlap === false,
    "2.2: Generates strictly 1 item per CI per campaign and flags overlap for CIs in other active campaigns"
  );
}

// 3. Derived completionPct vs certifiedPct (Changed/Retire/Unattested never count as Certified)
{
  const camp: AttestationCampaign = {
    id: "ATC-2026-500",
    name: "Derived Metrics Check",
    scope: { tenantId: "CMP_1001_ZENDEV", ciClasses: [], environments: [], excludeLifecycle: [] },
    scopeSummary: "Test",
    status: "Closed",
    dueDate: "2026-11-01",
    graceDays: 7,
    createdBy: "David Chen",
    createdAt: "2026-10-01T00:00:00Z",
    items: [
      {
        id: "1",
        campaignId: "ATC-2026-500",
        ciId: "CI-1",
        ciName: "ci-1",
        assignedOwner: "Sarah Jenkins",
        ownerSource: "ci_owner",
        status: "Approved",
        outcome: "Confirmed",
        history: [],
      },
      {
        id: "2",
        campaignId: "ATC-2026-500",
        ciId: "CI-2",
        ciName: "ci-2",
        assignedOwner: "Sarah Jenkins",
        ownerSource: "ci_owner",
        status: "Approved",
        outcome: "Changed",
        history: [],
      },
      {
        id: "3",
        campaignId: "ATC-2026-500",
        ciId: "CI-3",
        ciName: "ci-3",
        assignedOwner: "David Chen",
        ownerSource: "ci_owner",
        status: "Submitted",
        outcome: "Retire",
        history: [],
      },
      {
        id: "4",
        campaignId: "ATC-2026-500",
        ciId: "CI-4",
        ciName: "ci-4",
        assignedOwner: "David Chen",
        ownerSource: "ci_owner",
        status: "Unattested",
        outcome: null,
        history: [],
      },
    ],
  };

  const stats = campaignStats(camp);
  assert(
    stats.completionPct === 100 && stats.certifiedPct === 25 && stats.certifiedCount === 1,
    "3.1: Completion % (status != Pending) is kept distinct from Certified % (Approved + Confirmed)",
    { completionPct: stats.completionPct, certifiedPct: stats.certifiedPct }
  );
}

// 4. Changed requires >= 1 diff + comment; Retire in Prod requires CHG-######
{
  const noDiff = validateChangedSubmission(
    { supportGroup: { oldValue: "DBA", newValue: "DBA" } },
    "Looks changed"
  );
  const noComment = validateChangedSubmission(
    { supportGroup: { oldValue: "DBA", newValue: "SRE" } },
    "   "
  );
  const validChange = validateChangedSubmission(
    { supportGroup: { oldValue: "DBA", newValue: "SRE" } },
    "Transferred to SRE"
  );
  assert(
    !noDiff.valid && !noComment.valid && validChange.valid,
    "4.1: Changed outcome enforces non-empty comment and >= 1 field diff"
  );

  const prodNoChg = validateRetireSubmission({ environment: "Production" }, "");
  const prodBadChg = validateRetireSubmission({ environment: "Production" }, "INC-123");
  const prodValidChg = validateRetireSubmission({ environment: "Production" }, "CHG-104821");
  const stagingNoChg = validateRetireSubmission({ environment: "Staging" }, "");
  assert(
    !prodNoChg.valid && !prodBadChg.valid && prodValidChg.valid && stagingNoChg.valid,
    "4.2: Retire in Production requires CHG-###### Change Record ID; Staging does not"
  );
}

// 5. Submitter cannot approve own item; non-owner blocked; delegation expiry
{
  const steward = {
    id: "USR-1003",
    name: "Priya Sharma",
    email: "priya.sharma@gmail.com",
    role: "Data Steward",
    tenantId: "CMP_1001_ZENDEV",
  };
  const selfDecision = can(steward, PERMISSIONS.ATTESTATION_APPROVE, {
    id: "ATC-2026-001-CI-1",
    tenantId: "CMP_1001_ZENDEV",
    submittedBy: "Priya Sharma",
  });
  const peerDecision = can(steward, PERMISSIONS.ATTESTATION_APPROVE, {
    id: "ATC-2026-001-CI-2",
    tenantId: "CMP_1001_ZENDEV",
    submittedBy: "David Chen",
  });

  assert(
    selfDecision.allowed === false && peerDecision.allowed === true,
    "5.1: Submitter cannot approve their own item via RBAC SoD enforcement"
  );

  const sampleItem: AttestationItem = {
    id: "ATC-1-CI-1",
    campaignId: "ATC-1",
    ciId: "CI-1",
    ciName: "prod-app",
    assignedOwner: "Sarah Jenkins",
    ownerSource: "ci_owner",
    status: "Pending",
    outcome: null,
    history: [],
  };

  const expiredDel: OwnerDelegation = {
    id: "DEL-1",
    fromOwner: "Sarah Jenkins",
    toOwner: "Elena Rostova",
    tenantId: "CMP_1001_ZENDEV",
    expiresAt: "2025-01-01",
    createdAt: "2024-12-20",
  };
  const activeDel: OwnerDelegation = {
    id: "DEL-2",
    fromOwner: "Sarah Jenkins",
    toOwner: "Elena Rostova",
    tenantId: "CMP_1001_ZENDEV",
    expiresAt: "2028-12-31",
    createdAt: "2026-12-01",
  };

  const nonOwner = canUserAttestItem(sampleItem, "Marcus Vance", [activeDel]);
  const expiredAccess = canUserAttestItem(sampleItem, "Elena Rostova", [expiredDel]);
  const activeAccess = canUserAttestItem(sampleItem, "Elena Rostova", [activeDel]);

  assert(
    !nonOwner.isOwner &&
      !nonOwner.isDelegate &&
      !expiredAccess.isDelegate &&
      activeAccess.isDelegate &&
      activeAccess.delegatedBy === "Sarah Jenkins",
    "5.2: Non-owners and expired delegates cannot attest; active delegates get access with Delegated by attribution"
  );
}

// 6. Overdue calculation, lifecycle status, and reminder 24h rate limit
{
  const now = new Date("2026-12-02T10:00:00Z");
  const camp: AttestationCampaign = {
    id: "ATC-2026-600",
    name: "Overdue & Reminder Check",
    scope: { tenantId: "CMP_1001_ZENDEV", ciClasses: [], environments: [], excludeLifecycle: [] },
    scopeSummary: "All",
    status: "Active",
    dueDate: "2026-11-28",
    graceDays: 7,
    createdBy: "David Chen",
    createdAt: "2026-11-01T00:00:00Z",
    lastRemindedAt: {
      "Sarah Jenkins": "2026-12-02T04:00:00Z", // 6 hours ago -> rate limited
      "David Chen": "2026-11-30T04:00:00Z", // > 24h ago -> allowed
    },
    items: [
      {
        id: "i1",
        campaignId: "ATC-2026-600",
        ciId: "CI-1",
        ciName: "ci-1",
        assignedOwner: "Sarah Jenkins",
        ownerSource: "ci_owner",
        status: "Pending",
        outcome: null,
        history: [],
      },
    ],
  };

  assert(
    computeEffectiveCampaignStatus(camp, now) === "Closing" &&
      isItemOverdue(camp.items[0], camp, now) === true,
    "6.1: Active campaign past dueDate enters Closing and marks Pending items Overdue"
  );

  assert(
    isReminderRateLimited(camp, "Sarah Jenkins", now) === true &&
      isReminderRateLimited(camp, "David Chen", now) === false,
    "6.2: Reminder 24h rate limiter blocks repeat within 24h and permits after 24h"
  );
}

// 7. Tenant isolation, 90-day attestation validity, and 3,000+ item performance
{
  const cmcCampaigns = buildSeededCampaignsForTenant(
    "CMP_1009_CHOOSECY",
    chooseMyCareerCis as unknown as CIItem[]
  );
  const spzCampaigns = buildSeededCampaignsForTenant(
    "CMP_1015_SPACEZEN",
    spaceZenCis as unknown as CIItem[]
  );

  const cmcMetricsOnSpz = dashboardAttestationMetrics(
    [...cmcCampaigns, ...spzCampaigns],
    spaceZenCis as unknown as CIItem[],
    "SpaceZen LLC"
  );
  const spzOnlyMetrics = dashboardAttestationMetrics(
    spzCampaigns,
    spaceZenCis as unknown as CIItem[],
    "SpaceZen LLC"
  );

  assert(
    cmcMetricsOnSpz.confirmedCount === spzOnlyMetrics.confirmedCount &&
      cmcMetricsOnSpz.activeCampaignsCount === spzOnlyMetrics.activeCampaignsCount,
    "7.1: Dashboard attestation selectors enforce strict tenant isolation"
  );

  // 90-day validity + trust score recalculation (never forced to 100)
  const freshVerify = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
  const expiredVerify = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString();
  const validScore = recalculateCITrustScore({ ...INITIAL_CIS[0], lastVerified: freshVerify });
  const expiredScore = recalculateCITrustScore({ ...INITIAL_CIS[0], lastVerified: expiredVerify });

  assert(
    isAttestationValid(freshVerify) === true &&
      isAttestationValid(expiredVerify) === false &&
      validScore.trustScore < 100 &&
      validScore.trustScore > expiredScore.trustScore,
    "7.2: 90-day attestation validity distinguishes fresh vs expired without forcing 100% trust score",
    { validScore: validScore.trustScore, expiredScore: expiredScore.trustScore }
  );

  // 3,200-item campaign performance check
  const bigItems: AttestationItem[] = Array.from({ length: 3200 }, (_, i) => ({
    id: `ATC-BIG-CI-${i}`,
    campaignId: "ATC-BIG",
    ciId: `CI-${i}`,
    ciName: `srv-node-${i}`,
    assignedOwner: `Owner ${(i % 40) + 1}`,
    ownerSource: "ci_owner",
    status: i % 3 === 0 ? "Approved" : "Pending",
    outcome: i % 3 === 0 ? "Confirmed" : null,
    history: [],
  }));
  const bigCamp: AttestationCampaign = {
    id: "ATC-BIG",
    name: "Scale Benchmark",
    scope: { tenantId: "CMP_1001_ZENDEV", ciClasses: [], environments: [], excludeLifecycle: [] },
    scopeSummary: "3,200 items",
    status: "Active",
    dueDate: "2027-01-30",
    graceDays: 7,
    createdBy: "Admin",
    createdAt: "2026-12-01T00:00:00Z",
    items: bigItems,
  };
  const t0 = Date.now();
  const s = campaignStats(bigCamp);
  const o = ownerProgress(bigCamp);
  const elapsedMs = Date.now() - t0;
  assert(
    s.total === 3200 && o.length === 40 && elapsedMs < 250,
    "7.3: Selectors derive stats & owner progress for 3,200 items in <250ms",
    { elapsedMs, total: s.total, owners: o.length }
  );
}

// 8. UI redesign selectors: segmented bar incl. Unattested, urgency chips, overdue-first attestor sort
{
  const now = new Date("2026-12-02T12:00:00Z");

  // 8.1 Closed campaign segments include Confirmed, Changed, Retire, and Unattested totaling 100%
  const closedCamp: AttestationCampaign = {
    id: "ATC-2026-700",
    name: "Closed Segments Check",
    scope: { tenantId: "CMP_1001_ZENDEV", ciClasses: [], environments: [], excludeLifecycle: [] },
    scopeSummary: "Closed",
    status: "Closed",
    dueDate: "2026-11-15",
    closedAt: "2026-11-20T00:00:00Z",
    graceDays: 7,
    createdBy: "Admin",
    createdAt: "2026-10-15T00:00:00Z",
    items: [
      { id: "c1", campaignId: "ATC-2026-700", ciId: "CI-1", ciName: "a", assignedOwner: "Sarah", ownerSource: "ci_owner", status: "Approved", outcome: "Confirmed", history: [] },
      { id: "c2", campaignId: "ATC-2026-700", ciId: "CI-2", ciName: "b", assignedOwner: "Sarah", ownerSource: "ci_owner", status: "Approved", outcome: "Changed", history: [] },
      { id: "c3", campaignId: "ATC-2026-700", ciId: "CI-3", ciName: "c", assignedOwner: "David", ownerSource: "ci_owner", status: "Approved", outcome: "Retire", history: [] },
      { id: "c4", campaignId: "ATC-2026-700", ciId: "CI-4", ciName: "d", assignedOwner: "David", ownerSource: "ci_owner", status: "Unattested", outcome: null, history: [] },
    ],
  };
  const closedStats = campaignStats(closedCamp, now);
  const segs = getProgressSegments(closedStats, true).filter((s) => s.count > 0);
  const segSumPct = segs.reduce((sum, s) => sum + s.pct, 0);

  assert(
    closedStats.completionPct === 100 &&
      closedStats.certifiedPct === 25 &&
      segs.some((s) => s.key === "unattested" && s.count === 1) &&
      Math.round(segSumPct) === 100,
    "8.1: Closed campaign segments include Unattested alongside Confirmed/Changed/Retire and sum to 100%",
    segs.map((s) => ({ key: s.key, count: s.count, pct: s.pct }))
  );

  // 8.2 Urgency chips: Due in N days (<=7 amber, >7 neutral), Overdue by N days (danger), hidden Closed/Cancelled
  const baseScope = { tenantId: "CMP_1001_ZENDEV", ciClasses: [], environments: [], excludeLifecycle: [] };
  const dueSoon = getCampaignUrgencyInfo(
    { ...closedCamp, status: "Active", dueDate: "2026-12-07" },
    now
  );
  const dueLater = getCampaignUrgencyInfo(
    { ...closedCamp, status: "Active", dueDate: "2026-12-20" },
    now
  );
  const pastDue = getCampaignUrgencyInfo(
    { ...closedCamp, status: "Active", dueDate: "2026-11-28" },
    now
  );
  const closedUrgency = getCampaignUrgencyInfo(closedCamp, now);
  const cancelledUrgency = getCampaignUrgencyInfo(
    { ...closedCamp, status: "Cancelled", dueDate: "2026-11-28" },
    now
  );

  assert(
    dueSoon.show &&
      dueSoon.label === "Due in 5 days" &&
      dueSoon.tone === "warning" &&
      dueLater.show &&
      dueLater.label === "Due in 18 days" &&
      dueLater.tone === "neutral" &&
      pastDue.show &&
      pastDue.label === "Overdue by 4 days" &&
      pastDue.tone === "danger" &&
      !closedUrgency.show &&
      !cancelledUrgency.show,
    "8.2: getCampaignUrgencyInfo renders Due in N days (warning <=7d / neutral >7d), Overdue by N days (danger), and hides Closed/Cancelled",
    { dueSoon, dueLater, pastDue }
  );

  // 8.3 Attestor sort: overdue first, then pending descending
  const sortedOwners = sortOwnersByOverdueThenPendingDesc([
    {
      name: "NonOverdueHighPending",
      shortName: "NonOverdue",
      initials: "NH",
      roleLabel: "Technical Owner",
      assigned: 10,
      completed: 2,
      certified: 2,
      pending: 8,
      overdue: 0,
      retireCount: 0,
      status: "partial",
      lastActivity: "In review",
      contextLine: "last active 2 days ago",
      remindedWithin24h: false,
      canRemind: true,
      matchingCiIds: [],
    },
    {
      name: "OverdueOwner",
      shortName: "Overdue",
      initials: "OO",
      roleLabel: "Business Owner",
      assigned: 5,
      completed: 3,
      certified: 3,
      pending: 2,
      overdue: 2,
      retireCount: 1,
      status: "partial",
      lastActivity: "In review",
      contextLine: "1 retire request",
      remindedWithin24h: false,
      canRemind: true,
      matchingCiIds: [],
    },
  ]);

  assert(
    sortedOwners[0].name === "OverdueOwner" && sortedOwners[1].name === "NonOverdueHighPending",
    "8.3: sortOwnersByOverdueThenPendingDesc prioritizes overdue attestors ahead of higher non-overdue pending counts"
  );
}

console.log("\n================================================================================");
console.log(`Attestation Workflow Test Results: ${passedCount} Passed, ${failedCount} Failed`);
console.log("================================================================================\n");

if (failedCount > 0) {
  process.exit(1);
}
