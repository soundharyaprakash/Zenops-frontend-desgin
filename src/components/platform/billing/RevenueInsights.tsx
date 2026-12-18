"use client";

import React from "react";
import { Card } from "@/components/ui/Card";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import type { BillingSummary } from "@/lib/platform/billing";
import { MrrTrendChart } from "./MrrTrendChart";

interface RevenueInsightsProps {
  summary: BillingSummary;
}

const PLAN_COLORS: Record<string, string> = {
  enterprise: "var(--chart-3)",
  mid: "var(--chart-2)",
  small: "var(--chart-1)",
};

export function RevenueInsights({ summary }: RevenueInsightsProps) {
  const { formatDisplayMoney } = useDisplayCurrency();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Revenue by Plan */}
      <Card className="lg:col-span-4 p-5 bg-surface border border-border rounded-card shadow-card flex flex-col justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-default">Revenue by Plan</h2>
          <p className="text-xs text-secondary mt-0.5">
            Share of active monthly recurring revenue
          </p>
        </div>

        <div className="space-y-4">
          {summary.revenueByPlan.map((slice) => (
            <div key={slice.planId} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-default">
                  {slice.label}{" "}
                  <span className="text-muted font-normal">({slice.tenantCount})</span>
                </span>
                <span className="font-mono font-semibold text-default tabular-nums">
                  {formatDisplayMoney(slice.amountUsd).formatted}{" "}
                  <span className="text-muted">({slice.pct}%)</span>
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-sunken overflow-hidden border border-border/40">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(2, slice.pct)}%`,
                    backgroundColor: PLAN_COLORS[slice.planId] || "var(--chart-1)",
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="pt-3 border-t border-border/60 flex items-center justify-between text-xs">
          <span className="text-muted">Total Active MRR</span>
          <span className="font-mono font-bold text-default tabular-nums">
            {formatDisplayMoney(summary.mrrUsd).formatted}
          </span>
        </div>
      </Card>

      {/* Right: 6-Month MRR Trend Chart */}
      <Card className="lg:col-span-8 p-5 bg-surface border border-border rounded-card shadow-card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-default">MRR Trend (6 Months)</h2>
            <p className="text-xs text-secondary mt-0.5">
              Stacked by plan tier and add-ons · Use Left/Right keys on bars to inspect
            </p>
          </div>
          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-sunken border border-border text-muted">
            Estimated
          </span>
        </div>

        <MrrTrendChart
          history={summary.history}
          sixMonthAvgUsd={summary.sixMonthAvgUsd}
        />
      </Card>
    </div>
  );
}
