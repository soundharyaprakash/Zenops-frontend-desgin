"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CreditCard, FileText, Layers, TrendingUp } from "lucide-react";
import { Tabs } from "@/components/ui/Tabs";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { useCMDB } from "@/context/cmdb-context";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import { usePlatformPlans } from "@/lib/platform/plans-store";
import { appendPlatformAuditEvent } from "@/lib/platform/platform-audit-store";
import {
  deriveBillingSummary,
  type TenantBillingRecord,
} from "@/lib/platform/billing";
import { BillingKpiStrip } from "@/components/platform/billing/BillingKpiStrip";
import { RevenueInsights } from "@/components/platform/billing/RevenueInsights";
import { CollectionsPanel } from "@/components/platform/billing/CollectionsPanel";
import { SubscriptionsTable } from "@/components/platform/billing/SubscriptionsTable";
import { InvoicesTab } from "@/components/platform/billing/invoices/InvoicesTab";

export default function PlatformBillingPage() {
  const { showToast } = useCMDB();
  const { formatDisplayMoney } = useDisplayCurrency();
  const { tenants, hydrated: tenantsHydrated } = usePlatformTenants();
  const { plans, hydrated: plansHydrated } = usePlatformPlans();

  const [activeTab, setActiveTab] = useState("overview");
  const [refDate, setRefDate] = useState<{ year: number; month: number }>({
    year: 2026,
    month: 11,
  });

  useEffect(() => {
    const now = new Date();
    setRefDate({ year: now.getUTCFullYear(), month: now.getUTCMonth() });
  }, []);

  const hydrated = tenantsHydrated && plansHydrated;

  const summary = useMemo(
    () => deriveBillingSummary(tenants, plans, refDate.year, refDate.month),
    [tenants, plans, refDate.year, refDate.month]
  );

  const handleSendReminder = (rec: TenantBillingRecord) => {
    const formatted = formatDisplayMoney(rec.monthlyTotalUsd).formatted;
    appendPlatformAuditEvent({
      module: "billing",
      action: "billing.reminder_sent",
      target: rec.tenant.name,
      summary: `Sent payment reminder to ${rec.tenant.adminEmail} (${formatted})`,
      severity: "info",
    });
    showToast(
      "success",
      "Payment reminder sent",
      `Notified ${rec.tenant.adminEmail} for ${formatted}.`
    );
  };

  if (!hydrated) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-card" />
          ))}
        </div>
        <Skeleton className="h-12 w-80 rounded-button" />
        <Skeleton className="h-72 rounded-card" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-default">Billing</h1>
        <p className="text-xs text-secondary mt-1">
          Live recurring revenue, plan breakdown, collections, and active tenant subscriptions.
        </p>
      </div>

      {/* KPI Strip */}
      <BillingKpiStrip summary={summary} />

      {/* Tabs */}
      <Tabs
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          {
            id: "overview",
            label: "Overview",
            icon: <TrendingUp className="w-3.5 h-3.5" />,
          },
          {
            id: "subscriptions",
            label: "Subscriptions",
            count: summary.records.length,
            icon: <Layers className="w-3.5 h-3.5" />,
          },
          {
            id: "invoices",
            label: "Invoices",
            icon: <FileText className="w-3.5 h-3.5" />,
          },
        ]}
      />

      {activeTab === "overview" && (
        <div className="space-y-6">
          <RevenueInsights summary={summary} />
          <CollectionsPanel
            records={summary.records}
            onSendReminder={handleSendReminder}
          />
        </div>
      )}

      {activeTab === "subscriptions" && (
        <SubscriptionsTable
          records={summary.records}
          onExportSuccess={(count) =>
            showToast("success", "Subscriptions exported", `${count} rows exported to CSV.`)
          }
        />
      )}

      {activeTab === "invoices" && <InvoicesTab />}
    </div>
  );
}
