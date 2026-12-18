"use client";

import React from "react";
import { AlertTriangle, Building2, CheckCircle2, Database } from "lucide-react";
import { Card } from "@/components/ui/Card";
import type { Tenant } from "@/lib/platform/types";

interface TenantKpiStripProps {
  tenants: Tenant[];
}

export function TenantKpiStrip({ tenants }: TenantKpiStripProps) {
  const totalOrgs = tenants.length;
  const activeCount = tenants.filter((t) => t.status === "active").length;
  const trialCount = tenants.filter((t) => t.status === "trial").length;
  const suspendedCount = tenants.filter((t) => t.status === "suspended").length;
  const totalCis = tenants.reduce((sum, t) => sum + t.ciUsed, 0);
  const atRiskCount = tenants.filter((t) => {
    const pct = (t.ciUsed / Math.max(1, t.ciLimit)) * 100;
    return pct > 80;
  }).length;
  const overQuotaCount = tenants.filter((t) => t.ciUsed > t.ciLimit).length;

  const tiles = [
    {
      label: "Total Organizations",
      value: totalOrgs.toLocaleString(),
      sub: `${suspendedCount} suspended`,
      icon: Building2,
      tone: "text-primary bg-primary/10 border-primary/20",
    },
    {
      label: "Active / Trial",
      value: `${activeCount} / ${trialCount}`,
      sub: `${activeCount} active · ${trialCount} trial`,
      icon: CheckCircle2,
      tone: "text-success bg-success/10 border-success/20",
    },
    {
      label: "Total CIs Managed",
      value: totalCis.toLocaleString(),
      sub: "Across all tenant partitions",
      icon: Database,
      tone: "text-info bg-info/10 border-info/20",
    },
    {
      label: "At-Risk / Over-Quota",
      value: `${atRiskCount}`,
      sub: `${overQuotaCount} over 100% limit`,
      icon: AlertTriangle,
      tone:
        overQuotaCount > 0
          ? "text-danger bg-danger/10 border-danger/20"
          : "text-warning bg-warning/10 border-warning/20",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {tiles.map((tile) => {
        const Icon = tile.icon;
        return (
          <Card
            key={tile.label}
            className="p-4 bg-surface border border-border rounded-card shadow-card flex items-start justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {tile.label}
              </p>
              <p className="text-2xl font-bold text-default tabular-nums mt-1">
                {tile.value}
              </p>
              <p className="text-xs text-secondary mt-0.5 tabular-nums">{tile.sub}</p>
            </div>
            <div
              className={`w-9 h-9 rounded-button-sm border flex items-center justify-center shrink-0 ${tile.tone}`}
            >
              <Icon className="w-4 h-4" />
            </div>
          </Card>
        );
      })}
    </div>
  );
}
