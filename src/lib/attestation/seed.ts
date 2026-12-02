import {
  formatScopeSummary,
  generateCampaignItems,
  resolveTenantId,
} from "./selectors";
import type { AttestationCampaign, AttestationItem, CampaignScope } from "./types";
import type { CIItem } from "../../types/cmdb";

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

/**
 * Deterministically builds 3 realistic campaigns (1 Active with mixed outcomes & overdue items,
 * 1 Closed with Unattested items, 1 Draft) from a tenant's real seeded CIs.
 */
export function buildSeededCampaignsForTenant(
  tenantNameOrId: string,
  tenantCIs: CIItem[]
): AttestationCampaign[] {
  const tenantId = resolveTenantId(tenantNameOrId);
  const pfx = tenantNumericPrefix(tenantId);
  const tName = tenantLabel(tenantId);

  const activeScope: CampaignScope = {
    tenantId,
    ciClasses: [],
    environments: ["Production"],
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

  const activeCampId = `ATC-2026-${pfx}01`;
  const closedCampId = `ATC-2026-${pfx}02`;
  const draftCampId = `ATC-2027-${pfx}03`;

  const prodMatched = (tenantCIs || []).filter(
    (c) =>
      c.environment === "Production" &&
      c.lifecycleStatus !== "Retired" &&
      c.lifecycleStatus !== "Decommissioning"
  );
  const fallbackMatched = (tenantCIs || []).filter(
    (c) =>
      c.lifecycleStatus !== "Retired" &&
      c.lifecycleStatus !== "Decommissioning"
  );

  const activeCIs = prodMatched.length > 0 ? prodMatched : fallbackMatched;
  const closedCIs = fallbackMatched;

  // 1. Active campaign (dueDate 2026-11-28 -> overdue Pending items on 2026-12-02, within 7d grace)
  const rawActiveItems = generateCampaignItems(
    activeCampId,
    activeCIs,
    [],
    "David Chen",
    "2026-11-01T09:00:00Z"
  );

  const ciById = new Map(activeCIs.map((c) => [c.id, c]));

  const activeItems: AttestationItem[] = rawActiveItems.map((item, idx) => {
    const ci = ciById.get(item.ciId);
    const total = rawActiveItems.length;

    // Seed mixed realistic states across tenant items:
    // Last few items stay Pending (and therefore Overdue relative to 2026-11-28)
    // Plus explicit Submitted Changed, Retire, and NotMine items for Review Responses & My Tasks
    if (idx === 1 && total >= 3) {
      const oldSg = ci?.supportGroup || "Core Infrastructure & Cloud Ops";
      const newSg =
        oldSg === "Platform Reliability Engineering"
          ? "Core Infrastructure & Cloud Ops"
          : "Platform Reliability Engineering";
      return {
        ...item,
        status: "Submitted",
        outcome: "Changed",
        comments: "Support team shifted after Q4 SRE rotation.",
        proposedChanges: {
          supportGroup: { oldValue: oldSg, newValue: newSg },
        },
        submittedBy: item.assignedOwner,
        submittedAt: "2026-11-22T14:15:00Z",
        history: [
          ...item.history,
          {
            at: "2026-11-22T14:15:00Z",
            actor: item.assignedOwner,
            action: "submitted_Changed",
            note: `Proposed supportGroup -> ${newSg}`,
          },
        ],
      };
    }

    if (idx === 2 && total >= 4) {
      return {
        ...item,
        status: "Submitted",
        outcome: "Retire",
        comments: "Legacy workload migrated to consolidated cluster; ready to decommission.",
        retireRequest: {
          dependents: [],
          changeRecordId: "CHG-204811",
        },
        submittedBy: item.assignedOwner,
        submittedAt: "2026-11-24T10:30:00Z",
        history: [
          ...item.history,
          {
            at: "2026-11-24T10:30:00Z",
            actor: item.assignedOwner,
            action: "submitted_Retire",
            note: "Change record CHG-204811 attached",
          },
        ],
      };
    }

    if (idx === 3 && total >= 5) {
      return {
        ...item,
        status: "Submitted",
        outcome: "NotMine",
        comments: "Transferred ownership to Cloud Platform team.",
        reassignTo: "Sarah Jenkins",
        submittedBy: item.assignedOwner,
        submittedAt: "2026-11-25T16:40:00Z",
        history: [
          ...item.history,
          {
            at: "2026-11-25T16:40:00Z",
            actor: item.assignedOwner,
            action: "submitted_NotMine",
            note: "Suggested reassignTo: Sarah Jenkins",
          },
        ],
      };
    }

    // Confirmed (auto-approved) for early items, Pending (overdue) for tail items
    if (idx === 0 || (idx > 3 && idx < Math.max(4, Math.floor(total * 0.65)))) {
      return {
        ...item,
        status: "Approved",
        outcome: "Confirmed",
        comments: "Verified live ownership, SLA criticality, and telemetry heartbeat.",
        submittedBy: item.assignedOwner,
        submittedAt: "2026-11-18T11:20:00Z",
        decidedBy: "Auto-Approved (Confirmed)",
        decidedAt: "2026-11-18T11:20:00Z",
        history: [
          ...item.history,
          {
            at: "2026-11-18T11:20:00Z",
            actor: item.assignedOwner,
            action: "confirmed_auto_approved",
            note: "Confirmed accurate",
          },
        ],
      };
    }

    return item;
  });

  // 2. Closed campaign (with Unattested items left unverified when closed)
  const rawClosedItems = generateCampaignItems(
    closedCampId,
    closedCIs,
    [],
    "Priya Sharma",
    "2026-09-01T08:00:00Z"
  );

  const closedItems: AttestationItem[] = rawClosedItems.map((item, idx) => {
    const leaveUnattested =
      rawClosedItems.length > 2 && idx >= Math.max(1, rawClosedItems.length - 2);
    if (leaveUnattested) {
      return {
        ...item,
        status: "Unattested",
        outcome: null,
        history: [
          ...item.history,
          {
            at: "2026-10-05T18:00:00Z",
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
      comments: "Q3 quarterly sign-off completed.",
      submittedBy: item.assignedOwner,
      submittedAt: "2026-09-22T15:00:00Z",
      decidedBy: "Auto-Approved (Confirmed)",
      decidedAt: "2026-09-22T15:00:00Z",
      history: [
        ...item.history,
        {
          at: "2026-09-22T15:00:00Z",
          actor: item.assignedOwner,
          action: "confirmed_auto_approved",
        },
      ],
    };
  });

  return [
    {
      id: activeCampId,
      name: `Q4 2026 ${tName} Production Attestation`,
      scope: activeScope,
      scopeSummary: formatScopeSummary(activeScope),
      status: "Active",
      dueDate: "2026-11-28",
      graceDays: 7,
      createdBy: "David Chen",
      createdAt: "2026-11-01T09:00:00Z",
      launchedAt: "2026-11-01T09:00:00Z",
      recurrence: "Quarterly",
      lastRemindedAt: {},
      items: activeItems,
    },
    {
      id: closedCampId,
      name: `Q3 2026 ${tName} Estate Certification`,
      scope: closedScope,
      scopeSummary: formatScopeSummary(closedScope),
      status: "Closed",
      dueDate: "2026-09-30",
      graceDays: 7,
      createdBy: "Priya Sharma",
      createdAt: "2026-09-01T08:00:00Z",
      launchedAt: "2026-09-01T08:00:00Z",
      closedAt: "2026-10-05T18:00:00Z",
      recurrence: "Quarterly",
      items: closedItems,
    },
    {
      id: draftCampId,
      name: `Q1 2027 ${tName} SOC2 Scope Prep`,
      scope: draftScope,
      scopeSummary: formatScopeSummary(draftScope),
      status: "Draft",
      dueDate: "2027-03-15",
      graceDays: 7,
      createdBy: "Sarah Jenkins",
      createdAt: "2026-11-29T10:00:00Z",
      recurrence: "None",
      items: [],
    },
  ];
}
