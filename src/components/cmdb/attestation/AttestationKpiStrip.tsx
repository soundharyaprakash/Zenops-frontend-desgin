"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Clock, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { KpiCard } from "@/components/cmdb/KpiCard";
import { DashboardAttestationMetrics } from "@/lib/attestation/selectors";

interface AttestationKpiStripProps {
  metrics: DashboardAttestationMetrics;
  activeTenant: string;
  isLoaded: boolean;
}

export function AttestationKpiStrip({
  metrics,
  activeTenant,
  isLoaded,
}: AttestationKpiStripProps) {
  if (!isLoaded) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4" aria-label="Loading attestation metrics">
        {Array.from({ length: 4 }).map((_, idx) => (
          <Card key={idx} className="p-4 sm:p-5 animate-pulse space-y-3 bg-surface border-border">
            <div className="flex items-start justify-between">
              <div className="space-y-2 flex-1">
                <div className="h-3.5 w-28 rounded bg-sunken" />
                <div className="h-7 w-16 rounded bg-sunken" />
              </div>
              <div className="w-9 h-9 rounded-md bg-sunken" />
            </div>
            <div className="pt-2.5 border-t border-border/50">
              <div className="h-3 w-36 rounded bg-sunken" />
            </div>
          </Card>
        ))}
      </div>
    );
  }

  const hasOverdue = metrics.overdueCount > 0;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
      <KpiCard
        title="Active campaigns"
        sentenceCaseTitle
        value={metrics.activeCampaignsCount}
        subtitle={`${metrics.closingCampaignsCount} closing (grace period) · ${metrics.draftCampaignsCount} draft`}
        icon={ShieldCheck}
        accentColor="primary"
        infoHint={{
          concept: "Number of attestation campaigns currently open for owner certification or closing (grace period).",
          whyItMatters: "Tracks live compliance governance cycles scoped to this tenant.",
        }}
      />

      <KpiCard
        title="Pending reviews"
        sentenceCaseTitle
        value={metrics.pendingCount}
        subtitle="Across active campaigns"
        icon={Clock}
        accentColor={metrics.pendingCount > 0 ? "warning" : "success"}
        infoHint={{
          concept: "Total CI attestation items still awaiting an owner response across active and closing campaigns.",
          whyItMatters: "Highlights outstanding owner review workload before deadlines expire.",
        }}
      />

      <KpiCard
        title="Overdue"
        sentenceCaseTitle
        value={metrics.overdueCount}
        subtitle={hasOverdue ? "Pending items past campaign due date" : "All deadlines on track"}
        icon={AlertTriangle}
        target="0"
        accentColor={hasOverdue ? "danger" : "neutral"}
        cardClassName={hasOverdue ? "bg-danger-bg/50 border-danger/30" : undefined}
        valueClassName={hasOverdue ? "text-danger group-hover:text-danger" : "text-text-muted"}
        infoHint={{
          concept: "Count of pending CI reviews whose campaign due date has already passed.",
          whyItMatters: "Overdue items risk closing as Unattested if owners do not respond during grace period.",
          target: "0 overdue",
        }}
      />

      <KpiCard
        title="Quarterly coverage"
        sentenceCaseTitle
        value={`${metrics.quarterlyCoveragePct}%`}
        subtitle={`${metrics.confirmedThisQuarterCount} of ${metrics.inScopeCIsCount} in-scope CIs confirmed`}
        icon={CheckCircle2}
        target="90%+"
        accentColor="teal"
        progressPercent={metrics.quarterlyCoveragePct}
        infoHint={{
          concept: "Percentage of active in-scope CIs confirmed by owners within the 90-day quarterly validity window.",
          whyItMatters: "Distinguishes actual confirmed infrastructure accuracy from pending, changed, or unattested reviews.",
          target: "90%+ quarterly coverage",
        }}
      />
    </div>
  );
}
