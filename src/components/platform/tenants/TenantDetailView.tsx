"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  History,
  Layers,
  Mail,
  PauseCircle,
  PlayCircle,
  Shield,
  Sliders,
  User,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Lozenge } from "@/components/ui/Lozenge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Tabs } from "@/components/ui/Tabs";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useCMDB } from "@/context/cmdb-context";
import { useTimezone } from "@/lib/timezone/timezone-context";
import {
  FEATURE_CATALOG,
  getPlanMeta,
  isFeatureEnabledForTenant,
  PLAN_CATALOG,
  PLAN_ORDER,
} from "@/lib/platform/plans";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import {
  formatWorkspaceMode,
  getPlanBadgeProps,
  getQuotaStats,
  getStatusBadgeProps,
  getTenantInitials,
} from "./tenantDisplay";
import type { TenantPlan } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

interface TenantDetailViewProps {
  tenantId: string;
}

export function TenantDetailView({ tenantId }: TenantDetailViewProps) {
  const { showToast } = useCMDB();
  const { formatDateTime } = useTimezone();
  const {
    tenants,
    auditEvents,
    hydrated,
    changePlan,
    overrideQuota,
    toggleFeatureOverride,
    suspendTenant,
    reactivateTenant,
  } = usePlatformTenants();

  const [activeTab, setActiveTab] = useState("overview");
  const [quotaInput, setQuotaInput] = useState("");
  const [pendingPlan, setPendingPlan] = useState<TenantPlan | null>(null);
  const [statusModalAction, setStatusModalAction] = useState<"suspend" | "reactivate" | null>(null);
  const [statusReason, setStatusReason] = useState("");

  const tenant = tenants.find((t) => t.id === tenantId);

  useEffect(() => {
    if (tenant) {
      setQuotaInput(String(tenant.ciLimit));
    }
  }, [tenant?.id, tenant?.ciLimit]);

  if (!hydrated) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 rounded-card" />
        <Skeleton className="h-10 w-80 rounded-button" />
        <Skeleton className="h-64 rounded-card" />
      </div>
    );
  }

  if (!tenant) {
    return (
      <EmptyState
        icon={<Building2 className="w-5 h-5" />}
        title={`Organization "${tenantId}" not found`}
        description="This tenant ID does not exist in the control plane store or may have been reset."
        action={
          <Link href="/platform/tenants">
            <Button type="button" variant="primary" size="sm" leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}>
              Back to Tenants
            </Button>
          </Link>
        }
      />
    );
  }

  const statusBadge = getStatusBadgeProps(tenant.status);
  const planBadge = getPlanBadgeProps(tenant.plan);
  const planMeta = getPlanMeta(tenant.plan);
  const quota = getQuotaStats(tenant.ciUsed, tenant.ciLimit);
  const tenantEvents = auditEvents.filter((e) => e.tenantId === tenant.id);

  const handleSaveQuota = (e: React.FormEvent) => {
    e.preventDefault();
    const nextVal = Number(quotaInput.trim());
    if (!Number.isFinite(nextVal) || nextVal < 100) {
      showToast("error", "Invalid CI quota", "Please enter a limit of at least 100 CIs.");
      return;
    }
    overrideQuota(tenant.id, nextVal);
    showToast("success", "CI quota updated", `${tenant.name} limit set to ${nextVal.toLocaleString()} CIs.`);
  };

  const handleConfirmPlanChange = () => {
    if (!pendingPlan) return;
    const nextPlanName = PLAN_CATALOG[pendingPlan].name;
    changePlan(tenant.id, pendingPlan, true);
    setPendingPlan(null);
    showToast("success", "Plan updated", `${tenant.name} switched to ${nextPlanName}.`);
  };

  const handleConfirmStatusChange = () => {
    if (!statusModalAction) return;
    if (statusModalAction === "suspend") {
      suspendTenant(tenant.id, statusReason);
      showToast("warning", "Organization suspended", `${tenant.name} access has been paused.`);
    } else {
      reactivateTenant(tenant.id, statusReason);
      showToast("success", "Organization reactivated", `${tenant.name} is active again.`);
    }
    setStatusModalAction(null);
    setStatusReason("");
  };

  return (
    <div className="space-y-6">
      {/* Back link */}
      <div>
        <Link
          href="/platform/tenants"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-primary transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Tenants
        </Link>
      </div>

      {/* Header Card */}
      <Card className="p-5 bg-surface border border-border rounded-card shadow-card">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div
              className="w-12 h-12 rounded-button flex items-center justify-center text-white text-base font-bold shrink-0 shadow-subtle"
              style={{ backgroundColor: tenant.logoColor }}
            >
              {getTenantInitials(tenant.name)}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-default truncate">
                  {tenant.name}
                </h1>
                <Lozenge appearance="subtle" variant={planBadge.variant} size="sm">
                  {planBadge.label}
                </Lozenge>
                <Lozenge appearance="subtle" variant={statusBadge.variant} size="sm">
                  {statusBadge.label}
                </Lozenge>
              </div>
              <p className="text-xs font-mono text-muted">
                {tenant.subdomain}.zenops.io · {tenant.id}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {tenant.status === "suspended" ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<PlayCircle className="w-4 h-4" />}
                onClick={() => {
                  setStatusReason("");
                  setStatusModalAction("reactivate");
                }}
              >
                Reactivate Organization
              </Button>
            ) : (
              <Button
                type="button"
                variant="danger"
                size="sm"
                leftIcon={<PauseCircle className="w-4 h-4" />}
                onClick={() => {
                  setStatusReason("");
                  setStatusModalAction("suspend");
                }}
              >
                Suspend Organization
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Tabs */}
      <Tabs
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: "overview", label: "Overview", icon: <Building2 className="w-3.5 h-3.5" /> },
          { id: "quota", label: "Quota & features", icon: <Sliders className="w-3.5 h-3.5" /> },
          {
            id: "audit",
            label: "Audit trail",
            count: tenantEvents.length,
            icon: <History className="w-3.5 h-3.5" />,
          },
        ]}
      />

      {/* Tab 1: Overview */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-5 bg-surface border border-border rounded-card shadow-card space-y-4">
            <h2 className="text-sm font-bold text-default flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" />
              Subscription &amp; Capacity
            </h2>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-secondary">CI Usage</span>
                <span
                  className={cn(
                    "font-mono font-semibold tabular-nums",
                    quota.isOverQuota
                      ? "text-danger"
                      : quota.isNearLimit
                      ? "text-warning"
                      : "text-default"
                  )}
                >
                  {tenant.ciUsed.toLocaleString()} / {tenant.ciLimit.toLocaleString()} ({quota.pct}%)
                </span>
              </div>
              <ProgressBar
                value={Math.min(tenant.ciUsed, tenant.ciLimit)}
                max={Math.max(1, tenant.ciLimit)}
                variant={quota.variant}
                size="md"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border/60 text-xs">
              <div>
                <p className="text-muted">Plan</p>
                <p className="font-semibold text-default mt-0.5">{planMeta.name}</p>
              </div>
              <div>
                <p className="text-muted">Status</p>
                <p className="font-semibold text-default capitalize mt-0.5">{tenant.status}</p>
              </div>
              <div>
                <p className="text-muted">Workspace Mode</p>
                <p className="font-semibold text-default mt-0.5">
                  {formatWorkspaceMode(tenant.workspaceMode)}
                </p>
              </div>
              <div>
                <p className="text-muted">Plan Default Limit</p>
                <p className="font-mono font-semibold text-default tabular-nums mt-0.5">
                  {planMeta.defaultCiLimit.toLocaleString()} CIs
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-5 bg-surface border border-border rounded-card shadow-card space-y-4">
            <h2 className="text-sm font-bold text-default flex items-center gap-2">
              <User className="w-4 h-4 text-primary" />
              Organization Ownership &amp; Timeline
            </h2>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-button-sm bg-sunken/50 border border-border/60 space-y-1">
                <p className="text-muted">Primary Admin</p>
                <p className="text-sm font-semibold text-default">{tenant.adminName}</p>
                <p className="font-mono text-secondary flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-muted" />
                  {tenant.adminEmail}
                </p>
              </div>

              <div className="p-3 rounded-button-sm bg-sunken/50 border border-border/60 flex items-center justify-between">
                <span className="text-muted inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" /> Provisioned
                </span>
                <span className="font-mono text-default tabular-nums">
                  {formatDateTime(tenant.createdAt)}
                </span>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Tab 2: Quota & features */}
      {activeTab === "quota" && (
        <div className="space-y-6">
          {/* CI Quota Override */}
          <Card className="p-5 bg-surface border border-border rounded-card shadow-card space-y-4">
            <div>
              <h2 className="text-sm font-bold text-default">CI Quota Override</h2>
              <p className="text-xs text-secondary mt-0.5">
                Override the maximum configuration items allowed for this tenant partition.
              </p>
            </div>
            <form onSubmit={handleSaveQuota} className="flex flex-col sm:flex-row sm:items-end gap-3 max-w-md">
              <div className="flex-1">
                <Input
                  label="Custom CI limit"
                  type="number"
                  min={100}
                  value={quotaInput}
                  onChange={(e) => setQuotaInput(e.target.value)}
                />
              </div>
              <Button type="submit" variant="primary" size="md">
                Save Quota
              </Button>
            </form>
          </Card>

          {/* Plan Upgrade / Downgrade */}
          <Card className="p-5 bg-surface border border-border rounded-card shadow-card space-y-4">
            <div>
              <h2 className="text-sm font-bold text-default">Subscription Plan</h2>
              <p className="text-xs text-secondary mt-0.5">
                Upgrade or downgrade the tenant tier. Changing plans resets the CI quota to the new tier default.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {PLAN_ORDER.map((planKey) => {
                const meta = PLAN_CATALOG[planKey];
                const isCurrent = tenant.plan === planKey;
                return (
                  <div
                    key={planKey}
                    className={cn(
                      "p-4 rounded-card border flex flex-col justify-between gap-3",
                      isCurrent
                        ? "bg-primary/10 border-primary"
                        : "bg-sunken/40 border-border"
                    )}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-default">{meta.name}</span>
                        {isCurrent && (
                          <Lozenge appearance="subtle" variant="info" size="sm">
                            Current
                          </Lozenge>
                        )}
                      </div>
                      <p className="text-xs font-mono text-primary font-semibold tabular-nums">
                        {meta.ciLimitDisplay}
                      </p>
                      <p className="text-xs text-secondary leading-relaxed">{meta.tagline}</p>
                    </div>
                    <Button
                      type="button"
                      variant={isCurrent ? "outline" : "primary"}
                      size="sm"
                      disabled={isCurrent}
                      onClick={() => setPendingPlan(planKey)}
                    >
                      {isCurrent ? "Active Plan" : `Switch to ${meta.name}`}
                    </Button>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Feature Overrides */}
          <Card className="p-5 bg-surface border border-border rounded-card shadow-card space-y-4">
            <div>
              <h2 className="text-sm font-bold text-default flex items-center gap-2">
                <Shield className="w-4 h-4 text-primary" />
                Feature Overrides
              </h2>
              <p className="text-xs text-secondary mt-0.5">
                Enable or restrict individual platform capabilities independent of plan defaults.
              </p>
            </div>
            <div className="divide-y divide-border/60">
              {FEATURE_CATALOG.map((feat) => {
                const enabled = isFeatureEnabledForTenant(
                  tenant.plan,
                  tenant.featureOverrides,
                  feat.key
                );
                const isOverridden = typeof tenant.featureOverrides[feat.key] === "boolean";
                return (
                  <div
                    key={feat.key}
                    className="py-3 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-default">{feat.label}</span>
                        {isOverridden && (
                          <Lozenge appearance="subtle" variant="warning" size="sm">
                            Override
                          </Lozenge>
                        )}
                      </div>
                      <p className="text-xs text-secondary mt-0.5">{feat.description}</p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={`Toggle ${feat.label}`}
                      onClick={() => {
                        toggleFeatureOverride(tenant.id, feat.key, !enabled);
                        showToast(
                          "success",
                          "Feature updated",
                          `${feat.label} ${!enabled ? "enabled" : "disabled"} for ${tenant.name}.`
                        );
                      }}
                      className={cn(
                        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30",
                        enabled ? "bg-primary" : "bg-sunken border-border-strong"
                      )}
                    >
                      <span
                        className={cn(
                          "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition",
                          enabled ? "translate-x-5" : "translate-x-0"
                        )}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* Tab 3: Audit trail */}
      {activeTab === "audit" && (
        <Card className="p-5 bg-surface border border-border rounded-card shadow-card space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-default">Tenant Audit Trail</h2>
            <span className="text-xs font-mono text-muted tabular-nums">
              {tenantEvents.length} events
            </span>
          </div>

          {tenantEvents.length === 0 ? (
            <EmptyState
              icon={<History className="w-5 h-5" />}
              title="No audit events recorded yet"
              description="Mutations such as plan changes, quota overrides, or suspensions appear here."
            />
          ) : (
            <div className="divide-y divide-border/60">
              {tenantEvents.map((evt) => (
                <div key={evt.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Lozenge appearance="subtle" variant="neutral" size="sm">
                        {evt.action}
                      </Lozenge>
                      <span className="font-semibold text-default">{evt.summary}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-secondary">
                      <span>Actor: <strong className="text-default">{evt.actor}</strong></span>
                      {evt.beforeValue && evt.afterValue && (
                        <span className="font-mono">
                          {evt.beforeValue} &rarr; {evt.afterValue}
                        </span>
                      )}
                      {evt.reason && <span>Reason: {evt.reason}</span>}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-muted tabular-nums shrink-0">
                    {formatDateTime(evt.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Plan Change Confirmation Modal */}
      <Modal isOpen={Boolean(pendingPlan)} onClose={() => setPendingPlan(null)} size="md">
        <ModalHeader
          title="Confirm plan change"
          subtitle={`Review before and after details for ${tenant.name}`}
          onClose={() => setPendingPlan(null)}
        />
        {pendingPlan && (
          <ModalBody className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-button-sm bg-sunken/60 border border-border space-y-1">
                <p className="text-muted uppercase text-[10px] font-bold">Before</p>
                <p className="text-sm font-bold text-default">{planMeta.name}</p>
                <p className="font-mono text-secondary tabular-nums">
                  {tenant.ciLimit.toLocaleString()} CIs
                </p>
              </div>
              <div className="p-3 rounded-button-sm bg-primary/10 border border-primary/40 space-y-1">
                <p className="text-primary uppercase text-[10px] font-bold">After</p>
                <p className="text-sm font-bold text-default">
                  {PLAN_CATALOG[pendingPlan].name}
                </p>
                <p className="font-mono text-default tabular-nums">
                  {PLAN_CATALOG[pendingPlan].defaultCiLimit.toLocaleString()} CIs
                </p>
              </div>
            </div>
          </ModalBody>
        )}
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setPendingPlan(null)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
            onClick={handleConfirmPlanChange}
          >
            Confirm Change
          </Button>
        </ModalFooter>
      </Modal>

      {/* Suspend / Reactivate Confirmation Modal */}
      <Modal
        isOpen={Boolean(statusModalAction)}
        onClose={() => setStatusModalAction(null)}
        size="md"
      >
        <ModalHeader
          title={
            statusModalAction === "suspend"
              ? `Suspend ${tenant.name}?`
              : `Reactivate ${tenant.name}?`
          }
          subtitle={
            statusModalAction === "suspend"
              ? "Users in this tenant will lose workspace access until reactivated."
              : "Restore active workspace access for all users in this tenant."
          }
          onClose={() => setStatusModalAction(null)}
        />
        <ModalBody className="space-y-3">
          <Input
            label="Reason (logged in audit trail)"
            value={statusReason}
            onChange={(e) => setStatusReason(e.target.value)}
            placeholder={
              statusModalAction === "suspend"
                ? "e.g. Compliance hold or customer request"
                : "e.g. Compliance check completed"
            }
          />
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setStatusModalAction(null)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant={statusModalAction === "suspend" ? "danger" : "primary"}
            onClick={handleConfirmStatusChange}
          >
            {statusModalAction === "suspend" ? "Suspend Organization" : "Reactivate Organization"}
          </Button>
        </ModalFooter>
      </Modal>
    </div>
  );
}
