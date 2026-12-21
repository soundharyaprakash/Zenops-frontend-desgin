"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  Crown,
  Lock,
  Mail,
  MessageSquarePlus,
  PackagePlus,
  Plus,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tabs, type TabItem } from "@/components/ui/Tabs";
import { useCMDB } from "@/context/cmdb-context";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import {
  ENTERPRISE_CUSTOM_CAPABILITIES,
  type ContactSalesTopic,
} from "@/lib/plan/constants";
import {
  buildTenantFeatureBreakdown,
  computeUsageSummary,
  getNextUpgradePlan,
  readPlanCatalogSnapshot,
  type CategorizedFeatureItem,
  type PlanCatalogSnapshot,
} from "@/lib/plan/plan-selectors";
import type { CheckoutOrder } from "@/lib/plan/checkout-helpers";
import {
  useCustomerRequests,
  type CustomerRequest,
  type CustomerRequestType,
} from "@/lib/plan/requests-store";
import { PlanHeroCard } from "./PlanHeroCard";
import { IncludedFeaturesPanel } from "./IncludedFeaturesPanel";
import { ComparePlansGrid } from "./ComparePlansGrid";
import { UpgradePlanModal } from "./UpgradePlanModal";
import { ContactSalesModal } from "./ContactSalesModal";
import { CheckoutModal } from "./CheckoutModal";
import { TenantBillingTab } from "./TenantBillingTab";
import { TenantRequestsTab } from "./TenantRequestsTab";
import { RequestFormModal } from "./RequestFormModal";
import { RequestDetailDrawer } from "./RequestDetailDrawer";
import { usePermissionStrict } from "@/lib/rbac/usePermissionStrict";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { AskAdminButton } from "./AskAdminButton";

type PlanTabId = "overview" | "compare" | "addons" | "billing" | "requests";

export function PlanAddonsView() {
  const {
    activeTenant,
    activeTenantPlan,
    activeTenantStatus,
    entitlements,
    managedTenants,
    cis,
    discoverySources,
    showToast,
  } = useCMDB();
  const { formatDisplayMoney } = useDisplayCurrency();
  const { allowed: canManagePlan } = usePermissionStrict(PERMISSIONS.PLAN_MANAGE);

  const [mounted, setMounted] = useState(false);
  const [activeTab, setActiveTab] = useState<PlanTabId>("overview");
  const [snapshot, setSnapshot] = useState<PlanCatalogSnapshot | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactTopic, setContactTopic] = useState<ContactSalesTopic>("Upgrade");
  const [contactNote, setContactNote] = useState("");
  const [checkoutOrder, setCheckoutOrder] = useState<CheckoutOrder | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [requestFormOpen, setRequestFormOpen] = useState(false);
  const [requestFormDefaults, setRequestFormDefaults] = useState<{
    type: CustomerRequestType;
    featureKey: string;
    title: string;
  }>({ type: "add_feature", featureKey: "", title: "" });
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
    const load = () => setSnapshot(readPlanCatalogSnapshot());
    load();
    const onPlans = () => load();
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === "zenops_platform_plans_v2") load();
    };
    window.addEventListener("zenops:platform-plans-updated", onPlans);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("zenops:platform-plans-updated", onPlans);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const activeManagedTenant = useMemo(() => {
    const q = (activeTenant || "").trim().toLowerCase();
    return managedTenants.find((t) => t.name.toLowerCase() === q);
  }, [activeTenant, managedTenants]);

  const {
    requests: tenantRequests,
    hydrated: requestsHydrated,
    createRequest,
    cancelRequest,
    declineQuote,
    markCompleted,
    activateFreeRequest,
    simulateAdminStatus,
  } = useCustomerRequests(activeManagedTenant?.id || "");

  const selectedRequest: CustomerRequest | null = useMemo(
    () => tenantRequests.find((r) => r.id === selectedRequestId) || null,
    [tenantRequests, selectedRequestId]
  );

  // Show live Toast when a request status changes externally (e.g. from Platform Admin tab)
  const prevRequestStatusRef = React.useRef<Map<string, string>>(new Map());
  useEffect(() => {
    if (!requestsHydrated) return;
    const prevMap = prevRequestStatusRef.current;
    if (prevMap.size > 0) {
      for (const req of tenantRequests) {
        const prevStatus = prevMap.get(req.id);
        if (prevStatus && prevStatus !== req.status) {
          showToast(
            "info",
            `Update on ${req.id}`,
            `${req.title} is now ${req.status.replace(/_/g, " ")}.`
          );
        }
      }
    }
    const nextMap = new Map<string, string>();
    for (const req of tenantRequests) {
      nextMap.set(req.id, req.status);
    }
    prevRequestStatusRef.current = nextMap;
  }, [tenantRequests, requestsHydrated, showToast]);

  const openRequestForm = (opts?: {
    type?: CustomerRequestType;
    featureKey?: string;
    title?: string;
  }) => {
    setRequestFormDefaults({
      type: opts?.type || "add_feature",
      featureKey: opts?.featureKey || "",
      title: opts?.title || "",
    });
    setRequestFormOpen(true);
  };

  const breakdown = useMemo(() => {
    if (!snapshot) return null;
    return buildTenantFeatureBreakdown(snapshot, activeTenantPlan, entitlements);
  }, [snapshot, activeTenantPlan, entitlements]);

  const openContactSales = (topic: ContactSalesTopic = "Upgrade", note = "") => {
    setContactTopic(topic);
    setContactNote(note);
    setContactOpen(true);
  };

  useEffect(() => {
    if (!canManagePlan && (activeTab === "billing" || activeTab === "requests")) {
      setActiveTab("overview");
    }
  }, [canManagePlan, activeTab]);

  if (!mounted || !snapshot || !breakdown) {
    return (
      <div className="space-y-5">
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-80" />
        </div>
        <Skeleton className="h-44 w-full rounded-card" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-24 rounded-card" />
          <Skeleton className="h-24 rounded-card" />
          <Skeleton className="h-24 rounded-card" />
          <Skeleton className="h-24 rounded-card" />
        </div>
      </div>
    );
  }

  // Fail open when tenant has no managed record
  if (!activeManagedTenant) {
    return (
      <div className="max-w-xl mx-auto py-12 px-4">
        <EmptyState
          icon={<Sparkles className="w-6 h-6" />}
          title="Plan management is not enabled for this workspace"
          description={`No managed subscription record was found for ${activeTenant}. Core CMDB modules remain accessible.`}
          action={
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Mail className="w-3.5 h-3.5" />}
              onClick={() => openContactSales("Pricing", "Requesting managed plan setup.")}
            >
              Contact sales
            </Button>
          }
        />
        <ContactSalesModal
          isOpen={contactOpen}
          onClose={() => setContactOpen(false)}
          tenantName={activeTenant}
          currentPlanName="Unmanaged"
          defaultTopic={contactTopic}
          prefilledSubjectNote={contactNote}
        />
      </div>
    );
  }

  const planConfig = snapshot.plans[activeTenantPlan];
  const usage = computeUsageSummary(
    activeManagedTenant,
    planConfig,
    cis.length,
    discoverySources.length
  );
  const nextUpgrade = getNextUpgradePlan(activeTenantPlan);
  const nextUpgradeName = nextUpgrade ? snapshot.plans[nextUpgrade].name : null;

  const tabs: TabItem[] = [
    { id: "overview", label: "Overview" },
    { id: "compare", label: "Compare plans" },
    { id: "addons", label: "Add-ons", count: breakdown.addons.length },
    ...(canManagePlan
      ? [
          { id: "billing", label: "Billing" },
          { id: "requests", label: "Requests", count: tenantRequests.length },
        ]
      : []),
  ];

  const handleAddAddon = (item: CategorizedFeatureItem) => {
    if (!canManagePlan) return;
    setCheckoutOrder({
      kind: "addon",
      featureKey: item.feature.key,
      featureName: item.feature.name,
      category: item.feature.category,
      description: item.feature.description,
      unitPriceUsd: item.addonPriceUsd,
      billingCycle: "monthly",
    });
    setCheckoutOpen(true);
  };

  const handleStartUpgrade = (order: CheckoutOrder) => {
    if (!canManagePlan) return;
    setCheckoutOrder(order);
    setCheckoutOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-default">
            Plan &amp; Add-ons
          </h1>
          <p className="text-xs sm:text-sm text-secondary mt-0.5">
            Subscription entitlements, workspace capacity, and available upgrades for{" "}
            <span className="font-semibold text-default">{activeTenant}</span>.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {canManagePlan ? (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<MessageSquarePlus className="w-3.5 h-3.5" />}
              onClick={() => openRequestForm({ type: "add_feature" })}
            >
              Request a feature or customization
            </Button>
          ) : (
            <AskAdminButton />
          )}
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Mail className="w-3.5 h-3.5" />}
            onClick={() => openContactSales("Pricing")}
          >
            Contact sales
          </Button>
          {nextUpgradeName &&
            (canManagePlan ? (
              <Button
                variant="primary"
                size="sm"
                rightIcon={<ArrowUpRight className="w-3.5 h-3.5" />}
                onClick={() => setUpgradeOpen(true)}
              >
                Upgrade to {nextUpgradeName}
              </Button>
            ) : (
              <AskAdminButton />
            ))}
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={(id) => setActiveTab(id as PlanTabId)}
      />

      {/* OVERVIEW TAB */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <PlanHeroCard
            planId={activeTenantPlan}
            planConfig={planConfig}
            tenantName={activeTenant}
            tenantStatus={activeTenantStatus}
            ciLimit={usage.ciLimit}
            includedCount={breakdown.included.length}
            addonCount={breakdown.addons.length}
            onOpenUpgrade={() => setUpgradeOpen(true)}
            onOpenContactSales={() => openContactSales("Upgrade")}
          />

          {/* Usage Meters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-4 bg-surface border border-border rounded-card shadow-card space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-secondary">CIs Used</span>
                <span className="font-mono text-default tabular-nums">
                  {usage.ciUsed.toLocaleString()} / {usage.ciLimit.toLocaleString()}
                  {activeTenantPlan === "enterprise" ? "+" : ""}
                </span>
              </div>
              <ProgressBar
                value={usage.ciPct}
                variant={usage.ciPct >= 100 ? "danger" : usage.ciPct > 80 ? "warning" : "brand"}
                size="sm"
              />
              <p className="text-[11px] text-muted tabular-nums">
                {usage.ciPct}% of workspace capacity
              </p>
            </Card>

            <Card className="p-4 bg-surface border border-border rounded-card shadow-card space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-secondary">Users</span>
                <span className="font-mono text-default tabular-nums">
                  {usage.usersUsed.toLocaleString()} / {usage.userLimit.toLocaleString()}
                </span>
              </div>
              <ProgressBar
                value={usage.usersPct}
                variant={usage.usersPct > 80 ? "warning" : "primary"}
                size="sm"
              />
              <p className="text-[11px] text-muted tabular-nums">
                {usage.usersPct}% of seat allocation
              </p>
            </Card>

            <Card className="p-4 bg-surface border border-border rounded-card shadow-card space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-secondary">Discovery Connectors</span>
                <span className="font-mono text-default tabular-nums">
                  {usage.connectorsUsed} /{" "}
                  {usage.connectorLimit >= 999 ? "Unlimited" : usage.connectorLimit}
                </span>
              </div>
              <ProgressBar
                value={usage.connectorsPct}
                variant={usage.connectorsPct > 80 ? "warning" : "success"}
                size="sm"
              />
              <p className="text-[11px] text-muted">Active ingestion pipelines</p>
            </Card>

            <Card className="p-4 bg-surface border border-border rounded-card shadow-card space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-secondary">Topology Depth</span>
                <span className="font-mono font-bold text-default tabular-nums">
                  {usage.topologyHops} {usage.topologyHops === 1 ? "hop" : "hops"}
                </span>
              </div>
              <ProgressBar
                value={Math.round((usage.topologyHops / 5) * 100)}
                variant="brand"
                size="sm"
              />
              <p className="text-[11px] text-muted">Max blast-radius traversal</p>
            </Card>
          </div>

          {/* What's Included */}
          <IncludedFeaturesPanel
            tenantName={activeTenant}
            planId={activeTenantPlan}
            planName={planConfig.name}
            snapshot={snapshot}
            entitlements={entitlements}
            onAddAddon={handleAddAddon}
            onOpenUpgrade={() => setUpgradeOpen(true)}
          />

          {/* Available as Add-ons */}
          {breakdown.addons.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-default">Available as add-ons</h3>
                  <p className="text-xs text-secondary">
                    Extend your {planConfig.name} plan with individual capabilities.
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveTab("addons")}
                >
                  View all add-ons →
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {breakdown.addons.map((item) => (
                  <Card
                    key={item.feature.id}
                    className="p-4 bg-surface border border-border rounded-card shadow-card flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Lozenge appearance="subtle" variant="info" size="sm">
                          {item.feature.category}
                        </Lozenge>
                        <span className="text-xs font-bold text-default tabular-nums">
                          {formatDisplayMoney(item.addonPriceUsd, "USD").formatted}
                          <span className="font-normal text-muted">/mo</span>
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-default pt-1">
                        {item.feature.name}
                      </h4>
                      <p className="text-xs text-secondary">{item.feature.description}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      {canManagePlan ? (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            className="flex-1"
                            leftIcon={<Plus className="w-3.5 h-3.5" />}
                            onClick={() => handleAddAddon(item)}
                          >
                            Add to plan
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              openRequestForm({
                                type: "add_feature",
                                featureKey: item.feature.key,
                                title: `Enable ${item.feature.name}`,
                              })
                            }
                          >
                            Request instead
                          </Button>
                        </>
                      ) : (
                        <AskAdminButton className="flex-1" />
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {/* Unlock with a higher plan OR Enterprise Custom Needs */}
          {activeTenantPlan === "enterprise" ? (
            <Card className="p-5 bg-surface border border-border rounded-card shadow-card flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-2.5 max-w-2xl">
                <div className="flex items-center gap-2">
                  <Crown className="w-4 h-4 text-primary" />
                  <h3 className="text-base font-bold text-default">
                    Everything included — Custom needs?
                  </h3>
                </div>
                <p className="text-xs text-secondary">
                  Your Enterprise workspace already includes every standard ZenOps module. Need bespoke scale or dedicated infrastructure?
                </p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-xs text-default">
                  {ENTERPRISE_CUSTOM_CAPABILITIES.map((cap) => (
                    <li key={cap} className="flex items-center gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="shrink-0 flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<MessageSquarePlus className="w-3.5 h-3.5" />}
                  onClick={() => openRequestForm({ type: "custom_development" })}
                >
                  Request customization
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Mail className="w-3.5 h-3.5" />}
                  onClick={() => openContactSales("Custom feature")}
                >
                  Contact sales
                </Button>
              </div>
            </Card>
          ) : (
            breakdown.locked.length > 0 && (
              <Card className="p-5 bg-surface border border-border rounded-card shadow-card space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-default">
                      Unlock with a higher plan
                    </h3>
                    <p className="text-xs text-secondary">
                      Features currently locked on {planConfig.name}.
                    </p>
                  </div>
                  {nextUpgradeName &&
                    (canManagePlan ? (
                      <Button
                        variant="primary"
                        size="sm"
                        rightIcon={<ArrowUpRight className="w-3.5 h-3.5" />}
                        onClick={() => setUpgradeOpen(true)}
                      >
                        Upgrade to {nextUpgradeName}
                      </Button>
                    ) : (
                      <AskAdminButton />
                    ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {breakdown.locked.map((item) => (
                    <div
                      key={item.feature.id}
                      className="p-3 rounded-card bg-sunken/40 border border-border/70 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Lock className="w-4 h-4 text-muted shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-default">
                            {item.feature.name}
                          </p>
                          <p className="text-[11px] text-muted line-clamp-1">
                            {item.feature.description}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.unlockPlanName && (
                          <Lozenge appearance="subtle" variant="neutral" size="sm">
                            {item.unlockPlanName}
                          </Lozenge>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            openRequestForm({
                              type: "add_feature",
                              featureKey: item.feature.key,
                              title: `Unlock ${item.feature.name}`,
                            })
                          }
                        >
                          Request instead
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )
          )}
        </div>
      )}

      {/* COMPARE PLANS TAB */}
      {activeTab === "compare" && (
        <ComparePlansGrid
          snapshot={snapshot}
          currentPlan={activeTenantPlan}
          onStartUpgrade={handleStartUpgrade}
          onContactSales={(note) => openContactSales("Upgrade", note)}
        />
      )}

      {/* ADD-ONS TAB */}
      {activeTab === "addons" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {breakdown.allAddonCatalog.map((item) => {
            const isIncluded = item.status === "Included";
            const isAvailable = item.status === "Available";
            return (
              <Card
                key={item.feature.id}
                className="p-4 bg-surface border border-border rounded-card shadow-card flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs text-muted">
                      <PackagePlus className="w-3.5 h-3.5 text-primary" />
                      <span>{item.feature.category}</span>
                    </div>
                    <Lozenge
                      appearance="subtle"
                      variant={
                        isIncluded ? "success" : isAvailable ? "info" : "neutral"
                      }
                      size="sm"
                    >
                      {isIncluded
                        ? "Included"
                        : isAvailable
                          ? "Available"
                          : `Requires ${item.unlockPlanName || "Enterprise"}`}
                    </Lozenge>
                  </div>

                  <h4 className="text-sm font-bold text-default">{item.feature.name}</h4>
                  <p className="text-xs text-secondary">{item.feature.description}</p>
                </div>

                <div className="pt-3 border-t border-border/70 flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-default tabular-nums">
                    {isIncluded ? "Included" : formatDisplayMoney(item.addonPriceUsd, "USD").formatted}
                    {!isIncluded && (
                      <span className="text-[11px] font-normal text-muted"> / mo</span>
                    )}
                  </span>

                  {isIncluded ? (
                    <Button variant="outline" size="sm" disabled>
                      Active
                    </Button>
                  ) : isAvailable ? (
                    canManagePlan ? (
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<Plus className="w-3.5 h-3.5" />}
                        onClick={() => handleAddAddon(item)}
                      >
                        Add to plan
                      </Button>
                    ) : (
                      <AskAdminButton />
                    )
                  ) : (
                    <div className="flex items-center gap-1.5">
                      {canManagePlan ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            openRequestForm({
                              type: "add_feature",
                              featureKey: item.feature.key,
                              title: `Request ${item.feature.name}`,
                            })
                          }
                        >
                          Request instead
                        </Button>
                      ) : (
                        <AskAdminButton />
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setUpgradeOpen(true)}
                      >
                        Upgrade
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* BILLING TAB */}
      {canManagePlan && activeTab === "billing" && (
        <TenantBillingTab tenantId={activeManagedTenant.id} tenantName={activeTenant} />
      )}

      {/* REQUESTS TAB */}
      {canManagePlan && activeTab === "requests" && (
        <TenantRequestsTab
          requests={tenantRequests}
          hydrated={requestsHydrated}
          onNewRequest={() => openRequestForm({ type: "add_feature" })}
          onSelectRequest={(req) => setSelectedRequestId(req.id)}
        />
      )}

      {/* Modals */}
      <UpgradePlanModal
        isOpen={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        snapshot={snapshot}
        currentPlan={activeTenantPlan}
        tenantName={activeTenant}
        onStartUpgrade={handleStartUpgrade}
        onContactSales={(note) => openContactSales("Upgrade", note)}
      />

      <CheckoutModal
        isOpen={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        order={checkoutOrder}
        tenantId={activeManagedTenant.id}
        tenantName={activeTenant}
        onSuccessComplete={(invoice) => {
          if (checkoutOrder?.kind === "quote") {
            markCompleted(checkoutOrder.requestId, invoice.id);
          }
        }}
        onViewBilling={() => setActiveTab("billing")}
      />

      <RequestFormModal
        isOpen={requestFormOpen}
        onClose={() => setRequestFormOpen(false)}
        tenantId={activeManagedTenant.id}
        tenantName={activeTenant}
        currentPlanName={planConfig.name}
        features={snapshot.features}
        defaultType={requestFormDefaults.type}
        defaultFeatureKey={requestFormDefaults.featureKey}
        defaultTitle={requestFormDefaults.title}
        onSubmitRequest={createRequest}
        onSubmitted={() => setActiveTab("requests")}
      />

      <RequestDetailDrawer
        request={selectedRequest}
        onClose={() => setSelectedRequestId(null)}
        onCancelRequest={(id) => cancelRequest(id)}
        onDeclineQuote={(id) => declineQuote(id)}
        onAcceptAndPay={(order) => {
          setCheckoutOrder(order);
          setCheckoutOpen(true);
        }}
        onActivateFree={(id) => activateFreeRequest(id)}
        onSimulateAdminStatus={simulateAdminStatus}
      />

      <ContactSalesModal
        isOpen={contactOpen}
        onClose={() => setContactOpen(false)}
        tenantName={activeTenant}
        currentPlanName={planConfig.name}
        defaultTopic={contactTopic}
        prefilledSubjectNote={contactNote}
      />
    </div>
  );
}
