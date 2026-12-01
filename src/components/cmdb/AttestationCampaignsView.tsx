"use client";

import React, { useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  Plus,
  Calendar,
  ShieldCheck,
  Check,
  X,
  Lock,
  Bell,
  Clock,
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
  onSendReminder: (campaignId: string, owner: OwnerAttestationProgress) => void;
}

function OwnerProgressChip({
  owner,
  campaignId,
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
              <span className="text-text-secondary">CIs Certified vs Assigned</span>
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
                : "All assigned CIs verified"}
            </span>
            <Button
              type="button"
              size="xs"
              variant={owner.pending > 0 ? "primary" : "secondary"}
              leftIcon={<Bell className="w-3 h-3" />}
              onClick={() => {
                onSendReminder(campaignId, owner);
                setOpen(false);
              }}
            >
              Send reminder
            </Button>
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
  onSendReminder: (campaignId: string, owner: OwnerAttestationProgress) => void;
}

function AllOwnersPopover({
  owners,
  remainingCount,
  campaignId,
  onSendReminder,
}: AllOwnersPopoverProps) {
  const sortedOwners = useMemo(() => sortOwnersByPendingDesc(owners), [owners]);

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sunken hover:bg-selected text-text-secondary hover:text-primary border border-border text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label={`Show all ${owners.length} participating owners`}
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
                All Participating Owners ({sortedOwners.length})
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
                    {owner.pending > 0 && (
                      <button
                        type="button"
                        onClick={() => onSendReminder(campaignId, owner)}
                        title={`Send reminder to ${owner.name}`}
                        aria-label={`Send reminder to ${owner.name}`}
                        className="p-1.5 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary transition-colors"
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
    cis,
    certifyCampaignCI,
    addAttestationCampaign,
    sendAttestationReminder,
    showToast,
    activeTenant,
    session,
    userRole,
  } = useCMDB();

  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);

  // New campaign state
  const [name, setName] = useState("");
  const [scope, setScope] = useState("");
  const [dueDate, setDueDate] = useState("2026-12-31");
  const [owners] = useState("Sarah Jenkins, David Chen, Marcus Vance");

  const selectedCampaign = useMemo(
    () => attestationCampaigns.find((c) => c.id === selectedCampaignId) || null,
    [attestationCampaigns, selectedCampaignId]
  );

  const handleCreateCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const newCamp: AttestationCampaign = {
      id: `ATT-${Date.now().toString().slice(-4)}`,
      name,
      scope,
      ownerList: owners.split(",").map((s) => s.trim()).filter(Boolean),
      dueDate,
      outcome: "Draft",
      completionPercentage: 0,
      totalCIs: 30,
      certifiedCIs: 0,
      rejectedCIs: 0,
    };

    addAttestationCampaign(newCamp);
    setIsAddOpen(false);
    showToast("success", "Attestation Campaign Launched", `Campaign "${name}" initialized.`);
    setName("");
    setScope("");
  };

  const handleCertify = (campaignId: string, ciId: string, verified: boolean) => {
    certifyCampaignCI(campaignId, ciId, verified ? "Certified" : "Rejected");
  };

  const handleSendReminder = (campaignId: string, owner: OwnerAttestationProgress) => {
    const actor = session?.name || (userRole ? `${userRole}` : "CMDB Administrator");
    sendAttestationReminder(campaignId, owner.name, owner.pending, actor);
  };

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
            Periodic compliance verification where system owners certify accuracy, live status and operational accountability
          </p>
        </div>

        <Can permission={PERMISSIONS.ATTESTATION_MANAGE}>
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => setIsAddOpen(true)}
          >
            Launch Campaign
          </Button>
        </Can>
      </div>

      {/* Campaign Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {attestationCampaigns.map((camp) => {
          const ownerProgress = deriveCampaignOwnerProgress(camp, cis);
          const visibleOwners = ownerProgress.slice(0, 4);
          const remainingCount = Math.max(0, ownerProgress.length - 4);

          return (
            <Card
              key={camp.id}
              hoverEffect
              className="bg-surface border-border flex flex-col justify-between"
            >
              <div>
                <CardHeader className="pb-3 flex flex-row items-start justify-between">
                  <div className="min-w-0 pr-2 space-y-0.5">
                    <span className="font-mono text-[10px] text-text-muted font-bold">
                      {camp.id}
                    </span>
                    <CardTitle className="text-xs font-bold truncate">
                      {camp.name}
                    </CardTitle>
                  </div>
                  <Lozenge
                    appearance="bold"
                    variant={
                      camp.outcome === "Completed"
                        ? "success"
                        : camp.outcome === "In Progress"
                        ? "info"
                        : "neutral"
                    }
                  >
                    {camp.outcome}
                  </Lozenge>
                </CardHeader>

                <CardContent className="space-y-3.5 text-sm">
                  <div>
                    <span className="text-xs font-bold uppercase text-text-muted">
                      Scope Description
                    </span>
                    <p className="text-text-secondary text-sm line-clamp-2 mt-0.5 leading-relaxed">
                      {camp.scope}
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between font-medium text-xs">
                      <span className="text-text-secondary">Completion</span>
                      <span className="font-bold text-primary font-mono text-sm">
                        {camp.completionPercentage}%
                      </span>
                    </div>
                    <ProgressBar
                      value={camp.completionPercentage}
                      max={100}
                      variant="brand"
                      size="sm"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-border text-xs">
                    <div>
                      <span className="text-text-muted">Due Date</span>
                      <p className="font-semibold text-text-default flex items-center gap-1.5 mt-0.5">
                        <Calendar className="w-3.5 h-3.5 text-text-muted" />
                        {camp.dueDate}
                      </p>
                    </div>
                    <div>
                      <span className="text-text-muted">Certified</span>
                      <p className="font-semibold text-success font-mono mt-0.5">
                        {camp.certifiedCIs} / {camp.totalCIs} CIs
                      </p>
                    </div>
                  </div>

                  <div>
                    <span className="text-text-muted text-xs uppercase font-bold">
                      Participating Owners
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      {visibleOwners.map((owner) => (
                        <OwnerProgressChip
                          key={owner.name}
                          owner={owner}
                          campaignId={camp.id}
                          onSendReminder={handleSendReminder}
                        />
                      ))}

                      {remainingCount > 0 && (
                        <AllOwnersPopover
                          owners={ownerProgress}
                          remainingCount={remainingCount}
                          campaignId={camp.id}
                          onSendReminder={handleSendReminder}
                        />
                      )}
                    </div>
                  </div>
                </CardContent>
              </div>

              <div className="p-4 pt-0">
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full justify-center"
                  leftIcon={<ShieldCheck className="w-4 h-4 text-primary" />}
                  onClick={() => setSelectedCampaignId(camp.id)}
                >
                  Open Audit Workspace
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Audit Workspace Modal for Selected Campaign */}
      {selectedCampaign && (
        <Modal
          isOpen={Boolean(selectedCampaign)}
          onClose={() => setSelectedCampaignId(null)}
          title={`Attestation Workspace: ${selectedCampaign.name}`}
          description={`Scope: ${selectedCampaign.scope} • Target Deadline: ${selectedCampaign.dueDate}`}
          size="lg"
          footer={
            <ModalFooter>
              <Button size="sm" variant="outline" onClick={() => setSelectedCampaignId(null)}>
                Close Workspace
              </Button>
            </ModalFooter>
          }
        >
          <div className="flex items-center justify-between p-3.5 rounded-lg bg-sunken border border-border">
            <div>
              <span className="font-bold text-text-default text-sm">Campaign Progress</span>
              <p className="text-xs text-text-muted">
                {selectedCampaign.certifiedCIs} of {selectedCampaign.totalCIs} CIs verified by owners
              </p>
            </div>
            <span className="font-mono font-bold text-base text-primary">
              {selectedCampaign.completionPercentage}%
            </span>
          </div>

          <div className="space-y-2">
            <span className="font-bold text-xs uppercase tracking-wider text-text-muted block">
              CIs Assigned for Verification
            </span>
            <div className="divide-y divide-border/60 border border-border rounded-lg max-h-60 overflow-y-auto">
              {cis.slice(0, 5).map((ci) => (
                <div key={ci.id} className="p-3 flex items-center justify-between hover:bg-sunken/40">
                  <div>
                    <span className="font-semibold text-text-default block text-sm">{ci.name}</span>
                    <span className="text-xs font-mono text-text-muted">
                      {ci.id} &bull; Owner: {ci.owner}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Can
                      permission={PERMISSIONS.CI_ATTEST}
                      resource={{
                        id: ci.id,
                        ciClass: ci.ciClass,
                        environment: ci.environment,
                        ownerGroup: ci.supportGroup || ci.owner,
                      }}
                    >
                      <Button
                        size="xs"
                        variant="primary"
                        leftIcon={<Check className="w-3 h-3" />}
                        onClick={() => handleCertify(selectedCampaign.id, ci.id, true)}
                      >
                        Certify Live
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        leftIcon={<X className="w-3 h-3" />}
                        onClick={() => handleCertify(selectedCampaign.id, ci.id, false)}
                      >
                        Flag Stale
                      </Button>
                    </Can>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {/* Launch Campaign Modal */}
      <Modal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        title="Launch Attestation Campaign"
        description="Schedule a recurring periodic attestation cycle for IT asset owners"
        size="md"
        footer={
          <ModalFooter>
            <Button size="xs" variant="outline" type="button" onClick={() => setIsAddOpen(false)}>
              Cancel
            </Button>
            <Button size="xs" variant="primary" type="submit" form="create-campaign-form">
              Launch Campaign
            </Button>
          </ModalFooter>
        }
      >
        <form id="create-campaign-form" onSubmit={handleCreateCampaign} className="space-y-4 text-xs">
          <div>
            <label className="text-xs font-semibold text-text-default block mb-1">Campaign Title</label>
            <input
              type="text"
              required
              placeholder="e.g. Q4 2026 Tier-0 Production Attestation"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-surface border border-border rounded p-2 text-xs text-text-default focus:ring-1 focus:ring-primary"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-text-default block mb-1">Scope</label>
            <input
              type="text"
              required
              placeholder="e.g. All Production Tier-1 CIs with Financial ledger dependencies"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              className="w-full bg-surface border border-border rounded p-2 text-xs text-text-default focus:ring-1 focus:ring-primary"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-text-default block mb-1">Due Date</label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full bg-surface border border-border rounded p-2 text-xs text-text-default focus:ring-1 focus:ring-primary"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
