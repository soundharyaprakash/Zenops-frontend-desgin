"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { useCMDB } from "@/context/cmdb-context";
import { usePlatformPlans } from "@/lib/platform/plans-store";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import { appendPlatformAuditEvent } from "@/lib/platform/platform-audit-store";
import type { CatalogFeature, FeatureEntitlementState } from "@/lib/platform/catalog";
import type { Tenant, TenantPlan } from "@/lib/platform/types";
import { PlanSelectorCards } from "./PlanSelectorCards";
import { PlanDetailPanel } from "./PlanDetailPanel";
import { PlanLimitsDrawer } from "./PlanLimitsDrawer";
import { FeatureDetailDrawer } from "./FeatureDetailDrawer";
import {
  AddFeatureModal,
  ConfirmRemoveFeatureModal,
  ResetCatalogModal,
} from "./PlanActionDialogs";
import { UpgradeCandidatesTable } from "./UpgradeCandidatesTable";

const VALID_PLANS = new Set<TenantPlan>(["small", "mid", "enterprise"]);

export function PlansCatalogView() {
  const { showToast } = useCMDB();
  const {
    plans,
    features,
    planFeatures,
    hydrated: plansHydrated,
    setFeatureInPlan,
    setFeatureEntitlement,
    updatePlanConfig,
    addFeature,
    updateFeature,
    deleteFeature,
    resetMockData,
  } = usePlatformPlans();
  const {
    tenants,
    hydrated: tenantsHydrated,
    changePlan,
  } = usePlatformTenants();

  const [selectedPlan, setSelectedPlan] = useState<TenantPlan>("mid");
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(null);
  const [editLimitsOpen, setEditLimitsOpen] = useState(false);
  const [addFeatureOpen, setAddFeatureOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const [pendingMove, setPendingMove] = useState<{
    feature: CatalogFeature;
    fromBucket: FeatureEntitlementState;
    toBucket: FeatureEntitlementState;
    impactedTenants: number;
  } | null>(null);

  const [confirmRemove, setConfirmRemove] = useState<{
    feature: CatalogFeature;
    planId: TenantPlan;
    planName: string;
    impactedTenants: number;
  } | null>(null);

  // Sync ?plan= from URL on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("plan") as TenantPlan | null;
    if (raw && VALID_PLANS.has(raw)) {
      setSelectedPlan(raw);
    } else {
      window.history.replaceState(null, "", "?plan=mid");
    }
  }, []);

  const handleSelectPlan = (planId: TenantPlan) => {
    setSelectedPlan(planId);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `?plan=${planId}`);
    }
  };

  const executeEntitlementMove = (
    feature: CatalogFeature,
    planId: TenantPlan,
    fromBucket: FeatureEntitlementState,
    toBucket: FeatureEntitlementState
  ) => {
    setFeatureEntitlement(feature.id, planId, toBucket);
    const labelMap: Record<FeatureEntitlementState, string> = {
      on: "Included",
      addon: "Paid Add-on",
      off: "Hidden / Locked",
    };
    showToast(
      "success",
      "Entitlement updated",
      `${feature.name} on ${plans[planId].name} → ${labelMap[toBucket]}.`,
      {
        durationMs: 5000,
        action: {
          label: "Undo",
          onClick: () => {
            setFeatureEntitlement(feature.id, planId, fromBucket);
            showToast("info", "Change undone", `${feature.name} restored to ${labelMap[fromBucket]}.`);
          },
        },
      }
    );
  };

  const handleRequestMove = (
    feature: CatalogFeature,
    targetBucket: FeatureEntitlementState
  ) => {
    const fromBucket = feature.planEntitlements[selectedPlan] || "off";
    if (fromBucket === targetBucket) return;

    const impactedTenants = tenants.filter(
      (t) => t.plan === selectedPlan && t.status !== "suspended"
    ).length;

    if (fromBucket === "on" && targetBucket !== "on" && impactedTenants > 0) {
      setPendingMove({
        feature,
        fromBucket,
        toBucket: targetBucket,
        impactedTenants,
      });
      return;
    }

    executeEntitlementMove(feature, selectedPlan, fromBucket, targetBucket);
  };

  const handleToggleMatrixCell = (
    feature: CatalogFeature,
    planId: TenantPlan,
    nextIncluded: boolean
  ) => {
    if (!nextIncluded) {
      const impactedTenants = tenants.filter(
        (t) => t.plan === planId && t.status !== "suspended"
      ).length;
      if (impactedTenants > 0) {
        setConfirmRemove({
          feature,
          planId,
          planName: plans[planId].name,
          impactedTenants,
        });
        return;
      }
    }
    setFeatureInPlan(feature.id, planId, nextIncluded);
    showToast(
      "success",
      nextIncluded ? "Feature included" : "Feature removed",
      `${feature.name} · ${plans[planId].name}`
    );
  };

  const handleUpgradeTenant = (tenant: Tenant, nextPlan: TenantPlan) => {
    const oldPlanName = plans[tenant.plan].name;
    const newPlanName = plans[nextPlan].name;
    changePlan(tenant.id, nextPlan, true);
    appendPlatformAuditEvent({
      module: "tenants",
      action: "tenant.plan_upgraded",
      target: tenant.name,
      summary: `Upgraded ${tenant.name} from ${oldPlanName} to ${newPlanName}`,
      beforeValue: oldPlanName,
      afterValue: newPlanName,
    });
    showToast("success", "Tenant upgraded", `${tenant.name} is now on ${newPlanName}.`);
  };

  const hydrated = plansHydrated && tenantsHydrated;
  const selectedFeature = features.find((f) => f.id === selectedFeatureId) || null;

  if (!hydrated) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-52 rounded-card" />
          ))}
        </div>
        <Skeleton className="h-96 rounded-card" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-default">
            Plans &amp; catalog
          </h1>
          <p className="text-xs text-secondary mt-1">
            Select a plan tier below to inspect and configure its Included, Paid Add-on ($39/mo), and Hidden entitlements.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
            onClick={() => setResetOpen(true)}
          >
            Reset defaults
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            leftIcon={<Plus className="w-3.5 h-3.5" />}
            onClick={() => setAddFeatureOpen(true)}
          >
            Add feature
          </Button>
        </div>
      </div>

      {/* 3 Clickable Radio Plan Selector Cards */}
      <PlanSelectorCards
        selectedPlan={selectedPlan}
        onSelectPlan={handleSelectPlan}
        plans={plans}
        features={features}
        tenants={tenants}
      />

      {/* Selected Plan Detail Panel (Toolbar + 3-column Board / Matrix) */}
      <PlanDetailPanel
        selectedPlan={selectedPlan}
        plans={plans}
        features={features}
        planFeatures={planFeatures}
        tenants={tenants}
        onRequestMove={handleRequestMove}
        onToggleMatrixCell={handleToggleMatrixCell}
        onSelectFeature={(f) => setSelectedFeatureId(f.id)}
        onOpenEditLimits={() => setEditLimitsOpen(true)}
      />

      {/* Upgrade Candidates */}
      <UpgradeCandidatesTable
        tenants={tenants}
        plans={plans}
        onUpgradeTenant={handleUpgradeTenant}
      />

      {/* Drawers & Modals */}
      <PlanLimitsDrawer
        plan={editLimitsOpen ? plans[selectedPlan] : null}
        tenants={tenants}
        onClose={() => setEditLimitsOpen(false)}
        onSavePlan={(planId, patch) => {
          updatePlanConfig(planId, patch);
          showToast("success", "Plan updated", `${plans[planId].name} settings saved.`);
        }}
      />

      <FeatureDetailDrawer
        feature={selectedFeature}
        plans={plans}
        planFeatures={planFeatures}
        tenants={tenants}
        onClose={() => setSelectedFeatureId(null)}
        onUpdateFeature={(id, patch) => {
          updateFeature(id, patch);
          showToast("success", "Feature updated", `${patch.name} saved.`);
        }}
        onDeleteFeature={(id) => {
          const target = features.find((f) => f.id === id);
          deleteFeature(id);
          showToast("warning", "Feature deleted", `${target?.name || "Feature"} removed.`);
        }}
      />

      <AddFeatureModal
        isOpen={addFeatureOpen}
        onClose={() => setAddFeatureOpen(false)}
        plans={plans}
        onAdd={(input) => {
          const created = addFeature(input);
          showToast("success", "Feature added", `${created.name} added to catalog.`);
        }}
      />

      {/* Move Impact Confirmation */}
      <Modal
        isOpen={Boolean(pendingMove)}
        onClose={() => setPendingMove(null)}
        size="sm"
      >
        <ModalHeader
          title="Confirm entitlement change?"
          subtitle={
            pendingMove
              ? `${pendingMove.feature.name} on ${plans[selectedPlan].name}`
              : undefined
          }
          onClose={() => setPendingMove(null)}
        />
        {pendingMove && (
          <ModalBody className="text-xs text-secondary space-y-2">
            <div className="p-3 rounded-button-sm bg-warning-bg/50 border border-warning/30 text-default flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
              <span>
                <strong className="tabular-nums">{pendingMove.impactedTenants}</strong> active or
                trial tenant(s) on <strong>{plans[selectedPlan].name}</strong> will be affected.
              </span>
            </div>
          </ModalBody>
        )}
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setPendingMove(null)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              if (!pendingMove) return;
              executeEntitlementMove(
                pendingMove.feature,
                selectedPlan,
                pendingMove.fromBucket,
                pendingMove.toBucket
              );
              setPendingMove(null);
            }}
          >
            Confirm Move
          </Button>
        </ModalFooter>
      </Modal>

      <ConfirmRemoveFeatureModal
        pending={confirmRemove}
        onClose={() => setConfirmRemove(null)}
        onConfirm={() => {
          if (!confirmRemove) return;
          setFeatureInPlan(confirmRemove.feature.id, confirmRemove.planId, false);
          showToast(
            "warning",
            "Feature removed",
            `${confirmRemove.feature.name} removed from ${confirmRemove.planName}.`
          );
          setConfirmRemove(null);
        }}
      />

      <ResetCatalogModal
        isOpen={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={() => {
          resetMockData();
          setResetOpen(false);
          showToast("info", "Catalog reset", "Restored default plans and 23 features.");
        }}
      />
    </div>
  );
}
