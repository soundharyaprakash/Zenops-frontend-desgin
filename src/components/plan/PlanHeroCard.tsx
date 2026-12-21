"use client";

import React from "react";
import { ArrowUpRight, Crown, Layers, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import type { PlatformPlanConfig } from "@/lib/platform/plans-store";
import type { TenantPlan, TenantStatus } from "@/lib/platform/types";
import { cn } from "@/lib/utils";
import { usePermissionStrict } from "@/lib/rbac/usePermissionStrict";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { AskAdminButton } from "./AskAdminButton";
import styles from "./planHero.module.css";

interface PlanHeroCardProps {
  planId: TenantPlan;
  planConfig: PlatformPlanConfig;
  tenantName: string;
  tenantStatus: TenantStatus;
  ciLimit: number;
  includedCount: number;
  addonCount: number;
  onOpenUpgrade: () => void;
  onOpenContactSales: () => void;
}

export function PlanHeroCard({
  planId,
  planConfig,
  tenantName,
  tenantStatus,
  ciLimit,
  includedCount,
  addonCount,
  onOpenUpgrade,
  onOpenContactSales,
}: PlanHeroCardProps) {
  const { formatDisplayMoney } = useDisplayCurrency();
  const { allowed: canManagePlan } = usePermissionStrict(PERMISSIONS.PLAN_MANAGE);
  const monthlyPrice = formatDisplayMoney(planConfig.priceMonthlyUsd, "USD").formatted;

  const statusBadgeVariant =
    tenantStatus === "active"
      ? "success"
      : tenantStatus === "trial"
        ? "warning"
        : "danger";

  if (planId === "enterprise") {
    return (
      <div className={cn("p-[1.5px] rounded-card shadow-raised", styles.enterpriseBorder)}>
        <div className="relative overflow-hidden rounded-[calc(var(--radius-card)-1.5px)] bg-surface p-6 sm:p-7">
          <div className={cn("pointer-events-none absolute inset-0", styles.enterpriseMesh)} aria-hidden="true" />
          {/* Subtle animated particle accents */}
          <span
            className={cn(
              "pointer-events-none absolute right-14 top-6 w-2 h-2 rounded-full bg-brand-cyan/70 blur-[0.5px]",
              styles.particleOne
            )}
            aria-hidden="true"
          />
          <span
            className={cn(
              "pointer-events-none absolute right-28 bottom-7 w-1.5 h-1.5 rounded-full bg-brand-mint/70",
              styles.particleTwo
            )}
            aria-hidden="true"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-gradient-to-r from-brand-blue/15 via-brand-cyan/15 to-brand-mint/15 border border-brand-cyan/30 text-default">
                  <Crown className="w-3.5 h-3.5 text-brand-blue" />
                  Enterprise
                </span>
                <Lozenge appearance="subtle" variant={statusBadgeVariant} size="sm">
                  {tenantStatus}
                </Lozenge>
                <span className="text-xs font-mono text-muted">{tenantName}</span>
              </div>

              <div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-default">
                  {planConfig.name} Plan
                </h2>
                <p className="text-sm text-secondary mt-0.5">{planConfig.tagline}</p>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-secondary pt-1">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <ShieldCheck className="w-4 h-4 text-success" />
                  <strong className="text-default">{includedCount}</strong> capabilities included
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Layers className="w-4 h-4 text-primary" />
                  <strong className="text-default">{ciLimit.toLocaleString()}+</strong> CI capacity
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Sparkles className="w-4 h-4 text-brand-cyan" />
                  <strong className="text-default">{planConfig.topologyHops}</strong>-hop blast radius
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4 shrink-0">
              <div className="lg:text-right">
                <div className="text-2xl sm:text-3xl font-bold text-default tabular-nums">
                  {monthlyPrice}
                  <span className="text-xs font-normal text-muted"> / month</span>
                </div>
                <p className="text-[11px] text-muted mt-0.5">Full governance &amp; SLA suite</p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Button variant="outline" size="sm" onClick={onOpenUpgrade}>
                  Compare plans
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Mail className="w-3.5 h-3.5" />}
                  onClick={onOpenContactSales}
                >
                  Contact sales
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (planId === "mid") {
    return (
      <div className="relative overflow-hidden rounded-card border border-primary/35 bg-surface shadow-card p-6 sm:p-7">
        <div
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full opacity-20 blur-3xl bg-gradient-to-br from-brand-blue to-brand-cyan"
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <Lozenge appearance="subtle" variant="info" size="sm">
                <Sparkles className="w-3 h-3 mr-1 inline" />
                {planConfig.name}
              </Lozenge>
              <Lozenge appearance="subtle" variant={statusBadgeVariant} size="sm">
                {tenantStatus}
              </Lozenge>
              <span className="text-xs font-mono text-muted">{tenantName}</span>
            </div>

            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-default">
                {planConfig.name} Plan
              </h2>
              <p className="text-sm text-secondary mt-0.5">{planConfig.tagline}</p>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-secondary pt-1 tabular-nums">
              <span>
                <strong className="text-default">{includedCount}</strong> included features
              </span>
              <span>
                <strong className="text-default">{addonCount}</strong> add-ons available
              </span>
              <span>
                <strong className="text-default">{ciLimit.toLocaleString()}</strong> CI limit
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-4 shrink-0">
            <div className="lg:text-right">
              <div className="text-2xl sm:text-3xl font-bold text-default tabular-nums">
                {monthlyPrice}
                <span className="text-xs font-normal text-muted"> / month</span>
              </div>
              <p className="text-[11px] text-muted mt-0.5">Upgrade anytime to unlock Enterprise</p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={onOpenContactSales}>
                Contact sales
              </Button>
              {canManagePlan ? (
                <Button
                  variant="primary"
                  size="sm"
                  rightIcon={<ArrowUpRight className="w-3.5 h-3.5" />}
                  onClick={onOpenUpgrade}
                >
                  Upgrade to Enterprise
                </Button>
              ) : (
                <AskAdminButton />
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Small Scale
  return (
    <div className="rounded-card border border-border bg-surface shadow-card p-6 sm:p-7 border-l-4 border-l-primary">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2.5 max-w-2xl">
          <div className="flex items-center gap-2 flex-wrap">
            <Lozenge appearance="subtle" variant="neutral" size="sm">
              {planConfig.name}
            </Lozenge>
            <Lozenge appearance="subtle" variant={statusBadgeVariant} size="sm">
              {tenantStatus}
            </Lozenge>
            <span className="text-xs font-mono text-muted">{tenantName}</span>
          </div>

          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-default">
              {planConfig.name} Plan
            </h2>
            <p className="text-sm text-secondary mt-0.5">{planConfig.tagline}</p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-secondary pt-1 tabular-nums">
            <span>
              <strong className="text-default">{includedCount}</strong> included features
            </span>
            <span>
              <strong className="text-default">{addonCount}</strong> add-ons available
            </span>
            <span>
              <strong className="text-default">{ciLimit.toLocaleString()}</strong> CI limit
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-4 shrink-0">
          <div className="lg:text-right">
            <div className="text-2xl sm:text-3xl font-bold text-default tabular-nums">
              {monthlyPrice}
              <span className="text-xs font-normal text-muted"> / month</span>
            </div>
            <p className="text-[11px] text-muted mt-0.5">Starter tier for core CMDB</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onOpenContactSales}>
              Contact sales
            </Button>
            {canManagePlan ? (
              <Button
                variant="primary"
                size="sm"
                rightIcon={<ArrowUpRight className="w-3.5 h-3.5" />}
                onClick={onOpenUpgrade}
              >
                Upgrade to Mid-level
              </Button>
            ) : (
              <AskAdminButton />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
