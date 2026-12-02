"use client";

import React, { useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  Plus,
  Calendar,
  ShieldCheck,
  Lock,
  Bell,
  Clock,
  CheckCircle2,
  ClipboardList,
  Inbox,
  Pencil,
  Download,
  XCircle,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/Card";
import { Lozenge } from "@/components/ui/Lozenge";
import { Button } from "@/components/ui/Button";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { useCMDB } from "@/context/cmdb-context";
import { AttestationCampaign } from "@/types/cmdb";
import { cn } from "@/lib/utils";
import { Can } from "@/components/rbac/Can";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import {
  OwnerAttestationProgress,
  deriveCampaignOwnerProgress,
  sortOwnersByPendingDesc,
} from "@/lib/cmdb/attestationOwners";
import {
  campaignStats,
  canUserAttestItem,
  computeEffectiveCampaignStatus,
  formatAttestationCsv,
  normalizePersonName,
} from "@/lib/attestation/selectors";
import { LaunchCampaignModal } from "./attestation/LaunchCampaignModal";
import { AdminWorkspaceModal } from "./attestation/AdminWorkspaceModal";
import { OwnerTasksWorkspace } from "./attestation/OwnerTasksWorkspace";
import { ReviewResponsesPanel } from "./attestation/ReviewResponsesPanel";

function getOwnerStatusStyles(status: OwnerAttestationProgress["status"]) {
  if (status === "done") {
    return {
      chip: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20",
      avatar: "bg-emerald-600 text-white",
      badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
      label: "Completed",
    };
  }
  if (status === "partial") {
    return {
      chip: "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20",
      avatar: "bg-amber-600 text-white",
      badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
      label: "In Progress",
    };
  }
  return {
    chip: "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30 hover:bg-rose-500/20",
    avatar: "bg-rose-600 text-white",
    badge: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    label: "Not Started",
  };
}

interface OwnerProgressChipProps {
  owner: OwnerAttestationProgress;
  campaignId: string;
  campaignActive: boolean;
  onSendReminder: (campaignId: string, owner: OwnerAttestationProgress) => void;
}

function OwnerProgressChip({
  owner,
  campaignId,
  campaignActive,
  onSendReminder,
}: OwnerProgressChipProps) {
  const [open, setOpen] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const styles = getOwnerStatusStyles(owner.status);
  const pct =
    owner.assigned > 0 ? Math.round((owner.certified / owner.assigned) * 100) : 0;

  const cancelClose = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    cancelClose();
    closeTimerRef.current = setTimeout(() => setOpen(false), 120);
  };

  const handleOpenHover = () => {
    cancelClose();
    setOpen(true);
  };

  const remindAllowed = campaignActive && owner.pending > 0;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          onMouseEnter={handleOpenHover}
          onMouseLeave={scheduleClose}
          onClick={() => setOpen((prev) => !prev)}
          className={cn(
            "inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-full border text-xs font-medium transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
            styles.chip
          )}
          aria-label={`${owner.name}: ${owner.certified} of ${owner.assigned} CIs certified`}
        >
          <span
            className={cn(
              "w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center shrink-0",
              styles.avatar
            )}
            aria-hidden="true"
          >
            {owner.initials}
          </span>
          <span className="truncate max-w-[82px]">{owner.shortName}</span>
          <span className="font-mono font-bold text-[11px] tabular-nums">
            {owner.certified}/{owner.assigned}
          </span>
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          sideOffset={6}
          onMouseEnter={handleOpenHover}
          onMouseLeave={scheduleClose}
          className="z-[90] w-72 rounded-xl bg-surface dark:bg-overlay border border-border-strong dark:ring-1 dark:ring-white/10 shadow-dropdown p-3.5 text-xs text-text-default space-y-3 animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={cn(
                  "w-8 h-8 rounded-full text-xs font-bold flex items-center justify-center shrink-0",
                  styles.avatar
                )}
              >
                {owner.initials}
              </span>
              <div className="min-w-0">
                <p className="font-bold text-sm text-text-default truncate">
                  {owner.name}
                </p>
                <p className="text-[11px] text-text-muted">{owner.roleLabel}</p>
              </div>
            </div>
            <span
              className={cn(
                "px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0",
                styles.badge
              )}
            >
              {styles.label}
            </span>
          </div>

          <div className="space-y-1.5 p-2.5 rounded-lg bg-sunken/70 dark:bg-raised border border-border/60">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-text-secondary">Certified / Assigned</span>
              <span className="font-mono font-bold text-text-default tabular-nums">
                {owner.certified} / {owner.assigned} ({pct}%)
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-surface overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  owner.status === "done"
                    ? "bg-emerald-500"
                    : owner.status === "partial"
                    ? "bg-amber-500"
                    : "bg-rose-500"
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-text-muted pt-0.5">
              <Clock className="w-3 h-3 shrink-0" />
              <span>{owner.lastActivity}</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-text-muted">
              {owner.pending > 0
                ? `${owner.pending} CI${owner.pending === 1 ? "" : "s"} pending`
                : "No pending reviews"}
            </span>
            {remindAllowed && (
              <Button
                type="button"
                size="xs"
                variant={owner.remindedWithin24h ? "outline" : "primary"}
                leftIcon={<Bell className="w-3 h-3" />}
                onClick={() => {
                  onSendReminder(campaignId, owner);
                  setOpen(false);
                }}
              >
                {owner.remindedWithin24h ? "Sent today" : "Send reminder"}
              </Button>
            )}
          </div>
          <Popover.Arrow className="fill-surface dark:fill-overlay" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

interface AllOwnersPopoverProps {
  owners: OwnerAttestationProgress[];
  remainingCount: number;
  campaignId: string;
  campaignActive: boolean;
  onSendReminder: (campaignId: string, owner: OwnerAttestationProgress) => void;
}

function AllOwnersPopover({
  owners,
  remainingCount,
  campaignId,
  campaignActive,
  onSendReminder,
}: AllOwnersPopoverProps) {
  const sortedOwners = useMemo(() => sortOwnersByPendingDesc(owners), [owners]);

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sunken hover:bg-selected text-text-secondary hover:text-primary border border-border text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label={`Show all ${owners.length} attestors`}
        >
          +{remainingCount} more
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          side="top"
          align="end"
          sideOffset={6}
          className="z-[90] w-80 sm:w-96 rounded-xl bg-surface dark:bg-overlay border border-border-strong dark:ring-1 dark:ring-white/10 shadow-dropdown p-3 text-xs text-text-default space-y-2.5 animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="flex items-center justify-between pb-2 border-b border-border/70">
            <div>
              <p className="font-bold text-xs text-text-default">
                All Attestors ({sortedOwners.length})
              </p>
              <p className="text-[11px] text-text-muted">
                Sorted by pending CIs (highest first)
              </p>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto space-y-1.5 pr-0.5">
            {sortedOwners.map((owner) => {
              const styles = getOwnerStatusStyles(owner.status);
              return (
                <div
                  key={owner.name}
                  className="p-2 rounded-lg bg-sunken/60 dark:bg-raised border border-border/50 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={cn(
                        "w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0",
                        styles.avatar
                      )}
                    >
                      {owner.initials}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-text-default truncate text-xs">
                        {owner.name}
                      </p>
                      <p className="text-[10.5px] text-text-muted truncate">
                        {owner.roleLabel} &bull; {owner.lastActivity}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={cn(
                        "px-2 py-0.5 rounded-full font-mono font-bold text-[11px] tabular-nums",
                        styles.badge
                      )}
                    >
                      {owner.certified}/{owner.assigned}
                    </span>
                    {campaignActive && owner.pending > 0 && (
                      <button
                        type="button"
                        onClick={() => onSendReminder(campaignId, owner)}
                        title={
                          owner.remindedWithin24h
                            ? `Reminder already sent today to ${owner.name}`
                            : `Send reminder to ${owner.name}`
                        }
                        aria-label={`Send reminder to ${owner.name}`}
                        className={cn(
                          "p-1.5 rounded-lg transition-colors",
                          owner.remindedWithin24h
                            ? "bg-sunken text-text-muted"
                            : "bg-primary/10 hover:bg-primary/20 text-primary"
                        )}
                      >
                        <Bell className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <Popover.Arrow className="fill-surface dark:fill-overlay" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function AttestationCampaignsView() {
  const {
    attestationCampaigns,
    attestationDelegations,
    cis,
    relationships,
    createAttestationCampaign,
    updateDraftCampaign,
    closeAttestationCampaign,
    cancelAttestationCampaign,
    sendAttestationReminder,
    submitAttestationItem,
    bulkConfirmAttestationItems,
    amendAttestationItem,
    decideAttestationItem,
    reassignAttestationItem,
    delegateAttestationItems,
    activeTenant,
    session,
    userRole,
  } = useCMDB();

  const currentUserName = useMemo(
    () => normalizePersonName(session?.name) || (userRole ? String(userRole) : "CMDB Administrator"),
    [session?.name, userRole]
  );

  const [activeTab, setActiveTab] = useState<"campaigns" | "my-tasks" | "review">("campaigns");
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [isLaunchOpen, setIsLaunchOpen] = useState(false);
  const [editingDraft, setEditingDraft] = useState<AttestationCampaign | null>(null);

  // Close & Cancel campaign confirmation dialogs
  const [closingCampaign, setClosingCampaign] = useState<AttestationCampaign | null>(null);
  const [forceCloseSubmitted, setForceCloseSubmitted] = useState(false);
  const [cancellingCampaign, setCancellingCampaign] = useState<AttestationCampaign | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const selectedCampaign = useMemo(
    () => attestationCampaigns.find((c) => c.id === selectedCampaignId) || null,
    [attestationCampaigns, selectedCampaignId]
  );

  const availableOwners = useMemo(
    () =>
      Array.from(
        new Set(
          cis
            .map((c) => normalizePersonName(c.owner))
            .filter((o) => o && o.toLowerCase() !== "unassigned")
        )
      ),
    [cis]
  );

  // Badge counts for top tabs
  const { myPendingCount, reviewPendingCount } = useMemo(() => {
    let myPend = 0;
    let revPend = 0;
    for (const camp of attestationCampaigns) {
      const eff = computeEffectiveCampaignStatus(camp);
      if (eff === "Draft" || eff === "Cancelled") continue;
      for (const item of camp.items || []) {
        if (item.status === "Submitted") revPend++;
        if (
          (eff === "Active" || eff === "Closing") &&
          item.status === "Pending"
        ) {
          const access = canUserAttestItem(item, currentUserName, attestationDelegations);
          if (access.isOwner || access.isDelegate) myPend++;
        }
      }
    }
    return { myPendingCount: myPend, reviewPendingCount: revPend };
  }, [attestationCampaigns, currentUserName, attestationDelegations]);

  const handleSendReminder = (campaignId: string, owner: OwnerAttestationProgress) => {
    sendAttestationReminder(campaignId, owner.name, owner.pending, currentUserName);
  };

  const handleExportCampaign = (camp: AttestationCampaign) => {
    const csv = formatAttestationCsv(camp);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.setAttribute("download", `${camp.id.toLowerCase()}-attestation-evidence.csv`);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const closingStats = useMemo(
    () => (closingCampaign ? campaignStats(closingCampaign) : null),
    [closingCampaign]
  );

  return (
    <div className="space-y-6 pb-24 text-text-default">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text-default">
              Attestation & Certification Campaigns
            </h1>
            <Lozenge appearance="subtle" variant="info">
              {attestationCampaigns.length} Campaigns
            </Lozenge>
            <span className="inline-flex items-center gap-1 text-xs text-text-muted bg-sunken px-2 py-0.5 rounded border border-border/60">
              <Lock className="w-3 h-3 text-text-muted" />
              {activeTenant}
            </span>
          </div>
          <p className="text-xs text-text-secondary mt-1">
            Per-CI governance certification lifecycle with owner verification, Data Steward approvals, delegations, and immutable evidence trails
          </p>
        </div>

        <Can permission={PERMISSIONS.ATTESTATION_MANAGE}>
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => {
              setEditingDraft(null);
              setIsLaunchOpen(true);
            }}
          >
            Launch Campaign
          </Button>
        </Can>
      </div>

      {/* Top-Level Workspace Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2">
        <button
          type="button"
          onClick={() => setActiveTab("campaigns")}
          className={cn(
            "inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors",
            activeTab === "campaigns"
              ? "bg-primary text-white shadow-sm"
              : "bg-sunken/70 text-text-secondary hover:text-text-default hover:bg-sunken"
          )}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Campaigns</span>
          <span
            className={cn(
              "px-1.5 py-0.2 rounded-full text-[10px] font-mono",
              activeTab === "campaigns" ? "bg-white/20 text-white" : "bg-surface text-text-muted"
            )}
          >
            {attestationCampaigns.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("my-tasks")}
          className={cn(
            "inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors",
            activeTab === "my-tasks"
              ? "bg-primary text-white shadow-sm"
              : "bg-sunken/70 text-text-secondary hover:text-text-default hover:bg-sunken"
          )}
        >
          <ClipboardList className="w-3.5 h-3.5" />
          <span>My Attestation Tasks</span>
          {myPendingCount > 0 && (
            <span
              className={cn(
                "px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold",
                activeTab === "my-tasks"
                  ? "bg-white text-primary"
                  : "bg-amber-500/20 text-amber-700 dark:text-amber-300"
              )}
            >
              {myPendingCount} pending
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("review")}
          className={cn(
            "inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors",
            activeTab === "review"
              ? "bg-primary text-white shadow-sm"
              : "bg-sunken/70 text-text-secondary hover:text-text-default hover:bg-sunken"
          )}
        >
          <Inbox className="w-3.5 h-3.5" />
          <span>Review Responses</span>
          {reviewPendingCount > 0 && (
            <span
              className={cn(
                "px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold",
                activeTab === "review"
                  ? "bg-white text-primary"
                  : "bg-blue-500/20 text-blue-700 dark:text-blue-300"
              )}
            >
              {reviewPendingCount}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: CAMPAIGNS GRID */}
      {activeTab === "campaigns" && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {attestationCampaigns.map((camp) => {
            const effStatus = computeEffectiveCampaignStatus(camp);
            const stats = campaignStats(camp);
            const ownerProgressList = deriveCampaignOwnerProgress(camp, cis);
            const visibleOwners = ownerProgressList.slice(0, 4);
            const remainingCount = Math.max(0, ownerProgressList.length - 4);
            const campaignActive = effStatus === "Active" || effStatus === "Closing";
            const allCertified =
              stats.total > 0 && stats.pendingCount === 0 && stats.certifiedCount === stats.total;

            return (
              <Card
                key={camp.id}
                hoverEffect
                className="bg-surface border-border flex flex-col justify-between"
              >
                <div>
                  <CardHeader className="pb-3 flex flex-row items-start justify-between gap-2">
                    <div className="min-w-0 pr-2 space-y-0.5">
                      <span className="font-mono text-[10px] text-text-muted font-bold">
                        {camp.id}
                      </span>
                      <CardTitle className="text-sm font-bold leading-snug line-clamp-2">
                        {camp.name}
                      </CardTitle>
                    </div>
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
                  </CardHeader>

                  <CardContent className="space-y-3.5 text-sm">
                    <div>
                      <span className="text-[11px] font-bold uppercase text-text-muted">
                        Scope
                      </span>
                      <p className="text-text-secondary text-xs line-clamp-2 mt-0.5 leading-relaxed">
                        {camp.scopeSummary}
                      </p>
                    </div>

                    {/* Separate Completion % vs Certified % */}
                    <div className="space-y-2 pt-1">
                      <div>
                        <div className="flex justify-between font-medium text-xs mb-1">
                          <span className="text-text-secondary">
                            Completion ({stats.completedCount}/{stats.total} reviewed)
                          </span>
                          <span className="font-bold text-primary font-mono">
                            {stats.completionPct}%
                          </span>
                        </div>
                        <ProgressBar
                          value={stats.completionPct}
                          max={100}
                          variant="brand"
                          size="sm"
                        />
                      </div>

                      <div className="flex items-center justify-between text-xs pt-0.5">
                        <span className="text-text-secondary">Certified (Confirmed)</span>
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {stats.certifiedCount} / {stats.total} ({stats.certifiedPct}%)
                        </span>
                      </div>
                    </div>

                    {/* Mini Outcome Counts */}
                    <div className="grid grid-cols-4 gap-1.5 p-2 rounded-lg bg-sunken/70 border border-border/60 text-center text-[11px]">
                      <div>
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 block">
                          {stats.confirmedCount}
                        </span>
                        <span className="text-text-muted text-[10px]">Confirmed</span>
                      </div>
                      <div>
                        <span className="font-mono font-bold text-blue-600 dark:text-blue-400 block">
                          {stats.changedCount}
                        </span>
                        <span className="text-text-muted text-[10px]">Changed</span>
                      </div>
                      <div>
                        <span className="font-mono font-bold text-rose-600 dark:text-rose-400 block">
                          {stats.retireCount}
                        </span>
                        <span className="text-text-muted text-[10px]">Retire</span>
                      </div>
                      <div>
                        <span className="font-mono font-bold text-amber-600 dark:text-amber-400 block">
                          {stats.pendingCount}
                        </span>
                        <span className="text-text-muted text-[10px]">Pending</span>
                      </div>
                    </div>

                    {/* Due Date & Overdue Chip */}
                    <div className="flex items-center justify-between pt-2 border-t border-border text-xs">
                      <div className="flex items-center gap-1.5 text-text-default font-semibold">
                        <Calendar className="w-3.5 h-3.5 text-text-muted" />
                        <span>Due {camp.dueDate}</span>
                      </div>
                      {stats.overdueCount > 0 && (
                        <Lozenge appearance="bold" variant="danger" size="xs">
                          {stats.overdueCount} Overdue
                        </Lozenge>
                      )}
                    </div>

                    {/* Attestors Section */}
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-text-muted text-[11px] uppercase font-bold">
                          Attestors
                        </span>
                        {camp.status === "Draft" ? (
                          <span className="text-[11px] text-text-muted">Not launched</span>
                        ) : allCertified ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" />
                            All certified
                          </span>
                        ) : (
                          <span className="text-[11px] text-text-muted font-mono">
                            {ownerProgressList.length} attestors &bull; {stats.pendingCount} pending
                          </span>
                        )}
                      </div>

                      {ownerProgressList.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          {visibleOwners.map((owner) => (
                            <OwnerProgressChip
                              key={owner.name}
                              owner={owner}
                              campaignId={camp.id}
                              campaignActive={campaignActive}
                              onSendReminder={handleSendReminder}
                            />
                          ))}

                          {remainingCount > 0 && (
                            <AllOwnersPopover
                              owners={ownerProgressList}
                              remainingCount={remainingCount}
                              campaignId={camp.id}
                              campaignActive={campaignActive}
                              onSendReminder={handleSendReminder}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </div>

                <div className="p-4 pt-0 flex items-center gap-2">
                  {camp.status === "Draft" ? (
                    <>
                      <Can permission={PERMISSIONS.ATTESTATION_MANAGE}>
                        <Button
                          variant="primary"
                          size="sm"
                          className="flex-1 justify-center"
                          leftIcon={<Pencil className="w-3.5 h-3.5" />}
                          onClick={() => {
                            setEditingDraft(camp);
                            setIsLaunchOpen(true);
                          }}
                        >
                          Edit &amp; Launch
                        </Button>
                      </Can>
                      <Can permission={PERMISSIONS.ATTESTATION_MANAGE}>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setCancellingCampaign(camp);
                            setCancelReason("");
                          }}
                          title="Cancel Draft"
                        >
                          <XCircle className="w-4 h-4 text-rose-500" />
                        </Button>
                      </Can>
                    </>
                  ) : (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="flex-1 justify-center"
                        leftIcon={<ShieldCheck className="w-4 h-4 text-primary" />}
                        onClick={() => setSelectedCampaignId(camp.id)}
                      >
                        Open Audit Workspace
                      </Button>
                      <Can permission={PERMISSIONS.ATTESTATION_VIEW}>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleExportCampaign(camp)}
                          title="Export Campaign CSV"
                          aria-label={`Export CSV for ${camp.name}`}
                        >
                          <Download className="w-4 h-4" />
                        </Button>
                      </Can>
                    </>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* TAB 2: MY ATTESTATION TASKS */}
      {activeTab === "my-tasks" && (
        <OwnerTasksWorkspace
          campaigns={attestationCampaigns}
          cis={cis}
          relationships={relationships}
          delegations={attestationDelegations}
          activeTenant={activeTenant}
          currentUserName={currentUserName}
          onSubmitItem={submitAttestationItem}
          onBulkConfirm={bulkConfirmAttestationItems}
          onAmendItem={amendAttestationItem}
          onDelegate={(from, to, exp, reason) =>
            delegateAttestationItems(from, to, exp, reason, currentUserName)
          }
        />
      )}

      {/* TAB 3: REVIEW RESPONSES (STEWARD APPROVALS) */}
      {activeTab === "review" && (
        <ReviewResponsesPanel
          campaigns={attestationCampaigns}
          cis={cis}
          currentUserName={currentUserName}
          onDecideItem={decideAttestationItem}
          onReassignItem={reassignAttestationItem}
        />
      )}

      {/* Admin Workspace Modal (25/page paginated items, filters, reassign, override, CSV) */}
      <AdminWorkspaceModal
        campaign={selectedCampaign}
        onClose={() => setSelectedCampaignId(null)}
        availableOwners={availableOwners}
        currentActor={currentUserName}
        onReassignItem={(cid, iid, newOwner, note) =>
          reassignAttestationItem(cid, iid, newOwner, currentUserName, note)
        }
        onOverrideItem={(p) =>
          submitAttestationItem({
            campaignId: p.campaignId,
            itemId: p.itemId,
            outcome: p.outcome,
            comments: p.reason,
            reassignTo: p.reassignTo,
            retireChangeRecordId: p.retireChangeRecordId,
            actor: currentUserName,
            isOverride: true,
            overrideReason: p.reason,
          })
        }
        onOpenCloseDialog={(camp) => {
          setForceCloseSubmitted(false);
          setClosingCampaign(camp);
        }}
        onOpenCancelDialog={(camp) => {
          setCancelReason("");
          setCancellingCampaign(camp);
        }}
      />

      {/* Launch / Edit Draft Modal */}
      <LaunchCampaignModal
        isOpen={isLaunchOpen}
        onClose={() => {
          setIsLaunchOpen(false);
          setEditingDraft(null);
        }}
        activeTenant={activeTenant}
        cis={cis}
        existingCampaigns={attestationCampaigns}
        editingDraft={editingDraft}
        onSubmitCampaign={(payload) => {
          if (payload.draftId) {
            return updateDraftCampaign(
              payload.draftId,
              {
                name: payload.name,
                scope: payload.scope,
                dueDate: payload.dueDate,
                graceDays: payload.graceDays,
                recurrence: payload.recurrence,
              },
              payload.mode,
              currentUserName
            );
          }
          return createAttestationCampaign({
            name: payload.name,
            scope: payload.scope,
            dueDate: payload.dueDate,
            graceDays: payload.graceDays,
            recurrence: payload.recurrence,
            mode: payload.mode,
            actor: currentUserName,
          });
        }}
      />

      {/* Close Campaign Confirmation Modal */}
      <Modal
        isOpen={Boolean(closingCampaign)}
        onClose={() => setClosingCampaign(null)}
        title={`Close Campaign (${closingCampaign?.id || ""})`}
        description="Finalize this attestation cycle and lock remaining pending CIs as Unattested."
        size="sm"
        footer={
          <ModalFooter>
            <Button size="xs" variant="outline" onClick={() => setClosingCampaign(null)}>
              Cancel
            </Button>
            <Button
              size="xs"
              variant="primary"
              disabled={
                Boolean(closingStats && closingStats.submittedCount > 0 && !forceCloseSubmitted)
              }
              onClick={() => {
                if (!closingCampaign) return;
                const res = closeAttestationCampaign(closingCampaign.id, {
                  forceCloseWithSubmitted: forceCloseSubmitted,
                  actor: currentUserName,
                });
                if (res.success) {
                  setClosingCampaign(null);
                }
              }}
            >
              Confirm Close Campaign
            </Button>
          </ModalFooter>
        }
      >
        {closingCampaign && closingStats && (
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 space-y-1">
              <p className="font-bold">
                {closingStats.pendingCount} Pending item(s) will become &ldquo;Unattested&rdquo;
              </p>
              <p>Unattested items are never treated as confirmed in compliance metrics.</p>
            </div>

            {closingStats.submittedCount > 0 && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 space-y-2">
                <p className="font-semibold text-rose-700 dark:text-rose-300">
                  {closingStats.submittedCount} Submitted response(s) are still awaiting steward approval.
                </p>
                <label className="flex items-center gap-2 cursor-pointer text-text-default">
                  <input
                    type="checkbox"
                    checked={forceCloseSubmitted}
                    onChange={(e) => setForceCloseSubmitted(e.target.checked)}
                  />
                  <span>Close anyway (leave awaiting approvals unclosed)</span>
                </label>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Cancel Campaign Modal (Reason Required) */}
      <Modal
        isOpen={Boolean(cancellingCampaign)}
        onClose={() => setCancellingCampaign(null)}
        title={`Cancel Campaign (${cancellingCampaign?.id || ""})`}
        description="Cancellation halts further reviews and writes an immutable audit log entry."
        size="sm"
        footer={
          <ModalFooter>
            <Button size="xs" variant="outline" onClick={() => setCancellingCampaign(null)}>
              Back
            </Button>
            <Button
              size="xs"
              variant="primary"
              disabled={!cancelReason.trim()}
              onClick={() => {
                if (!cancellingCampaign) return;
                const res = cancelAttestationCampaign(
                  cancellingCampaign.id,
                  cancelReason,
                  currentUserName
                );
                if (res.success) {
                  setCancellingCampaign(null);
                  setSelectedCampaignId(null);
                }
              }}
            >
              Cancel Campaign
            </Button>
          </ModalFooter>
        }
      >
        <div className="space-y-2 text-xs">
          <label className="font-semibold text-text-default block">
            Cancellation Reason <span className="text-rose-500">*</span>
          </label>
          <textarea
            rows={3}
            placeholder="e.g. Superseded by Q1 enterprise scope consolidation..."
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            className="w-full bg-surface border border-border rounded-md p-2 text-xs text-text-default"
          />
        </div>
      </Modal>
    </div>
  );
}
