"use client";

import React, { useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  AlertTriangle,
  Bell,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  Info,
  Pencil,
  Rocket,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Lozenge } from "@/components/ui/Lozenge";
import { Button } from "@/components/ui/Button";
import { Can } from "@/components/rbac/Can";
import { usePermission } from "@/components/rbac/usePermission";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { formatDateOnly } from "@/lib/timezone/timezone";
import {
  OwnerAttestationProgress,
  deriveCampaignOwnerProgress,
} from "@/lib/cmdb/attestationOwners";
import {
  campaignStats,
  computeCampaignBusinessImpact,
  computeEffectiveCampaignStatus,
  computeEscalationCandidates,
  formatShortDate,
  getActionableEscalationCandidates,
  getCampaignUrgencyInfo,
  getGracePeriodInfo,
  getNextQuarterStartDate,
  getProgressSegments,
  matchScopeCIs,
  resolveItemOwner,
  sortOwnersByOverdueThenPendingDesc,
  type ProgressSegment,
} from "@/lib/attestation/selectors";
import { AttestationCampaign, CIItem, CIRelationship } from "@/types/cmdb";
import { cn } from "@/lib/utils";

function getAttestorAvatarClasses(owner: OwnerAttestationProgress): string {
  if (owner.overdue > 0) {
    return "bg-danger-bg text-danger border border-danger/30";
  }
  if (owner.pending > 0) {
    return "bg-warning-bg text-warning border border-warning/30";
  }
  return "bg-success-bg text-success border border-success/30";
}

function getAttestorBadge(owner: OwnerAttestationProgress) {
  if (owner.overdue > 0) {
    return { classes: "bg-danger-bg text-danger", label: "Overdue" };
  }
  if (owner.pending > 0 && owner.completed > 0) {
    return { classes: "bg-warning-bg text-warning", label: "In progress" };
  }
  if (owner.pending > 0) {
    return { classes: "bg-warning-bg text-warning", label: "Pending" };
  }
  return { classes: "bg-success-bg text-success", label: "All reviewed" };
}

function getSegmentStyle(key: ProgressSegment["key"]) {
  switch (key) {
    case "confirmed":
      return {
        bar: "bg-success",
        dot: "bg-success",
      };
    case "changed":
      return {
        bar: "bg-warning",
        dot: "bg-warning",
      };
    case "retire":
      return {
        bar: "bg-danger",
        dot: "bg-danger",
      };
    case "notMine":
      return {
        bar: "bg-info",
        dot: "bg-info",
      };
    case "unattested":
      return {
        bar: "bg-sunken text-border-strong border border-border",
        dot: "bg-neutral/50",
        hatched: true,
      };
    case "pending":
    default:
      return {
        bar: "bg-border-strong",
        dot: "bg-border-strong",
      };
  }
}

interface AttestorDetailTriggerProps {
  owner: OwnerAttestationProgress;
  campaignId: string;
  campaignActive: boolean;
  canManage: boolean;
  onSendReminder: (campaignId: string, owner: OwnerAttestationProgress) => void;
}

function AttestorDetailTrigger({
  owner,
  campaignId,
  campaignActive,
  canManage,
  onSendReminder,
}: AttestorDetailTriggerProps) {
  const [open, setOpen] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const badge = getAttestorBadge(owner);
  const avatarCls = getAttestorAvatarClasses(owner);
  const reviewedPct =
    owner.assigned > 0 ? Math.round((owner.completed / owner.assigned) * 100) : 0;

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

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          onMouseEnter={handleOpenHover}
          onMouseLeave={scheduleClose}
          onClick={() => setOpen((prev) => !prev)}
          className="flex items-center gap-2.5 min-w-0 text-left rounded-lg p-1 -m-1 hover:bg-sunken/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label={`View details for attestor ${owner.name}`}
        >
          <span
            className={cn(
              "w-8 h-8 rounded-full text-xs font-bold flex items-center justify-center shrink-0",
              avatarCls
            )}
            aria-hidden="true"
          >
            {owner.initials}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-text-default truncate">
              {owner.name}
            </p>
            <p className="text-[11px] text-text-muted truncate">
              {owner.roleLabel} · {owner.contextLine}
            </p>
          </div>
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          sideOffset={6}
          onMouseEnter={handleOpenHover}
          onMouseLeave={scheduleClose}
          className="z-[90] w-72 rounded-xl bg-surface border border-border-strong shadow-dropdown p-3.5 text-xs text-text-default space-y-3 animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={cn(
                  "w-8 h-8 rounded-full text-xs font-bold flex items-center justify-center shrink-0",
                  avatarCls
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
            <div className="flex items-center gap-1 shrink-0">
              {(owner.escalatedCount ?? 0) > 0 && (
                <span
                  title={
                    (owner.escalatedToTargets?.length ?? 0) > 0
                      ? `Escalated to ${owner.escalatedToTargets!.join(", ")}`
                      : "Overdue escalation active"
                  }
                  className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30"
                >
                  Escalated
                </span>
              )}
              <span
                className={cn(
                  "px-2 py-0.5 rounded-full text-[10px] font-semibold",
                  badge.classes
                )}
              >
                {badge.label}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 p-2.5 rounded-lg bg-sunken/70 border border-border/60">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-text-secondary">Reviewed / assigned</span>
              <span className="font-mono font-bold text-text-default tabular-nums">
                {owner.completed} / {owner.assigned} ({reviewedPct}%)
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-text-secondary">Certified (confirmed)</span>
              <span className="font-mono font-semibold text-success tabular-nums">
                {owner.certified} / {owner.assigned}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-surface overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  owner.overdue > 0
                    ? "bg-danger"
                    : owner.pending > 0
                    ? "bg-warning"
                    : "bg-success"
                )}
                style={{ width: `${reviewedPct}%` }}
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
                ? `${owner.pending} pending review${owner.pending === 1 ? "" : "s"}`
                : "No pending reviews"}
            </span>
            {campaignActive && owner.pending > 0 && canManage && (
              <Button
                type="button"
                size="xs"
                variant="outline"
                leftIcon={<Bell className="w-3 h-3" />}
                title={owner.remindedWithin24h ? "Reminded today" : `Remind ${owner.name}`}
                className={owner.remindedWithin24h ? "opacity-55 text-text-muted" : undefined}
                onClick={() => {
                  onSendReminder(campaignId, owner);
                  setOpen(false);
                }}
              >
                {owner.remindedWithin24h ? "Reminded today" : "Send reminder"}
              </Button>
            )}
          </div>
          <Popover.Arrow className="fill-surface" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

interface AllAttestorsPopoverProps {
  owners: OwnerAttestationProgress[];
  remainingCount: number;
  campaignId: string;
  campaignActive: boolean;
  canManage: boolean;
  onSendReminder: (campaignId: string, owner: OwnerAttestationProgress) => void;
}

function AllAttestorsPopover({
  owners,
  remainingCount,
  campaignId,
  campaignActive,
  canManage,
  onSendReminder,
}: AllAttestorsPopoverProps) {
  const sortedOwners = useMemo(
    () => sortOwnersByOverdueThenPendingDesc(owners),
    [owners]
  );

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="text-xs font-semibold text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded px-1 py-0.5"
        >
          +{remainingCount} more attestor{remainingCount === 1 ? "" : "s"}
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          sideOffset={6}
          className="z-[90] w-80 sm:w-96 rounded-xl bg-surface border border-border-strong shadow-dropdown p-3.5 text-xs text-text-default space-y-2.5 animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="flex items-center justify-between pb-2 border-b border-border/70">
            <div>
              <p className="font-bold text-xs text-text-default">
                All attestors ({sortedOwners.length})
              </p>
              <p className="text-[11px] text-text-muted">
                Sorted by overdue first, then pending count
              </p>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto space-y-1.5 pr-0.5">
            {sortedOwners.map((owner) => {
              const avatarCls = getAttestorAvatarClasses(owner);
              return (
                <div
                  key={owner.name}
                  className="p-2 rounded-lg bg-sunken/60 border border-border/50 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={cn(
                        "w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0",
                        avatarCls
                      )}
                    >
                      {owner.initials}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-text-default truncate text-xs inline-flex items-center gap-1.5">
                        <span className="truncate">{owner.name}</span>
                        {(owner.escalatedCount ?? 0) > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full text-[9.5px] font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 shrink-0">
                            Escalated
                          </span>
                        )}
                      </p>
                      <p className="text-[10.5px] text-text-muted truncate">
                        {owner.roleLabel} · {owner.contextLine}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={cn(
                        "text-[11px] font-mono font-semibold tabular-nums",
                        owner.overdue > 0
                          ? "text-danger"
                          : owner.pending > 0
                          ? "text-text-secondary"
                          : "text-success"
                      )}
                    >
                      {owner.overdue > 0
                        ? `${owner.overdue} overdue`
                        : owner.pending > 0
                        ? `${owner.pending} pending`
                        : `${owner.completed}/${owner.assigned}`}
                    </span>
                    {campaignActive && owner.pending > 0 && canManage && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        leftIcon={<Bell className="w-3 h-3" />}
                        title={owner.remindedWithin24h ? "Reminded today" : `Remind ${owner.name}`}
                        className={owner.remindedWithin24h ? "opacity-55 text-text-muted" : undefined}
                        onClick={() => onSendReminder(campaignId, owner)}
                      >
                        Remind
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <Popover.Arrow className="fill-surface" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export interface CampaignCardProps {
  campaign: AttestationCampaign;
  cis: CIItem[];
  relationships?: CIRelationship[];
  onOpenWorkspace: (campaignId: string) => void;
  onExportCsv: (campaign: AttestationCampaign) => void;
  onCloseCampaign: (campaign: AttestationCampaign) => void;
  onEditDraft: (campaign: AttestationCampaign) => void;
  onLaunchDraft: (campaign: AttestationCampaign) => void;
  onSendReminder: (campaignId: string, owner: OwnerAttestationProgress) => void;
  onEscalateOverdue?: (campaignId: string) => void;
}

export function CampaignCard({
  campaign,
  cis,
  relationships = [],
  onOpenWorkspace,
  onExportCsv,
  onCloseCampaign,
  onEditDraft,
  onLaunchDraft,
  onSendReminder,
  onEscalateOverdue,
}: CampaignCardProps) {
  const { allowed: canManage } = usePermission(PERMISSIONS.ATTESTATION_MANAGE);
  const { displayCurrency, ratesTable } = useDisplayCurrency();
  const { tenantDefaultTimezone } = useTimezone();
  const orgTimeZone = tenantDefaultTimezone || "UTC";

  const businessImpact = useMemo(
    () =>
      computeCampaignBusinessImpact(
        campaign,
        cis,
        relationships,
        displayCurrency,
        ratesTable
      ),
    [campaign, cis, relationships, displayCurrency, ratesTable]
  );

  const effStatus = useMemo(
    () => computeEffectiveCampaignStatus(campaign),
    [campaign]
  );
  const stats = useMemo(() => campaignStats(campaign), [campaign]);
  const urgency = useMemo(
    () => getCampaignUrgencyInfo(campaign, new Date(), orgTimeZone),
    [campaign, orgTimeZone]
  );
  const graceInfo = useMemo(
    () => getGracePeriodInfo(campaign, new Date(), orgTimeZone),
    [campaign, orgTimeZone]
  );
  const escalationCandidates = useMemo(
    () => computeEscalationCandidates(campaign),
    [campaign]
  );
  const actionableEscalations = useMemo(
    () => getActionableEscalationCandidates(campaign),
    [campaign]
  );
  const allEscalatedWithin24h =
    escalationCandidates.length > 0 && actionableEscalations.length === 0;
  const escalationBtnCount =
    actionableEscalations.length > 0
      ? actionableEscalations.length
      : escalationCandidates.length;
  const nextQuarterDate = useMemo(
    () =>
      effStatus === "Closed" && campaign.recurrence === "Quarterly"
        ? getNextQuarterStartDate(campaign)
        : null,
    [effStatus, campaign]
  );

  const lifecycleSteps = useMemo(() => {
    const order = ["Draft", "Active", "Closing", "Closed"] as const;
    const currentIdx =
      effStatus === "Cancelled"
        ? -1
        : order.indexOf(effStatus as (typeof order)[number]);
    const unattestedEstimate =
      graceInfo.unattestedDate ||
      (campaign.dueDate ? formatDateOnly(campaign.dueDate, { dateFormat: "YYYY-MM-DD" }) : "");
    return [
      {
        key: "Draft",
        label: "Draft",
        date: campaign.createdAt ? formatShortDate(campaign.createdAt) : "—",
      },
      {
        key: "Active",
        label: "Active",
        date: campaign.launchedAt
          ? formatShortDate(campaign.launchedAt)
          : effStatus === "Draft"
          ? "On launch"
          : "—",
      },
      {
        key: "Closing",
        label: "Closing",
        date: campaign.dueDate ? formatShortDate(campaign.dueDate) : "—",
      },
      {
        key: "Closed",
        label: "Closed",
        date: campaign.closedAt
          ? formatShortDate(campaign.closedAt)
          : unattestedEstimate
          ? `By ${formatShortDate(unattestedEstimate)}`
          : "—",
      },
    ].map((s, idx) => ({
      ...s,
      isCurrent: currentIdx === idx,
      isCompleted: currentIdx > idx,
    }));
  }, [effStatus, campaign, graceInfo.unattestedDate]);

  const owners = useMemo(
    () =>
      sortOwnersByOverdueThenPendingDesc(
        deriveCampaignOwnerProgress(campaign, cis)
      ),
    [campaign, cis]
  );

  // For unlaunched Draft campaigns, preview matched CIs & owners from scope
  const draftPreview = useMemo(() => {
    if (effStatus !== "Draft") return null;
    const matched = matchScopeCIs(campaign.scope, cis);
    const ownerSet = new Set<string>();
    matched.forEach((ci) => ownerSet.add(resolveItemOwner(ci).owner));
    return {
      ciCount: matched.length,
      ownerCount: ownerSet.size,
    };
  }, [effStatus, campaign.scope, cis]);

  const segments = useMemo(
    () => getProgressSegments(stats, effStatus === "Closed"),
    [stats, effStatus]
  );

  const nonZeroSegments = useMemo(
    () => segments.filter((s) => s.count > 0),
    [segments]
  );

  const topOwners = owners.slice(0, 3);
  const remainingCount = Math.max(0, owners.length - 3);
  const campaignActive = effStatus === "Active" || effStatus === "Closing";
  const allCertified = owners.length > 0 && stats.pendingCount === 0;

  const statusVariant =
    effStatus === "Closed"
      ? "success"
      : effStatus === "Closing"
      ? "warning"
      : effStatus === "Active"
      ? "info"
      : "neutral";

  const ciCountDisplay =
    effStatus === "Draft" && draftPreview ? draftPreview.ciCount : stats.total;
  const attestorCountDisplay =
    effStatus === "Draft" && draftPreview ? draftPreview.ownerCount : owners.length;

  const classLabel =
    campaign.scope.ciClasses.length === 0
      ? "All classes"
      : campaign.scope.ciClasses.join(", ");
  const envLabel =
    campaign.scope.environments.length === 0
      ? "All environments"
      : campaign.scope.environments.join(", ");

  return (
    <Card className="bg-surface border-border flex flex-col justify-between shadow-card hover:shadow-raised transition-shadow">
      <div>
        {/* Top Row: ID + 2-line title left, Status Lozenge + Urgency chip right */}
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
          <div className="min-w-0 space-y-1 flex-1">
            <span className="font-mono text-xs text-text-secondary block">
              {campaign.id}
            </span>
            <CardTitle className="text-base font-medium text-text-default leading-snug line-clamp-2">
              {campaign.name}
            </CardTitle>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0 sm:justify-end">
            <Lozenge appearance="bold" variant={statusVariant} size="sm">
              {effStatus}
            </Lozenge>

            {urgency.show && (
              <span
                className={cn(
                  "inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-medium whitespace-nowrap",
                  urgency.tone === "danger"
                    ? "bg-danger-bg text-danger border-danger/30"
                    : urgency.tone === "warning"
                    ? "bg-warning-bg text-warning border-warning/30"
                    : "bg-sunken text-text-secondary border-border"
                )}
              >
                {urgency.label}
              </span>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4 text-xs">
          {/* Scope Chips Row */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-full bg-sunken border border-border/70 text-text-secondary text-xs">
              {classLabel}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-sunken border border-border/70 text-text-secondary text-xs">
              {envLabel}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-sunken border border-border/70 text-text-secondary font-mono text-xs">
              {ciCountDisplay} CIs
            </span>
            <span className="px-2 py-0.5 rounded-full bg-sunken border border-border/70 text-text-secondary font-mono text-xs">
              {attestorCountDisplay} attestors
            </span>
            <span className="px-2 py-0.5 rounded-full bg-sunken border border-border/70 text-text-secondary font-mono text-xs">
              Due {campaign.dueDate}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium",
                businessImpact.serviceCount > 0 && businessImpact.riskDisplayAmount > 0
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300"
                  : "bg-sunken border-border/70 text-text-secondary"
              )}
              title={
                businessImpact.serviceNames.length > 0
                  ? `Services: ${businessImpact.serviceNames.join(", ")}`
                  : "No business services mapped in this campaign scope"
              }
            >
              <Briefcase className="w-3 h-3 shrink-0" />
              Covers {businessImpact.serviceCount} business{" "}
              {businessImpact.serviceCount === 1 ? "service" : "services"} &bull;{" "}
              <span className="font-mono font-semibold">
                {businessImpact.riskFormatted}
              </span>{" "}
              at risk
            </span>
          </div>

          {/* Round 2 Task 3: Grace Period Banner for Closing Campaigns */}
          {graceInfo.inGrace && (
            <div
              role="status"
              className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-300"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span className="font-medium">{graceInfo.bannerText}</span>
            </div>
          )}

          {/* Round 2 Task 4: Recurrence Preview for Closed Quarterly Campaigns */}
          {nextQuarterDate && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-sunken border border-border text-xs text-text-secondary">
              <CalendarClock className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>
                Next campaign:{" "}
                <strong className="font-mono text-text-default">{nextQuarterDate}</strong>{" "}
                (scheduled, mock)
              </span>
            </div>
          )}

          {/* Round 2 Task 3: Lifecycle Stepper (Draft -> Active -> Closing -> Closed) */}
          <div
            aria-label="Campaign lifecycle progress"
            className="grid grid-cols-4 gap-1.5 p-2 rounded-lg bg-sunken/40 border border-border/60"
          >
            {lifecycleSteps.map((step) => (
              <div
                key={step.key}
                className={cn(
                  "rounded-md px-2 py-1 border text-[11px] transition-colors",
                  step.isCurrent
                    ? step.key === "Closing"
                      ? "bg-warning-bg border-warning/40 text-warning font-semibold"
                      : step.key === "Closed"
                      ? "bg-success-bg border-success/40 text-success font-semibold"
                      : "bg-primary/10 border-primary/40 text-primary font-semibold"
                    : step.isCompleted
                    ? "bg-surface border-border text-text-default"
                    : "bg-transparent border-transparent text-text-muted"
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate">{step.label}</span>
                  <span
                    className={cn(
                      "w-1.5 h-1.5 rounded-full shrink-0",
                      step.isCurrent
                        ? "bg-current"
                        : step.isCompleted
                        ? "bg-success"
                        : "bg-border-strong"
                    )}
                  />
                </div>
                <span className="block text-[10px] font-mono truncate opacity-85 mt-0.5">
                  {step.date}
                </span>
              </div>
            ))}
          </div>

          {/* Progress Block: Reviewed vs Certified + 10px Segmented Stacked Bar + Legend */}
          <div className="p-3 rounded-lg bg-sunken/50 border border-border/70 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-4 flex-wrap">
                <span className="text-xs text-text-default font-medium tabular-nums">
                  Reviewed{" "}
                  <strong className="font-mono text-text-default">
                    {stats.completedCount} / {stats.total} ({stats.completionPct}%)
                  </strong>
                </span>
                <span className="text-xs text-text-default font-medium tabular-nums">
                  Certified{" "}
                  <strong className="font-mono text-success">
                    {stats.certifiedCount} / {stats.total} ({stats.certifiedPct}%)
                  </strong>
                </span>
              </div>

              <span
                className="inline-flex items-center gap-1 text-text-muted cursor-help"
                title="Reviewed counts every submitted response. Certified counts only confirmed CIs."
                aria-label="Reviewed counts every submitted response. Certified counts only confirmed CIs."
              >
                <Info className="w-3.5 h-3.5" />
              </span>
            </div>

            {/* 10px Segmented Stacked Bar */}
            <div
              className="h-[10px] w-full rounded-full bg-sunken border border-border/50 flex items-center gap-[2px] overflow-hidden"
              role="img"
              aria-label={`Progress breakdown for ${campaign.name}`}
            >
              {stats.total === 0 ? (
                <div className="h-full w-full bg-border/60 rounded-full" />
              ) : (
                nonZeroSegments.map((seg) => {
                  const segStyle = getSegmentStyle(seg.key);
                  return (
                    <div
                      key={seg.key}
                      title={`${seg.label} ${seg.count}`}
                      aria-label={`${seg.label} ${seg.count}`}
                      className={cn("h-full first:rounded-l-full last:rounded-r-full transition-all", segStyle.bar)}
                      style={{
                        width: `${seg.pct}%`,
                        ...(segStyle.hatched
                          ? {
                              backgroundImage:
                                "repeating-linear-gradient(45deg, transparent, transparent 3px, currentColor 3px, currentColor 4px)",
                            }
                          : undefined),
                      }}
                    />
                  );
                })
              )}
            </div>

            {/* Segment Legend */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
              {stats.total === 0 ? (
                <span className="text-text-muted">
                  Scope not frozen yet — launch draft to generate CI review items.
                </span>
              ) : (
                nonZeroSegments.map((seg) => {
                  const segStyle = getSegmentStyle(seg.key);
                  return (
                    <span key={seg.key} className="inline-flex items-center gap-1.5">
                      <span
                        className={cn("w-2 h-2 rounded-full shrink-0", segStyle.dot)}
                        aria-hidden="true"
                      />
                      <span>
                        {seg.label} <strong className="font-mono text-text-default">{seg.count}</strong>
                      </span>
                    </span>
                  );
                })
              )}
            </div>
          </div>

          {/* Attestors "Needs attention" List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-text-default">Attestors</span>
              {effStatus === "Draft" ? (
                <span className="text-xs text-text-muted">Assigned on launch</span>
              ) : allCertified ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-bg text-success text-xs font-medium">
                  <CheckCircle2 className="w-3 h-3" />
                  All certified
                </span>
              ) : (
                <span className="text-xs text-text-muted tabular-nums">
                  {owners.length} attestors · {stats.pendingCount} pending
                </span>
              )}
            </div>

            {topOwners.length > 0 && (
              <div className="divide-y divide-border/50 border border-border/60 rounded-lg px-3 bg-surface">
                {topOwners.map((owner) => {
                  const reviewedPct =
                    owner.assigned > 0
                      ? Math.round((owner.completed / owner.assigned) * 100)
                      : 0;
                  const showRemind = campaignActive && owner.pending > 0 && canManage;

                  return (
                    <div
                      key={owner.name}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <AttestorDetailTrigger
                        owner={owner}
                        campaignId={campaign.id}
                        campaignActive={campaignActive}
                        canManage={canManage}
                        onSendReminder={onSendReminder}
                      />

                      <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap shrink-0 pl-10 sm:pl-0">
                        <div
                          className="w-[70px] h-1.5 rounded-full bg-sunken border border-border/40 overflow-hidden"
                          title={`Reviewed ${owner.completed} of ${owner.assigned}`}
                        >
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              owner.overdue > 0
                                ? "bg-danger"
                                : owner.pending > 0
                                ? "bg-warning"
                                : "bg-success"
                            )}
                            style={{ width: `${reviewedPct}%` }}
                          />
                        </div>

                        <span
                          className={cn(
                            "text-xs tabular-nums min-w-[74px] sm:text-right",
                            owner.overdue > 0
                              ? "text-danger font-semibold"
                              : owner.pending > 0
                              ? "text-text-secondary font-medium"
                              : "text-success font-medium"
                          )}
                        >
                          {owner.overdue > 0
                            ? `${owner.overdue} overdue`
                            : owner.pending > 0
                            ? `${owner.pending} pending`
                            : "All reviewed"}
                        </span>

                        {showRemind && (
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            leftIcon={<Bell className="w-3 h-3" />}
                            title={
                              owner.remindedWithin24h
                                ? "Reminded today"
                                : `Remind ${owner.name}`
                            }
                            aria-label={
                              owner.remindedWithin24h
                                ? `Reminded today: ${owner.name}`
                                : `Remind ${owner.name}`
                            }
                            className={
                              owner.remindedWithin24h
                                ? "opacity-55 text-text-muted"
                                : undefined
                            }
                            onClick={() => onSendReminder(campaign.id, owner)}
                          >
                            Remind
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {remainingCount > 0 && (
              <div className="pt-0.5">
                <AllAttestorsPopover
                  owners={owners}
                  remainingCount={remainingCount}
                  campaignId={campaign.id}
                  campaignActive={campaignActive}
                  canManage={canManage}
                  onSendReminder={onSendReminder}
                />
              </div>
            )}
          </div>
        </CardContent>
      </div>

      {/* Card Footer */}
      <div className="px-5 pb-4 pt-3 border-t border-border/60 flex flex-wrap items-center justify-between gap-2">
        {effStatus === "Draft" ? (
          <>
            <Can permission={PERMISSIONS.ATTESTATION_MANAGE}>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Pencil className="w-3.5 h-3.5" />}
                onClick={() => onEditDraft(campaign)}
              >
                Edit draft
              </Button>
            </Can>
            <Can permission={PERMISSIONS.ATTESTATION_MANAGE}>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Rocket className="w-3.5 h-3.5" />}
                onClick={() => onLaunchDraft(campaign)}
              >
                Launch
              </Button>
            </Can>
          </>
        ) : (
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ShieldCheck className="w-3.5 h-3.5 text-primary" />}
              onClick={() => onOpenWorkspace(campaign.id)}
            >
              Open workspace
            </Button>

            <div className="flex items-center gap-2 flex-wrap">
              <Can permission={PERMISSIONS.ATTESTATION_VIEW}>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<Download className="w-3.5 h-3.5" />}
                  onClick={() => onExportCsv(campaign)}
                >
                  Export CSV
                </Button>
              </Can>

              {campaignActive && escalationCandidates.length > 0 && onEscalateOverdue && (
                <Can permission={PERMISSIONS.ATTESTATION_MANAGE}>
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<ShieldAlert className="w-3.5 h-3.5 text-rose-500" />}
                    title={
                      allEscalatedWithin24h
                        ? "All >3d overdue items were escalated in the last 24 hours"
                        : `Escalate ${escalationBtnCount} pending item(s) overdue by more than 3 days`
                    }
                    className={
                      allEscalatedWithin24h ? "opacity-60 text-text-muted" : undefined
                    }
                    onClick={() => onEscalateOverdue(campaign.id)}
                  >
                    Escalate overdue ({escalationBtnCount})
                  </Button>
                </Can>
              )}

              {campaignActive && (
                <Can permission={PERMISSIONS.ATTESTATION_MANAGE}>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onCloseCampaign(campaign)}
                  >
                    Close campaign
                  </Button>
                </Can>
              )}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
