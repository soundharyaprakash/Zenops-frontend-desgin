"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  Lock,
  Network,
  Save,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { useCMDB } from "@/context/cmdb-context";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { addDaysDateOnly, formatDateKeyInTimeZone } from "@/lib/timezone/timezone";
import { getLocationDisplayName } from "@/lib/cmdb/locations";
import { safeGetJson, safeSetJson } from "@/lib/storage";
import { can } from "@/lib/rbac/policy";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import {
  COMMON_OWNERS,
  ENVIRONMENTS,
  LIFECYCLE_STATUSES,
  OPERATIONAL_STATUSES,
  SUPPORT_GROUPS,
} from "@/lib/constants";
import {
  buildAttestationItemResource,
  buildSessionUserContext,
  canUserAttestItem,
  CIAttestationImpact,
  computeCIAttestationImpact,
  computeEffectiveCampaignStatus,
  detectDiscoveredMismatches,
  formatShortDate,
  getDependentCIs,
  getGracePeriodInfo,
  isCriticalOrProdCI,
  isItemOverdue,
  normalizePersonName,
  personNamesEqual,
  validateChangedSubmission,
  validateRetireSubmission,
} from "@/lib/attestation/selectors";
import { isAttestationValid } from "@/lib/cmdb-metrics/trust-score";
import {
  AttestationCampaign,
  AttestationItem,
  CIItem,
  CIRelationship,
  Outcome,
  OwnerDelegation,
} from "@/types/cmdb";
import { cn } from "@/lib/utils";

interface LocalDraft {
  outcome: Outcome;
  comments: string;
  proposedChanges: Record<string, { oldValue: string; newValue: string }>;
  reassignTo: string;
  retireChangeRecordId: string;
  savedAt: string;
}

const TASKS_PAGE_SIZE = 25;

interface OwnerTasksWorkspaceProps {
  campaigns: AttestationCampaign[];
  cis: CIItem[];
  relationships: CIRelationship[];
  delegations: OwnerDelegation[];
  activeTenant: string;
  currentUserName: string;
  onSubmitItem: (params: {
    campaignId: string;
    itemId: string;
    outcome: Outcome;
    comments?: string;
    proposedChanges?: Record<string, { oldValue: string; newValue: string }>;
    reassignTo?: string;
    retireChangeRecordId?: string;
    dependents?: string[];
    actor: string;
  }) => { success: boolean; error?: string };
  onBulkConfirm: (
    campaignId: string,
    itemIds: string[],
    comment: string,
    actor: string
  ) => { success: boolean; count: number; error?: string };
  onAmendItem: (params: {
    campaignId: string;
    itemId: string;
    outcome: Outcome;
    comments: string;
    proposedChanges?: Record<string, { oldValue: string; newValue: string }>;
    reassignTo?: string;
    retireChangeRecordId?: string;
    dependents?: string[];
    actor: string;
  }) => { success: boolean; error?: string };
  onDelegate: (
    fromOwner: string,
    toOwner: string,
    expiresAt: string,
    reason: string
  ) => { success: boolean; error?: string };
}

export function OwnerTasksWorkspace({
  campaigns,
  cis,
  relationships,
  delegations,
  activeTenant,
  currentUserName,
  onSubmitItem,
  onBulkConfirm,
  onAmendItem,
  onDelegate,
}: OwnerTasksWorkspaceProps) {
  const { session } = useCMDB();
  const { displayCurrency, ratesTable } = useDisplayCurrency();
  const { timezone, tenantDefaultTimezone } = useTimezone();
  const orgTimeZone = tenantDefaultTimezone || "UTC";
  const sessionUserCtx = useMemo(
    () => buildSessionUserContext(session, activeTenant),
    [session, activeTenant]
  );

  const hasCiAttest = useMemo(
    () => Boolean(sessionUserCtx) && can(sessionUserCtx!, PERMISSIONS.CI_ATTEST).allowed,
    [sessionUserCtx]
  );
  const hasAttestView = useMemo(
    () => Boolean(sessionUserCtx) && can(sessionUserCtx!, PERMISSIONS.ATTESTATION_VIEW).allowed,
    [sessionUserCtx]
  );
  const hasAttestManage = useMemo(
    () => Boolean(sessionUserCtx) && can(sessionUserCtx!, PERMISSIONS.ATTESTATION_MANAGE).allowed,
    [sessionUserCtx]
  );

  const [inspectReadOnlyAll, setInspectReadOnlyAll] = useState(false);
  const [selectedIdsByCampaign, setSelectedIdsByCampaign] = useState<Record<string, string[]>>({});
  const [bulkCommentByCampaign, setBulkCommentByCampaign] = useState<Record<string, string>>({});
  const [pageByCampaign, setPageByCampaign] = useState<Record<string, number>>({});
  const [drafts, setDrafts] = useState<Record<string, LocalDraft>>({});

  // Delegate modal state
  const [isDelegateOpen, setIsDelegateOpen] = useState(false);
  const [delegateTo, setDelegateTo] = useState("");
  const [delegateExpiry, setDelegateExpiry] = useState(() =>
    addDaysDateOnly(formatDateKeyInTimeZone(new Date(), timezone), 7)
  );
  const [delegateReason, setDelegateReason] = useState("");
  const [delegateError, setDelegateError] = useState<string | null>(null);

  const draftStorageKey = useMemo(
    () => `zenops_cmdb_att_drafts_v2_${activeTenant.replace(/\s+/g, "_")}`,
    [activeTenant]
  );

  useEffect(() => {
    setDrafts(
      safeGetJson<Record<string, LocalDraft>>(draftStorageKey, {}, (p): p is Record<string, LocalDraft> =>
        Boolean(p && typeof p === "object" && !Array.isArray(p))
      )
    );
  }, [draftStorageKey]);

  const persistDraft = (itemId: string, draft: LocalDraft) => {
    setDrafts((prev) => {
      const next = { ...prev, [itemId]: draft };
      safeSetJson(draftStorageKey, next);
      return next;
    });
  };

  const clearDraft = (itemId: string) => {
    setDrafts((prev) => {
      if (!prev[itemId]) return prev;
      const next = { ...prev };
      delete next[itemId];
      safeSetJson(draftStorageKey, next);
      return next;
    });
  };

  const ciMap = useMemo(() => new Map(cis.map((c) => [c.id, c])), [cis]);

  const ownerOptions = useMemo(() => {
    const set = new Set<string>();
    cis.forEach((c) => {
      const n = normalizePersonName(c.owner);
      if (n && n.toLowerCase() !== "unassigned") set.add(n);
    });
    COMMON_OWNERS.forEach((o) => set.add(normalizePersonName(o)));
    return Array.from(set).sort();
  }, [cis]);

  const activeDelegationsForUser = useMemo(() => {
    const nowMs = Date.now();
    return delegations.filter((d) => {
      const exp = new Date(`${d.expiresAt}T23:59:59Z`).getTime();
      return (
        exp >= nowMs &&
        (personNamesEqual(d.fromOwner, currentUserName) ||
          personNamesEqual(d.toOwner, currentUserName))
      );
    });
  }, [delegations, currentUserName]);

  const groupedCampaignTasks = useMemo(() => {
    const groups: Array<{
      campaign: AttestationCampaign;
      items: Array<{
        item: AttestationItem;
        ci?: CIItem;
        access: { isOwner: boolean; isDelegate: boolean; delegatedBy?: string };
        canAttestItem: boolean;
      }>;
    }> = [];

    for (const camp of campaigns) {
      const eff = computeEffectiveCampaignStatus(camp);
      if (eff !== "Active" && eff !== "Closing") continue;

      const matchedItems: Array<{
        item: AttestationItem;
        ci?: CIItem;
        access: { isOwner: boolean; isDelegate: boolean; delegatedBy?: string };
        canAttestItem: boolean;
      }> = [];

      for (const item of camp.items || []) {
        const access = canUserAttestItem(item, currentUserName, delegations);
        if (access.isOwner || access.isDelegate || inspectReadOnlyAll) {
          const ci = ciMap.get(item.ciId);
          const itemResource = buildAttestationItemResource(
            item,
            ci,
            camp,
            currentUserName,
            delegations
          );
          const itemDecision = sessionUserCtx
            ? can(sessionUserCtx, PERMISSIONS.CI_ATTEST, itemResource)
            : { allowed: false };
          matchedItems.push({
            item,
            ci,
            access,
            canAttestItem:
              itemDecision.allowed && (access.isOwner || access.isDelegate),
          });
        }
      }

      if (matchedItems.length > 0) {
        groups.push({ campaign: camp, items: matchedItems });
      }
    }
    return groups;
  }, [campaigns, currentUserName, delegations, inspectReadOnlyAll, ciMap, sessionUserCtx]);

  const handleToggleBulkSelect = (campaignId: string, itemId: string) => {
    setSelectedIdsByCampaign((prev) => {
      const existing = prev[campaignId] || [];
      if (existing.includes(itemId)) {
        return { ...prev, [campaignId]: existing.filter((id) => id !== itemId) };
      }
      if (existing.length >= 25) return prev;
      return { ...prev, [campaignId]: [...existing, itemId] };
    });
  };

  const handleBulkConfirm = (campaignId: string) => {
    const selected = selectedIdsByCampaign[campaignId] || [];
    const comment = bulkCommentByCampaign[campaignId] || "";
    const res = onBulkConfirm(campaignId, selected, comment, currentUserName);
    if (res.success) {
      setSelectedIdsByCampaign((prev) => ({ ...prev, [campaignId]: [] }));
      setBulkCommentByCampaign((prev) => ({ ...prev, [campaignId]: "" }));
    }
  };

  const submitDelegateModal = () => {
    setDelegateError(null);
    const res = onDelegate(currentUserName, delegateTo, delegateExpiry, delegateReason);
    if (!res.success) {
      setDelegateError(res.error || "Could not create delegation.");
      return;
    }
    setIsDelegateOpen(false);
    setDelegateTo("");
    setDelegateReason("");
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-surface border border-border">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-text-default">
              Owner Review Workspace
            </h2>
            <Lozenge appearance="subtle" variant="info">
              Reviewer: {currentUserName}
            </Lozenge>
            {!hasCiAttest && (
              <Lozenge appearance="subtle" variant="warning">
                Read-Only Mode (No ci.attest permission)
              </Lozenge>
            )}
          </div>
          <p className="text-xs text-text-secondary">
            Review assigned or delegated configuration items across active campaigns. Submitted responses are immutable; use Amend to append corrections.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {hasAttestView && (
            <Button
              size="xs"
              variant={inspectReadOnlyAll ? "primary" : "outline"}
              onClick={() => setInspectReadOnlyAll((v) => !v)}
            >
              {inspectReadOnlyAll ? "Showing All Tasks (Read-Only)" : "Inspect All Active Tasks"}
            </Button>
          )}
          {(hasCiAttest || hasAttestManage) && (
            <Button
              size="xs"
              variant="secondary"
              leftIcon={<Users className="w-3.5 h-3.5" />}
              onClick={() => setIsDelegateOpen(true)}
            >
              Delegate Pending Items
            </Button>
          )}
        </div>
      </div>

      {/* Active Delegations Banner */}
      {activeDelegationsForUser.length > 0 && (
        <div className="p-3 rounded-lg bg-primary/5 border border-primary/25 flex flex-wrap items-center gap-2 text-xs">
          <UserCheck className="w-4 h-4 text-primary shrink-0" />
          <span className="font-semibold text-text-default">Active Delegations:</span>
          {activeDelegationsForUser.map((del) => (
            <span
              key={del.id}
              className="px-2 py-0.5 rounded-full bg-surface border border-border text-[11px] text-text-secondary"
            >
              {del.fromOwner} &rarr; <strong>{del.toOwner}</strong> (expires {del.expiresAt})
            </span>
          ))}
        </div>
      )}

      {/* Empty State */}
      {groupedCampaignTasks.length === 0 ? (
        <Card className="bg-surface border-border">
          <CardContent className="py-12 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
            <p className="text-sm font-bold text-text-default">
              No active attestation items assigned to {currentUserName}
            </p>
            <p className="text-xs text-text-muted max-w-md mx-auto">
              Only CIs where you are the assigned owner or an active delegate appear here for attestation. Switch user personas or click Inspect All Active Tasks (if authorized) to view read-only items.
            </p>
          </CardContent>
        </Card>
      ) : (
        groupedCampaignTasks.map(({ campaign, items }) => {
          const selected = selectedIdsByCampaign[campaign.id] || [];
          const bulkComment = bulkCommentByCampaign[campaign.id] || "";
          const page = pageByCampaign[campaign.id] || 1;
          const totalPages = Math.max(1, Math.ceil(items.length / TASKS_PAGE_SIZE));
          const safePage = Math.min(page, totalPages);
          const paged = items.slice(
            (safePage - 1) * TASKS_PAGE_SIZE,
            safePage * TASKS_PAGE_SIZE
          );

          const eligibleForBulk = items.filter(
            ({ item, ci, canAttestItem }) =>
              item.status === "Pending" &&
              canAttestItem &&
              detectDiscoveredMismatches(ci).length === 0
          );

          const overdueCount = items.filter(({ item }) => isItemOverdue(item, campaign)).length;

          return (
            <Card key={campaign.id} className="bg-surface border-border">
              <CardHeader className="pb-3 border-b border-border/70">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-text-muted">
                        {campaign.id}
                      </span>
                      <CardTitle className="text-sm font-bold">{campaign.name}</CardTitle>
                      <Lozenge
                        appearance="bold"
                        variant={
                          computeEffectiveCampaignStatus(campaign) === "Closing"
                            ? "warning"
                            : "info"
                        }
                        size="xs"
                      >
                        {computeEffectiveCampaignStatus(campaign)}
                      </Lozenge>
                      {overdueCount > 0 && (
                        <Lozenge appearance="bold" variant="danger" size="xs">
                          {overdueCount} Overdue
                        </Lozenge>
                      )}
                    </div>
                    <p className="text-xs text-text-muted mt-1 flex items-center gap-2 flex-wrap">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>
                        Due {campaign.dueDate} &bull; {items.length} task(s) in queue
                      </span>
                      {getGracePeriodInfo(campaign, new Date(), orgTimeZone).inGrace && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                          {getGracePeriodInfo(campaign, new Date(), orgTimeZone).bannerText}
                        </span>
                      )}
                    </p>
                  </div>

                  {/* Bulk Confirmation Toolbar */}
                  {eligibleForBulk.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 bg-sunken/80 border border-border rounded-lg p-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          const capIds = eligibleForBulk.slice(0, 25).map((e) => e.item.id);
                          setSelectedIdsByCampaign((prev) => ({
                            ...prev,
                            [campaign.id]:
                              selected.length === capIds.length ? [] : capIds,
                          }));
                        }}
                        className="text-[11px] font-semibold text-primary hover:underline px-1"
                      >
                        {selected.length > 0 ? "Clear selection" : `Select clean items (${Math.min(25, eligibleForBulk.length)})`}
                      </button>
                      <input
                        type="text"
                        placeholder="Required bulk confirm comment..."
                        value={bulkComment}
                        onChange={(e) =>
                          setBulkCommentByCampaign((prev) => ({
                            ...prev,
                            [campaign.id]: e.target.value,
                          }))
                        }
                        className="bg-surface border border-border rounded px-2 py-1 text-xs min-w-[190px]"
                      />
                      <Button
                        size="xs"
                        variant="primary"
                        disabled={
                          selected.length === 0 ||
                          selected.length > 25 ||
                          !bulkComment.trim()
                        }
                        onClick={() => handleBulkConfirm(campaign.id)}
                      >
                        Confirm selected ({selected.length}/25)
                      </Button>
                    </div>
                  )}
                </div>
              </CardHeader>

              <CardContent className="pt-4 space-y-4">
                {paged.map(({ item, ci, access, canAttestItem }) => (
                  <OwnerTaskCard
                    key={item.id}
                    campaign={campaign}
                    item={item}
                    ci={ci}
                    dependents={getDependentCIs(item.ciId, relationships, cis)}
                    mismatches={detectDiscoveredMismatches(ci)}
                    ciImpact={computeCIAttestationImpact(
                      item.ciId,
                      cis,
                      relationships,
                      displayCurrency,
                      ratesTable
                    )}
                    ownerOptions={ownerOptions}
                    canAttest={canAttestItem}
                    delegatedBy={access.delegatedBy}
                    currentUserName={currentUserName}
                    localDraft={drafts[item.id]}
                    isBulkSelected={selected.includes(item.id)}
                    onToggleBulkSelect={() => handleToggleBulkSelect(campaign.id, item.id)}
                    onSaveDraft={(draft) => persistDraft(item.id, draft)}
                    onSubmit={(payload) => {
                      const res = onSubmitItem({
                        ...payload,
                        campaignId: campaign.id,
                        itemId: item.id,
                        actor: currentUserName,
                      });
                      if (res.success) clearDraft(item.id);
                      return res;
                    }}
                    onAmend={(payload) =>
                      onAmendItem({
                        ...payload,
                        campaignId: campaign.id,
                        itemId: item.id,
                        actor: currentUserName,
                      })
                    }
                  />
                ))}

                {totalPages > 1 && (
                  <div className="flex items-center justify-between pt-2 border-t border-border text-xs text-text-muted">
                    <span>
                      Page {safePage} of {totalPages} ({items.length} tasks)
                    </span>
                    <div className="flex gap-1.5">
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={safePage <= 1}
                        onClick={() =>
                          setPageByCampaign((p) => ({
                            ...p,
                            [campaign.id]: Math.max(1, safePage - 1),
                          }))
                        }
                      >
                        Previous
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={safePage >= totalPages}
                        onClick={() =>
                          setPageByCampaign((p) => ({
                            ...p,
                            [campaign.id]: Math.min(totalPages, safePage + 1),
                          }))
                        }
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })
      )}

      {/* Delegation Modal */}
      <Modal
        isOpen={isDelegateOpen}
        onClose={() => setIsDelegateOpen(false)}
        title="Delegate Pending Attestation Tasks"
        description="Temporarily authorize another engineer to attest your pending CIs until an expiry date."
        size="sm"
        footer={
          <ModalFooter>
            <Button size="xs" variant="outline" onClick={() => setIsDelegateOpen(false)}>
              Cancel
            </Button>
            <Button size="xs" variant="primary" disabled={!delegateTo} onClick={submitDelegateModal}>
              Confirm Delegation
            </Button>
          </ModalFooter>
        }
      >
        <div className="space-y-3 text-xs">
          {delegateError && (
            <p className="p-2 rounded bg-rose-500/10 border border-rose-500/30 text-rose-500 font-medium">
              {delegateError}
            </p>
          )}
          <div>
            <label className="font-semibold text-text-default block mb-1">Delegate To</label>
            <select
              value={delegateTo}
              onChange={(e) => setDelegateTo(e.target.value)}
              className="w-full bg-surface border border-border rounded px-2.5 py-2 text-xs"
            >
              <option value="">Select owner / backup...</option>
              {ownerOptions
                .filter((o) => !personNamesEqual(o, currentUserName))
                .map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="font-semibold text-text-default block mb-1">Expiry Date</label>
            <input
              type="date"
              value={delegateExpiry}
              onChange={(e) => setDelegateExpiry(e.target.value)}
              className="w-full bg-surface border border-border rounded px-2.5 py-2 text-xs"
            />
          </div>
          <div>
            <label className="font-semibold text-text-default block mb-1">Reason</label>
            <input
              type="text"
              placeholder="e.g. Scheduled PTO coverage"
              value={delegateReason}
              onChange={(e) => setDelegateReason(e.target.value)}
              className="w-full bg-surface border border-border rounded px-2.5 py-2 text-xs"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}

interface OwnerTaskCardProps {
  campaign: AttestationCampaign;
  item: AttestationItem;
  ci?: CIItem;
  dependents: Array<{ id: string; name: string; relationshipType: string; criticalityWeight: string }>;
  mismatches: ReturnType<typeof detectDiscoveredMismatches>;
  ciImpact?: CIAttestationImpact;
  ownerOptions: string[];
  canAttest: boolean;
  delegatedBy?: string;
  currentUserName: string;
  localDraft?: LocalDraft;
  isBulkSelected: boolean;
  onToggleBulkSelect: () => void;
  onSaveDraft: (draft: LocalDraft) => void;
  onSubmit: (payload: {
    outcome: Outcome;
    comments?: string;
    proposedChanges?: Record<string, { oldValue: string; newValue: string }>;
    reassignTo?: string;
    retireChangeRecordId?: string;
    dependents?: string[];
  }) => { success: boolean; error?: string };
  onAmend: (payload: {
    outcome: Outcome;
    comments: string;
    proposedChanges?: Record<string, { oldValue: string; newValue: string }>;
    reassignTo?: string;
    retireChangeRecordId?: string;
    dependents?: string[];
  }) => { success: boolean; error?: string };
}

function OwnerTaskCard({
  campaign,
  item,
  ci,
  dependents,
  mismatches,
  ciImpact,
  ownerOptions,
  canAttest,
  delegatedBy,
  localDraft,
  isBulkSelected,
  onToggleBulkSelect,
  onSaveDraft,
  onSubmit,
  onAmend,
}: OwnerTaskCardProps) {
  const initialProposed = useMemo(
    () => ({
      owner: {
        oldValue: ci?.owner || item.assignedOwner,
        newValue: localDraft?.proposedChanges?.owner?.newValue || ci?.owner || item.assignedOwner,
      },
      supportGroup: {
        oldValue: ci?.supportGroup || "Unassigned",
        newValue:
          localDraft?.proposedChanges?.supportGroup?.newValue || ci?.supportGroup || "Unassigned",
      },
      environment: {
        oldValue: ci?.environment || item.environment || "Production",
        newValue:
          localDraft?.proposedChanges?.environment?.newValue ||
          ci?.environment ||
          item.environment ||
          "Production",
      },
      location: {
        oldValue: getLocationDisplayName(ci?.location) || "Unassigned",
        newValue:
          localDraft?.proposedChanges?.location?.newValue ||
          getLocationDisplayName(ci?.location) ||
          "Unassigned",
      },
      lifecycleStatus: {
        oldValue: ci?.lifecycleStatus || "In Use",
        newValue:
          localDraft?.proposedChanges?.lifecycleStatus?.newValue ||
          ci?.lifecycleStatus ||
          "In Use",
      },
      operationalStatus: {
        oldValue: ci?.operationalStatus || "Operational",
        newValue:
          localDraft?.proposedChanges?.operationalStatus?.newValue ||
          ci?.operationalStatus ||
          "Operational",
      },
    }),
    [ci, item.assignedOwner, item.environment, localDraft]
  );

  const [outcome, setOutcome] = useState<Outcome>(
    localDraft?.outcome || item.outcome || "Confirmed"
  );
  const [comments, setComments] = useState(localDraft?.comments || item.comments || "");
  const [proposedChanges, setProposedChanges] =
    useState<Record<string, { oldValue: string; newValue: string }>>(initialProposed);
  const [reassignTo, setReassignTo] = useState(localDraft?.reassignTo || item.reassignTo || "");
  const [retireChangeRecordId, setRetireChangeRecordId] = useState(
    localDraft?.retireChangeRecordId || item.retireRequest?.changeRecordId || ""
  );
  const [error, setError] = useState<string | null>(null);
  const [isAmending, setIsAmending] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const isPending = item.status === "Pending";
  const overdue = isItemOverdue(item, campaign);
  const hasMismatch = mismatches.length > 0;
  const attestationValid = isAttestationValid(ci?.lastVerified);
  const needsStewardReview = isCriticalOrProdCI(ci, item.environment);
  const formEditable = canAttest && (isPending || isAmending);

  // Task 5: Normalize discovered mismatches onto canonical comparison fields
  const mismatchMap = useMemo(() => {
    const map = new Map<string, (typeof mismatches)[number]>();
    mismatches.forEach((m) => {
      const k = m.field.toLowerCase();
      if (k === "ip_address" || k === "ipaddress") map.set("ipaddress", m);
      else if (k === "support_group" || k === "supportgroup") map.set("supportgroup", m);
      else if (k === "lifecyclestatus" || k === "lifecycle") map.set("lifecyclestatus", m);
      else map.set(k, m);
    });
    return map;
  }, [mismatches]);

  const compareRows = useMemo(() => {
    const ipVal =
      ci?.identificationKeys?.ipAddress ||
      (ci as unknown as Record<string, string | undefined>)?.ip_address ||
      ci?.attributes?.ipAddress ||
      "Not assigned";
    const baseFields = [
      { key: "owner", field: "owner", label: "Owner", cmdbValue: ci?.owner || item.assignedOwner },
      {
        key: "supportgroup",
        field: "supportGroup",
        label: "Support Group",
        cmdbValue: ci?.supportGroup || "Unassigned",
      },
      {
        key: "environment",
        field: "environment",
        label: "Environment",
        cmdbValue: ci?.environment || item.environment || "Production",
      },
      {
        key: "location",
        field: "location",
        label: "Location",
        cmdbValue: getLocationDisplayName(ci?.location) || "Unassigned",
      },
      {
        key: "lifecyclestatus",
        field: "lifecycleStatus",
        label: "Lifecycle",
        cmdbValue: ci?.lifecycleStatus || "In Use",
      },
      {
        key: "ipaddress",
        field: "ipAddress",
        label: "IP Address",
        cmdbValue: String(ipVal),
      },
      {
        key: "operationalstatus",
        field: "operationalStatus",
        label: "Operational Status",
        cmdbValue: ci?.operationalStatus || "Operational",
      },
    ];

    const seenKeys = new Set(baseFields.map((r) => r.key));
    const extras = mismatches
      .filter((m) => {
        const k = m.field.toLowerCase();
        const norm =
          k === "ip_address" || k === "ipaddress"
            ? "ipaddress"
            : k === "support_group" || k === "supportgroup"
            ? "supportgroup"
            : k === "lifecyclestatus" || k === "lifecycle"
            ? "lifecyclestatus"
            : k;
        return !seenKeys.has(norm);
      })
      .map((m) => ({
        key: m.field.toLowerCase(),
        field: m.field,
        label: m.label,
        cmdbValue: m.cmdbValue,
      }));

    return [...baseFields, ...extras].map((row) => {
      const m = mismatchMap.get(row.key);
      return {
        ...row,
        mismatch: m,
        discoveredValue: m ? m.discoveredValue : row.cmdbValue,
        source: m?.source || ci?.discoverySource || "CMDB Discovery",
      };
    });
  }, [ci, item.assignedOwner, item.environment, mismatches, mismatchMap]);

  const handleUseDiscoveredValues = () => {
    if (!hasMismatch) return;
    setProposedChanges((prev) => {
      const next = { ...prev };
      compareRows.forEach((row) => {
        if (row.mismatch) {
          next[row.field] = {
            oldValue: prev[row.field]?.oldValue ?? row.cmdbValue,
            newValue: row.discoveredValue,
          };
        }
      });
      return next;
    });
    if (!comments.trim()) {
      setComments(
        `Aligned CMDB attributes with live discovery (${mismatches
          .map((m) => m.label)
          .join(", ")}).`
      );
    }
  };

  const handleSaveDraftClick = () => {
    onSaveDraft({
      outcome,
      comments,
      proposedChanges,
      reassignTo,
      retireChangeRecordId,
      savedAt: new Date().toISOString(),
    });
  };

  const handleSubmitOrAmend = () => {
    setError(null);
    if (outcome === "Changed") {
      const check = validateChangedSubmission(proposedChanges, comments);
      if (!check.valid) {
        setError(check.error || "Invalid change proposal.");
        return;
      }
    }
    if (outcome === "Retire") {
      const check = validateRetireSubmission(ci, retireChangeRecordId);
      if (!check.valid) {
        setError(check.error || "Invalid retire request.");
        return;
      }
    }
    if (outcome === "NotMine" && !reassignTo.trim()) {
      setError("Please select a suggested owner or 'Unknown'.");
      return;
    }

    const payload = {
      outcome,
      comments,
      proposedChanges: outcome === "Changed" ? proposedChanges : undefined,
      reassignTo: outcome === "NotMine" ? reassignTo : undefined,
      retireChangeRecordId: outcome === "Retire" ? retireChangeRecordId : undefined,
      dependents: outcome === "Retire" ? dependents.map((d) => `${d.name} (${d.id})`) : undefined,
    };

    if (isAmending) {
      const res = onAmend({ ...payload, comments: comments || "Amended attestation response" });
      if (!res.success) {
        setError(res.error || "Failed to record amendment.");
        return;
      }
      setIsAmending(false);
    } else {
      const res = onSubmit(payload);
      if (!res.success) {
        setError(res.error || "Failed to submit attestation.");
      }
    }
  };

  return (
    <div
      className={cn(
        "p-4 rounded-xl border text-xs space-y-3 transition-colors",
        overdue
          ? "border-rose-500/40 bg-rose-500/[0.03]"
          : "border-border bg-sunken/30"
      )}
    >
      {/* Task Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          {isPending && canAttest && (
            <input
              type="checkbox"
              checked={isBulkSelected}
              disabled={hasMismatch}
              title={
                hasMismatch
                  ? "Cannot bulk confirm: discovered mismatch requires individual review"
                  : "Select for bulk confirm"
              }
              onChange={onToggleBulkSelect}
              className="mt-1 rounded border-border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            />
          )}
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                href={`/cis/${item.ciId}`}
                className="text-sm font-bold text-primary hover:underline inline-flex items-center gap-1"
              >
                {item.ciName}
                <ExternalLink className="w-3 h-3" />
              </Link>
              <span className="font-mono text-[11px] text-text-muted">{item.ciId}</span>
              <Lozenge appearance="subtle" variant="neutral" size="xs">
                {ci?.ciClass || item.ciClass || "CI"}
              </Lozenge>
              <Lozenge appearance="subtle" variant="info" size="xs">
                {ci?.environment || item.environment || "Production"}
              </Lozenge>
              {ciImpact && ciImpact.serviceCount > 0 && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium",
                    ciImpact.riskDisplayAmount > 0
                      ? "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300"
                      : "bg-sunken border-border text-text-secondary"
                  )}
                  title={
                    ciImpact.topServiceName
                      ? `Impacts ${ciImpact.topServiceName}`
                      : undefined
                  }
                >
                  <Briefcase className="w-3 h-3 shrink-0" />
                  {ciImpact.serviceCount} svc &bull;{" "}
                  <span className="font-mono font-semibold">{ciImpact.riskFormatted}</span> risk
                </span>
              )}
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
                      : "Reassigned 2x — next reassign escalates to CMDB Administrator"
                  }
                >
                  Reassigned 2x
                </Lozenge>
              )}
              {delegatedBy && (
                <Lozenge appearance="subtle" variant="warning" size="xs">
                  Delegated by {delegatedBy}
                </Lozenge>
              )}
              {localDraft && isPending && (
                <Lozenge appearance="subtle" variant="info" size="xs">
                  Draft saved
                </Lozenge>
              )}
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-text-secondary">
              <span>
                Owner: <strong className="text-text-default">{ci?.owner || item.assignedOwner}</strong>
              </span>
              <span>
                Support Group: <strong className="text-text-default">{ci?.supportGroup || "Unassigned"}</strong>
              </span>
              <span>
                Operational: <strong className="text-text-default">{ci?.operationalStatus || "Operational"}</strong>
              </span>
              <span>
                Last Discovered:{" "}
                <strong className="font-mono text-text-default">
                  {ci?.lastDiscovered ? formatShortDate(ci.lastDiscovered) : "Unknown"}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1">
                Last Attestation:{" "}
                <strong className="font-mono text-text-default">
                  {ci?.lastVerified ? formatShortDate(ci.lastVerified) : "Never"}
                </strong>
                {ci?.lastVerified && (
                  <span
                    className={cn(
                      "px-1.5 py-0.2 rounded text-[10px] font-semibold",
                      attestationValid
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    )}
                  >
                    {attestationValid ? "Valid (<90d)" : "Expired (>90d)"}
                  </span>
                )}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Lozenge
            appearance="bold"
            variant={
              item.status === "Approved"
                ? "success"
                : item.status === "Submitted"
                ? "info"
                : item.status === "Rejected"
                ? "danger"
                : "neutral"
            }
          >
            {item.status}
            {item.outcome ? ` (${item.outcome})` : ""}
          </Lozenge>
          <Button
            size="xs"
            variant="ghost"
            leftIcon={<History className="w-3 h-3" />}
            onClick={() => setShowHistory((v) => !v)}
          >
            History ({item.history.length})
          </Button>
        </div>
      </div>

      {/* Relationships / Dependents Strip */}
      {dependents.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-text-secondary bg-surface/80 border border-border/70 rounded-lg px-2.5 py-1.5">
          <Network className="w-3.5 h-3.5 text-primary shrink-0" />
          <span className="font-semibold text-text-default">
            Connected Dependencies ({dependents.length}):
          </span>
          {dependents.slice(0, 4).map((d) => (
            <span
              key={d.id}
              className="px-1.5 py-0.5 rounded bg-sunken border border-border text-[10.5px]"
            >
              {d.name} ({d.relationshipType})
            </span>
          ))}
          {dependents.length > 4 && (
            <span className="text-text-muted">+{dependents.length - 4} more</span>
          )}
        </div>
      )}

      {/* Task 5: CMDB vs Discovered Side-by-Side Comparison */}
      <div
        className={cn(
          "p-2.5 rounded-lg border space-y-2",
          hasMismatch
            ? "bg-amber-500/10 border-amber-500/30"
            : "bg-surface/80 border-border"
        )}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 font-bold text-text-default">
            {hasMismatch ? (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="text-amber-800 dark:text-amber-300">
                  CMDB vs Discovered ({mismatches.length} mismatch
                  {mismatches.length === 1 ? "" : "es"} &bull; Bulk Confirm Disabled)
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>CMDB vs Discovered</span>
              </>
            )}
          </div>
          {!hasMismatch && (
            <Lozenge appearance="subtle" variant="success" size="xs">
              Matches discovery
            </Lozenge>
          )}
        </div>

        <div className="rounded border border-border/70 bg-surface overflow-hidden">
          <div className="grid grid-cols-12 gap-2 px-2.5 py-1.5 bg-sunken/70 border-b border-border/70 text-[10px] font-bold uppercase tracking-wider text-text-muted">
            <span className="col-span-3">Attribute</span>
            <span className="col-span-4">CMDB value</span>
            <span className="col-span-5">Discovered value</span>
          </div>
          <div className="divide-y divide-border/50">
            {compareRows.map((row) => (
              <div
                key={row.key}
                className={cn(
                  "grid grid-cols-12 gap-2 px-2.5 py-1.5 text-[11px] items-center",
                  row.mismatch
                    ? "bg-amber-500/10 text-text-default"
                    : "text-text-secondary"
                )}
              >
                <span className="col-span-3 font-semibold text-text-default truncate">
                  {row.label}
                </span>
                <span className="col-span-4 font-mono truncate" title={row.cmdbValue}>
                  {row.cmdbValue}
                </span>
                <span
                  className={cn(
                    "col-span-5 font-mono truncate",
                    row.mismatch
                      ? "font-bold text-amber-800 dark:text-amber-300"
                      : "text-text-secondary"
                  )}
                  title={row.discoveredValue}
                >
                  {row.discoveredValue}
                  {row.mismatch && (
                    <span className="ml-1.5 font-sans text-[10px] font-medium opacity-80">
                      ({row.source})
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Read-only lock notice */}
      {!canAttest && (
        <div className="flex items-center gap-2 p-2 rounded-lg bg-sunken border border-border text-[11px] text-text-muted">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>
            Read-only: Attestation requires <code className="font-mono">ci.attest</code> permission and active ownership or delegation (assigned to {item.assignedOwner}).
          </span>
        </div>
      )}

      {/* Outcome Selection Form */}
      {formEditable ? (
        <div className="p-3 rounded-lg bg-surface border border-border space-y-3">
          {error && (
            <p className="p-2 rounded bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 font-medium">
              {error}
            </p>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                { value: "Confirmed", label: "Confirmed (Live & Accurate)" },
                { value: "Changed", label: "Changed (Propose Updates)" },
                { value: "Retire", label: "Retire (Request Decommission)" },
                { value: "NotMine", label: "Not my CI (Reassign)" },
              ] as const
            ).map((opt) => (
              <label
                key={opt.value}
                className={cn(
                  "flex items-center gap-2 p-2 rounded-lg border cursor-pointer text-[11px] font-medium transition-colors",
                  outcome === opt.value
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border hover:bg-sunken text-text-default"
                )}
              >
                <input
                  type="radio"
                  name={`outcome-${item.id}`}
                  checked={outcome === opt.value}
                  onChange={() => {
                    setOutcome(opt.value);
                    setError(null);
                  }}
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>

          {needsStewardReview && (
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>
                <strong>This CI needs steward review</strong> &mdash; Confirmations on Production or Critical-tier CIs queue as Submitted for Data Steward sign-off.
              </span>
            </div>
          )}

          {/* Outcome: Changed field-level editor */}
          {outcome === "Changed" && (
            <div className="p-2.5 rounded-lg bg-sunken/70 border border-border space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-[11px] font-bold text-text-default">
                  Proposed Attribute Changes (at least one field must differ)
                </p>
                {hasMismatch && (
                  <Button
                    type="button"
                    size="xs"
                    variant="secondary"
                    leftIcon={<Sparkles className="w-3 h-3" />}
                    onClick={handleUseDiscoveredValues}
                  >
                    Use discovered value
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <div>
                  <label className="text-[11px] text-text-muted block mb-1">
                    Owner (Current: <span className="font-mono">{proposedChanges.owner.oldValue}</span>)
                  </label>
                  <input
                    type="text"
                    value={proposedChanges.owner.newValue}
                    onChange={(e) =>
                      setProposedChanges((prev) => ({
                        ...prev,
                        owner: { ...prev.owner, newValue: e.target.value },
                      }))
                    }
                    className="w-full bg-surface border border-border rounded px-2 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-text-muted block mb-1">
                    Support Group (Current:{" "}
                    <span className="font-mono">{proposedChanges.supportGroup.oldValue}</span>)
                  </label>
                  <select
                    value={proposedChanges.supportGroup.newValue}
                    onChange={(e) =>
                      setProposedChanges((prev) => ({
                        ...prev,
                        supportGroup: { ...prev.supportGroup, newValue: e.target.value },
                      }))
                    }
                    className="w-full bg-surface border border-border rounded px-2 py-1.5 text-xs"
                  >
                    {[...new Set([proposedChanges.supportGroup.oldValue, ...SUPPORT_GROUPS])].map(
                      (sg) => (
                        <option key={sg} value={sg}>
                          {sg}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-text-muted block mb-1">
                    Environment (Current:{" "}
                    <span className="font-mono">{proposedChanges.environment.oldValue}</span>)
                  </label>
                  <select
                    value={proposedChanges.environment.newValue}
                    onChange={(e) =>
                      setProposedChanges((prev) => ({
                        ...prev,
                        environment: { ...prev.environment, newValue: e.target.value },
                      }))
                    }
                    className="w-full bg-surface border border-border rounded px-2 py-1.5 text-xs"
                  >
                    {ENVIRONMENTS.map((env) => (
                      <option key={env} value={env}>
                        {env}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-text-muted block mb-1">
                    Operational Status (Current:{" "}
                    <span className="font-mono">{proposedChanges.operationalStatus.oldValue}</span>)
                  </label>
                  <select
                    value={proposedChanges.operationalStatus.newValue}
                    onChange={(e) =>
                      setProposedChanges((prev) => ({
                        ...prev,
                        operationalStatus: {
                          ...prev.operationalStatus,
                          newValue: e.target.value,
                        },
                      }))
                    }
                    className="w-full bg-surface border border-border rounded px-2 py-1.5 text-xs"
                  >
                    {OPERATIONAL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-text-muted block mb-1">
                    Location (Current:{" "}
                    <span className="font-mono">{proposedChanges.location?.oldValue || "Unassigned"}</span>)
                  </label>
                  <input
                    type="text"
                    value={proposedChanges.location?.newValue || ""}
                    onChange={(e) =>
                      setProposedChanges((prev) => ({
                        ...prev,
                        location: {
                          oldValue:
                            prev.location?.oldValue ||
                            getLocationDisplayName(ci?.location) ||
                            "Unassigned",
                          newValue: e.target.value,
                        },
                      }))
                    }
                    className="w-full bg-surface border border-border rounded px-2 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-text-muted block mb-1">
                    Lifecycle (Current:{" "}
                    <span className="font-mono">{proposedChanges.lifecycleStatus?.oldValue || "In Use"}</span>)
                  </label>
                  <select
                    value={proposedChanges.lifecycleStatus?.newValue || "In Use"}
                    onChange={(e) =>
                      setProposedChanges((prev) => ({
                        ...prev,
                        lifecycleStatus: {
                          oldValue:
                            prev.lifecycleStatus?.oldValue || ci?.lifecycleStatus || "In Use",
                          newValue: e.target.value,
                        },
                      }))
                    }
                    className="w-full bg-surface border border-border rounded px-2 py-1.5 text-xs"
                  >
                    {LIFECYCLE_STATUSES.map((lc) => (
                      <option key={lc} value={lc}>
                        {lc}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Outcome: Retire */}
          {outcome === "Retire" && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 space-y-2">
              <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
                Submit Retirement Request (Never deletes or immediately retires the CI)
              </p>
              <p className="text-[11px] text-text-secondary">
                Dependent CIs impacted:{" "}
                <strong>
                  {dependents.length === 0
                    ? "None mapped"
                    : dependents.map((d) => `${d.name} (${d.id})`).join(", ")}
                </strong>
              </p>
              {(ci?.environment || item.environment) === "Production" && (
                <div>
                  <label className="text-[11px] font-semibold text-text-default block mb-1">
                    Approved Change Record ID (Required for Production, format CHG-######)
                  </label>
                  <input
                    type="text"
                    placeholder="CHG-104821"
                    value={retireChangeRecordId}
                    onChange={(e) => setRetireChangeRecordId(e.target.value)}
                    className="w-full sm:w-64 bg-surface border border-border rounded px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
              )}
            </div>
          )}

          {/* Outcome: Not my CI */}
          {outcome === "NotMine" && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-2">
              <label className="text-[11px] font-semibold text-text-default block">
                Suggested New Owner (or Unknown)
              </label>
              <select
                value={reassignTo}
                onChange={(e) => setReassignTo(e.target.value)}
                className="w-full sm:w-72 bg-surface border border-border rounded px-2.5 py-1.5 text-xs"
              >
                <option value="">Select suggested owner...</option>
                <option value="Unknown">Unknown (Route to Admin Queue)</option>
                {ownerOptions.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Comments + Actions */}
          <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
            <div className="flex-1">
              <label className="text-[11px] font-semibold text-text-secondary block mb-1">
                {outcome === "Changed" || isAmending
                  ? "Comments / Justification (Required)"
                  : "Comments (Optional)"}
              </label>
              <input
                type="text"
                placeholder="Add attestation notes, verification method, or change justification..."
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                className="w-full bg-surface border border-border rounded px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {isAmending ? (
                <Button size="xs" variant="outline" onClick={() => setIsAmending(false)}>
                  Cancel Amend
                </Button>
              ) : (
                <Button
                  size="xs"
                  variant="secondary"
                  leftIcon={<Save className="w-3 h-3" />}
                  onClick={handleSaveDraftClick}
                >
                  Save as draft
                </Button>
              )}
              <Button
                size="xs"
                variant="primary"
                leftIcon={
                  outcome === "Confirmed" ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Send className="w-3 h-3" />
                  )
                }
                onClick={handleSubmitOrAmend}
              >
                {isAmending ? "Log Amendment" : "Submit Attestation"}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        /* Submitted / Decided Immutable Summary */
        <div className="p-2.5 rounded-lg bg-surface border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
          <div className="space-y-0.5">
            <p className="text-text-default font-medium flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              Submitted <strong>{item.outcome}</strong> by{" "}
              <strong>{item.submittedBy || item.assignedOwner}</strong>{" "}
              {item.submittedAt ? `on ${formatShortDate(item.submittedAt)}` : ""}
            </p>
            {item.comments && (
              <p className="text-text-secondary">Note: &ldquo;{item.comments}&rdquo;</p>
            )}
          </div>
          {canAttest && (
            <Button
              size="xs"
              variant="outline"
              onClick={() => setIsAmending(true)}
            >
              Amend Response
            </Button>
          )}
        </div>
      )}

      {/* Append-only Item History */}
      {showHistory && (
        <div className="p-2.5 rounded-lg bg-surface border border-border/80 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold text-text-muted uppercase">
              Immutable Item Audit History
            </p>
            {(item.reassignCount ?? 0) >= 2 && (
              <Lozenge appearance="subtle" variant="warning" size="xs">
                Reassigned 2x
              </Lozenge>
            )}
          </div>
          {item.history.map((h, idx) => (
            <div key={idx} className="flex items-start justify-between gap-2 text-[11px] border-t border-border/50 pt-1">
              <span>
                <strong className="text-text-default">{h.action}</strong> by{" "}
                <span className="font-medium text-primary">{h.actor}</span>
                {h.note ? ` — ${h.note}` : ""}
              </span>
              <span className="font-mono text-[10px] text-text-muted shrink-0">
                {formatShortDate(h.at)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
