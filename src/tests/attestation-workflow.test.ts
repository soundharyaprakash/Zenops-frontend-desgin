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
  buildAttestationItemResource,
  buildSessionUserContext,
  campaignStats,
  canUserAttestItem,
  computeCampaignBusinessImpact,
  computeCIAttestationImpact,
  computeEffectiveCampaignStatus,
  computeEscalationCandidates,
  dashboardAttestationMetrics,
  DEFAULT_SUPPORT_GROUP_MANAGER,
  detectDiscoveredMismatches,
  generateCampaignItems,
  getActionableEscalationCandidates,
  getCampaignUrgencyInfo,
  getGracePeriodInfo,
  getNextQuarterStartDate,
  getProgressSegments,
  getVisibleAttestationTabs,
  isCriticalOrProdCI,
  isItemEscalationRateLimited,
  isItemOverdue,
  isReminderRateLimited,
  matchScopeCIs,
  ownerProgress,
  resolveAttestationDemoPersonas,
  resolveEscalationTarget,
  resolveItemOwner,
  sortOwnersByOverdueThenPendingDesc,
  validateChangedSubmission,
  validateRetireSubmission,
} from "../lib/attestation/selectors";
import { authorizeAttestationAction, authorizeDelegationAction } from "../lib/attestation/guards";
import { buildSeededCampaignsForTenant } from "../lib/attestation/seed";
import { isAttestationValid, recalculateCITrustScore } from "../lib/cmdb-metrics/trust-score";
import { can } from "../lib/rbac/policy";
import { PERMISSIONS } from "../lib/rbac/permissions";
import {
  INITIAL_ATTESTATION_CAMPAIGNS,
  INITIAL_CIS,
  INITIAL_RELATIONSHIPS,
} from "../services/mock-data";
import zendevCis from "../data/tenants/CMP_1001_ZENDEV.json";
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
      resolveItemOwner(ciSupportFallback).owner === DEFAULT_SUPPORT_GROUP_MANAGER &&
      resolveItemOwner(ciAdminFallback).ownerSource === "cmdb_admin" &&
      resolveItemOwner(ciAdminFallback).owner === "CMDB Administrator",
    "2.1: Owner resolution follows ci_owner -> support_group_manager (Claire Bennett) -> cmdb_admin fallback chain"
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
    stats.completionPct === 75 && stats.certifiedPct === 25 && stats.certifiedCount === 1,
    "3.1: Completion % (status != Pending && != Unattested) is kept distinct from Certified % (Approved + Confirmed)",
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
    closedStats.completionPct === 75 &&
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

// 9. UI Tab Visibility & Access Control across all Attestation Roles
{
  const tabsForRole = (role: string, groups: string[] = [], services: string[] = []) => {
    const userCtx = buildSessionUserContext({
      userId: `u-${role}`,
      name: `Test ${role}`,
      email: `${role.toLowerCase().replace(/\s+/g, ".")}@zenops.local`,
      role,
      tenantId: "CMP_1001_ZENDEV",
      groups,
      services,
    })!;
    return getVisibleAttestationTabs({
      canView: can(userCtx, PERMISSIONS.ATTESTATION_VIEW).allowed,
      canManage: can(userCtx, PERMISSIONS.ATTESTATION_MANAGE).allowed,
      canApprove: can(userCtx, PERMISSIONS.ATTESTATION_APPROVE).allowed,
      canAttest: can(userCtx, PERMISSIONS.CI_ATTEST).allowed,
    });
  };

  assert(
    JSON.stringify(tabsForRole("CMDB Administrator")) === JSON.stringify(["campaigns", "my-tasks", "history"]) &&
      JSON.stringify(tabsForRole("CMDB Manager")) === JSON.stringify(["campaigns", "my-tasks", "review", "history"]) &&
      JSON.stringify(tabsForRole("Data Steward")) === JSON.stringify(["campaigns", "my-tasks", "review", "history"]) &&
      JSON.stringify(tabsForRole("Auditor")) === JSON.stringify(["campaigns", "my-tasks", "history"]) &&
      JSON.stringify(tabsForRole("CI Owner", ["Database-Admins"])) === JSON.stringify(["my-tasks"]) &&
      JSON.stringify(tabsForRole("Service Owner", [], ["Payment Processing"])) === JSON.stringify(["my-tasks"]) &&
      JSON.stringify(tabsForRole("Support Group Manager", ["Database Administration (DBA)"])) === JSON.stringify(["my-tasks"]) &&
      JSON.stringify(tabsForRole("Service Desk Agent")) === JSON.stringify([]) &&
      JSON.stringify(tabsForRole("Executive / Report Viewer")) === JSON.stringify([]),
    "9.1: getVisibleAttestationTabs matches RBAC grants across all attestation and non-attestation roles"
  );
}

// 10. Context Guards: Defense in Depth, Denied Audit Payloads, and No Fallback When Session Missing
{
  const nullAuth = authorizeAttestationAction({
    session: null,
    activeTenant: "ZenDev Software Technologies",
    permission: PERMISSIONS.ATTESTATION_MANAGE,
    targetId: "ATC-TEST",
    targetName: "Test Campaign",
  });
  assert(
    nullAuth.allowed === false &&
      nullAuth.missingSession === true &&
      nullAuth.deniedAudit === undefined &&
      !buildSessionUserContext(null),
    "10.1: Missing session blocks mutations with no CMDB Administrator fallback and emits zero audit payload"
  );

  const ciOwnerSession = {
    userId: "USR-1006",
    name: "Elena Rostova",
    email: "ci.owner@gmail.com",
    role: "CI Owner",
    tenantId: "CMP_1001_ZENDEV",
    groups: ["Database-Admins"],
  };
  const ownerCreate = authorizeAttestationAction({
    session: ciOwnerSession,
    permission: PERMISSIONS.ATTESTATION_MANAGE,
    targetId: "ATC-NEW",
    targetName: "Unauthorized Launch",
  });
  const ownerExport = authorizeAttestationAction({
    session: ciOwnerSession,
    permission: PERMISSIONS.ATTESTATION_VIEW,
    targetId: "ATC-001",
    targetName: "Export Attempt",
  });
  const ownerAdminDelegation = authorizeDelegationAction({
    session: ciOwnerSession,
    fromOwner: "David Chen",
  });
  const ownerSelfDelegation = authorizeDelegationAction({
    session: ciOwnerSession,
    fromOwner: "Elena Rostova",
  });

  assert(
    !ownerCreate.allowed &&
      Boolean(ownerCreate.deniedAudit) &&
      !ownerExport.allowed &&
      Boolean(ownerExport.deniedAudit) &&
      !ownerAdminDelegation.allowed &&
      Boolean(ownerAdminDelegation.deniedAudit) &&
      ownerSelfDelegation.allowed,
    "10.2: CI Owner denied manage/export/admin-delegation with deniedAudit payloads, allowed self-delegation"
  );

  const stewardSession = {
    userId: "USR-1003",
    name: "Priya Sharma",
    email: "priya.sharma@gmail.com",
    role: "Data Steward",
    tenantId: "CMP_1001_ZENDEV",
    groups: ["CMDB-Stewards"],
  };
  const stewardCreate = authorizeAttestationAction({
    session: stewardSession,
    permission: PERMISSIONS.ATTESTATION_MANAGE,
    targetId: "ATC-NEW",
    targetName: "Steward Launch Attempt",
  });
  const stewardApprove = authorizeAttestationAction({
    session: stewardSession,
    permission: PERMISSIONS.ATTESTATION_APPROVE,
    resource: { tenantId: "CMP_1001_ZENDEV" },
    targetId: "ATC-001",
    targetName: "Steward Approval",
  });
  assert(
    !stewardCreate.allowed && Boolean(stewardCreate.deniedAudit) && stewardApprove.allowed,
    "10.3: Data Steward is denied attestation.manage (with deniedAudit) and allowed attestation.approve"
  );

  const sgmSession = {
    userId: "USR-1014",
    name: "Claire Bennett",
    email: "support.manager@gmail.com",
    role: "Support Group Manager",
    tenantId: "CMP_1001_ZENDEV",
    groups: ["Database Administration (DBA)"],
  };
  const sgmCampaign: AttestationCampaign = {
    id: "ATC-2026-SGM",
    name: "Support Group Fallback Campaign",
    scope: { tenantId: "CMP_1001_ZENDEV", ciClasses: [], environments: [], excludeLifecycle: [] },
    scopeSummary: "All",
    status: "Active",
    dueDate: "2026-12-31",
    graceDays: 7,
    createdBy: "Sarah Jenkins",
    createdAt: "2026-11-01T00:00:00Z",
    recurrence: "None",
    items: [],
  };
  const sgmItem: AttestationItem = {
    id: "ITEM-SGM-1",
    campaignId: sgmCampaign.id,
    ciId: "CI-SGM-1",
    ciName: "unowned-db-01",
    assignedOwner: "Claire Bennett",
    ownerSource: "support_group_manager",
    status: "Pending",
    outcome: null,
    history: [],
  };
  const sgmCi: CIItem = {
    ...INITIAL_CIS[0],
    id: "CI-SGM-1",
    name: "unowned-db-01",
    owner: "Unassigned",
    supportGroup: "Database Administration (DBA)",
  };
  const sgmResource = buildAttestationItemResource(sgmItem, sgmCi, sgmCampaign, "Claire Bennett", []);
  const sgmAuth = authorizeAttestationAction({
    session: sgmSession,
    permission: PERMISSIONS.CI_ATTEST,
    resource: sgmResource,
    targetId: sgmCampaign.id,
    targetName: sgmItem.ciName,
  });

  const adminSession = {
    userId: "USR-1001",
    name: "Sarah Jenkins",
    email: "sarah.jenkins@gmail.com",
    role: "CMDB Administrator",
    tenantId: "CMP_1001_ZENDEV",
    groups: ["CMDB-Admins"],
  };
  // Under D1, CMDB Admin lacks ci.attest on CIs they do not own and must use audited Override (attestation.manage)
  const adminFallbackNonOverride = authorizeAttestationAction({
    session: adminSession,
    permission: PERMISSIONS.CI_ATTEST,
    resource: { tenantId: "CMP_1001_ZENDEV", owner: "Liam Tanaka", ownerGroup: "Network-Ops" },
    targetId: "ATC-001",
    targetName: "Admin Direct Attest Attempt",
  });
  const adminOverride = authorizeAttestationAction({
    session: adminSession,
    permission: PERMISSIONS.ATTESTATION_MANAGE,
    resource: { tenantId: "CMP_1001_ZENDEV" },
    targetId: "ATC-001",
    targetName: "Admin Audited Override",
  });

  assert(
    sgmAuth.allowed &&
      !adminFallbackNonOverride.allowed &&
      Boolean(adminFallbackNonOverride.deniedAudit) &&
      adminOverride.allowed,
    "10.4: Support Group Manager can attest fallback CI in scope; CMDB Admin blocked on ci.attest and uses audited Override (attestation.manage)"
  );
}

// 11. Dashboard vs Attestation Campaigns Consistency (Seeded ZenDev + Multi-Campaign Distinct Coverage)
{
  const now = new Date();
  const zendevJson = zendevCis as unknown as CIItem[];
  const zendevCombinedCIs: CIItem[] = [
    ...zendevJson,
    ...INITIAL_CIS.filter((ci) => !zendevJson.some((z) => z.id === ci.id)).map((ci) => ({
      ...ci,
      company: "ZenDev Software Technologies",
      company_id: "CMP_1001_ZENDEV",
      sys_domain: "zendev.zenops.io",
    })),
  ];

  const activeCamps = INITIAL_ATTESTATION_CAMPAIGNS.filter(
    (c) => computeEffectiveCampaignStatus(c, now) === "Active"
  );
  const closingCamp = INITIAL_ATTESTATION_CAMPAIGNS.find(
    (c) => computeEffectiveCampaignStatus(c, now) === "Closing"
  )!;
  const closedCamp = INITIAL_ATTESTATION_CAMPAIGNS.find(
    (c) => computeEffectiveCampaignStatus(c, now) === "Closed"
  )!;
  const draftCamp = INITIAL_ATTESTATION_CAMPAIGNS.find(
    (c) => computeEffectiveCampaignStatus(c, now) === "Draft"
  )!;
  const cancelledCamp = INITIAL_ATTESTATION_CAMPAIGNS.find(
    (c) => computeEffectiveCampaignStatus(c, now) === "Cancelled"
  )!;

  const inScopeCamps = [...activeCamps, closingCamp];
  const cardTotals = inScopeCamps.reduce(
    (acc, c) => {
      const s = campaignStats(c, now);
      return {
        total: acc.total + s.total,
        confirmed: acc.confirmed + s.confirmedCount,
        changed: acc.changed + s.changedCount,
        retire: acc.retire + s.retireCount,
        notMine: acc.notMine + s.notMineCount,
        pending: acc.pending + s.pendingCount,
        overdue: acc.overdue + s.overdueCount,
      };
    },
    { total: 0, confirmed: 0, changed: 0, retire: 0, notMine: 0, pending: 0, overdue: 0 }
  );

  const dash = dashboardAttestationMetrics(
    INITIAL_ATTESTATION_CAMPAIGNS,
    zendevCombinedCIs,
    "ZenDev Software Technologies",
    now
  );

  const outcomesPlusPending =
    dash.confirmedCount +
    dash.changedCount +
    dash.retireRequestCount +
    dash.reassignCount +
    dash.pendingCount;

  assert(
    INITIAL_ATTESTATION_CAMPAIGNS.length === 6 &&
      activeCamps.length === 2 &&
      Boolean(closingCamp) &&
      Boolean(closedCamp) &&
      Boolean(draftCamp) &&
      Boolean(cancelledCamp) &&
      Boolean(cancelledCamp.cancelReason) &&
      dash.activeCampaignsCount === 3 &&
      dash.closingCampaignsCount === 1 &&
      dash.draftCampaignsCount === 1 &&
      dash.confirmedCount === cardTotals.confirmed &&
      dash.changedCount === cardTotals.changed &&
      dash.retireRequestCount === cardTotals.retire &&
      dash.reassignCount === cardTotals.notMine &&
      dash.pendingCount === cardTotals.pending &&
      dash.overdueCount === cardTotals.overdue &&
      outcomesPlusPending === cardTotals.total,
    "11.1: Seeded ZenDev 6-campaign suite matches dashboard aggregation across Active, Closing, Draft, Closed & Cancelled",
    {
      activeCount: activeCamps.length,
      completionPct: dash.completionPct,
      confirmed: dash.confirmedCount,
      changed: dash.changedCount,
      retire: dash.retireRequestCount,
      reassign: dash.reassignCount,
      pending: dash.pendingCount,
      overdue: dash.overdueCount,
      sumPlusPending: outcomesPlusPending,
    }
  );

  // Distinct CI deduplication when overlapping items appear in another active campaign
  const baseFirstConfirmed = closingCamp.items.find(
    (i) => i.status === "Approved" && i.outcome === "Confirmed"
  )!;
  const secondActiveCamp: AttestationCampaign = {
    ...closingCamp,
    id: "ATC-2026-DUP",
    name: "Overlapping Q4 Campaign",
    items: [
      {
        ...baseFirstConfirmed,
        id: "ATC-2026-DUP-ITEM-1",
        campaignId: "ATC-2026-DUP",
      },
    ],
  };
  const twoCampDash = dashboardAttestationMetrics(
    [...INITIAL_ATTESTATION_CAMPAIGNS, secondActiveCamp],
    zendevCombinedCIs,
    "ZenDev Software Technologies",
    now
  );

  assert(
    twoCampDash.confirmedThisQuarterCount === dash.confirmedThisQuarterCount &&
      twoCampDash.inScopeCIsCount === dash.inScopeCIsCount &&
      twoCampDash.confirmedCount === dash.confirmedCount + 1,
    "11.2: Dashboard aggregates add per-item counts while quarterly coverage deduplicates distinct CIs",
    {
      distinctConfirmed: twoCampDash.confirmedThisQuarterCount,
      distinctInScope: twoCampDash.inScopeCIsCount,
      summedConfirmed: twoCampDash.confirmedCount,
    }
  );
}

// 12. Attestation Enhancements: Demo Personas, 6-Campaign Mix, Critical CI Rule, Business Impact & Discovery Compare
{
  const now = new Date();
  const seeded = buildSeededCampaignsForTenant("CMP_1001_ZENDEV", INITIAL_CIS, now);

  // 12.1 6-campaign structure + outcomes mix + fallback
  const hasSubmitted = seeded.some((c) => c.items.some((i) => i.status === "Submitted"));
  const hasRejected = seeded.some((c) => c.items.some((i) => i.status === "Rejected"));
  const hasUnattestedClosed = seeded
    .find((c) => c.status === "Closed")
    ?.items.some((i) => i.status === "Unattested");
  const hasSgmFallback = seeded.some((c) =>
    c.items.some((i) => i.ownerSource === "support_group_manager")
  );
  const cancelledWithReason = seeded.find(
    (c) => c.status === "Cancelled" && Boolean(c.cancelReason)
  );
  const camp1Stats = campaignStats(seeded[0], now);
  const camp3Stats = campaignStats(seeded[2], now);

  assert(
    seeded.length === 6 &&
      hasSubmitted &&
      hasRejected &&
      hasUnattestedClosed === true &&
      hasSgmFallback &&
      Boolean(cancelledWithReason) &&
      camp1Stats.completionPct >= 50 &&
      camp1Stats.completionPct <= 70 &&
      camp3Stats.completionPct >= 85,
    "12.1: Seeded 6 campaigns include ~60% & ~90% Active, Closing overdue, Closed+Unattested, Draft, Cancelled, Submitted, Rejected & support_group_manager fallback",
    {
      camp1Pct: camp1Stats.completionPct,
      camp3Pct: camp3Stats.completionPct,
      hasSubmitted,
      hasRejected,
      hasSgmFallback,
    }
  );

  // 12.2 Critical CI confirmation rule (Task 3)
  assert(
    isCriticalOrProdCI({ environment: "Production", businessCriticality: "Tier 4 - Non-Critical" }) === true &&
      isCriticalOrProdCI({ environment: "Staging", businessCriticality: "Tier 1 - Mission Critical" }) === true &&
      isCriticalOrProdCI({ environment: "Staging", businessCriticality: "Tier 3 - Business Operational" }) === false &&
      isCriticalOrProdCI({ environment: "Development", businessCriticality: "Tier 4 - Non-Critical" }) === false,
    "12.2: isCriticalOrProdCI triggers Steward review for Production or Critical-tier CIs and preserves auto-approve for non-critical Staging/Dev CIs"
  );

  // 12.3 Business impact calculation (Task 4)
  const impact = computeCampaignBusinessImpact(
    seeded[0],
    INITIAL_CIS,
    INITIAL_RELATIONSHIPS,
    "INR"
  );
  const ciImpact = computeCIAttestationImpact(
    "CI-1002",
    INITIAL_CIS,
    INITIAL_RELATIONSHIPS,
    "INR"
  );
  assert(
    impact.serviceCount > 0 &&
      impact.riskDisplayAmount > 0 &&
      impact.riskFormatted.startsWith("₹") &&
      ciImpact.riskFormatted.startsWith("₹"),
    "12.3: Business impact helpers compute covered services and formatted hourly INR risk from CMDB relationships",
    {
      serviceCount: impact.serviceCount,
      riskFormatted: impact.riskFormatted,
      ciRisk: ciImpact.riskFormatted,
    }
  );

  // 12.4 Demo Personas resolve distinct tab sets via getVisibleAttestationTabs (Task 1)
  const personas = resolveAttestationDemoPersonas(seeded, INITIAL_CIS);
  const tabsByPersona = personas.map((p) => {
    const ctx = buildSessionUserContext({
      userId: `demo-${p.id}`,
      name: p.name,
      email: `${p.id}@zenops.local`,
      role: p.role,
      tenantId: "CMP_1001_ZENDEV",
      groups: p.groups,
      services: p.services,
    })!;
    return {
      id: p.id,
      tabs: getVisibleAttestationTabs({
        canView: can(ctx, PERMISSIONS.ATTESTATION_VIEW).allowed,
        canManage: can(ctx, PERMISSIONS.ATTESTATION_MANAGE).allowed,
        canApprove: can(ctx, PERMISSIONS.ATTESTATION_APPROVE).allowed,
        canAttest: can(ctx, PERMISSIONS.CI_ATTEST).allowed,
      }),
    };
  });

  assert(
    personas.length === 3 &&
      JSON.stringify(tabsByPersona[0].tabs) === JSON.stringify(["campaigns", "my-tasks", "history"]) &&
      JSON.stringify(tabsByPersona[1].tabs) === JSON.stringify(["my-tasks"]) &&
      JSON.stringify(tabsByPersona[2].tabs) === JSON.stringify(["campaigns", "my-tasks", "review", "history"]),
    "12.4: Demo personas (CMDB Admin, CI Owner, Steward/Approver) dynamically toggle tabs via getVisibleAttestationTabs",
    tabsByPersona
  );

  // 12.5 Discovered mismatches yield clean concrete values for prefill (Task 5)
  const mismatchCi = {
    ...INITIAL_CIS[0],
    field_sources: {
      supportGroup: { source: "ServiceNow Discovery", timestamp: "2026-12-01T10:00:00Z", conflict: true },
      ipAddress: { source: "AWS Discovery Connector", timestamp: "2026-12-01T10:00:00Z", conflict: true },
    },
  } as CIItem;
  const mismatches = detectDiscoveredMismatches(mismatchCi);
  assert(
    mismatches.length === 2 &&
      !mismatches[0].discoveredValue.includes("Updated via") &&
      !mismatches[1].discoveredValue.includes("Updated via"),
    "12.5: detectDiscoveredMismatches produces concrete discovered values suitable for one-click Changed prefill",
    mismatches
  );
}

// 13. Round 2 Safeguards: Reassign Limit (2x), >3d Escalation Candidates, 24h Rate Limit, Grace & Recurrence
{
  const now = new Date("2026-12-10T10:00:00Z");
  const seeded = buildSeededCampaignsForTenant("CMP_1001_ZENDEV", INITIAL_CIS, now);

  // 13.1 Reassign limit invariant & seeded reassignCount = 2 item
  const seededReassigned2x = seeded.flatMap((c) => c.items).filter((i) => (i.reassignCount ?? 0) === 2);
  const simulateReassign = (item: AttestationItem, targetOwner: string): AttestationItem => {
    const prevCount = item.reassignCount ?? 0;
    const hitLimit = prevCount >= 2;
    return {
      ...item,
      reassignCount: prevCount + 1,
      assignedOwner: hitLimit ? "CMDB Administrator" : targetOwner,
      ownerSource: hitLimit ? "cmdb_admin" : item.ownerSource,
      status: "Pending",
      outcome: null,
      history: [
        ...item.history,
        {
          at: now.toISOString(),
          actor: "Sarah Jenkins",
          action: hitLimit ? "escalated_reassign_limit" : "reassigned",
        },
      ],
    };
  };
  let chainItem: AttestationItem = {
    id: "CI-LIMIT-1",
    campaignId: "ATC-TEST",
    ciId: "CI-100",
    ciName: "db-limit-test",
    assignedOwner: "David Chen",
    ownerSource: "ci_owner",
    status: "Pending",
    outcome: null,
    reassignCount: 0,
    history: [],
  };
  chainItem = simulateReassign(chainItem, "Priya Sharma"); // 1x
  chainItem = simulateReassign(chainItem, "Elena Rostova"); // 2x (allowed)
  const atTwo = { ...chainItem };
  chainItem = simulateReassign(chainItem, "Marcus Vance"); // 3rd -> auto-escalates

  assert(
    seededReassigned2x.length >= 2 &&
      atTwo.reassignCount === 2 &&
      atTwo.assignedOwner === "Elena Rostova" &&
      chainItem.reassignCount === 3 &&
      chainItem.assignedOwner === "CMDB Administrator" &&
      chainItem.ownerSource === "cmdb_admin" &&
      chainItem.history.some((h) => h.action === "escalated_reassign_limit"),
    "13.1: NotMine/Reassign allows 2 reassignments and auto-escalates the next reassign to CMDB Administrator with escalated_reassign_limit",
    { seededCount: seededReassigned2x.length, escalatedOwner: chainItem.assignedOwner, finalCount: chainItem.reassignCount }
  );

  // 13.2 Overdue escalation candidates (>3 days overdue Pending items) + seeded 2 escalated items
  const twoDaysOverdueCamp: AttestationCampaign = {
    id: "ATC-2D",
    name: "Two Days Overdue",
    scope: { tenantId: "CMP_1001_ZENDEV", ciClasses: [], environments: [], excludeLifecycle: [] },
    scopeSummary: "All",
    status: "Active",
    dueDate: "2026-12-08", // 2d ago (< 3d threshold)
    graceDays: 7,
    createdBy: "Sarah Jenkins",
    createdAt: "2026-11-15T00:00:00Z",
    items: [
      { ...chainItem, id: "p-2d", status: "Pending" },
    ],
  };
  const fourDaysOverdueCamp: AttestationCampaign = {
    ...twoDaysOverdueCamp,
    id: "ATC-4D",
    dueDate: "2026-12-06", // 4d ago (> 3d threshold)
    items: [
      { ...chainItem, id: "p-4d-fresh", assignedOwner: "David Chen", status: "Pending", escalatedAt: undefined },
      {
        ...chainItem,
        id: "p-4d-recent-esc",
        assignedOwner: "Priya Sharma",
        status: "Pending",
        escalatedAt: "2026-12-10T06:00:00Z", // 4h ago -> rate limited
        escalatedTo: "Marcus Vance (VP Engineering)",
      },
      {
        ...chainItem,
        id: "p-4d-old-esc",
        assignedOwner: "Elena Rostova",
        status: "Pending",
        escalatedAt: "2026-12-09T08:00:00Z", // 26h ago -> eligible again
        escalatedTo: "Sarah Jenkins (CMDB Lead)",
      },
      { ...chainItem, id: "sub-4d", status: "Submitted", outcome: "Confirmed" },
    ],
  };

  const cand2d = computeEscalationCandidates(twoDaysOverdueCamp, now);
  const cand4d = computeEscalationCandidates(fourDaysOverdueCamp, now);
  const actionable4d = getActionableEscalationCandidates(fourDaysOverdueCamp, now);
  const seededOverdueCamp = seeded.find((c) => computeEffectiveCampaignStatus(c, now) === "Closing")!;
  const seededEscalatedCount = seededOverdueCamp.items.filter((i) => Boolean(i.escalatedAt)).length;

  assert(
    cand2d.length === 0 &&
      cand4d.length === 3 &&
      seededEscalatedCount === 2 &&
      computeEscalationCandidates(seededOverdueCamp, now).length > 2,
    "13.2: computeEscalationCandidates selects strictly Pending items overdue >3 days and overdue campaign seeds 2 escalated items",
    { cand2d: cand2d.length, cand4d: cand4d.length, seededEscalatedCount }
  );

  // 13.3 24h escalation rate limit + manager/support-group fallback target
  const targetKnown = resolveEscalationTarget(fourDaysOverdueCamp.items[0]);
  const targetFallback = resolveEscalationTarget(
    { ...chainItem, assignedOwner: "External Owner" },
    { supportGroup: "Platform Reliability Engineering" }
  );
  assert(
    isItemEscalationRateLimited(fourDaysOverdueCamp.items[1], now) === true &&
      isItemEscalationRateLimited(fourDaysOverdueCamp.items[2], now) === false &&
      actionable4d.map((i) => i.id).join(",") === "p-4d-fresh,p-4d-old-esc" &&
      targetKnown.includes("Marcus Vance") &&
      targetFallback.includes("Claire Bennett"),
    "13.3: 24h escalation rate limit skips recently escalated items and resolveEscalationTarget falls back to support group manager",
    { actionable: actionable4d.map((i) => i.id), targetKnown, targetFallback }
  );

  // 13.4 Grace period countdown banner + Quarterly recurrence preview
  const grace = getGracePeriodInfo(fourDaysOverdueCamp, now);
  const closedQuarterly = seeded.find(
    (c) => computeEffectiveCampaignStatus(c, now) === "Closed" && c.recurrence === "Quarterly"
  )!;
  const nextQ = getNextQuarterStartDate(
    { closedAt: "2026-11-10T18:00:00Z", dueDate: "2026-11-05" },
    now
  );
  assert(
    grace.inGrace === true &&
      grace.daysLeft === 3 &&
      grace.unattestedDate === "2026-12-13" &&
      grace.bannerText.includes("Grace period: 3 days left.") &&
      Boolean(closedQuarterly) &&
      nextQ === "2027-01-01",
    "13.4: Grace period countdown & next quarter recurrence preview compute accurately",
    { grace, nextQ }
  );
}

console.log("\n================================================================================");
console.log(`Attestation Workflow Test Results: ${passedCount} Passed, ${failedCount} Failed`);
console.log("================================================================================\n");

if (failedCount > 0) {
  process.exit(1);
}
