import {
  formatScopeSummary,
  generateCampaignItems,
  resolveEscalationTarget,
  resolveItemOwner,
  resolveTenantId,
} from "./selectors";
import type { AttestationCampaign, AttestationItem, CampaignScope } from "./types";
import type { CIItem } from "../../types/cmdb";
import { formatDateKeyInTimeZone } from "../timezone/timezone";

function tenantNumericPrefix(tenantId: string): string {
  const resolved = resolveTenantId(tenantId);
  if (resolved === "CMP_1009_CHOOSECY") return "1";
  if (resolved === "CMP_1015_SPACEZEN") return "2";
  return "0";
}

function tenantLabel(tenantId: string): string {
  const resolved = resolveTenantId(tenantId);
  if (resolved === "CMP_1009_CHOOSECY") return "Choose My Career";
  if (resolved === "CMP_1015_SPACEZEN") return "SpaceZen LLC";
  return "ZenDev Software Technologies";
}

function addDaysDateStr(base: Date, deltaDays: number): string {
  const d = new Date(base.getTime() + deltaDays * 24 * 60 * 60 * 1000);
  return formatDateKeyInTimeZone(d, "UTC");
}

function addDaysIsoStr(base: Date, deltaDays: number, hhmmss = "10:00:00"): string {
  const datePart = addDaysDateStr(base, deltaDays);
  return `${datePart}T${hhmmss}Z`;
}

/**
 * Deterministically builds 6 realistic campaigns from a tenant's real seeded CIs:
 *   1) Active (~60% complete, due in 4 days) — includes Submitted/Rejected + inactive-owner fallback
 *   2) Active OVERDUE (due 2 days ago, within grace window -> displays as Closing)
 *   3) Active (~90% complete)
 *   4) Closed (with Unattested items)
 *   5) Draft
 *   6) Cancelled (with cancelReason)
 */
export function buildSeededCampaignsForTenant(
  tenantNameOrId: string,
  tenantCIs: CIItem[],
  now: Date = new Date()
): AttestationCampaign[] {
  const tenantId = resolveTenantId(tenantNameOrId);
  const pfx = tenantNumericPrefix(tenantId);
  const tName = tenantLabel(tenantId);
  const year = now.getUTCFullYear();

  const nonRetired = (tenantCIs || []).filter(
    (c) =>
      c.lifecycleStatus !== "Retired" &&
      c.lifecycleStatus !== "Decommissioning" &&
      c.lifecycleStatus !== "Disposed"
  );
  const prodMatched = nonRetired.filter((c) => c.environment === "Production");
  const activeCIs = prodMatched.length > 0 ? prodMatched : nonRetired;
  const infraMatched = nonRetired.filter((c) =>
    ["Server/VM", "Database", "Cloud Resource", "Network Device"].includes(c.ciClass)
  );
  const overdueCIs = infraMatched.length > 0 ? infraMatched : activeCIs;
  const thirdMatched = nonRetired.filter((c) =>
    ["Application", "Business Service", "SaaS Subscription", "Server/VM"].includes(c.ciClass)
  );
  const nearDoneCIs = thirdMatched.length > 0 ? thirdMatched : nonRetired;

  const active60Scope: CampaignScope = {
    tenantId,
    ciClasses: [],
    environments: ["Production"],
    excludeLifecycle: ["Retired", "Decommissioning"],
  };
  const overdueClosingScope: CampaignScope = {
    tenantId,
    ciClasses: ["Server/VM", "Database", "Cloud Resource"],
    environments: [],
    excludeLifecycle: ["Retired", "Decommissioning"],
  };
  const nearDoneScope: CampaignScope = {
    tenantId,
    ciClasses: ["Application", "Business Service", "SaaS Subscription"],
    environments: [],
    excludeLifecycle: ["Retired", "Decommissioning"],
  };
  const closedScope: CampaignScope = {
    tenantId,
    ciClasses: [],
    environments: [],
    excludeLifecycle: ["Retired", "Decommissioning"],
  };
  const draftScope: CampaignScope = {
    tenantId,
    ciClasses: ["Server/VM", "Database", "Application"],
    environments: ["Production", "Staging"],
    excludeLifecycle: ["Retired", "Decommissioning"],
  };
  const cancelledScope: CampaignScope = {
    tenantId,
    ciClasses: ["Database", "Cloud Resource"],
    environments: ["Staging", "Production"],
    excludeLifecycle: ["Retired", "Decommissioning"],
  };

  const active60Id = `ATC-${year}-${pfx}01`;
  const closingOverdueId = `ATC-${year}-${pfx}02`;
  const active90Id = `ATC-${year}-${pfx}03`;
  const closedId = `ATC-${year}-${pfx}04`;
  const draftId = `ATC-${year + 1}-${pfx}05`;
  const cancelledId = `ATC-${year}-${pfx}06`;

  const ciById = new Map(nonRetired.map((c) => [c.id, c]));

  // ------------------------------------------------------------------
  // 1. Active (~60% complete, due in 4 days)
  // ------------------------------------------------------------------
  const raw60 = generateCampaignItems(
    active60Id,
    activeCIs,
    [],
    "Sarah Jenkins",
    addDaysIsoStr(now, -18, "09:00:00")
  );
  const total60 = raw60.length;
  const targetDone60 = Math.max(1, Math.round(total60 * 0.6));
  // Ensure at least one item has inactive owner falling back to support_group_manager
  const existingFallbackIdx = raw60.findIndex(
    (it) => it.ownerSource === "support_group_manager"
  );
  const syntheticFallbackIdx =
    existingFallbackIdx >= 0
      ? existingFallbackIdx
      : total60 >= 6
      ? total60 - 1
      : -1;

  const items60: AttestationItem[] = raw60.map((baseItem, idx) => {
    const ci = ciById.get(baseItem.ciId);
    let item = baseItem;

    if (idx === syntheticFallbackIdx && existingFallbackIdx === -1 && ci) {
      const fb = resolveItemOwner({ ...ci, owner: "" });
      item = {
        ...item,
        assignedOwner: fb.owner,
        ownerSource: "support_group_manager",
        history: [
          ...item.history,
          {
            at: addDaysIsoStr(now, -18, "09:01:00"),
            actor: "Attestation Engine",
            action: "owner_fallback_support_group_manager",
            note: `Assigned owner '${ci.owner || "Unknown"}' inactive — routed to support_group_manager (${fb.owner})`,
          },
        ],
      };
    }

    if (idx === 1 && total60 >= 3) {
      const oldSg = ci?.supportGroup || "Core Infrastructure & Cloud Ops";
      const newSg =
        oldSg === "Platform Reliability Engineering"
          ? "Core Infrastructure & Cloud Ops"
          : "Platform Reliability Engineering";
      return {
        ...item,
        status: "Submitted",
        outcome: "Changed",
        comments: "Support rotation moved primary on-call to SRE.",
        proposedChanges: {
          supportGroup: { oldValue: oldSg, newValue: newSg },
        },
        submittedBy: item.assignedOwner,
        submittedAt: addDaysIsoStr(now, -6, "14:15:00"),
        history: [
          ...item.history,
          {
            at: addDaysIsoStr(now, -6, "14:15:00"),
            actor: item.assignedOwner,
            action: "submitted_Changed",
            note: `Proposed supportGroup -> ${newSg}`,
          },
        ],
      };
    }

    if (idx === 2 && total60 >= 4) {
      return {
        ...item,
        status: "Submitted",
        outcome: "Retire",
        comments: "Legacy workload consolidated; CR approved for decommission.",
        retireRequest: {
          dependents: [],
          changeRecordId: "CHG-204811",
        },
        submittedBy: item.assignedOwner,
        submittedAt: addDaysIsoStr(now, -5, "10:30:00"),
        history: [
          ...item.history,
          {
            at: addDaysIsoStr(now, -5, "10:30:00"),
            actor: item.assignedOwner,
            action: "submitted_Retire",
            note: "Change record CHG-204811 attached",
          },
        ],
      };
    }

    if (idx === 3 && total60 >= 5) {
      return {
        ...item,
        status: "Submitted",
        outcome: "NotMine",
        reassignCount: 2,
        comments: "Application boundary handed off to Cloud Platform team.",
        reassignTo: "Sarah Jenkins",
        submittedBy: item.assignedOwner,
        submittedAt: addDaysIsoStr(now, -4, "16:40:00"),
        history: [
          ...item.history,
          {
            at: addDaysIsoStr(now, -12, "10:00:00"),
            actor: "Sarah Jenkins",
            action: "reassigned",
            note: "Initial Owner -> Priya Sharma (Reassign #1)",
          },
          {
            at: addDaysIsoStr(now, -8, "11:30:00"),
            actor: "Sarah Jenkins",
            action: "reassigned",
            note: `Priya Sharma -> ${item.assignedOwner} (Reassign #2)`,
          },
          {
            at: addDaysIsoStr(now, -4, "16:40:00"),
            actor: item.assignedOwner,
            action: "submitted_NotMine",
            note: "Suggested reassignTo: Sarah Jenkins (reassignCount=2)",
          },
        ],
      };
    }

    // Production / Critical CI Confirmation routed to Steward Review (Task 3 seed example)
    if (idx === 4 && total60 >= 6) {
      return {
        ...item,
        status: "Submitted",
        outcome: "Confirmed",
        comments: "Confirmed active Production telemetry and DR runbook currency.",
        submittedBy: item.assignedOwner,
        submittedAt: addDaysIsoStr(now, -3, "11:05:00"),
        history: [
          ...item.history,
          {
            at: addDaysIsoStr(now, -3, "11:05:00"),
            actor: item.assignedOwner,
            action: "submitted_Confirmed_critical_review",
            note: "Queued for steward sign-off (Production/Critical CI)",
          },
        ],
      };
    }

    // Rejected item in mix
    if (idx === 5 && total60 >= 8) {
      const oldSg = ci?.supportGroup || "Core Infrastructure & Cloud Ops";
      return {
        ...item,
        status: "Rejected",
        outcome: "Changed",
        comments: "Attempted transfer to unverified queue.",
        proposedChanges: {
          supportGroup: { oldValue: oldSg, newValue: "Incident Management Tier 3" },
        },
        submittedBy: item.assignedOwner,
        submittedAt: addDaysIsoStr(now, -7, "09:20:00"),
        decidedBy: "Elena Rostova",
        decidedAt: addDaysIsoStr(now, -5, "15:00:00"),
        history: [
          ...item.history,
          {
            at: addDaysIsoStr(now, -7, "09:20:00"),
            actor: item.assignedOwner,
            action: "submitted_Changed",
          },
          {
            at: addDaysIsoStr(now, -5, "15:00:00"),
            actor: "Elena Rostova",
            action: "rejected",
            note: "Rejected: Incident Management Tier 3 does not carry Tier-1 SLA ownership.",
          },
        ],
      };
    }

    // Fill remainder up to ~60% with Approved Confirmed items; tail stays Pending
    if (idx === 0 || (idx > 5 && idx < targetDone60)) {
      return {
        ...item,
        status: "Approved",
        outcome: "Confirmed",
        comments: "Verified live ownership, SLA criticality, and telemetry heartbeat.",
        submittedBy: item.assignedOwner,
        submittedAt: addDaysIsoStr(now, -8, "11:20:00"),
        decidedBy: "Elena Rostova",
        decidedAt: addDaysIsoStr(now, -7, "13:10:00"),
        history: [
          ...item.history,
          {
            at: addDaysIsoStr(now, -8, "11:20:00"),
            actor: item.assignedOwner,
            action: "submitted_Confirmed",
            note: "Confirmed accurate",
          },
          {
            at: addDaysIsoStr(now, -7, "13:10:00"),
            actor: "Elena Rostova",
            action: "approved_Confirmed",
            note: "Steward approved",
          },
        ],
      };
    }

    return item;
  });

  // ------------------------------------------------------------------
  // 2. Active OVERDUE (due 4 days ago -> >3d overdue, within 7d grace -> Closing)
  // ------------------------------------------------------------------
  const rawClosing = generateCampaignItems(
    closingOverdueId,
    overdueCIs,
    [
      {
        id: active60Id,
        name: "Active 60",
        scope: active60Scope,
        scopeSummary: "",
        status: "Active",
        dueDate: addDaysDateStr(now, 4),
        graceDays: 7,
        createdBy: "Sarah Jenkins",
        createdAt: addDaysIsoStr(now, -18),
        items: items60,
      },
    ],
    "Sarah Jenkins",
    addDaysIsoStr(now, -22, "08:30:00")
  );
  const closingCiById = new Map(overdueCIs.map((c) => [c.id, c]));
  const pendingTailIndices: number[] = [];
  rawClosing.forEach((_it, i) => {
    if (i >= Math.max(2, Math.floor(rawClosing.length * 0.45))) {
      pendingTailIndices.push(i);
    }
  });
  const escalatedSeedSet = new Set(pendingTailIndices.slice(0, 2));
  const recentEscalationIso = new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString();

  const itemsClosing: AttestationItem[] = rawClosing.map((item, idx) => {
    if (idx === 0) {
      return {
        ...item,
        status: "Submitted",
        outcome: "Confirmed",
        comments: "Verified critical host patch level and backup policy.",
        submittedBy: item.assignedOwner,
        submittedAt: addDaysIsoStr(now, -3, "15:40:00"),
        history: [
          ...item.history,
          {
            at: addDaysIsoStr(now, -3, "15:40:00"),
            actor: item.assignedOwner,
            action: "submitted_Confirmed_critical_review",
          },
        ],
      };
    }
    if (idx > 0 && idx < Math.max(2, Math.floor(rawClosing.length * 0.45))) {
      return {
        ...item,
        status: "Approved",
        outcome: "Confirmed",
        comments: "Confirmed accurate during overdue grace check.",
        submittedBy: item.assignedOwner,
        submittedAt: addDaysIsoStr(now, -4, "12:00:00"),
        decidedBy: "Auto-Approved (Confirmed)",
        decidedAt: addDaysIsoStr(now, -4, "12:00:00"),
        history: [
          ...item.history,
          {
            at: addDaysIsoStr(now, -4, "12:00:00"),
            actor: item.assignedOwner,
            action: "confirmed_auto_approved",
          },
        ],
      };
    }
    if (escalatedSeedSet.has(idx)) {
      const target = resolveEscalationTarget(item, closingCiById.get(item.ciId));
      return {
        ...item,
        escalatedAt: recentEscalationIso,
        escalatedTo: target,
        history: [
          ...item.history,
          {
            at: recentEscalationIso,
            actor: "Sarah Jenkins",
            action: "escalated_overdue",
            note: `Overdue escalation sent to ${target}`,
          },
        ],
      };
    }
    return item;
  });

  // ------------------------------------------------------------------
  // 3. Active (~90% complete)
  // ------------------------------------------------------------------
  const raw90 = generateCampaignItems(
    active90Id,
    nearDoneCIs,
    [],
    "Sarah Jenkins",
    addDaysIsoStr(now, -15, "09:00:00")
  );
  const pendingIdx90 = Math.max(1, raw90.length - 1);
  const submittedIdx90 = raw90.length >= 4 ? raw90.length - 2 : -1;
  const items90: AttestationItem[] = raw90.map((item, idx) => {
    if (idx === pendingIdx90) {
      return {
        ...item,
        reassignCount: 2,
        history: [
          ...item.history,
          {
            at: addDaysIsoStr(now, -11, "10:00:00"),
            actor: "Sarah Jenkins",
            action: "reassigned",
            note: "Initial Owner -> Priya Sharma (Reassign #1)",
          },
          {
            at: addDaysIsoStr(now, -7, "14:00:00"),
            actor: "Sarah Jenkins",
            action: "reassigned",
            note: `Priya Sharma -> ${item.assignedOwner} (Reassign #2)`,
          },
        ],
      };
    }
    if (idx === submittedIdx90) {
      return {
        ...item,
        status: "Submitted",
        outcome: "Changed",
        comments: "Updated environment tag post-cutover.",
        proposedChanges: {
          environment: {
            oldValue: item.environment || "Staging",
            newValue: item.environment === "Production" ? "Staging" : "Production",
          },
        },
        submittedBy: item.assignedOwner,
        submittedAt: addDaysIsoStr(now, -2, "10:15:00"),
        history: [
          ...item.history,
          {
            at: addDaysIsoStr(now, -2, "10:15:00"),
            actor: item.assignedOwner,
            action: "submitted_Changed",
          },
        ],
      };
    }
    return {
      ...item,
      status: "Approved",
      outcome: "Confirmed",
      comments: "Certified live with zero discrepancies.",
      submittedBy: item.assignedOwner,
      submittedAt: addDaysIsoStr(now, -9, "10:00:00"),
      decidedBy: "Auto-Approved (Confirmed)",
      decidedAt: addDaysIsoStr(now, -9, "10:00:00"),
      history: [
        ...item.history,
        {
          at: addDaysIsoStr(now, -9, "10:00:00"),
          actor: item.assignedOwner,
          action: "confirmed_auto_approved",
        },
      ],
    };
  });

  // ------------------------------------------------------------------
  // 4. Closed (with Unattested items)
  // ------------------------------------------------------------------
  const rawClosed = generateCampaignItems(
    closedId,
    nonRetired,
    [],
    "Priya Sharma",
    addDaysIsoStr(now, -60, "08:00:00")
  );
  const itemsClosed: AttestationItem[] = rawClosed.map((item, idx) => {
    const leaveUnattested =
      rawClosed.length > 2 && idx >= Math.max(1, rawClosed.length - 2);
    if (leaveUnattested) {
      return {
        ...item,
        status: "Unattested",
        outcome: null,
        history: [
          ...item.history,
          {
            at: addDaysIsoStr(now, -30, "18:00:00"),
            actor: "Priya Sharma",
            action: "closed_as_unattested",
            note: "Pending at campaign close",
          },
        ],
      };
    }
    return {
      ...item,
      status: "Approved",
      outcome: "Confirmed",
      ...(idx === 0 ? { reassignCount: 2 } : {}),
      comments: "Quarterly certification sign-off completed.",
      submittedBy: item.assignedOwner,
      submittedAt: addDaysIsoStr(now, -40, "15:00:00"),
      decidedBy: "Auto-Approved (Confirmed)",
      decidedAt: addDaysIsoStr(now, -40, "15:00:00"),
      history: [
        ...item.history,
        {
          at: addDaysIsoStr(now, -40, "15:00:00"),
          actor: item.assignedOwner,
          action: "confirmed_auto_approved",
        },
      ],
    };
  });

  // ------------------------------------------------------------------
  // 5. Draft
  // ------------------------------------------------------------------
  const draftCampaign: AttestationCampaign = {
    id: draftId,
    name: `Upcoming ${tName} SOC2 Readiness Wave`,
    scope: draftScope,
    scopeSummary: formatScopeSummary(draftScope),
    status: "Draft",
    dueDate: addDaysDateStr(now, 28),
    graceDays: 7,
    createdBy: "Sarah Jenkins",
    createdAt: addDaysIsoStr(now, -2, "10:00:00"),
    recurrence: "Quarterly",
    items: [],
  };

  // ------------------------------------------------------------------
  // 6. Cancelled (with cancelReason)
  // ------------------------------------------------------------------
  const cancelledMatched = nonRetired.filter((c) =>
    ["Database", "Cloud Resource"].includes(c.ciClass)
  );
  const rawCancelled = generateCampaignItems(
    cancelledId,
    cancelledMatched.length > 0 ? cancelledMatched : nonRetired.slice(0, 4),
    [],
    "Sarah Jenkins",
    addDaysIsoStr(now, -25, "09:00:00")
  );
  const cancelReason =
    "Superseded by consolidated SOX & PCI-DSS Production omnibus certification wave.";

  return [
    {
      id: active60Id,
      name: `${tName} Production SOX Attestation`,
      scope: active60Scope,
      scopeSummary: formatScopeSummary(active60Scope),
      status: "Active",
      dueDate: addDaysDateStr(now, 4),
      graceDays: 7,
      createdBy: "Sarah Jenkins",
      createdAt: addDaysIsoStr(now, -18, "09:00:00"),
      launchedAt: addDaysIsoStr(now, -18, "09:00:00"),
      recurrence: "Quarterly",
      lastRemindedAt: {},
      items: items60,
    },
    {
      id: closingOverdueId,
      name: `${tName} Core Infrastructure Critical Review`,
      scope: overdueClosingScope,
      scopeSummary: formatScopeSummary(overdueClosingScope),
      status: "Active",
      dueDate: addDaysDateStr(now, -4),
      graceDays: 7,
      createdBy: "Sarah Jenkins",
      createdAt: addDaysIsoStr(now, -22, "08:30:00"),
      launchedAt: addDaysIsoStr(now, -22, "08:30:00"),
      recurrence: "None",
      lastRemindedAt: {},
      items: itemsClosing,
    },
    {
      id: active90Id,
      name: `${tName} Business App & SaaS Certification`,
      scope: nearDoneScope,
      scopeSummary: formatScopeSummary(nearDoneScope),
      status: "Active",
      dueDate: addDaysDateStr(now, 10),
      graceDays: 7,
      createdBy: "Sarah Jenkins",
      createdAt: addDaysIsoStr(now, -15, "09:00:00"),
      launchedAt: addDaysIsoStr(now, -15, "09:00:00"),
      recurrence: "Quarterly",
      lastRemindedAt: {},
      items: items90,
    },
    {
      id: closedId,
      name: `Prior Quarter ${tName} Estate Certification`,
      scope: closedScope,
      scopeSummary: formatScopeSummary(closedScope),
      status: "Closed",
      dueDate: addDaysDateStr(now, -35),
      graceDays: 7,
      createdBy: "Priya Sharma",
      createdAt: addDaysIsoStr(now, -60, "08:00:00"),
      launchedAt: addDaysIsoStr(now, -60, "08:00:00"),
      closedAt: addDaysIsoStr(now, -30, "18:00:00"),
      recurrence: "Quarterly",
      items: itemsClosed,
    },
    draftCampaign,
    {
      id: cancelledId,
      name: `${tName} Mid-Cycle Cloud DB Audit`,
      scope: cancelledScope,
      scopeSummary: formatScopeSummary(cancelledScope),
      status: "Cancelled",
      dueDate: addDaysDateStr(now, -10),
      graceDays: 7,
      createdBy: "Sarah Jenkins",
      createdAt: addDaysIsoStr(now, -25, "09:00:00"),
      launchedAt: addDaysIsoStr(now, -25, "09:00:00"),
      cancelledAt: addDaysIsoStr(now, -14, "11:00:00"),
      cancelReason,
      recurrence: "None",
      items: rawCancelled,
    },
  ];
}
