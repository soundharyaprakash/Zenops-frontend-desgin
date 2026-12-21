"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Lock, Rocket, Save } from "lucide-react";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { CI_CLASSES, ENVIRONMENTS } from "@/lib/constants";
import {
  formatScopeSummary,
  matchScopeCIs,
  resolveItemOwner,
  resolveTenantId,
} from "@/lib/attestation/selectors";
import { AttestationCampaign, CampaignScope, CIItem } from "@/types/cmdb";
import { useCMDB } from "@/context/cmdb-context";
import { buildMasterLocationTree } from "@/lib/cmdb/locations";
import { LocationFilterDropdown } from "@/components/cmdb/LocationFilterDropdown";
import { cn } from "@/lib/utils";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { addDaysDateOnly, formatDateKeyInTimeZone } from "@/lib/timezone/timezone";

const EXCLUDABLE_LIFECYCLES = ["Retired", "Decommissioning", "Disposed", "Pipeline", "In Stock"];

function getTomorrowIsoDate(timeZone: string): string {
  return addDaysDateOnly(formatDateKeyInTimeZone(new Date(), timeZone), 1);
}

function getDefaultFutureDueDate(timeZone: string): string {
  return addDaysDateOnly(formatDateKeyInTimeZone(new Date(), timeZone), 30);
}

interface LaunchCampaignModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTenant: string;
  cis: CIItem[];
  existingCampaigns: AttestationCampaign[];
  editingDraft?: AttestationCampaign | null;
  onSubmitCampaign: (payload: {
    draftId?: string;
    name: string;
    scope: CampaignScope;
    dueDate: string;
    graceDays: number;
    recurrence: "None" | "Quarterly";
    mode: "Draft" | "Launch";
  }) => { success: boolean; error?: string };
}

export function LaunchCampaignModal({
  isOpen,
  onClose,
  activeTenant,
  cis,
  existingCampaigns,
  editingDraft,
  onSubmitCampaign,
}: LaunchCampaignModalProps) {
  const tenantId = useMemo(() => resolveTenantId(activeTenant), [activeTenant]);
  const { locations } = useCMDB();
  const { timezone } = useTimezone();

  const [name, setName] = useState("");
  const [ciClasses, setCiClasses] = useState<string[]>([]);
  const [environments, setEnvironments] = useState<string[]>([]);
  const [locationIds, setLocationIds] = useState<string[]>([]);
  const [excludeLifecycle, setExcludeLifecycle] = useState<string[]>([
    "Retired",
    "Decommissioning",
  ]);
  const [savedFilterLabel, setSavedFilterLabel] = useState("");
  const [dueDate, setDueDate] = useState(() => getDefaultFutureDueDate(timezone));
  const [graceDays, setGraceDays] = useState(7);
  const [recurrence, setRecurrence] = useState<"None" | "Quarterly">("None");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const locationTree = useMemo(
    () => buildMasterLocationTree(locations, cis),
    [locations, cis]
  );

  useEffect(() => {
    if (!isOpen) return;
    if (editingDraft) {
      setName(editingDraft.name);
      setCiClasses(editingDraft.scope.ciClasses || []);
      setEnvironments(editingDraft.scope.environments || []);
      setLocationIds(editingDraft.scope.locationIds || []);
      setExcludeLifecycle(
        editingDraft.scope.excludeLifecycle || ["Retired", "Decommissioning"]
      );
      setSavedFilterLabel(editingDraft.scope.savedFilterLabel || "");
      setDueDate(editingDraft.dueDate || getDefaultFutureDueDate(timezone));
      setGraceDays(editingDraft.graceDays ?? 7);
      setRecurrence(editingDraft.recurrence || "None");
    } else {
      setName("");
      setCiClasses([]);
      setEnvironments([]);
      setLocationIds([]);
      setExcludeLifecycle(["Retired", "Decommissioning"]);
      setSavedFilterLabel("");
      setDueDate(getDefaultFutureDueDate(timezone));
      setGraceDays(7);
      setRecurrence("None");
    }
    setErrorMsg(null);
  }, [isOpen, editingDraft, timezone]);

  const currentScope: CampaignScope = useMemo(
    () => ({
      tenantId,
      ciClasses,
      environments,
      locationIds: locationIds.length > 0 ? locationIds : undefined,
      excludeLifecycle,
      savedFilterLabel: savedFilterLabel.trim() || undefined,
    }),
    [tenantId, ciClasses, environments, locationIds, excludeLifecycle, savedFilterLabel]
  );

  const preview = useMemo(() => {
    const matched = matchScopeCIs(currentScope, cis, locations);
    const ownerSet = new Set<string>();
    matched.forEach((ci) => {
      ownerSet.add(resolveItemOwner(ci).owner);
    });

    const activeCiIds = new Set<string>();
    existingCampaigns.forEach((c) => {
      if (editingDraft && c.id === editingDraft.id) return;
      if (c.status === "Active" || c.status === "Closing") {
        c.items.forEach((item) => activeCiIds.add(item.ciId));
      }
    });

    const overlapCount = matched.filter((ci) => activeCiIds.has(ci.id)).length;
    return {
      matchedCount: matched.length,
      ownerCount: ownerSet.size,
      overlapCount,
      scopeSummary: formatScopeSummary(currentScope, locations),
    };
  }, [currentScope, cis, locations, existingCampaigns, editingDraft]);

  const isFutureDate = useMemo(() => {
    if (!dueDate) return false;
    const todayStr = formatDateKeyInTimeZone(new Date(), timezone);
    return dueDate > todayStr;
  }, [dueDate, timezone]);

  const toggleItem = (list: string[], setList: React.Dispatch<React.SetStateAction<string[]>>, val: string) => {
    setList((prev) => (prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val]));
  };

  const handleAction = (mode: "Draft" | "Launch") => {
    setErrorMsg(null);
    if (!name.trim()) {
      setErrorMsg("Campaign title is required.");
      return;
    }
    if (!isFutureDate) {
      setErrorMsg("Due date must be in the future.");
      return;
    }
    if (preview.matchedCount === 0) {
      setErrorMsg("Cannot create a campaign with 0 matched CIs. Adjust the scope filters.");
      return;
    }

    const res = onSubmitCampaign({
      draftId: editingDraft?.id,
      name: name.trim(),
      scope: currentScope,
      dueDate,
      graceDays: Math.max(0, Number(graceDays) || 7),
      recurrence,
      mode,
    });

    if (!res.success) {
      setErrorMsg(res.error || "Failed to save campaign.");
      return;
    }
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingDraft ? `Edit Draft Campaign (${editingDraft.id})` : "Create Attestation Campaign"}
      description="Define structured scope filters, verify matched CIs & owners, and save as Draft or Launch."
      size="lg"
      footer={
        <ModalFooter>
          <Button size="sm" variant="outline" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="secondary"
            type="button"
            leftIcon={<Save className="w-3.5 h-3.5" />}
            disabled={preview.matchedCount === 0 || !name.trim() || !isFutureDate}
            onClick={() => handleAction("Draft")}
          >
            Save as Draft
          </Button>
          <Button
            size="sm"
            variant="primary"
            type="button"
            leftIcon={<Rocket className="w-3.5 h-3.5" />}
            disabled={preview.matchedCount === 0 || !name.trim() || !isFutureDate}
            onClick={() => handleAction("Launch")}
          >
            Launch Campaign
          </Button>
        </ModalFooter>
      }
    >
      <div className="space-y-4 text-xs">
        {errorMsg && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 font-medium">
            {errorMsg}
          </div>
        )}

        {/* Title & Tenant */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="font-semibold text-text-default block mb-1">
              Campaign Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              placeholder="e.g. Q1 2027 Tier-1 Production Attestation"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-surface border border-border rounded-md px-2.5 py-2 text-xs text-text-default focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <div>
            <label className="font-semibold text-text-default block mb-1">
              Tenant Boundary (Locked)
            </label>
            <div className="flex items-center gap-1.5 bg-sunken border border-border rounded-md px-2.5 py-2 text-xs text-text-secondary">
              <Lock className="w-3.5 h-3.5 shrink-0 text-text-muted" />
              <span className="truncate font-medium">{activeTenant}</span>
            </div>
          </div>
        </div>

        {/* Scope Builder */}
        <div className="p-3 rounded-lg bg-sunken/60 border border-border space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-text-default uppercase tracking-wider text-[11px]">
              Structured Scope Builder
            </span>
            <span className="text-[11px] text-text-muted">
              Leave classes or environments empty to match all
            </span>
          </div>

          <div>
            <label className="font-semibold text-text-secondary block mb-1.5">
              CI Classes ({ciClasses.length === 0 ? "All Classes" : `${ciClasses.length} selected`})
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CI_CLASSES.map((cls) => {
                const selected = ciClasses.includes(cls);
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => toggleItem(ciClasses, setCiClasses, cls)}
                    className={cn(
                      "px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors cursor-pointer",
                      selected
                        ? "bg-primary text-white border-primary"
                        : "bg-surface text-text-secondary border-border hover:border-primary/50"
                    )}
                  >
                    {cls}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="font-semibold text-text-secondary block mb-1.5">
              Environments (
              {environments.length === 0 ? "All Environments" : `${environments.length} selected`})
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ENVIRONMENTS.map((env) => {
                const selected = environments.includes(env);
                return (
                  <button
                    key={env}
                    type="button"
                    onClick={() => toggleItem(environments, setEnvironments, env)}
                    className={cn(
                      "px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors cursor-pointer",
                      selected
                        ? "bg-primary text-white border-primary"
                        : "bg-surface text-text-secondary border-border hover:border-primary/50"
                    )}
                  >
                    {env}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="font-semibold text-text-secondary block mb-1.5">
              Locations (
              {locationIds.length === 0 ? "All Locations" : `${locationIds.length} selected`})
            </label>
            <div className="max-w-sm">
              <LocationFilterDropdown
                tree={locationTree}
                selectedIds={locationIds}
                onChange={setLocationIds}
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-text-secondary block mb-1.5">
              Excluded Lifecycle States
            </label>
            <div className="flex flex-wrap gap-1.5">
              {EXCLUDABLE_LIFECYCLES.map((lc) => {
                const selected = excludeLifecycle.includes(lc);
                return (
                  <button
                    key={lc}
                    type="button"
                    onClick={() => toggleItem(excludeLifecycle, setExcludeLifecycle, lc)}
                    className={cn(
                      "px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors cursor-pointer",
                      selected
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                        : "bg-surface text-text-muted border-border hover:border-border-strong"
                    )}
                  >
                    {selected ? `Excl: ${lc}` : lc}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="font-semibold text-text-secondary block mb-1">
              Optional Scope Label
            </label>
            <input
              type="text"
              placeholder={preview.scopeSummary}
              value={savedFilterLabel}
              onChange={(e) => setSavedFilterLabel(e.target.value)}
              className="w-full bg-surface border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
        </div>

        {/* Schedule & Policy */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="font-semibold text-text-default block mb-1">
              Due Date (Future) <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              min={getTomorrowIsoDate(timezone)}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full bg-surface border border-border rounded-md px-2.5 py-2 text-xs text-text-default focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            {!isFutureDate && (
              <p className="text-[11px] text-rose-500 mt-1">Must be after today.</p>
            )}
          </div>
          <div>
            <label className="font-semibold text-text-default block mb-1">
              Grace Period (Days)
            </label>
            <input
              type="number"
              min={0}
              max={30}
              value={graceDays}
              onChange={(e) => setGraceDays(Number(e.target.value))}
              className="w-full bg-surface border border-border rounded-md px-2.5 py-2 text-xs text-text-default focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <div>
            <label className="font-semibold text-text-default block mb-1">
              Recurrence
            </label>
            <select
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as "None" | "Quarterly")}
              className="w-full bg-surface border border-border rounded-md px-2.5 py-2 text-xs text-text-default focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="None">None (One-time)</option>
              <option value="Quarterly">Quarterly</option>
            </select>
          </div>
        </div>

        {/* Live Match Preview */}
        <div
          className={cn(
            "p-3 rounded-lg border flex flex-col gap-2",
            preview.matchedCount === 0
              ? "bg-rose-500/10 border-rose-500/30"
              : "bg-emerald-500/10 border-emerald-500/30"
          )}
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              {preview.matchedCount === 0 ? (
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              <span className="font-bold text-text-default">
                {preview.matchedCount} CIs matched, {preview.ownerCount} owners
              </span>
            </div>
            <Lozenge
              appearance="subtle"
              variant={preview.matchedCount === 0 ? "danger" : "success"}
            >
              {preview.matchedCount === 0 ? "Blocked: 0 CIs" : "Scope Ready"}
            </Lozenge>
          </div>

          {preview.overlapCount > 0 && (
            <div className="flex items-center gap-2 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 rounded px-2.5 py-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {preview.overlapCount} matched CI(s) are already in another Active campaign. They will be included and flagged as <strong>overlap</strong>.
              </span>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
