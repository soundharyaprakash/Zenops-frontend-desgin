"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  ShieldAlert,
  UserPlus,
  XCircle,
  Lock,
} from "lucide-react";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Can } from "@/components/rbac/Can";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import {
  campaignStats,
  computeEffectiveCampaignStatus,
  computeEscalationCandidates,
  formatShortDate,
  getActionableEscalationCandidates,
  getGracePeriodInfo,
  isItemOverdue,
  normalizePersonName,
} from "@/lib/attestation/selectors";
import { COMMON_OWNERS } from "@/lib/constants";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { AttestationCampaign, AttestationItem, Outcome } from "@/types/cmdb";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;

interface AdminWorkspaceModalProps {
  campaign: AttestationCampaign | null;
  onClose: () => void;
  availableOwners: string[];
  currentActor: string;
  onExportCsv: (campaign: AttestationCampaign) => void;
  onReassignItem: (
    campaignId: string,
    itemId: string,
    newOwner: string,
    note?: string
  ) => { success: boolean; escalatedToAdmin?: boolean; error?: string };
  onEscalateOverdue?: (
    campaignId: string
  ) => { success: boolean; count: number; rateLimited?: boolean; error?: string };
  onOverrideItem: (params: {
    campaignId: string;
    itemId: string;
    outcome: Outcome;
    reason: string;
    reassignTo?: string;
    retireChangeRecordId?: string;
  }) => { success: boolean; error?: string };
  onOpenCloseDialog: (campaign: AttestationCampaign) => void;
  onOpenCancelDialog: (campaign: AttestationCampaign) => void;
}

export function AdminWorkspaceModal({
  campaign,
  onClose,
  availableOwners,
  currentActor,
  onExportCsv,
  onReassignItem,
  onEscalateOverdue,
  onOverrideItem,
  onOpenCloseDialog,
  onOpenCancelDialog,
}: AdminWorkspaceModalProps) {
  const { tenantDefaultTimezone } = useTimezone();
  const orgTimeZone = tenantDefaultTimezone || "UTC";
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [outcomeFilter, setOutcomeFilter] = useState<string>("All");
  const [ownerFilter, setOwnerFilter] = useState<string>("All");
  const [page, setPage] = useState(1);

  // Reassign sub-state
  const [reassignTarget, setReassignTarget] = useState<AttestationItem | null>(null);
  const [newOwner, setNewOwner] = useState("");
  const [reassignNote, setReassignNote] = useState("");

  // Override sub-state
  const [overrideTarget, setOverrideTarget] = useState<AttestationItem | null>(null);
  const [overrideOutcome, setOverrideOutcome] = useState<Outcome>("Confirmed");
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideChangeRecord, setOverrideChangeRecord] = useState("");
  const [overrideError, setOverrideError] = useState<string | null>(null);

  const stats = useMemo(
    () => (campaign ? campaignStats(campaign) : null),
    [campaign]
  );

  const ownerOptions = useMemo(() => {
    const set = new Set<string>();
    (campaign?.items || []).forEach((i) => set.add(i.assignedOwner));
    availableOwners.forEach((o) => {
      const clean = normalizePersonName(o);
      if (clean) set.add(clean);
    });
    COMMON_OWNERS.forEach((o) => {
      const clean = normalizePersonName(o);
      if (clean) set.add(clean);
    });
    return Array.from(set).sort();
  }, [campaign, availableOwners]);

  const filteredItems = useMemo(() => {
    if (!campaign) return [];
    const q = search.trim().toLowerCase();
    return (campaign.items || []).filter((item) => {
      if (statusFilter !== "All") {
        if (statusFilter === "Overdue") {
          if (!isItemOverdue(item, campaign)) return false;
        } else if (item.status !== statusFilter) {
          return false;
        }
      }
      if (outcomeFilter !== "All") {
        if (outcomeFilter === "None" && item.outcome !== null) return false;
        if (outcomeFilter !== "None" && item.outcome !== outcomeFilter) return false;
      }
      if (ownerFilter !== "All" && item.assignedOwner !== ownerFilter) return false;
      if (q) {
        const hay = `${item.ciId} ${item.ciName} ${item.assignedOwner} ${item.ciClass || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [campaign, search, statusFilter, outcomeFilter, ownerFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredItems.slice(start, start + PAGE_SIZE);
  }, [filteredItems, safePage]);

  if (!campaign || !stats) return null;

  const effStatus = computeEffectiveCampaignStatus(campaign);
  const isEditableCampaign = effStatus === "Active" || effStatus === "Closing";
  const graceInfo = getGracePeriodInfo(campaign, new Date(), orgTimeZone);
  const escalationCandidates = computeEscalationCandidates(campaign);
  const actionableEscalations = getActionableEscalationCandidates(campaign);
  const allEscalatedRecently =
    escalationCandidates.length > 0 && actionableEscalations.length === 0;
  const escalationCountDisplay =
    actionableEscalations.length > 0
      ? actionableEscalations.length
      : escalationCandidates.length;

  const handleExportCsv = () => {
    onExportCsv(campaign);
  };

  const submitReassign = () => {
    if (!reassignTarget || !newOwner.trim()) return;
    const res = onReassignItem(campaign.id, reassignTarget.id, newOwner.trim(), reassignNote);
    if (res.success) {
      setReassignTarget(null);
      setNewOwner("");
      setReassignNote("");
    }
  };

  const submitOverride = () => {
    if (!overrideTarget) return;
    setOverrideError(null);
    if (!overrideReason.trim()) {
      setOverrideError("Override reason is mandatory.");
      return;
    }
    const res = onOverrideItem({
      campaignId: campaign.id,
      itemId: overrideTarget.id,
      outcome: overrideOutcome,
      reason: overrideReason.trim(),
      reassignTo: overrideOutcome === "NotMine" ? ownerOptions[0] : undefined,
      retireChangeRecordId: overrideOutcome === "Retire" ? overrideChangeRecord : undefined,
    });
    if (!res.success) {
      setOverrideError(res.error || "Override failed.");
      return;
    }
    setOverrideTarget(null);
    setOverrideReason("");
    setOverrideChangeRecord("");
  };

  const statusVariant = (item: AttestationItem) => {
    if (isItemOverdue(item, campaign)) return "danger";
    if (item.status === "Approved") return "success";
    if (item.status === "Submitted") return "info";
    if (item.status === "Rejected") return "danger";
    if (item.status === "Unattested") return "warning";
    return "neutral";
  };

  return (
    <Modal
      isOpen={Boolean(campaign)}
      onClose={onClose}
      title={`${campaign.id}: ${campaign.name}`}
      description={`${campaign.scopeSummary} • Due ${campaign.dueDate} (${campaign.graceDays}d grace)`}
      size="xl"
      footer={
        <ModalFooter>
          <div className="flex items-center justify-between w-full flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Can permission={PERMISSIONS.ATTESTATION_VIEW}>
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Download className="w-3.5 h-3.5" />}
                  onClick={handleExportCsv}
                >
                  Export CSV
                </Button>
              </Can>
              {isEditableCampaign && escalationCandidates.length > 0 && onEscalateOverdue && (
                <Can permission={PERMISSIONS.ATTESTATION_MANAGE}>
                  <Button
                    size="sm"
                    variant="outline"
                    leftIcon={<ShieldAlert className="w-3.5 h-3.5 text-rose-500" />}
                    title={
                      allEscalatedRecently
                        ? "Overdue items already escalated within 24 hours"
                        : `Escalate ${escalationCountDisplay} pending item(s) overdue > 3 days`
                    }
                    className={
                      allEscalatedRecently ? "opacity-60 text-text-muted" : undefined
                    }
                    onClick={() => onEscalateOverdue(campaign.id)}
                  >
                    Escalate overdue ({escalationCountDisplay})
                  </Button>
                </Can>
              )}
              {isEditableCampaign && (
                <Can permission={PERMISSIONS.ATTESTATION_MANAGE}>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onOpenCloseDialog(campaign)}
                  >
                    Close Campaign
                  </Button>
                </Can>
              )}
              {(campaign.status === "Draft" || campaign.status === "Active") && (
                <Can permission={PERMISSIONS.ATTESTATION_MANAGE}>
                  <Button
                    size="sm"
                    variant="outline"
                    leftIcon={<XCircle className="w-3.5 h-3.5 text-rose-500" />}
                    onClick={() => onOpenCancelDialog(campaign)}
                  >
                    Cancel Campaign
                  </Button>
                </Can>
              )}
            </div>
            <Button size="sm" variant="primary" onClick={onClose}>
              Done
            </Button>
          </div>
        </ModalFooter>
      }
    >
      <div className="space-y-4 text-xs">
        {/* Round 2 Task 3: Grace Period Banner */}
        {graceInfo.inGrace && (
          <div
            role="status"
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-300"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span className="font-medium">{graceInfo.bannerText}</span>
          </div>
        )}

        {/* Summary Metrics Row */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 p-3 rounded-lg bg-sunken border border-border">
          <div>
            <span className="text-[11px] text-text-muted block">Status</span>
            <Lozenge
              appearance="bold"
              variant={
                effStatus === "Closed"
                  ? "success"
                  : effStatus === "Closing"
                  ? "warning"
                  : effStatus === "Active"
                  ? "info"
                  : effStatus === "Cancelled"
                  ? "danger"
                  : "neutral"
              }
            >
              {effStatus}
            </Lozenge>
          </div>
          <div>
            <span className="text-[11px] text-text-muted block">Reviewed (Completion)</span>
            <span className="font-mono font-bold text-sm text-primary">
              {stats.completionPct}% ({stats.completedCount}/{stats.total})
            </span>
            <ProgressBar value={stats.completionPct} max={100} size="xs" variant="brand" className="mt-1" />
          </div>
          <div>
            <span className="text-[11px] text-text-muted block">Certified (Confirmed)</span>
            <span className="font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400">
              {stats.certifiedPct}% ({stats.certifiedCount}/{stats.total})
            </span>
            <ProgressBar value={stats.certifiedPct} max={100} size="xs" variant="success" className="mt-1" />
          </div>
          <div>
            <span className="text-[11px] text-text-muted block">Changed / Retire</span>
            <span className="font-mono font-semibold text-text-default">
              {stats.changedCount} Chg &bull; {stats.retireCount} Ret
            </span>
          </div>
          <div>
            <span className="text-[11px] text-text-muted block">Pending / Overdue</span>
            <span className="font-mono font-semibold text-text-default">
              {stats.pendingCount} Pend
              {stats.overdueCount > 0 && (
                <span className="text-rose-500 font-bold"> ({stats.overdueCount} Overdue)</span>
              )}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-text-muted block">Unattested / Rejected</span>
            <span className="font-mono font-semibold text-text-default">
              {stats.unattestedCount} Unatt &bull; {stats.rejectedCount} Rej
            </span>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search CI ID, name, class, or owner..."
              className="w-full pl-8 pr-3 py-1.5 rounded-md bg-surface border border-border text-xs text-text-default focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="bg-surface border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default"
          >
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Overdue">Overdue</option>
            <option value="Submitted">Submitted</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
            <option value="Unattested">Unattested</option>
          </select>
          <select
            value={outcomeFilter}
            onChange={(e) => {
              setOutcomeFilter(e.target.value);
              setPage(1);
            }}
            className="bg-surface border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default"
          >
            <option value="All">All Outcomes</option>
            <option value="Confirmed">Confirmed</option>
            <option value="Changed">Changed</option>
            <option value="Retire">Retire</option>
            <option value="NotMine">Not my CI</option>
            <option value="None">Unreviewed</option>
          </select>
          <select
            value={ownerFilter}
            onChange={(e) => {
              setOwnerFilter(e.target.value);
              setPage(1);
            }}
            className="bg-surface border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default max-w-[180px]"
          >
            <option value="All">All Owners</option>
            {ownerOptions.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>

        {/* Admin Sub-dialog: Reassign */}
        {reassignTarget && (
          <div className="p-3 rounded-lg bg-primary/5 border border-primary/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-text-default">
                Reassign {reassignTarget.ciName} ({reassignTarget.ciId})
              </span>
              <button
                type="button"
                onClick={() => setReassignTarget(null)}
                className="text-text-muted hover:text-text-default"
              >
                Close
              </button>
            </div>
            {(reassignTarget.reassignCount ?? 0) >= 2 && (
              <p className="p-2 rounded bg-amber-500/15 border border-amber-500/30 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                Reassign limit reached ({reassignTarget.reassignCount}x): confirming another reassign will auto-escalate this item to <strong>CMDB Administrator</strong>.
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={newOwner}
                onChange={(e) => setNewOwner(e.target.value)}
                className="bg-surface border border-border rounded px-2 py-1.5 text-xs"
              >
                <option value="">Select new owner...</option>
                {ownerOptions.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Reason / note (optional)"
                value={reassignNote}
                onChange={(e) => setReassignNote(e.target.value)}
                className="bg-surface border border-border rounded px-2 py-1.5 text-xs sm:col-span-2"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button size="xs" variant="outline" onClick={() => setReassignTarget(null)}>
                Cancel
              </Button>
              <Button size="xs" variant="primary" disabled={!newOwner} onClick={submitReassign}>
                Confirm Reassign
              </Button>
            </div>
          </div>
        )}

        {/* Admin Sub-dialog: Explicit Override (Reason Required) */}
        {overrideTarget && (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span className="font-bold text-text-default">
                  Admin Override on behalf of {overrideTarget.assignedOwner} — {overrideTarget.ciName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOverrideTarget(null)}
                className="text-text-muted hover:text-text-default"
              >
                Close
              </button>
            </div>
            <p className="text-[11px] text-text-secondary">
              Logged immutably as actor <strong>{currentActor}</strong> acting on behalf of{" "}
              <strong>{overrideTarget.assignedOwner}</strong>. Reason is mandatory.
            </p>
            {overrideError && (
              <p className="text-[11px] text-rose-500 font-medium">{overrideError}</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={overrideOutcome}
                onChange={(e) => setOverrideOutcome(e.target.value as Outcome)}
                className="bg-surface border border-border rounded px-2 py-1.5 text-xs"
              >
                <option value="Confirmed">Confirmed</option>
                <option value="Retire">Retire Request</option>
                <option value="NotMine">Not my CI</option>
              </select>
              <input
                type="text"
                placeholder="Mandatory override reason (e.g. Owner on extended leave)..."
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                className="bg-surface border border-border rounded px-2 py-1.5 text-xs sm:col-span-2"
              />
            </div>
            {overrideOutcome === "Retire" && overrideTarget.environment === "Production" && (
              <input
                type="text"
                placeholder="Production Change Record ID (format CHG-######)"
                value={overrideChangeRecord}
                onChange={(e) => setOverrideChangeRecord(e.target.value)}
                className="w-full bg-surface border border-border rounded px-2 py-1.5 text-xs font-mono"
              />
            )}
            <div className="flex justify-end gap-2">
              <Button size="xs" variant="outline" onClick={() => setOverrideTarget(null)}>
                Cancel
              </Button>
              <Button size="xs" variant="primary" onClick={submitOverride}>
                Record Audited Override
              </Button>
            </div>
          </div>
        )}

        {/* Paginated Items Table */}
        <div className="border border-border rounded-lg overflow-hidden">
          <div className="overflow-x-auto max-h-[380px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-sunken sticky top-0 z-10 border-b border-border text-[11px] uppercase text-text-muted">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">CI</th>
                  <th className="py-2.5 px-2.5 font-semibold">Class</th>
                  <th className="py-2.5 px-2.5 font-semibold">Env</th>
                  <th className="py-2.5 px-2.5 font-semibold">Owner</th>
                  <th className="py-2.5 px-2.5 font-semibold">Status</th>
                  <th className="py-2.5 px-2.5 font-semibold">Outcome</th>
                  <th className="py-2.5 px-2.5 font-semibold">Submitted By / At</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 bg-surface">
                {pagedItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-text-muted">
                      {campaign.status === "Draft"
                        ? "Draft campaign scope is not launched yet. Edit & launch to generate CI items."
                        : "No attestation items match the current filters."}
                    </td>
                  </tr>
                ) : (
                  pagedItems.map((item) => {
                    const overdue = isItemOverdue(item, campaign);
                    return (
                      <tr key={item.id} className="hover:bg-sunken/40 transition-colors">
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Link
                              href={`/cis/${item.ciId}`}
                              className="font-semibold text-primary hover:underline truncate max-w-[170px]"
                            >
                              {item.ciName}
                            </Link>
                            {item.overlap && (
                              <span
                                title="Also included in another Active campaign"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold"
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                                Overlap
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-text-muted">{item.ciId}</span>
                        </td>
                        <td className="py-2 px-2.5 text-text-secondary whitespace-nowrap">
                          {item.ciClass || "—"}
                        </td>
                        <td className="py-2 px-2.5 text-text-secondary whitespace-nowrap">
                          {item.environment || "—"}
                        </td>
                        <td className="py-2 px-2.5">
                          <span className="font-medium text-text-default block truncate max-w-[140px]">
                            {item.assignedOwner}
                          </span>
                          <span className="text-[10px] text-text-muted font-mono">
                            {item.ownerSource}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-1 flex-wrap">
                            <Lozenge appearance="subtle" variant={statusVariant(item)} size="xs">
                              {item.status}
                            </Lozenge>
                            {overdue && (
                              <Lozenge appearance="bold" variant="danger" size="xs">
                                Overdue
                              </Lozenge>
                            )}
                            {item.escalatedAt && (
                              <Lozenge
                                appearance="subtle"
                                variant="danger"
                                size="xs"
                                title={`Escalated to ${item.escalatedTo || "Support Lead"} on ${formatShortDate(item.escalatedAt)}`}
                              >
                                Escalated
                              </Lozenge>
                            )}
                            {(item.reassignCount ?? 0) >= 2 && (
                              <Lozenge
                                appearance="subtle"
                                variant="warning"
                                size="xs"
                                title={
                                  item.reassignCount! > 2
                                    ? `Reassigned ${item.reassignCount}x — auto-escalated to CMDB Administrator`
                                    : "Reassigned 2x — next reassign auto-escalates to CMDB Administrator"
                                }
                              >
                                Reassigned 2x
                              </Lozenge>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          {item.outcome ? (
                            <span
                              className={cn(
                                "px-2 py-0.5 rounded-full text-[10px] font-semibold",
                                item.outcome === "Confirmed"
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : item.outcome === "Changed"
                                  ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                                  : item.outcome === "Retire"
                                  ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              )}
                            >
                              {item.outcome}
                            </span>
                          ) : (
                            <span className="text-text-muted">—</span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-[11px] text-text-secondary">
                          {item.submittedBy ? (
                            <div>
                              <span className="block truncate max-w-[130px] font-medium text-text-default">
                                {item.submittedBy}
                              </span>
                              <span className="text-[10px] text-text-muted">
                                {formatShortDate(item.submittedAt)}
                                {item.onBehalfOf ? ` (for ${item.onBehalfOf})` : ""}
                              </span>
                            </div>
                          ) : (
                            <span className="text-text-muted">Not submitted</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          {isEditableCampaign ? (
                            <Can
                              permission={PERMISSIONS.ATTESTATION_MANAGE}
                              fallback={
                                <span className="inline-flex items-center gap-1 text-[10px] text-text-muted">
                                  <Lock className="w-3 h-3" /> Read-only
                                </span>
                              }
                            >
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReassignTarget(item);
                                    setNewOwner(item.reassignTo || "");
                                  }}
                                  className="px-2 py-1 rounded border border-border hover:bg-sunken text-[11px] font-medium text-text-default inline-flex items-center gap-1"
                                  title="Reassign owner"
                                >
                                  <UserPlus className="w-3 h-3" />
                                  Reassign
                                </button>
                                {item.status === "Pending" && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOverrideTarget(item);
                                      setOverrideOutcome("Confirmed");
                                      setOverrideReason("");
                                      setOverrideError(null);
                                    }}
                                    className="px-2 py-1 rounded border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-[11px] font-medium text-amber-700 dark:text-amber-300"
                                    title="Explicit admin override (reason required)"
                                  >
                                    Override
                                  </button>
                                )}
                              </div>
                            </Can>
                          ) : (
                            <span className="text-[10px] text-text-muted">{campaign.status}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex items-center justify-between px-3 py-2 bg-sunken/70 border-t border-border text-[11px] text-text-muted">
            <span>
              Showing {filteredItems.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filteredItems.length)} of {filteredItems.length} items
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                size="xs"
                variant="outline"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </Button>
              <span className="font-mono px-1">
                {safePage} / {totalPages}
              </span>
              <Button
                size="xs"
                variant="outline"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
