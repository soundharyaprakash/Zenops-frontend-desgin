"use client";

import React from "react";
import { Building2, Check, Database, Layers, Sliders, Users } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { PLAN_ORDER } from "@/lib/platform/plans";
import type { PlatformPlanConfig } from "@/lib/platform/plans-store";
import type { Tenant, TenantPlan } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

interface PlanTierCardsProps {
  plans: Record<TenantPlan, PlatformPlanConfig>;
  planFeatures: Record<TenantPlan, string[]>;
  tenants: Tenant[];
  onSelectPlan: (planId: TenantPlan) => void;
}

export function PlanTierCards({
  plans,
  planFeatures,
  tenants,
  onSelectPlan,
}: PlanTierCardsProps) {
  const { formatDisplayMoney } = useDisplayCurrency();

  return (
    <div className="space-y-4">
      {/* Three Plan Tier Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {PLAN_ORDER.map((planId) => {
          const plan = plans[planId];
          const tenantCount = tenants.filter((t) => t.plan === planId).length;
          const featureCount = (planFeatures[planId] || []).length;
          const formattedPrice = formatDisplayMoney(plan.priceMonthlyUsd).formatted;

          return (
            <Card
              key={planId}
              className={cn(
                "p-5 bg-surface border rounded-card shadow-card flex flex-col justify-between gap-4 transition-all",
                plan.popular
                  ? "border-primary/60 ring-1 ring-primary/20"
                  : "border-border hover:border-primary/40"
              )}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-default">{plan.name}</h2>
                    <p className="text-xs text-secondary mt-0.5 leading-relaxed">
                      {plan.tagline}
                    </p>
                  </div>
                  {plan.popular && (
                    <Lozenge appearance="subtle" variant="info" size="sm">
                      Most popular
                    </Lozenge>
                  )}
                </div>

                <div className="flex items-baseline justify-between gap-2 pt-1">
                  <div>
                    <span className="text-2xl font-bold text-default tabular-nums">
                      {formattedPrice}
                    </span>
                    <span className="text-xs text-muted"> / mo</span>
                  </div>
                  <span className="text-[11px] font-mono text-muted tabular-nums">
                    {formatDisplayMoney(plan.priceAnnualUsd).formatted}/yr
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/60 text-xs">
                  <div className="flex items-center gap-1.5 text-secondary">
                    <Database className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="font-mono font-semibold text-default tabular-nums">
                      {plan.ciLimit.toLocaleString()}
                      {planId === "enterprise" ? "+" : ""}
                    </span>
                    <span className="text-muted">CIs</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-secondary">
                    <Users className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="font-mono font-semibold text-default tabular-nums">
                      {plan.userLimit.toLocaleString()}
                    </span>
                    <span className="text-muted">users</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-secondary">
                    <Building2 className="w-3.5 h-3.5 text-success shrink-0" />
                    <span className="font-mono font-semibold text-default tabular-nums">
                      {tenantCount}
                    </span>
                    <span className="text-muted">tenants</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-secondary">
                    <Layers className="w-3.5 h-3.5 text-info shrink-0" />
                    <span className="font-mono font-semibold text-default tabular-nums">
                      {featureCount}
                    </span>
                    <span className="text-muted">features · {plan.roles.length} roles</span>
                  </div>
                </div>
              </div>

              <Button
                type="button"
                variant={plan.popular ? "primary" : "outline"}
                size="sm"
                className="w-full"
                leftIcon={<Sliders className="w-3.5 h-3.5" />}
                onClick={() => onSelectPlan(planId)}
              >
                Edit plan &amp; limits
              </Button>
            </Card>
          );
        })}
      </div>

      {/* Pricing & Limits Reference Table */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Pricing &amp; Limits Reference
        </h3>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="px-4 py-2.5">Tier</TableHead>
              <TableHead className="px-4 py-2.5">Monthly / Annual</TableHead>
              <TableHead className="px-4 py-2.5">CI Limit</TableHead>
              <TableHead className="px-4 py-2.5">Users</TableHead>
              <TableHead className="px-4 py-2.5">Connectors</TableHead>
              <TableHead className="px-4 py-2.5">Retention</TableHead>
              <TableHead className="px-4 py-2.5">Hops / SoD</TableHead>
              <TableHead className="px-4 py-2.5 text-right">Roles / Tenants</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {PLAN_ORDER.map((planId) => {
              const plan = plans[planId];
              const tenantCount = tenants.filter((t) => t.plan === planId).length;
              return (
                <TableRow
                  key={planId}
                  onClick={() => onSelectPlan(planId)}
                  className="cursor-pointer hover:bg-sunken/50 transition-colors"
                >
                  <TableCell className="px-4 py-2.5 font-semibold text-default whitespace-nowrap">
                    <span className="inline-flex items-center gap-2">
                      {plan.name}
                      {plan.popular && <Check className="w-3.5 h-3.5 text-primary" />}
                    </span>
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-default tabular-nums whitespace-nowrap">
                    {formatDisplayMoney(plan.priceMonthlyUsd).formatted}/mo
                    <span className="block text-[10px] text-muted">
                      {formatDisplayMoney(plan.priceAnnualUsd).formatted}/yr
                    </span>
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-secondary tabular-nums whitespace-nowrap">
                    {plan.ciLimit.toLocaleString()}
                    {planId === "enterprise" ? "+" : ""}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-secondary tabular-nums">
                    {plan.userLimit.toLocaleString()}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-secondary tabular-nums">
                    {plan.maxConnectors >= 999 ? "Unlimited" : plan.maxConnectors}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-secondary tabular-nums">
                    {plan.auditRetentionDays.toLocaleString()}d
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-secondary tabular-nums whitespace-nowrap">
                    {plan.topologyHops} hop{plan.topologyHops > 1 ? "s" : ""} · {plan.sodMode}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 text-right font-mono font-semibold text-default tabular-nums whitespace-nowrap">
                    {plan.roles.length} roles · {tenantCount} orgs
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
