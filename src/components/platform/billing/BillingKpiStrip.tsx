"use client";

import React from "react";
import { AlertTriangle, Building2, DollarSign, TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Lozenge } from "@/components/ui/Lozenge";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import type { BillingSummary } from "@/lib/platform/billing";

interface BillingKpiStripProps {
  summary: BillingSummary;
}

export function BillingKpiStrip({ summary }: BillingKpiStripProps) {
  const { formatDisplayMoney } = useDisplayCurrency();

  const momLabel =
    summary.mrrMomPct === null
      ? "—"
      : `${summary.mrrMomPct >= 0 ? "+" : ""}${summary.mrrMomPct}% MoM`;

  const tiles = [
    {
      label: "Monthly Recurring Revenue",
      value: formatDisplayMoney(summary.mrrUsd).formatted,
      sub: `${summary.billableOrgCount} active billable orgs`,
      badge: momLabel,
      badgeVariant:
        summary.mrrMomPct !== null && summary.mrrMomPct >= 0
          ? ("success" as const)
          : ("neutral" as const),
      icon: DollarSign,
      tone: "text-primary bg-primary/10 border-primary/20",
    },
    {
      label: "Annual Run Rate (ARR)",
      value: formatDisplayMoney(summary.arrUsd).formatted,
      sub: "MRR × 12 annualized",
      badge: momLabel,
      badgeVariant: "info" as const,
      icon: TrendingUp,
      tone: "text-info bg-info/10 border-info/20",
    },
    {
      label: "Billable Organizations",
      value: `${summary.billableOrgCount} / ${summary.totalOrgCount}`,
      sub: "Excludes trial & suspended",
      badge: `${Math.round((summary.billableOrgCount / Math.max(1, summary.totalOrgCount)) * 100)}% active`,
      badgeVariant: "neutral" as const,
      icon: Building2,
      tone: "text-success bg-success/10 border-success/20",
    },
    {
      label: "Past-Due Balance",
      value: formatDisplayMoney(summary.pastDueAmountUsd).formatted,
      sub: `${summary.pastDueCount} overdue · ${summary.dueSoonCount} due soon`,
      badge: summary.pastDueCount > 0 ? "Action needed" : "Clear",
      badgeVariant: summary.pastDueCount > 0 ? ("danger" as const) : ("success" as const),
      icon: AlertTriangle,
      tone:
        summary.pastDueCount > 0
          ? "text-danger bg-danger/10 border-danger/20"
          : "text-success bg-success/10 border-success/20",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {tiles.map((tile) => {
        const Icon = tile.icon;
        return (
          <Card
            key={tile.label}
            className="p-4 bg-surface border border-border rounded-card shadow-card flex flex-col justify-between gap-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {tile.label}
              </p>
              <div
                className={`w-8 h-8 rounded-button-sm border flex items-center justify-center shrink-0 ${tile.tone}`}
              >
                <Icon className="w-4 h-4" />
              </div>
            </div>

            <div>
              <p className="text-2xl font-bold text-default tabular-nums">
                {tile.value}
              </p>
              <div className="flex items-center justify-between gap-2 mt-1">
                <p className="text-xs text-secondary tabular-nums truncate">{tile.sub}</p>
                <Lozenge appearance="subtle" variant={tile.badgeVariant} size="sm">
                  {tile.badge}
                </Lozenge>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
