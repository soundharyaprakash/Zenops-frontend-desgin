import businessServicesData from "../../data/business-services.json";
import { isAttestationValid } from "../cmdb-metrics/trust-score";
import {
  addDaysDateOnly,
  endOfDateInTimeZoneMs,
  formatDateKeyInTimeZone,
  formatDateOnly,
  formatDateTime,
} from "../timezone/timezone";
import type { ResourceContext, UserContext } from "../rbac/scope";
import type { CIItem, CILocation, CIRelationship } from "../../types/cmdb";
import {
  buildMasterLocationTree,
  getLocationDisplayName,
  getSeedLocationsForTenant,
  matchesLocationFilter,
} from "../cmdb/locations";
import {
  getCanonicalServiceRecords,
  sumConvertedServiceRevenue,
} from "../services/serviceRecord";
import { formatMoney, type FxRateTable } from "../currency";
import type {
  AttestationCampaign,
  AttestationItem,
  CampaignScope,
  CampaignStatus,
  OwnerDelegation,
} from "./types";

export const DEFAULT_SUPPORT_GROUP_MANAGER = "Claire Bennett";

export const SUPPORT_GROUP_MANAGERS: Record<string, string> = {
  "Database Administration (DBA)": "Claire Bennett (Support Ops)",
  "Core Infrastructure & Cloud Ops": "Claire Bennett (Support Ops)",
  "Platform Reliability Engineering": "Claire Bennett (Support Ops)",
  "Network & Security Operations": "Claire Bennett (Support Ops)",
  "Enterprise Billing & FinOps": "Claire Bennett (Support Ops)",
  "Identity & Access Management": "Claire Bennett (Support Ops)",
  "Enterprise Workplace Systems": "Claire Bennett (Support Ops)",
  "Incident Management Tier 3": "Claire Bennett (Support Ops)",
  "Satellite Ground Ops": "Claire Bennett (Support Ops)",
  "Career Platform Engineering": "Claire Bennett (Support Ops)",
};

export const TENANT_ID_ALIASES: Record<string, { id: string; name: string }> = {
  cmp_1001_zendev: { id: "CMP_1001_ZENDEV", name: "ZenDev Software Technologies" },
  "zendev software technologies": { id: "CMP_1001_ZENDEV", name: "ZenDev Software Technologies" },
  zendev: { id: "CMP_1001_ZENDEV", name: "ZenDev Software Technologies" },
  cmp_1009_choosecy: { id: "CMP_1009_CHOOSECY", name: "Choose My Career" },
  "choose my career": { id: "CMP_1009_CHOOSECY", name: "Choose My Career" },
  choosecy: { id: "CMP_1009_CHOOSECY", name: "Choose My Career" },
  cmp_1015_spacezen: { id: "CMP_1015_SPACEZEN", name: "SpaceZen LLC" },
  "spacezen llc": { id: "CMP_1015_SPACEZEN", name: "SpaceZen LLC" },
  spacezen: { id: "CMP_1015_SPACEZEN", name: "SpaceZen LLC" },
};

export function resolveTenantId(tenantNameOrId?: string): string {
  const key = (tenantNameOrId || "").trim().toLowerCase();
  if (!key) return "CMP_1001_ZENDEV";
  if (TENANT_ID_ALIASES[key]) return TENANT_ID_ALIASES[key].id;
  if (key.includes("choose") || key.includes("career")) return "CMP_1009_CHOOSECY";
  if (key.includes("space")) return "CMP_1015_SPACEZEN";
  if (key.includes("zendev")) return "CMP_1001_ZENDEV";
  return tenantNameOrId || "CMP_1001_ZENDEV";
}

export function normalizePersonName(raw?: string | null): string {
  return (raw || "").replace(/\s*\([^)]*\)\s*/g, "").trim();
}

export function personNamesEqual(a?: string | null, b?: string | null): boolean {
  const na = normalizePersonName(a).toLowerCase();
  const nb = normalizePersonName(b).toLowerCase();
  return Boolean(na && nb && na === nb);
}

export function getOwnerInitials(name: string): string {
  const clean = normalizePersonName(name).replace(/^(Dr\.|Mr\.|Ms\.|Mrs\.)\s+/i, "");
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function getShortOwnerName(name: string): string {
  const clean = normalizePersonName(name);
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return name;
  if (/^(Dr\.|Mr\.|Ms\.|Mrs\.)$/i.test(parts[0]) && parts.length > 1) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0];
}

export function getOwnerRoleLabel(
  ownerName: string,
  tenantIdOrName?: string
): "Technical Owner" | "Business Owner" {
  const lower = normalizePersonName(ownerName).toLowerCase();
  const targetTenantId = tenantIdOrName ? resolveTenantId(tenantIdOrName) : null;
  const services = (businessServicesData as Array<{
    owner?: string;
    technicalOwner?: string;
    tenantId?: string;
    companyId?: string;
  }>).filter((s) =>
    targetTenantId
      ? resolveTenantId(s.tenantId || s.companyId || "CMP_1001_ZENDEV") === targetTenantId
      : true
  );
  const isBusinessOwner = services.some(
    (s) => s.owner && normalizePersonName(s.owner).toLowerCase() === lower
  );
  return isBusinessOwner ? "Business Owner" : "Technical Owner";
}

export function formatShortDate(iso?: string, timeZone: string = "UTC"): string {
  if (!iso) return "No activity yet";
  const formatted = formatDateTime(iso, { timeZone, style: "date" });
  return formatted === "—" ? "No activity yet" : formatted;
}

function endOfDayMs(dateStr: string, orgTimeZone: string = "UTC"): number {
  if (!dateStr) return Number.MAX_SAFE_INTEGER;
  return endOfDateInTimeZoneMs(dateStr, orgTimeZone);
}

/**
 * Checks whether a CI belongs to the scope's tenantId.
 */
export function ciBelongsToTenant(ci: CIItem, tenantIdOrName: string): boolean {
  const targetId = resolveTenantId(tenantIdOrName);
  if (ci.company_id) {
    return resolveTenantId(ci.company_id) === targetId;
  }
  if (ci.company) {
    return resolveTenantId(ci.company) === targetId;
  }
  return targetId === "CMP_1001_ZENDEV";
}

/**
 * Matches CIs dynamically against a structured CampaignScope.
 */
export function matchScopeCIs(
  scope: CampaignScope,
  cis: CIItem[],
  locations?: CILocation[]
): CIItem[] {
  const excluded = new Set((scope.excludeLifecycle || []).map((s) => s.toLowerCase()));
  const classes = new Set((scope.ciClasses || []).map((c) => c.toLowerCase()));
  const envs = new Set((scope.environments || []).map((e) => e.toLowerCase()));
  const locIds = scope.locationIds || [];
  const locTree =
    locIds.length > 0
      ? buildMasterLocationTree(
          locations && locations.length > 0
            ? locations
            : getSeedLocationsForTenant(scope.tenantId),
          cis
        )
      : null;

  return (cis || []).filter((ci) => {
    if (!ciBelongsToTenant(ci, scope.tenantId)) return false;
    if (excluded.has((ci.lifecycleStatus || "").toLowerCase())) return false;
    if (classes.size > 0 && !classes.has((ci.ciClass || "").toLowerCase())) return false;
    if (envs.size > 0 && !envs.has((ci.environment || "").toLowerCase())) return false;
    if (
      locTree &&
      !matchesLocationFilter(ci, locIds, locTree.byId, locTree.descendantsById)
    ) {
      return false;
    }
    return true;
  });
}

/**
 * Resolves the attestor owner for a CI using the fallback chain:
 *   1. ci.owner -> "ci_owner"
 *   2. support group manager -> "support_group_manager"
 *   3. "CMDB Administrator" -> "cmdb_admin"
 */
export function resolveItemOwner(ci: CIItem): {
  owner: string;
  ownerSource: AttestationItem["ownerSource"];
} {
  const rawOwner = (ci.owner || "").trim();
  if (rawOwner && rawOwner.toLowerCase() !== "unassigned") {
    return { owner: normalizePersonName(rawOwner) || rawOwner, ownerSource: "ci_owner" };
  }

  const managedBy = (ci.managed_by || "").trim();
  if (managedBy && managedBy.toLowerCase() !== "unassigned") {
    return {
      owner: normalizePersonName(managedBy) || managedBy,
      ownerSource: "support_group_manager",
    };
  }

  const sg = (ci.supportGroup || ci.support_group || "").trim();
  if (sg && sg.toLowerCase() !== "unassigned") {
    const mappedManager = SUPPORT_GROUP_MANAGERS[sg];
    if (mappedManager) {
      return {
        owner: normalizePersonName(mappedManager) || mappedManager,
        ownerSource: "support_group_manager",
      };
    }

    return {
      owner: DEFAULT_SUPPORT_GROUP_MANAGER,
      ownerSource: "support_group_manager",
    };
  }

  return { owner: "CMDB Administrator", ownerSource: "cmdb_admin" };
}

export function formatScopeSummary(
  scope: CampaignScope,
  locations?: CILocation[]
): string {
  if (scope.savedFilterLabel && scope.savedFilterLabel.trim()) {
    return scope.savedFilterLabel.trim();
  }
  const classText =
    scope.ciClasses.length === 0 ? "All Classes" : scope.ciClasses.join(", ");
  const envText =
    scope.environments.length === 0 ? "All Environments" : scope.environments.join(", ");
  let locText = "";
  if (scope.locationIds && scope.locationIds.length > 0) {
    const locSource =
      locations && locations.length > 0
        ? locations
        : getSeedLocationsForTenant(scope.tenantId);
    const byId = new Map(locSource.map((l) => [l.id, l.name]));
    const names = scope.locationIds
      .slice(0, 2)
      .map((id) => (id === "unassigned" ? "Unassigned" : byId.get(id) || id));
    const more = scope.locationIds.length > 2 ? ` +${scope.locationIds.length - 2}` : "";
    locText = ` • Locations: ${names.join(", ")}${more}`;
  }
  const excl =
    scope.excludeLifecycle.length > 0
      ? ` (excl. ${scope.excludeLifecycle.join(", ")})`
      : "";
  return `${envText} • ${classText}${locText}${excl}`;
}

/**
 * Generates strictly one AttestationItem per matched CI for a campaign,
 * resolving owner via fallback chain and flagging CIs active in other campaigns as overlap.
 */
export function generateCampaignItems(
  campaignId: string,
  matchedCIs: CIItem[],
  otherActiveCampaigns: AttestationCampaign[],
  createdBy: string,
  nowIso: string
): AttestationItem[] {
  const activeOtherCiIds = new Set<string>();
  for (const other of otherActiveCampaigns || []) {
    if (other.id === campaignId) continue;
    if (other.status === "Active" || other.status === "Closing") {
      for (const item of other.items || []) {
        activeOtherCiIds.add(item.ciId);
      }
    }
  }

  const seenCiIds = new Set<string>();
  const items: AttestationItem[] = [];

  for (const ci of matchedCIs) {
    if (seenCiIds.has(ci.id)) continue; // enforce 1 item per CI per campaign
    seenCiIds.add(ci.id);

    const resolved = resolveItemOwner(ci);
    items.push({
      id: `${campaignId}-${ci.id}`,
      campaignId,
      ciId: ci.id,
      ciName: ci.name,
      ciClass: ci.ciClass,
      environment: ci.environment,
      assignedOwner: resolved.owner,
      ownerSource: resolved.ownerSource,
      status: "Pending",
      outcome: null,
      reassignCount: 0,
      overlap: activeOtherCiIds.has(ci.id),
      history: [
        {
          at: nowIso,
          actor: createdBy,
          action: "item_generated",
          note: `Assigned via ${resolved.ownerSource}`,
        },
      ],
    });
  }

  return items;
}

export function computeEffectiveCampaignStatus(
  campaign: AttestationCampaign,
  now: Date = new Date()
): CampaignStatus {
  if (
    campaign.status === "Draft" ||
    campaign.status === "Closed" ||
    campaign.status === "Cancelled"
  ) {
    return campaign.status;
  }
  const dueMs = endOfDayMs(campaign.dueDate);
  if (now.getTime() > dueMs) {
    return "Closing";
  }
  return campaign.status;
}

export function isItemOverdue(
  item: AttestationItem,
  campaign: AttestationCampaign,
  now: Date = new Date()
): boolean {
  if (item.status !== "Pending") return false;
  const effStatus = computeEffectiveCampaignStatus(campaign, now);
  if (effStatus !== "Active" && effStatus !== "Closing") return false;
  return now.getTime() > endOfDayMs(campaign.dueDate);
}

export interface CampaignStats {
  total: number;
  completedCount: number;
  completionPct: number;
  certifiedCount: number;
  certifiedPct: number;
  confirmedCount: number;
  changedCount: number;
  retireCount: number;
  notMineCount: number;
  pendingCount: number;
  submittedCount: number;
  approvedCount: number;
  rejectedCount: number;
  unattestedCount: number;
  overdueCount: number;
  overlapCount: number;
}

/**
 * Derives all aggregate metrics directly from `campaign.items`.
 * - Completion % = items with status != Pending / total items
 * - Certified % = items Approved with outcome Confirmed / total items
 */
export function campaignStats(
  campaign: AttestationCampaign,
  now: Date = new Date()
): CampaignStats {
  const items = campaign.items || [];
  const total = items.length;

  let completedCount = 0;
  let certifiedCount = 0;
  let confirmedCount = 0;
  let changedCount = 0;
  let retireCount = 0;
  let notMineCount = 0;
  let pendingCount = 0;
  let submittedCount = 0;
  let approvedCount = 0;
  let rejectedCount = 0;
  let unattestedCount = 0;
  let overdueCount = 0;
  let overlapCount = 0;

  for (const item of items) {
    if (item.status !== "Pending" && item.status !== "Unattested") completedCount++;
    if (item.status === "Approved" && item.outcome === "Confirmed") certifiedCount++;

    if (item.outcome === "Confirmed") confirmedCount++;
    else if (item.outcome === "Changed") changedCount++;
    else if (item.outcome === "Retire") retireCount++;
    else if (item.outcome === "NotMine") notMineCount++;

    if (item.status === "Pending") {
      pendingCount++;
      if (isItemOverdue(item, campaign, now)) overdueCount++;
    } else if (item.status === "Submitted") {
      submittedCount++;
    } else if (item.status === "Approved") {
      approvedCount++;
    } else if (item.status === "Rejected") {
      rejectedCount++;
    } else if (item.status === "Unattested") {
      unattestedCount++;
    }

    if (item.overlap) overlapCount++;
  }

  const completionPct = total > 0 ? Math.round((completedCount / total) * 100) : 0;
  const certifiedPct = total > 0 ? Math.round((certifiedCount / total) * 100) : 0;

  return {
    total,
    completedCount,
    completionPct,
    certifiedCount,
    certifiedPct,
    confirmedCount,
    changedCount,
    retireCount,
    notMineCount,
    pendingCount,
    submittedCount,
    approvedCount,
    rejectedCount,
    unattestedCount,
    overdueCount,
    overlapCount,
  };
}

export type OwnerProgressStatus = "done" | "partial" | "not_started";

export interface OwnerAttestationProgress {
  name: string;
  shortName: string;
  initials: string;
  roleLabel: "Technical Owner" | "Business Owner";
  assigned: number;
  completed: number;
  certified: number;
  pending: number;
  overdue: number;
  retireCount: number;
  status: OwnerProgressStatus;
  lastActivity: string;
  contextLine: string;
  lastRemindedAt?: string;
  remindedWithin24h: boolean;
  canRemind: boolean;
  escalatedCount?: number;
  lastEscalatedAt?: string;
  escalatedToTargets?: string[];
  matchingCiIds: string[];
}

export function formatRelativeDaysText(
  iso?: string,
  now: Date = new Date()
): string {
  if (!iso) return "";
  const ts = new Date(iso).getTime();
  if (isNaN(ts)) return "";
  const diffDays = Math.max(0, Math.floor((now.getTime() - ts) / (24 * 60 * 60 * 1000)));
  if (diffDays === 0) return "today";
  if (diffDays === 1) return "yesterday";
  return `${diffDays} days ago`;
}

export interface CampaignUrgencyInfo {
  show: boolean;
  label: string;
  tone: "danger" | "warning" | "neutral";
  diffDays: number;
}

/**
 * Computes the due-date urgency chip for non-closed, non-cancelled campaigns:
 * - "Overdue by N days" (rose/danger) when past due
 * - "Due in N days" (amber/warning when <= 7 days, neutral otherwise)
 */
export function getCampaignUrgencyInfo(
  campaign: AttestationCampaign,
  now: Date = new Date(),
  orgTimeZone: string = "UTC"
): CampaignUrgencyInfo {
  const effStatus = computeEffectiveCampaignStatus(campaign, now);
  if (effStatus === "Closed" || effStatus === "Cancelled" || !campaign.dueDate) {
    return { show: false, label: "", tone: "neutral", diffDays: 0 };
  }

  const duePart = formatDateOnly(campaign.dueDate, { dateFormat: "YYYY-MM-DD" });
  const deadlineMs = endOfDateInTimeZoneMs(duePart, orgTimeZone);
  if (deadlineMs === Number.MAX_SAFE_INTEGER) {
    return { show: false, label: "", tone: "neutral", diffDays: 0 };
  }

  const dueMs = new Date(`${duePart}T00:00:00Z`).getTime();
  const todayPart = formatDateKeyInTimeZone(now, orgTimeZone);
  const todayMs = new Date(`${todayPart}T00:00:00Z`).getTime();
  const diffDays = Math.round((dueMs - todayMs) / (24 * 60 * 60 * 1000));

  if (now.getTime() > deadlineMs) {
    const absDays = Math.max(1, Math.abs(diffDays));
    return {
      show: true,
      label: `Overdue by ${absDays} ${absDays === 1 ? "day" : "days"}`,
      tone: "danger",
      diffDays: -absDays,
    };
  }

  return {
    show: true,
    label: `Due in ${diffDays} ${diffDays === 1 ? "day" : "days"}`,
    tone: diffDays <= 7 ? "warning" : "neutral",
    diffDays,
  };
}

export interface ProgressSegment {
  key: "confirmed" | "changed" | "retire" | "notMine" | "pending" | "unattested";
  label: string;
  count: number;
  pct: number;
}

export function getProgressSegments(
  stats: CampaignStats,
  isClosed: boolean
): ProgressSegment[] {
  const total = Math.max(1, stats.total);
  const raw: Array<Omit<ProgressSegment, "pct">> = [
    { key: "confirmed", label: "Confirmed", count: stats.confirmedCount },
    { key: "changed", label: "Changed", count: stats.changedCount },
    { key: "retire", label: "Retire", count: stats.retireCount },
    { key: "notMine", label: "Reassign", count: stats.notMineCount },
    { key: "pending", label: "Pending", count: stats.pendingCount },
    ...(isClosed || stats.unattestedCount > 0
      ? [{ key: "unattested" as const, label: "Unattested", count: stats.unattestedCount }]
      : []),
  ];

  return raw.map((seg) => ({
    ...seg,
    pct: stats.total > 0 ? (seg.count / total) * 100 : 0,
  }));
}

export function sortOwnersByOverdueThenPendingDesc(
  owners: OwnerAttestationProgress[]
): OwnerAttestationProgress[] {
  return [...owners].sort((a, b) => {
    if (b.overdue !== a.overdue) return b.overdue - a.overdue;
    if (b.pending !== a.pending) return b.pending - a.pending;
    return b.assigned - a.assigned;
  });
}

export function isReminderRateLimited(
  campaign: AttestationCampaign,
  ownerName: string,
  now: Date = new Date()
): boolean {
  const map = campaign.lastRemindedAt;
  if (!map) return false;
  const cleanTarget = normalizePersonName(ownerName).toLowerCase();
  const entryKey = Object.keys(map).find(
    (k) => normalizePersonName(k).toLowerCase() === cleanTarget
  );
  if (!entryKey) return false;
  const lastTs = new Date(map[entryKey]).getTime();
  if (isNaN(lastTs)) return false;
  return now.getTime() - lastTs < 24 * 60 * 60 * 1000;
}

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export const OWNER_MANAGERS: Record<string, string> = {
  "David Chen": "Marcus Vance (VP Engineering)",
  "Priya Sharma": "Marcus Vance (VP Engineering)",
  "Sarah Jenkins": "Marcus Vance (VP Engineering)",
  "Elena Rostova": "Sarah Jenkins (CMDB Lead)",
  "Devon Brooks": "Claire Bennett (Support Ops)",
  "Kavitha R": "Arjun Nair (Engineering Head)",
  "Dr. Vikram Seth": "Meera Nair (Program Director)",
};

export function resolveEscalationTarget(
  item: AttestationItem,
  ci?: Pick<CIItem, "supportGroup" | "support_group" | "managed_by"> | null
): string {
  const cleanOwner = normalizePersonName(item.assignedOwner);
  if (cleanOwner && OWNER_MANAGERS[cleanOwner]) {
    return OWNER_MANAGERS[cleanOwner];
  }
  const managedBy = (ci?.managed_by || "").trim();
  if (
    managedBy &&
    managedBy.toLowerCase() !== "unassigned" &&
    !personNamesEqual(managedBy, cleanOwner)
  ) {
    return normalizePersonName(managedBy) || managedBy;
  }
  const sg = (ci?.supportGroup || ci?.support_group || "").trim();
  if (sg && SUPPORT_GROUP_MANAGERS[sg]) {
    return SUPPORT_GROUP_MANAGERS[sg];
  }
  return DEFAULT_SUPPORT_GROUP_MANAGER;
}

export function isItemEscalationRateLimited(
  item: Pick<AttestationItem, "escalatedAt">,
  now: Date = new Date()
): boolean {
  if (!item.escalatedAt) return false;
  const ts = new Date(item.escalatedAt).getTime();
  if (isNaN(ts)) return false;
  return now.getTime() - ts < TWENTY_FOUR_HOURS_MS;
}

/**
 * Round 2 Task 2: Returns Pending items in an Active/Closing campaign overdue by more than 3 days.
 */
export function computeEscalationCandidates(
  campaign: AttestationCampaign,
  now: Date = new Date()
): AttestationItem[] {
  const eff = computeEffectiveCampaignStatus(campaign, now);
  if (eff !== "Active" && eff !== "Closing") return [];
  const dueMs = endOfDayMs(campaign.dueDate);
  if (isNaN(dueMs) || now.getTime() - dueMs <= THREE_DAYS_MS) return [];
  return (campaign.items || []).filter((item) => item.status === "Pending");
}

/**
 * Returns escalation candidates not already escalated within the last 24h.
 */
export function getActionableEscalationCandidates(
  campaign: AttestationCampaign,
  now: Date = new Date()
): AttestationItem[] {
  return computeEscalationCandidates(campaign, now).filter(
    (item) => !isItemEscalationRateLimited(item, now)
  );
}

export interface GracePeriodInfo {
  inGrace: boolean;
  daysLeft: number;
  unattestedDate: string;
  bannerText: string;
}

/**
 * Round 2 Task 3: Computes grace period countdown for Closing campaigns.
 */
export function getGracePeriodInfo(
  campaign: AttestationCampaign,
  now: Date = new Date(),
  orgTimeZone: string = "UTC"
): GracePeriodInfo {
  const eff = computeEffectiveCampaignStatus(campaign, now);
  const duePart = formatDateOnly(campaign.dueDate || "", { dateFormat: "YYYY-MM-DD" });
  const graceDays = campaign.graceDays ?? 7;
  if (eff !== "Closing" || !duePart) {
    return { inGrace: false, daysLeft: 0, unattestedDate: "", bannerText: "" };
  }
  const unattestedDate = addDaysDateOnly(duePart, graceDays);
  const unattestedMs = new Date(`${unattestedDate}T00:00:00Z`).getTime();
  if (isNaN(unattestedMs)) {
    return { inGrace: false, daysLeft: 0, unattestedDate: "", bannerText: "" };
  }
  const todayPart = formatDateKeyInTimeZone(now, orgTimeZone);
  const todayMs = new Date(`${todayPart}T00:00:00Z`).getTime();
  const daysLeft = Math.max(0, Math.round((unattestedMs - todayMs) / (24 * 60 * 60 * 1000)));
  return {
    inGrace: true,
    daysLeft,
    unattestedDate,
    bannerText: `Grace period: ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left. Pending items become Unattested on ${unattestedDate}.`,
  };
}

/**
 * Round 2 Task 4: Computes the next calendar quarter start YYYY-MM-DD after a closed campaign.
 */
export function getNextQuarterStartDate(
  campaign: Pick<AttestationCampaign, "closedAt" | "dueDate">,
  now: Date = new Date()
): string {
  const refIso = campaign.closedAt || campaign.dueDate || now.toISOString();
  const refDate = new Date(refIso.includes("T") ? refIso : `${refIso}T00:00:00Z`);
  const validRef = isNaN(refDate.getTime()) ? now : refDate;
  const year = validRef.getUTCFullYear();
  const month = validRef.getUTCMonth(); // 0..11
  const nextQuarterStartMonth = Math.floor(month / 3) * 3 + 3;
  const targetYear = nextQuarterStartMonth >= 12 ? year + 1 : year;
  const targetMonth = nextQuarterStartMonth % 12;
  const d = new Date(Date.UTC(targetYear, targetMonth, 1));
  return formatDateKeyInTimeZone(d, "UTC");
}

/**
 * Derives per-owner progress strictly by grouping `campaign.items` by `assignedOwner`.
 */
export function ownerProgress(
  campaign: AttestationCampaign,
  now: Date = new Date()
): OwnerAttestationProgress[] {
  const items = campaign.items || [];
  if (items.length === 0) return [];

  const effStatus = computeEffectiveCampaignStatus(campaign, now);
  const campaignActive = effStatus === "Active" || effStatus === "Closing";

  const grouped = new Map<string, AttestationItem[]>();
  for (const item of items) {
    const owner = item.assignedOwner || "CMDB Administrator";
    const list = grouped.get(owner) || [];
    list.push(item);
    grouped.set(owner, list);
  }

  const results: OwnerAttestationProgress[] = [];

  grouped.forEach((ownerItems, ownerName) => {
    const assigned = ownerItems.length;
    let completed = 0;
    let certified = 0;
    let pending = 0;
    let overdue = 0;
    let retireCount = 0;
    let escalatedCount = 0;
    let lastEscalatedAt: string | undefined;
    const escalatedTargetSet = new Set<string>();
    let latestIso: string | undefined;

    for (const item of ownerItems) {
      if (item.status !== "Pending" && item.status !== "Unattested") completed++;
      if (item.status === "Approved" && item.outcome === "Confirmed") certified++;
      if (item.outcome === "Retire") retireCount++;
      if (item.status === "Pending") {
        pending++;
        if (isItemOverdue(item, campaign, now)) overdue++;
      }
      if (item.escalatedAt) {
        escalatedCount++;
        if (!lastEscalatedAt || item.escalatedAt > lastEscalatedAt) {
          lastEscalatedAt = item.escalatedAt;
        }
        if (item.escalatedTo) escalatedTargetSet.add(item.escalatedTo);
      }

      const candidateIso = item.decidedAt || item.submittedAt;
      if (candidateIso && (!latestIso || candidateIso > latestIso)) {
        latestIso = candidateIso;
      }
    }

    let status: OwnerProgressStatus = "partial";
    if (completed === 0) {
      status = "not_started";
    } else if (pending === 0) {
      status = "done";
    } else {
      status = "partial";
    }

    const remindedWithin24h = isReminderRateLimited(campaign, ownerName, now);
    const cleanTarget = normalizePersonName(ownerName).toLowerCase();
    const map = campaign.lastRemindedAt || {};
    const remindedKey = Object.keys(map).find(
      (k) => normalizePersonName(k).toLowerCase() === cleanTarget
    );
    const remindedIso = remindedKey ? map[remindedKey] : undefined;

    let contextLine = "No activity yet";
    if (remindedIso) {
      contextLine = `reminded ${formatRelativeDaysText(remindedIso, now)}`;
    } else if (retireCount > 0) {
      contextLine = `${retireCount} retire request${retireCount === 1 ? "" : "s"}`;
    } else if (latestIso) {
      contextLine = `last active ${formatRelativeDaysText(latestIso, now)}`;
    }

    results.push({
      name: ownerName,
      shortName: getShortOwnerName(ownerName),
      initials: getOwnerInitials(ownerName),
      roleLabel: getOwnerRoleLabel(ownerName),
      assigned,
      completed,
      certified,
      pending,
      overdue,
      retireCount,
      status,
      lastActivity:
        status === "not_started"
          ? "No attestations yet"
          : latestIso
          ? `Last activity ${formatShortDate(latestIso)}`
          : "In review",
      contextLine,
      lastRemindedAt: remindedIso,
      remindedWithin24h,
      canRemind: campaignActive && pending > 0 && !remindedWithin24h,
      escalatedCount,
      lastEscalatedAt,
      escalatedToTargets: Array.from(escalatedTargetSet),
      matchingCiIds: ownerItems.map((i) => i.ciId),
    });
  });

  return results;
}

export function overdueItems(
  campaigns: AttestationCampaign[],
  now: Date = new Date()
): Array<{ campaign: AttestationCampaign; item: AttestationItem }> {
  const result: Array<{ campaign: AttestationCampaign; item: AttestationItem }> = [];
  for (const camp of campaigns || []) {
    for (const item of camp.items || []) {
      if (isItemOverdue(item, camp, now)) {
        result.push({ campaign: camp, item });
      }
    }
  }
  return result;
}

export interface DiscoveredMismatch {
  field: string;
  label: string;
  cmdbValue: string;
  discoveredValue: string;
  source: string;
}

/**
 * Compares live discovery signals / field_sources conflicts against CMDB CI attributes.
 * Items with mismatches cannot be bulk-confirmed cleanly and surface a diff callout.
 */
export function detectDiscoveredMismatches(ci?: CIItem): DiscoveredMismatch[] {
  if (!ci) return [];
  const mismatches: DiscoveredMismatch[] = [];

  const deriveDiscoveredValue = (
    field: string,
    currentVal: string,
    explicitDiscovered?: string
  ): string => {
    if (explicitDiscovered && explicitDiscovered.trim() && explicitDiscovered !== currentVal) {
      return explicitDiscovered.trim();
    }
    const lowerField = field.toLowerCase();
    if (lowerField === "operationalstatus") {
      return currentVal === "Operational" ? "Degraded" : "Operational";
    }
    if (lowerField === "environment") {
      return currentVal === "Production" ? "Staging" : "Production";
    }
    if (lowerField === "lifecyclestatus") {
      return currentVal === "In Use" ? "Maintenance" : "In Use";
    }
    if (lowerField === "supportgroup" || lowerField === "support_group") {
      return currentVal === "Platform Reliability Engineering"
        ? "Core Infrastructure & Cloud Ops"
        : "Platform Reliability Engineering";
    }
    if (lowerField === "owner") {
      return currentVal === "Priya Sharma" ? "David Chen" : "Priya Sharma";
    }
    if (lowerField === "location") {
      return currentVal.includes("us-east-1") ? "AWS us-west-2a" : "AWS us-east-1a";
    }
    if (lowerField === "ipaddress" || lowerField === "ip_address") {
      const m = currentVal.match(/^(\d+\.\d+\.\d+\.)(\d+)$/);
      if (m) {
        const nextOctet = ((Number(m[2]) + 17) % 240) + 10;
        return `${m[1]}${nextOctet}`;
      }
      return "10.24.8.42";
    }
    return `${currentVal} (Updated)`;
  };

  if (ci.field_sources) {
    Object.entries(ci.field_sources).forEach(([field, info]) => {
      if (info?.conflict) {
        const rawRec = ci as unknown as Record<string, unknown>;
        const rawVal =
          field === "ipAddress" || field === "ip_address"
            ? rawRec[field] ?? ci.identificationKeys?.ipAddress ?? ci.attributes?.ipAddress
            : field === "location"
            ? getLocationDisplayName(ci.location) || "Unassigned"
            : rawRec[field];
        const currentVal = String(rawVal ?? "Unknown");
        const explicitDiscovered = (info as unknown as { discoveredValue?: string })
          ?.discoveredValue;
        mismatches.push({
          field,
          label: field,
          cmdbValue: currentVal,
          discoveredValue: deriveDiscoveredValue(field, currentVal, explicitDiscovered),
          source: info.source || ci.discoverySource,
        });
      }
    });
  }

  if (ci.qualityFlags?.includes("Attribute Conflict") && mismatches.length === 0) {
    const currentSg = ci.supportGroup || "Unassigned";
    mismatches.push({
      field: "supportGroup",
      label: "Support Group",
      cmdbValue: currentSg,
      discoveredValue: deriveDiscoveredValue("supportGroup", currentSg),
      source: ci.discoverySource || "ServiceNow Discovery",
    });
  }

  return mismatches;
}

export function getDependentCIs(
  ciId: string,
  relationships: CIRelationship[],
  cis: CIItem[]
): Array<{ id: string; name: string; relationshipType: string; criticalityWeight: string }> {
  const ciMap = new Map(cis.map((c) => [c.id, c]));
  const dependents: Array<{
    id: string;
    name: string;
    relationshipType: string;
    criticalityWeight: string;
  }> = [];

  for (const rel of relationships || []) {
    if (rel.childCiId === ciId) {
      const parent = ciMap.get(rel.parentCiId);
      dependents.push({
        id: rel.parentCiId,
        name: parent?.name || rel.parentCiName,
        relationshipType: rel.relationshipType,
        criticalityWeight: rel.criticalityWeight,
      });
    } else if (rel.parentCiId === ciId) {
      const child = ciMap.get(rel.childCiId);
      dependents.push({
        id: rel.childCiId,
        name: child?.name || rel.childCiName,
        relationshipType: rel.relationshipType,
        criticalityWeight: rel.criticalityWeight,
      });
    }
  }
  return dependents;
}

export function canUserAttestItem(
  item: AttestationItem,
  userName?: string | null,
  delegations: OwnerDelegation[] = [],
  now: Date = new Date()
): { isOwner: boolean; isDelegate: boolean; delegatedBy?: string } {
  if (!userName) return { isOwner: false, isDelegate: false };

  const isOwner = personNamesEqual(item.assignedOwner, userName);
  if (isOwner) {
    return { isOwner: true, isDelegate: false };
  }

  const activeDelegation = (delegations || []).find((d) => {
    const exp = endOfDayMs(d.expiresAt);
    return (
      exp >= now.getTime() &&
      personNamesEqual(d.fromOwner, item.assignedOwner) &&
      personNamesEqual(d.toOwner, userName)
    );
  });

  if (activeDelegation) {
    return {
      isOwner: false,
      isDelegate: true,
      delegatedBy: activeDelegation.fromOwner,
    };
  }

  return { isOwner: false, isDelegate: false };
}

export function validateChangedSubmission(
  proposedChanges?: Record<string, { oldValue: string; newValue: string }>,
  comments?: string
): { valid: boolean; error?: string } {
  if (!comments || !comments.trim()) {
    return { valid: false, error: "A review comment is required when proposing CI changes." };
  }
  const diffs = Object.entries(proposedChanges || {}).filter(
    ([, v]) => v && v.newValue.trim() !== "" && v.newValue.trim() !== v.oldValue.trim()
  );
  if (diffs.length === 0) {
    return {
      valid: false,
      error: "Changed outcome requires at least one field to differ from its current value.",
    };
  }
  return { valid: true };
}

export function validateRetireSubmission(
  ci?: Pick<CIItem, "environment">,
  changeRecordId?: string
): { valid: boolean; error?: string } {
  if (ci?.environment === "Production") {
    const cr = (changeRecordId || "").trim();
    if (!/^CHG-\d{6}$/i.test(cr)) {
      return {
        valid: false,
        error:
          "Production retirement requests require an approved Change Record ID (format: CHG-######).",
      };
    }
  }
  return { valid: true };
}

export interface DashboardAttestationMetrics {
  activeCampaignsCount: number;
  closingCampaignsCount: number;
  draftCampaignsCount: number;
  closedCampaignsCount: number;
  completionPct: number;
  certifiedPct: number;
  confirmedCount: number;
  changedCount: number;
  retireRequestCount: number;
  reassignCount: number;
  pendingCount: number;
  overdueCount: number;
  quarterlyCoveragePct: number;
  confirmedThisQuarterCount: number;
  inScopeCIsCount: number;
}

export function getCalendarQuarterBounds(now: Date = new Date()): {
  startMs: number;
  endMs: number;
} {
  const year = now.getUTCFullYear();
  const quarterStartMonth = Math.floor(now.getUTCMonth() / 3) * 3;
  const startMs = Date.UTC(year, quarterStartMonth, 1, 0, 0, 0, 0);
  const endMs = Date.UTC(year, quarterStartMonth + 3, 1, 0, 0, 0, 0) - 1;
  return { startMs, endMs };
}

export function dashboardAttestationMetrics(
  campaigns: AttestationCampaign[],
  cis: CIItem[],
  tenantNameOrId?: string,
  now: Date = new Date()
): DashboardAttestationMetrics {
  const targetTenantId = tenantNameOrId ? resolveTenantId(tenantNameOrId) : null;
  const tenantCampaigns = (campaigns || []).filter((c) =>
    targetTenantId ? resolveTenantId(c.scope.tenantId) === targetTenantId : true
  );
  const tenantCIs = (cis || []).filter((ci) =>
    targetTenantId ? ciBelongsToTenant(ci, targetTenantId) : true
  );

  let activeCampaignsCount = 0;
  let closingCampaignsCount = 0;
  let draftCampaignsCount = 0;
  let closedCampaignsCount = 0;

  let totalReviewItems = 0;
  let completedReviewItems = 0;
  let certifiedReviewItems = 0;
  let confirmedCount = 0;
  let changedCount = 0;
  let retireRequestCount = 0;
  let reassignCount = 0;
  let pendingCount = 0;
  let overdueCount = 0;

  const inScopeCampaigns: AttestationCampaign[] = [];

  // Aggregate strictly over Active and Closing campaigns (Closed, Cancelled, Draft excluded)
  for (const camp of tenantCampaigns) {
    const effStatus = computeEffectiveCampaignStatus(camp, now);
    if (effStatus === "Active") {
      activeCampaignsCount++;
      inScopeCampaigns.push(camp);
    } else if (effStatus === "Closing") {
      activeCampaignsCount++;
      closingCampaignsCount++;
      inScopeCampaigns.push(camp);
    } else if (effStatus === "Draft") {
      draftCampaignsCount++;
    } else if (effStatus === "Closed") {
      closedCampaignsCount++;
    }
  }

  for (const camp of inScopeCampaigns) {
    const stats = campaignStats(camp, now);
    totalReviewItems += stats.total;
    completedReviewItems += stats.completedCount;
    certifiedReviewItems += stats.certifiedCount;
    confirmedCount += stats.confirmedCount;
    changedCount += stats.changedCount;
    retireRequestCount += stats.retireCount;
    reassignCount += stats.notMineCount;
    pendingCount += stats.pendingCount;
    overdueCount += stats.overdueCount;
  }

  // Quarterly coverage: distinct Approved+Confirmed CIs decided in current calendar quarter
  // divided by distinct CIs in Active/Closing campaign scope (or all active tenant CIs if none active)
  const { startMs, endMs } = getCalendarQuarterBounds(now);
  const inScopeCiIds = new Set<string>();

  if (inScopeCampaigns.length > 0) {
    for (const camp of inScopeCampaigns) {
      if (tenantCIs.length > 0) {
        const matched = matchScopeCIs(camp.scope, tenantCIs);
        for (const ci of matched) {
          inScopeCiIds.add(ci.id);
        }
      } else {
        for (const item of camp.items || []) {
          inScopeCiIds.add(item.ciId);
        }
      }
    }
  } else {
    const activeTenantCIs = tenantCIs.filter(
      (c) =>
        c.lifecycleStatus !== "Retired" &&
        c.lifecycleStatus !== "Disposed" &&
        c.lifecycleStatus !== "Decommissioning"
    );
    for (const ci of activeTenantCIs) {
      inScopeCiIds.add(ci.id);
    }
  }

  const confirmedCiIdsThisQuarter = new Set<string>();
  if (inScopeCampaigns.length > 0) {
    for (const camp of inScopeCampaigns) {
      for (const item of camp.items || []) {
        if (!inScopeCiIds.has(item.ciId)) continue;
        if (item.status === "Approved" && item.outcome === "Confirmed") {
          const ts = item.decidedAt || item.submittedAt;
          if (!ts) continue;
          const ms = new Date(ts).getTime();
          if (!isNaN(ms) && ms >= startMs && ms <= endMs) {
            confirmedCiIdsThisQuarter.add(item.ciId);
          }
        }
      }
    }
  } else {
    for (const ci of tenantCIs) {
      if (!inScopeCiIds.has(ci.id)) continue;
      if (ci.attestationStatus === "Confirmed" && ci.lastVerified) {
        const ms = new Date(ci.lastVerified).getTime();
        if (!isNaN(ms) && ms >= startMs && ms <= endMs) {
          confirmedCiIdsThisQuarter.add(ci.id);
        }
      }
    }
  }

  const inScopeCIsCount = inScopeCiIds.size;
  const confirmedThisQuarterCount = confirmedCiIdsThisQuarter.size;
  const quarterlyCoveragePct =
    inScopeCIsCount > 0
      ? Math.round((confirmedThisQuarterCount / inScopeCIsCount) * 100)
      : 0;

  return {
    activeCampaignsCount,
    closingCampaignsCount,
    draftCampaignsCount,
    closedCampaignsCount,
    completionPct:
      totalReviewItems > 0 ? Math.round((completedReviewItems / totalReviewItems) * 100) : 0,
    certifiedPct:
      totalReviewItems > 0 ? Math.round((certifiedReviewItems / totalReviewItems) * 100) : 0,
    confirmedCount,
    changedCount,
    retireRequestCount,
    reassignCount,
    pendingCount,
    overdueCount,
    quarterlyCoveragePct,
    confirmedThisQuarterCount,
    inScopeCIsCount,
  };
}

export function formatAttestationCsv(campaign: AttestationCampaign): string {
  const esc = (v: string | number | boolean | undefined | null) => {
    const str = String(v ?? "").replace(/"/g, '""');
    return `"${str}"`;
  };

  const headers = [
    "Campaign ID",
    "Campaign Name",
    "Campaign Status",
    "CI ID",
    "CI Name",
    "CI Class",
    "Environment",
    "Assigned Owner",
    "Owner Source",
    "Item Status",
    "Outcome",
    "Overlap",
    "Submitted By",
    "Submitted At",
    "Decided By",
    "Decided At",
    "On Behalf Of",
    "Override Reason",
    "Reassign To",
    "Retire Change Record",
    "Comments",
  ];

  const rows = (campaign.items || []).map((item) => [
    esc(campaign.id),
    esc(campaign.name),
    esc(campaign.status),
    esc(item.ciId),
    esc(item.ciName),
    esc(item.ciClass || ""),
    esc(item.environment || ""),
    esc(item.assignedOwner),
    esc(item.ownerSource),
    esc(item.status),
    esc(item.outcome || ""),
    esc(Boolean(item.overlap)),
    esc(item.submittedBy || ""),
    esc(item.submittedAt || ""),
    esc(item.decidedBy || ""),
    esc(item.decidedAt || ""),
    esc(item.onBehalfOf || ""),
    esc(item.overrideReason || ""),
    esc(item.reassignTo || ""),
    esc(item.retireRequest?.changeRecordId || ""),
    esc(item.comments || ""),
  ]);

  return "\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
}

export type AttestationTabKey = "campaigns" | "my-tasks" | "review" | "history";

/**
 * Returns the tabs a user can see on /attestation-campaigns based on RBAC permissions:
 * - Campaigns & History: attestation.view OR attestation.manage OR attestation.approve
 * - My attestation tasks: ci.attest OR attestation.view
 * - Review responses: attestation.approve
 */
export function getVisibleAttestationTabs(perms: {
  canView: boolean;
  canManage: boolean;
  canApprove: boolean;
  canAttest: boolean;
}): AttestationTabKey[] {
  const canSeeCampaignsOrHistory = perms.canView || perms.canManage || perms.canApprove;
  const tabs: AttestationTabKey[] = [];
  if (canSeeCampaignsOrHistory) tabs.push("campaigns");
  if (perms.canAttest || perms.canView) tabs.push("my-tasks");
  if (perms.canApprove) tabs.push("review");
  if (canSeeCampaignsOrHistory) tabs.push("history");
  return tabs;
}

export interface SessionLike {
  userId?: string;
  id?: string;
  name?: string;
  email?: string;
  role?: string;
  tenantId?: string;
  tenantName?: string;
  groups?: string[];
  services?: string[];
  isServiceAccount?: boolean;
  connectorId?: string;
}

/**
 * Builds a canonical RBAC UserContext from the active session.
 * Returns null when there is no active session (never fabricates a fallback admin actor).
 */
export function buildSessionUserContext(
  session: SessionLike | null | undefined,
  activeTenant?: string
): UserContext | null {
  if (!session || !session.name || !session.role) return null;
  const effectiveTenantId = activeTenant
    ? resolveTenantId(activeTenant)
    : session.tenantId
    ? resolveTenantId(session.tenantId)
    : "CMP_1001_ZENDEV";
  return {
    id: session.userId || session.id || session.email || session.name,
    name: session.name,
    email: session.email || "",
    role: session.role,
    tenantId: effectiveTenantId,
    tenantName: activeTenant || session.tenantName || TENANT_ID_ALIASES[effectiveTenantId.toLowerCase()]?.name || "ZenDev Software Technologies",
    groups: session.groups || [],
    services: session.services || [],
    isServiceAccount: session.isServiceAccount,
    connectorId: session.connectorId,
  };
}

/**
 * Builds the RBAC ResourceContext for an attestation item so policy/scope checks
 * genuinely evaluate tenantId, owner, ownerGroup, service, and active delegation.
 */
export function buildAttestationItemResource(
  item: AttestationItem,
  ci: CIItem | undefined,
  campaign: AttestationCampaign,
  currentUserName?: string,
  delegations: OwnerDelegation[] = []
): ResourceContext {
  const access = currentUserName
    ? canUserAttestItem(item, currentUserName, delegations)
    : { isOwner: false, isDelegate: false };

  const ciExtra = ci as Record<string, any> | undefined;
  const service =
    ciExtra?.service ||
    ciExtra?.businessService ||
    ciExtra?.application ||
    (ci?.ciClass === "Business Service" || ci?.ciClass === "Service Offering" ? ci.name : undefined) ||
    item.ciName;

  return {
    id: item.ciId,
    name: item.ciName,
    tenantId: campaign.scope.tenantId,
    ciClass: ci?.ciClass || item.ciClass,
    environment: ci?.environment || item.environment,
    owner: item.assignedOwner || normalizePersonName(ci?.owner),
    ownerGroup: ci?.supportGroup || ci?.support_group || ciExtra?.ownerGroup,
    service,
    delegatedTo:
      access.isDelegate && currentUserName ? normalizePersonName(currentUserName) : undefined,
  };
}

/**
 * Task 3: Returns true when confirming a CI requires Data Steward sign-off
 * rather than auto-approval (Production environment OR Critical / Tier 0-1 criticality).
 */
export function isCriticalOrProdCI(
  ci?: Pick<CIItem, "environment" | "businessCriticality"> | null,
  fallbackEnvironment?: string
): boolean {
  const env = (ci?.environment || fallbackEnvironment || "").trim().toLowerCase();
  const crit = (ci?.businessCriticality || "").trim().toLowerCase();
  if (env === "production" || env === "prod") return true;
  if (
    crit.includes("tier 0") ||
    crit.includes("tier 1") ||
    crit.includes("mission critical") ||
    crit === "critical" ||
    crit.startsWith("critical")
  ) {
    return true;
  }
  return false;
}

export interface CampaignBusinessImpact {
  serviceCount: number;
  serviceNames: string[];
  riskDisplayAmount: number;
  riskFormatted: string;
}

/**
 * Task 4: Computes covered Business Services and aggregated hourly revenue at risk
 * for an attestation campaign from live CIs + relationships.
 */
export function computeCampaignBusinessImpact(
  campaign: AttestationCampaign,
  cis: CIItem[],
  relationships: CIRelationship[],
  displayCurrency: string = "INR",
  rateTable?: FxRateTable
): CampaignBusinessImpact {
  const services = getCanonicalServiceRecords(cis, relationships);
  const itemCiIds = new Set(
    (campaign.items && campaign.items.length > 0
      ? campaign.items.map((i) => i.ciId)
      : matchScopeCIs(campaign.scope, cis).map((c) => c.id))
  );

  const covered = services.filter(
    (svc) =>
      itemCiIds.has(svc.ciId) ||
      svc.dependentCiIds.some((depId) => itemCiIds.has(depId))
  );

  if (covered.length === 0) {
    return {
      serviceCount: 0,
      serviceNames: [],
      riskDisplayAmount: 0,
      riskFormatted: formatMoney(0, displayCurrency, { compact: true, unit: "hr" }),
    };
  }

  const rev = sumConvertedServiceRevenue(covered, displayCurrency, {
    compact: true,
    unit: "hr",
    rateTable,
  });

  return {
    serviceCount: covered.length,
    serviceNames: covered.map((s) => s.canonicalName),
    riskDisplayAmount: rev.totalDisplayAmount,
    riskFormatted: rev.formatted,
  };
}

export interface CIAttestationImpact {
  serviceCount: number;
  riskDisplayAmount: number;
  riskFormatted: string;
  topServiceName?: string;
}

/**
 * Task 4: Computes business service coverage and hourly revenue risk for a single CI.
 */
export function computeCIAttestationImpact(
  ciId: string,
  cis: CIItem[],
  relationships: CIRelationship[],
  displayCurrency: string = "INR",
  rateTable?: FxRateTable
): CIAttestationImpact {
  const services = getCanonicalServiceRecords(cis, relationships);
  const matched = services.filter(
    (svc) => svc.ciId === ciId || svc.dependentCiIds.includes(ciId)
  );
  if (matched.length === 0) {
    return {
      serviceCount: 0,
      riskDisplayAmount: 0,
      riskFormatted: formatMoney(0, displayCurrency, { compact: true, unit: "hr" }),
    };
  }

  const rev = sumConvertedServiceRevenue(matched, displayCurrency, {
    compact: true,
    unit: "hr",
    rateTable,
  });

  return {
    serviceCount: matched.length,
    riskDisplayAmount: rev.totalDisplayAmount,
    riskFormatted: rev.formatted,
    topServiceName: matched[0]?.canonicalName,
  };
}

export type AttestationDemoPersonaId = "admin" | "owner" | "steward";

export interface AttestationDemoPersonaSpec {
  id: AttestationDemoPersonaId;
  label: string;
  subtitle: string;
  role: "CMDB Administrator" | "CI Owner" | "Data Steward";
  name: string;
  groups: string[];
  services: string[];
}

/**
 * Task 1: Builds the 3 demo personas for Attestation Campaigns ("View as" switcher),
 * dynamically picking the active tenant's top pending CI Owner so My Attestation Tasks
 * always shows actionable CIs regardless of tenant.
 */
export function resolveAttestationDemoPersonas(
  campaigns: AttestationCampaign[],
  cis: CIItem[] = []
): AttestationDemoPersonaSpec[] {
  const pendingCounts = new Map<string, number>();
  for (const camp of campaigns || []) {
    const eff = computeEffectiveCampaignStatus(camp);
    if (eff !== "Active" && eff !== "Closing") continue;
    for (const item of camp.items || []) {
      if (item.status !== "Pending") continue;
      const clean = normalizePersonName(item.assignedOwner);
      if (!clean || clean === "CMDB Administrator") continue;
      pendingCounts.set(clean, (pendingCounts.get(clean) || 0) + 1);
    }
  }

  let ownerName = "David Chen";
  if ((pendingCounts.get("David Chen") || 0) === 0 && pendingCounts.size > 0) {
    const sorted = Array.from(pendingCounts.entries()).sort((a, b) => b[1] - a[1]);
    ownerName = sorted[0][0];
  } else if ((pendingCounts.get("David Chen") || 0) === 0 && cis.length > 0) {
    const fallbackCiOwner = cis
      .map((c) => normalizePersonName(c.owner))
      .find((n) => n && n.toLowerCase() !== "unassigned");
    if (fallbackCiOwner) ownerName = fallbackCiOwner;
  }

  const ownerGroups = Array.from(
    new Set(
      (cis || [])
        .filter((c) => personNamesEqual(c.owner, ownerName) && c.supportGroup)
        .map((c) => c.supportGroup as string)
    )
  );

  return [
    {
      id: "admin",
      label: "CMDB Admin",
      subtitle: "attestation.manage + view",
      role: "CMDB Administrator",
      name: "Sarah Jenkins",
      groups: [],
      services: [],
    },
    {
      id: "owner",
      label: "CI Owner",
      subtitle: "ci.attest + view",
      role: "CI Owner",
      name: ownerName,
      groups: ownerGroups.length > 0 ? ownerGroups : ["Digital Channels Engineering"],
      services: [],
    },
    {
      id: "steward",
      label: "Steward/Approver",
      subtitle: "attestation.approve + view",
      role: "Data Steward",
      name: "Elena Rostova",
      groups: [],
      services: [],
    },
  ];
}
