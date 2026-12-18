"use client";

import React from "react";
import { Card } from "@/components/ui/Card";
import { Lozenge } from "@/components/ui/Lozenge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { useTimezone } from "@/lib/timezone/timezone-context";
import {
  getPlanBadgeProps,
  getQuotaStats,
  getStatusBadgeProps,
  getTenantInitials,
} from "./tenantDisplay";
import type { Tenant } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

interface TenantCardProps {
  tenant: Tenant;
  onClick?: () => void;
  isPreview?: boolean;
}

export function TenantCard({ tenant, onClick, isPreview = false }: TenantCardProps) {
  const { formatDateTime } = useTimezone();
  const statusBadge = getStatusBadgeProps(tenant.status);
  const planBadge = getPlanBadgeProps(tenant.plan);
  const quota = getQuotaStats(tenant.ciUsed, tenant.ciLimit);

  const createdLabel = isPreview
    ? "Today"
    : formatDateTime(tenant.createdAt, { dateOnly: true });

  return (
    <Card
      onClick={onClick}
      className={cn(
        "p-4 bg-surface border border-border rounded-card shadow-card transition-all flex flex-col justify-between gap-4",
        onClick && "cursor-pointer hover:border-primary/40 hover:shadow-raised"
      )}
    >
      {/* Top: Swatch + Name + Subdomain + Badges */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-button-sm flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-subtle"
              style={{ backgroundColor: tenant.logoColor }}
              aria-hidden="true"
            >
              {getTenantInitials(tenant.name)}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-default truncate">
                {tenant.name || "Untitled Organization"}
              </h3>
              <p className="text-xs font-mono text-muted truncate">
                {tenant.subdomain || "org"}.zenops.io
              </p>
            </div>
          </div>

          <span className="text-[11px] font-mono text-muted shrink-0">
            {tenant.id}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <Lozenge appearance="subtle" variant={planBadge.variant} size="sm">
            {planBadge.label}
          </Lozenge>
          <Lozenge appearance="subtle" variant={statusBadge.variant} size="sm">
            {statusBadge.label}
          </Lozenge>
          {quota.isOverQuota && (
            <Lozenge appearance="subtle" variant="danger" size="sm">
              Over quota
            </Lozenge>
          )}
        </div>
      </div>

      {/* Middle: CI Usage ProgressBar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-secondary">CI usage</span>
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
          size="sm"
        />
      </div>

      {/* Footer: Admin + Created */}
      <div className="pt-2.5 border-t border-border/60 flex items-center justify-between gap-2 text-xs">
        <div className="min-w-0">
          <p className="font-medium text-default truncate">
            {tenant.adminName || "Admin pending"}
          </p>
          <p className="text-[11px] font-mono text-muted truncate">
            {tenant.adminEmail || "admin@domain.com"}
          </p>
        </div>
        <span className="text-[11px] text-muted tabular-nums shrink-0">
          {createdLabel}
        </span>
      </div>
    </Card>
  );
}
