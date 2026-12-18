"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, Globe, Mail, PauseCircle, PlayCircle, Shield, Trash2, User } from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Select } from "@/components/ui/Select";
import { FEATURE_CATALOG, getPlanMeta, isFeatureEnabledForTenant } from "@/lib/platform/plans";
import { useTimezone } from "@/lib/timezone/timezone-context";
import {
  formatWorkspaceMode,
  getPlanBadgeProps,
  getQuotaStats,
  getStatusBadgeProps,
  getTenantInitials,
} from "./tenantDisplay";
import type { Tenant, TenantPlan } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

interface TenantDetailDrawerProps {
  tenant: Tenant | null;
  onClose: () => void;
  onChangePlan?: (tenantId: string, nextPlan: TenantPlan) => void;
  onToggleStatus?: (tenant: Tenant) => void;
  onRequestDelete?: (tenant: Tenant) => void;
}

export function TenantDetailDrawer({
  tenant,
  onClose,
  onChangePlan,
  onToggleStatus,
  onRequestDelete,
}: TenantDetailDrawerProps) {
  const { formatDateTime } = useTimezone();

  if (!tenant) return null;

  const statusBadge = getStatusBadgeProps(tenant.status);
  const planBadge = getPlanBadgeProps(tenant.plan);
  const planMeta = getPlanMeta(tenant.plan);
  const quota = getQuotaStats(tenant.ciUsed, tenant.ciLimit);
  const enabledFeatures = FEATURE_CATALOG.filter((f) =>
    isFeatureEnabledForTenant(tenant.plan, tenant.featureOverrides, f.key)
  );

  return (
    <Drawer
      isOpen={Boolean(tenant)}
      onClose={onClose}
      title={tenant.name}
      description={`${tenant.subdomain}.zenops.io · ${tenant.id}`}
      size="lg"
    >
      <div className="space-y-5">
        {/* Identity Header */}
        <div className="p-4 rounded-card bg-sunken/60 border border-border flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-button-sm flex items-center justify-center text-white text-sm font-bold shrink-0"
              style={{ backgroundColor: tenant.logoColor }}
            >
              {getTenantInitials(tenant.name)}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <Lozenge appearance="subtle" variant={planBadge.variant} size="sm">
                  {planBadge.label}
                </Lozenge>
                <Lozenge appearance="subtle" variant={statusBadge.variant} size="sm">
                  {statusBadge.label}
                </Lozenge>
              </div>
              <p className="text-xs font-mono text-muted mt-1 truncate">
                https://{tenant.subdomain}.zenops.io
              </p>
            </div>
          </div>

          <Link href={`/platform/tenants/${tenant.id}`} onClick={onClose}>
            <Button
              type="button"
              variant="primary"
              size="sm"
              rightIcon={<ArrowUpRight className="w-3.5 h-3.5" />}
            >
              Open full page
            </Button>
          </Link>
        </div>

        {/* Quota Usage */}
        <div className="p-4 rounded-card bg-surface border border-border space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-default">CI Quota Utilization</span>
            <span
              className={cn(
                "text-xs font-mono font-semibold tabular-nums",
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
          <p className="text-[11px] text-muted">
            Plan default: {planMeta.defaultCiLimit.toLocaleString()} CIs
          </p>
        </div>

        {/* Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-button-sm bg-surface border border-border space-y-1">
            <span className="text-muted flex items-center gap-1.5">
              <User className="w-3.5 h-3.5" /> Primary Admin
            </span>
            <p className="font-semibold text-default">{tenant.adminName}</p>
            <p className="font-mono text-[11px] text-secondary flex items-center gap-1">
              <Mail className="w-3 h-3" /> {tenant.adminEmail}
            </p>
          </div>

          <div className="p-3 rounded-button-sm bg-surface border border-border space-y-1">
            <span className="text-muted flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" /> Workspace Setup
            </span>
            <p className="font-semibold text-default">
              {formatWorkspaceMode(tenant.workspaceMode)}
            </p>
            <p className="text-[11px] text-secondary tabular-nums">
              Created{" "}
              {formatDateTime(tenant.createdAt, { dateOnly: true })}
            </p>
          </div>
        </div>

        {/* Quick Governance Actions */}
        {(onChangePlan || onToggleStatus || onRequestDelete) && (
          <div className="p-3.5 rounded-card bg-sunken/40 border border-border flex flex-wrap items-end justify-between gap-2.5">
            {onChangePlan && (
              <div className="w-40">
                <Select
                  label="Quick Plan"
                  value={tenant.plan}
                  onChange={(e) => onChangePlan(tenant.id, e.target.value as TenantPlan)}
                >
                  <option value="small">Small Scale</option>
                  <option value="mid">Mid-level</option>
                  <option value="enterprise">Enterprise</option>
                </Select>
              </div>
            )}

            <div className="flex items-center gap-2 ml-auto">
              {onToggleStatus && (
                <Button
                  type="button"
                  variant={tenant.status === "suspended" ? "primary" : "outline"}
                  size="sm"
                  leftIcon={
                    tenant.status === "suspended" ? (
                      <PlayCircle className="w-3.5 h-3.5" />
                    ) : (
                      <PauseCircle className="w-3.5 h-3.5" />
                    )
                  }
                  onClick={() => onToggleStatus(tenant)}
                >
                  {tenant.status === "suspended" ? "Reactivate" : "Suspend"}
                </Button>
              )}
              {onRequestDelete && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                  onClick={() => onRequestDelete(tenant)}
                >
                  Delete
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Enabled Features */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-default flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-primary" />
              Enabled Capabilities ({enabledFeatures.length})
            </span>
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {enabledFeatures.map((feat) => (
              <div
                key={feat.key}
                className="px-3 py-2 rounded-button-sm bg-sunken/50 border border-border/60 flex items-center justify-between text-xs"
              >
                <span className="font-medium text-default">{feat.label}</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Drawer>
  );
}
