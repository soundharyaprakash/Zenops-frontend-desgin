"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowUpDown, Lock, Plus, ShieldCheck, UserCog } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Lozenge } from "@/components/ui/Lozenge";
import { Button } from "@/components/ui/Button";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { useCMDB } from "@/context/cmdb-context";
import { useLocationFilter } from "@/lib/location/location-context";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { safeGetItem, safeSetItem } from "@/lib/storage";
import { AttestationCampaign } from "@/types/cmdb";
import { cn } from "@/lib/utils";
import { Can } from "@/components/rbac/Can";
import { usePermission } from "@/components/rbac/usePermission";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { OwnerAttestationProgress } from "@/lib/cmdb/attestationOwners";
import {
  AttestationDemoPersonaId,
  AttestationTabKey,
  campaignStats,
  canUserAttestItem,
  computeCampaignBusinessImpact,
  computeEffectiveCampaignStatus,
  dashboardAttestationMetrics,
  getVisibleAttestationTabs,
  normalizePersonName,
  resolveAttestationDemoPersonas,
  resolveTenantId,
} from "@/lib/attestation/selectors";
import { LaunchCampaignModal } from "./attestation/LaunchCampaignModal";
import { AdminWorkspaceModal } from "./attestation/AdminWorkspaceModal";
import { OwnerTasksWorkspace } from "./attestation/OwnerTasksWorkspace";
import { ReviewResponsesPanel } from "./attestation/ReviewResponsesPanel";
import { AttestationKpiStrip } from "./attestation/AttestationKpiStrip";
import { CampaignCard } from "./attestation/CampaignCard";
import { CampaignHistoryTable } from "./attestation/CampaignHistoryTable";

type ActiveTab = AttestationTabKey;

export function AttestationCampaignsView() {
  const {
    attestationCampaigns,
    attestationDelegations,
    isAttestationLoaded,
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
    escalateOverdueAttestationItems,
    delegateAttestationItems,
    exportAttestationCsv,
    activeTenant,
    session,
    switchUser,
  } = useCMDB();
  const { filteredCIsByLocation, filteredCIIdSet, isLocationFilterActive } = useLocationFilter();
  const { displayCurrency, ratesTable } = useDisplayCurrency();

  const scopedCampaigns = useMemo(
    () =>
      isLocationFilterActive
        ? attestationCampaigns.map((camp) => ({
            ...camp,
            items: (camp.items || []).filter((item) => filteredCIIdSet.has(item.ciId)),
          }))
        : attestationCampaigns,
    [attestationCampaigns, isLocationFilterActive, filteredCIIdSet]
  );

  const { allowed: rawAttestView } = usePermission(PERMISSIONS.ATTESTATION_VIEW);
  const { allowed: rawAttestManage } = usePermission(PERMISSIONS.ATTESTATION_MANAGE);
  const { allowed: rawAttestApprove } = usePermission(PERMISSIONS.ATTESTATION_APPROVE);
  const { allowed: rawCiAttest } = usePermission(PERMISSIONS.CI_ATTEST);

  const hasSession = Boolean(session);
  const hasAttestView = hasSession && rawAttestView;
  const hasAttestManage = hasSession && rawAttestManage;
  const hasAttestApprove = hasSession && rawAttestApprove;
  const hasCiAttest = hasSession && rawCiAttest;

  const visibleTabs = useMemo(
    () =>
      hasSession
        ? getVisibleAttestationTabs({
            canView: hasAttestView,
            canManage: hasAttestManage,
            canApprove: hasAttestApprove,
            canAttest: hasCiAttest,
          })
        : [],
    [hasSession, hasAttestView, hasAttestManage, hasAttestApprove, hasCiAttest]
  );

  const currentUserName = useMemo(
    () => normalizePersonName(session?.name) || "",
    [session?.name]
  );

  // Task 1: Tenant-scoped Demo Persona Switcher ("View as")
  const tenantSlug = useMemo(
    () => (activeTenant || "ZenDev").replace(/\s+/g, "_"),
    [activeTenant]
  );
  const personaStorageKey = `zenops_att_persona_${tenantSlug}`;
  const demoPersonas = useMemo(
    () => resolveAttestationDemoPersonas(attestationCampaigns, cis),
    [attestationCampaigns, cis]
  );
  const [selectedPersonaId, setSelectedPersonaId] =
    useState<AttestationDemoPersonaId>("admin");

  useEffect(() => {
    if (!session) return;
    const saved = safeGetItem(personaStorageKey) as AttestationDemoPersonaId | null;
    const isValidSaved = saved === "admin" || saved === "owner" || saved === "steward";
    if (!isValidSaved) {
      // Infer initial match from session role for display consistency without forcing unauthorized roles
      const roleLower = (session.role || "").toLowerCase();
      if (roleLower.includes("steward") || roleLower.includes("manager")) {
        setSelectedPersonaId("steward");
      } else if (roleLower.includes("owner")) {
        setSelectedPersonaId("owner");
      } else {
        setSelectedPersonaId("admin");
      }
      return;
    }

    setSelectedPersonaId(saved);
    const target = demoPersonas.find((p) => p.id === saved);
    if (
      target &&
      (session.role !== target.role ||
        normalizePersonName(session.name) !== normalizePersonName(target.name))
    ) {
      switchUser(
        {
          ...session,
          name: target.name,
          role: target.role,
          groups: target.groups,
          services: target.services,
          tenantId: resolveTenantId(activeTenant),
          tenantName: activeTenant,
        },
        { silent: true }
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personaStorageKey, activeTenant]);

  const handleSelectDemoPersona = (personaId: AttestationDemoPersonaId) => {
    setSelectedPersonaId(personaId);
    safeSetItem(personaStorageKey, personaId);
    const target = demoPersonas.find((p) => p.id === personaId);
    if (!target || !session) return;
    switchUser(
      {
        ...session,
        name: target.name,
        role: target.role,
        groups: target.groups,
        services: target.services,
        tenantId: resolveTenantId(activeTenant),
        tenantName: activeTenant,
      },
      { silent: true }
    );
  };

  const [campaignSort, setCampaignSort] = useState<"default" | "highest-risk">("default");

  const [activeTab, setActiveTab] = useState<ActiveTab>(
    () => visibleTabs[0] || "campaigns"
  );
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [isLaunchOpen, setIsLaunchOpen] = useState(false);
  const [editingDraft, setEditingDraft] = useState<AttestationCampaign | null>(null);

  // Close & Cancel campaign confirmation dialogs
  const [closingCampaign, setClosingCampaign] = useState<AttestationCampaign | null>(null);
  const [forceCloseSubmitted, setForceCloseSubmitted] = useState(false);
  const [cancellingCampaign, setCancellingCampaign] = useState<AttestationCampaign | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  // Keep activeTab aligned with the first tab the current persona is permitted to see
  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.includes(activeTab)) {
      setActiveTab(visibleTabs[0]);
    }
  }, [activeTab, visibleTabs]);

  const selectedCampaign = useMemo(
    () => scopedCampaigns.find((c) => c.id === selectedCampaignId) || null,
    [scopedCampaigns, selectedCampaignId]
  );

  const availableOwners = useMemo(
    () =>
      Array.from(
        new Set(
          filteredCIsByLocation
            .map((c) => normalizePersonName(c.owner))
            .filter((o) => o && o.toLowerCase() !== "unassigned")
        )
      ),
    [filteredCIsByLocation]
  );

  // Split Active/Closing/Draft campaigns vs Closed/Cancelled (History tab)
  const { activeAndDraftCampaigns, archivedCampaigns } = useMemo(() => {
    const activeOrDraft: AttestationCampaign[] = [];
    const archived: AttestationCampaign[] = [];
    for (const camp of scopedCampaigns) {
      const eff = computeEffectiveCampaignStatus(camp);
      if (eff === "Closed" || eff === "Cancelled") {
        archived.push(camp);
      } else {
        activeOrDraft.push(camp);
      }
    }

    if (campaignSort === "highest-risk") {
      const impactCache = new Map<string, number>();
      const getRisk = (camp: AttestationCampaign) => {
        if (!impactCache.has(camp.id)) {
          impactCache.set(
            camp.id,
            computeCampaignBusinessImpact(
              camp,
              filteredCIsByLocation,
              relationships,
              displayCurrency,
              ratesTable
            ).riskDisplayAmount
          );
        }
        return impactCache.get(camp.id) || 0;
      };
      activeOrDraft.sort((a, b) => {
        const diff = getRisk(b) - getRisk(a);
        if (diff !== 0) return diff;
        return a.dueDate.localeCompare(b.dueDate);
      });
    }

    return { activeAndDraftCampaigns: activeOrDraft, archivedCampaigns: archived };
  }, [
    scopedCampaigns,
    campaignSort,
    filteredCIsByLocation,
    relationships,
    displayCurrency,
    ratesTable,
  ]);

  // Tenant & location-scoped dashboard metrics for KPI strip
  const attestationKpis = useMemo(
    () => dashboardAttestationMetrics(scopedCampaigns, filteredCIsByLocation, activeTenant),
    [scopedCampaigns, filteredCIsByLocation, activeTenant]
  );

  // Selector-derived tab badges
  const { myPendingCount, reviewPendingCount } = useMemo(() => {
    let myPend = 0;
    let revPend = 0;
    for (const camp of scopedCampaigns) {
      const eff = computeEffectiveCampaignStatus(camp);
      if (eff === "Draft" || eff === "Cancelled") continue;
      for (const item of camp.items || []) {
        if (item.status === "Submitted") revPend++;
        if ((eff === "Active" || eff === "Closing") && item.status === "Pending") {
          const access = canUserAttestItem(item, currentUserName, attestationDelegations);
          if (access.isOwner || access.isDelegate) myPend++;
        }
      }
    }
    return { myPendingCount: myPend, reviewPendingCount: revPend };
  }, [scopedCampaigns, currentUserName, attestationDelegations]);

  const handleSendReminder = (campaignId: string, owner: OwnerAttestationProgress) => {
    sendAttestationReminder(campaignId, owner.name, owner.pending, currentUserName);
  };

  const handleExportCampaign = (camp: AttestationCampaign) => {
    const res = exportAttestationCsv(camp);
    if (!res.success || !res.csv) return;
    const blob = new Blob([res.csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.setAttribute("download", `${camp.id.toLowerCase()}-attestation-evidence.csv`);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleLaunchDraftDirect = (draft: AttestationCampaign) => {
    const res = updateDraftCampaign(
      draft.id,
      {
        name: draft.name,
        scope: draft.scope,
        dueDate: draft.dueDate,
        graceDays: draft.graceDays,
        recurrence: draft.recurrence,
      },
      "Launch",
      currentUserName
    );
    if (!res.success) {
      setEditingDraft(draft);
      setIsLaunchOpen(true);
    }
  };

  const closingStats = useMemo(
    () => (closingCampaign ? campaignStats(closingCampaign) : null),
    [closingCampaign]
  );

  const hasDraftCard = activeAndDraftCampaigns.some(
    (c) => computeEffectiveCampaignStatus(c) === "Draft"
  );

  if (!hasSession || visibleTabs.length === 0) {
    return (
      <div className="space-y-6 pb-24 text-text-default">
        <Card className="bg-surface border-border p-10 text-center space-y-3">
          <div className="w-11 h-11 rounded-full bg-sunken border border-border flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5 text-text-muted" />
          </div>
          <div className="space-y-1">
            <h1 className="text-base font-semibold text-text-default">
              You don&apos;t have access to attestation
            </h1>
            <p className="text-xs text-text-secondary max-w-md mx-auto">
              {!hasSession
                ? "Sign in with an active user session to view or perform attestation tasks."
                : "Your current role does not grant attestation view, owner certification, approval, or management permissions."}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-24 text-text-default">
      {/* A) Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text-default">
              Attestation &amp; Certification Campaigns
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
            Per-CI ownership certification, review progress, and compliance evidence across active tenant campaigns
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Task 1: Compact "View as" Demo Persona Switcher */}
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 shadow-sm">
            <UserCog className="w-3.5 h-3.5 text-primary shrink-0" />
            <label
              htmlFor="attestation-persona-select"
              className="text-[11px] font-medium text-text-muted whitespace-nowrap"
            >
              View as
            </label>
            <select
              id="attestation-persona-select"
              aria-label="View as demo persona"
              value={selectedPersonaId}
              onChange={(e) =>
                handleSelectDemoPersona(e.target.value as AttestationDemoPersonaId)
              }
              className="bg-transparent text-xs font-semibold text-text-default focus:outline-none cursor-pointer pr-1"
            >
              {demoPersonas.map((p) => (
                <option key={p.id} value={p.id} className="bg-surface text-text-default">
                  {p.label} ({p.name})
                </option>
              ))}
            </select>
            <Lozenge appearance="subtle" variant="warning" size="xs">
              Demo persona
            </Lozenge>
          </div>

          <Can permission={PERMISSIONS.ATTESTATION_MANAGE}>
            <Button
              size="sm"
              variant={activeTab === "campaigns" && hasDraftCard ? "secondary" : "primary"}
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setEditingDraft(null);
                setIsLaunchOpen(true);
              }}
            >
              Launch campaign
            </Button>
          </Can>
        </div>
      </div>

      {/* B) Underline Tabs directly under the header */}
      <div
        role="tablist"
        aria-label="Attestation campaign views"
        className="flex items-center gap-6 border-b border-border overflow-x-auto"
      >
        {visibleTabs.includes("campaigns") && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "campaigns"}
            onClick={() => setActiveTab("campaigns")}
            className={cn(
              "relative pb-3 text-sm font-medium whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-t",
              activeTab === "campaigns"
                ? "text-primary font-semibold border-b-2 border-primary -mb-px"
                : "text-text-secondary hover:text-text-default"
            )}
          >
            Campaigns
          </button>
        )}

        {visibleTabs.includes("my-tasks") && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "my-tasks"}
            onClick={() => setActiveTab("my-tasks")}
            className={cn(
              "relative pb-3 text-sm font-medium whitespace-nowrap inline-flex items-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-t",
              activeTab === "my-tasks"
                ? "text-primary font-semibold border-b-2 border-primary -mb-px"
                : "text-text-secondary hover:text-text-default"
            )}
          >
            <span>My attestation tasks</span>
            {myPendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-info-bg text-primary border border-primary/20">
                {myPendingCount}
              </span>
            )}
          </button>
        )}

        {visibleTabs.includes("review") && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "review"}
            onClick={() => setActiveTab("review")}
            className={cn(
              "relative pb-3 text-sm font-medium whitespace-nowrap inline-flex items-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-t",
              activeTab === "review"
                ? "text-primary font-semibold border-b-2 border-primary -mb-px"
                : "text-text-secondary hover:text-text-default"
            )}
          >
            <span>Review responses</span>
            {reviewPendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-warning-bg text-warning border border-warning/25">
                {reviewPendingCount}
              </span>
            )}
          </button>
        )}

        {visibleTabs.includes("history") && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "history"}
            onClick={() => setActiveTab("history")}
            className={cn(
              "relative pb-3 text-sm font-medium whitespace-nowrap inline-flex items-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-t",
              activeTab === "history"
                ? "text-primary font-semibold border-b-2 border-primary -mb-px"
                : "text-text-secondary hover:text-text-default"
            )}
          >
            <span>History</span>
            {archivedCampaigns.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-medium bg-sunken text-text-muted border border-border">
                {archivedCampaigns.length}
              </span>
            )}
          </button>
        )}
      </div>

      {/* TAB 1: CAMPAIGNS (KPI STRIP + CARDS) */}
      {activeTab === "campaigns" && visibleTabs.includes("campaigns") && (
        <div className="space-y-5">
          {/* C) KPI Strip */}
          <AttestationKpiStrip
            metrics={attestationKpis}
            activeTenant={activeTenant}
            isLoaded={isAttestationLoaded}
          />

          {/* E) Loading Skeletons */}
          {!isAttestationLoaded ? (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5" aria-label="Loading campaigns">
              {Array.from({ length: 2 }).map((_, idx) => (
                <Card
                  key={idx}
                  className="p-5 animate-pulse space-y-4 bg-surface border-border"
                >
                  <div className="flex justify-between gap-4">
                    <div className="space-y-2 flex-1">
                      <div className="h-3 w-24 rounded bg-sunken" />
                      <div className="h-5 w-3/4 rounded bg-sunken" />
                    </div>
                    <div className="h-6 w-20 rounded bg-sunken" />
                  </div>
                  <div className="flex gap-2">
                    <div className="h-5 w-20 rounded-full bg-sunken" />
                    <div className="h-5 w-24 rounded-full bg-sunken" />
                    <div className="h-5 w-16 rounded-full bg-sunken" />
                  </div>
                  <div className="h-16 rounded-lg bg-sunken" />
                  <div className="space-y-2">
                    <div className="h-10 rounded bg-sunken" />
                    <div className="h-10 rounded bg-sunken" />
                  </div>
                </Card>
              ))}
            </div>
          ) : activeAndDraftCampaigns.length === 0 ? (
            /* E) Empty State */
            <Card className="bg-surface border-border p-10 text-center space-y-3">
              <div className="w-11 h-11 rounded-full bg-sunken border border-border flex items-center justify-center mx-auto">
                <ShieldCheck className="w-5 h-5 text-primary" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-text-default">
                  Start your first campaign
                </h2>
                <p className="text-xs text-text-secondary max-w-md mx-auto">
                  Pick a scope, assign owners, and track certification in one place.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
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
                    Launch campaign
                  </Button>
                </Can>
                {archivedCampaigns.length > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setActiveTab("history")}
                  >
                    View archived campaigns ({archivedCampaigns.length})
                  </Button>
                )}
              </div>
            </Card>
          ) : (
            /* D) Sort Toolbar + 2-Column Campaign Cards Grid (>= 560px on xl) */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs text-text-muted">
                  Showing <strong className="text-text-default">{activeAndDraftCampaigns.length}</strong>{" "}
                  active, closing &amp; draft campaigns
                </p>
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs">
                  <ArrowUpDown className="w-3.5 h-3.5 text-text-muted shrink-0" />
                  <label htmlFor="campaigns-sort-select" className="text-text-muted">
                    Sort:
                  </label>
                  <select
                    id="campaigns-sort-select"
                    aria-label="Sort campaigns"
                    value={campaignSort}
                    onChange={(e) =>
                      setCampaignSort(e.target.value as "default" | "highest-risk")
                    }
                    className="bg-transparent font-medium text-text-default focus:outline-none cursor-pointer"
                  >
                    <option value="default" className="bg-surface text-text-default">
                      Default order
                    </option>
                    <option value="highest-risk" className="bg-surface text-text-default">
                      Highest risk first
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                {activeAndDraftCampaigns.map((camp) => (
                  <CampaignCard
                    key={camp.id}
                    campaign={camp}
                    cis={filteredCIsByLocation}
                    relationships={relationships}
                    onOpenWorkspace={(id) => setSelectedCampaignId(id)}
                    onExportCsv={handleExportCampaign}
                    onCloseCampaign={(c) => {
                      setForceCloseSubmitted(false);
                      setClosingCampaign(c);
                    }}
                    onEditDraft={(c) => {
                      setEditingDraft(c);
                      setIsLaunchOpen(true);
                    }}
                    onLaunchDraft={handleLaunchDraftDirect}
                    onSendReminder={handleSendReminder}
                    onEscalateOverdue={(campId) =>
                      escalateOverdueAttestationItems(campId, currentUserName)
                    }
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MY ATTESTATION TASKS */}
      {activeTab === "my-tasks" && visibleTabs.includes("my-tasks") && (
        <OwnerTasksWorkspace
          campaigns={scopedCampaigns}
          cis={filteredCIsByLocation}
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

      {/* TAB 3: REVIEW RESPONSES (ATTESTATION_APPROVE ONLY) */}
      {activeTab === "review" && visibleTabs.includes("review") && (
        <ReviewResponsesPanel
          campaigns={scopedCampaigns}
          cis={filteredCIsByLocation}
          currentUserName={currentUserName}
          onDecideItem={decideAttestationItem}
          onReassignItem={reassignAttestationItem}
        />
      )}

      {/* TAB 4: HISTORY (CLOSED & CANCELLED) */}
      {activeTab === "history" && visibleTabs.includes("history") && (
        <CampaignHistoryTable
          campaigns={archivedCampaigns}
          onOpenWorkspace={(id) => setSelectedCampaignId(id)}
          onExportCsv={handleExportCampaign}
        />
      )}

      {/* Admin Workspace Modal (25/page paginated items, filters, reassign, override, CSV) */}
      <AdminWorkspaceModal
        campaign={selectedCampaign}
        onClose={() => setSelectedCampaignId(null)}
        availableOwners={availableOwners}
        currentActor={currentUserName}
        onExportCsv={handleExportCampaign}
        onReassignItem={(cid, iid, newOwner, note) =>
          reassignAttestationItem(cid, iid, newOwner, currentUserName, note)
        }
        onEscalateOverdue={(campId) =>
          escalateOverdueAttestationItems(campId, currentUserName)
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
        title={`Close campaign (${closingCampaign?.id || ""})`}
        description="Finalize this attestation cycle and lock remaining pending CIs as Unattested."
        size="sm"
        footer={
          <ModalFooter>
            <Button size="xs" variant="secondary" onClick={() => setClosingCampaign(null)}>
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
              Confirm close campaign
            </Button>
          </ModalFooter>
        }
      >
        {closingCampaign && closingStats && (
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-lg bg-warning-bg border border-warning/30 text-warning space-y-1">
              <p className="font-bold">
                {closingStats.pendingCount} pending item(s) will become &ldquo;Unattested&rdquo;
              </p>
              <p>Unattested items are never treated as confirmed in compliance metrics.</p>
            </div>

            {closingStats.submittedCount > 0 && (
              <div className="p-3 rounded-lg bg-danger-bg border border-danger/30 space-y-2">
                <p className="font-semibold text-danger">
                  {closingStats.submittedCount} submitted response(s) are still awaiting steward approval.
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
        title={`Cancel campaign (${cancellingCampaign?.id || ""})`}
        description="Cancellation halts further reviews and writes an immutable audit log entry."
        size="sm"
        footer={
          <ModalFooter>
            <Button size="xs" variant="secondary" onClick={() => setCancellingCampaign(null)}>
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
              Cancel campaign
            </Button>
          </ModalFooter>
        }
      >
        <div className="space-y-2 text-xs">
          <label className="font-semibold text-text-default block">
            Cancellation reason <span className="text-danger">*</span>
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
