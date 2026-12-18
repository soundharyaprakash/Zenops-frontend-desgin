"use client";

import React from "react";
import { Activity, BarChart3, Flame, ShieldAlert } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Lozenge } from "@/components/ui/Lozenge";
import type { AuditAnalyticsSummary, AuditRangeDays } from "@/lib/platform/audit-analytics";

interface AuditInsightStripProps {
  summary: AuditAnalyticsSummary;
  rangeDays: AuditRangeDays;
}

export function AuditInsightStrip({ summary, rangeDays }: AuditInsightStripProps) {
  const trendLabel =
    summary.trendPct === null
      ? "—"
      : `${summary.trendPct >= 0 ? "+" : ""}${summary.trendPct}% vs prev ${rangeDays}d`;

  const tiles = [
    {
      label: `Total Events (${rangeDays}D)`,
      value: summary.totalEvents.toLocaleString(),
      sub: "Across all control-plane modules",
      badge: trendLabel,
      badgeVariant:
        summary.trendPct !== null && summary.trendPct > 0
          ? ("info" as const)
          : ("neutral" as const),
      icon: Activity,
      tone: "text-primary bg-primary/10 border-primary/20",
    },
    {
      label: "Daily Average",
      value: String(summary.dailyAverage),
      sub: `Events per day (${rangeDays}D window)`,
      badge: `${rangeDays} days`,
      badgeVariant: "neutral" as const,
      icon: BarChart3,
      tone: "text-info bg-info/10 border-info/20",
    },
    {
      label: "Peak Day",
      value: summary.peakDay ? String(summary.peakDay.total) : "0",
      sub: summary.peakDay ? summary.peakDay.fullLabel : "No events in range",
      badge: summary.peakDay ? "Highest" : "Quiet",
      badgeVariant: summary.peakDay ? ("warning" as const) : ("neutral" as const),
      icon: Flame,
      tone: "text-warning bg-warning/10 border-warning/20",
    },
    {
      label: "Sensitive & Critical",
      value: summary.sensitiveCount.toLocaleString(),
      sub: "High-privilege & security events",
      badge: summary.sensitiveCount > 0 ? "Review" : "Clear",
      badgeVariant: summary.sensitiveCount > 0 ? ("danger" as const) : ("success" as const),
      icon: ShieldAlert,
      tone:
        summary.sensitiveCount > 0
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
                <p className="text-xs text-secondary truncate">{tile.sub}</p>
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
