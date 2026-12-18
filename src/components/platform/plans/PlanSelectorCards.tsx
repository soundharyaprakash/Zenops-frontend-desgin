"use client";

import React from "react";
import { Building2, Check, Database, Layers, Radio, Users } from "lucide-react";
import { Lozenge } from "@/components/ui/Lozenge";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { PLAN_ORDER } from "@/lib/platform/plans";
import type { CatalogFeature } from "@/lib/platform/catalog";
import type { PlatformPlanConfig } from "@/lib/platform/plans-store";
import type { Tenant, TenantPlan } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

interface PlanSelectorCardsProps {
  selectedPlan: TenantPlan;
  onSelectPlan: (planId: TenantPlan) => void;
  plans: Record<TenantPlan, PlatformPlanConfig>;
  features: CatalogFeature[];
  tenants: Tenant[];
}

export function PlanSelectorCards({
  selectedPlan,
  onSelectPlan,
  plans,
  features,
  tenants,
}: PlanSelectorCardsProps) {
  const { formatDisplayMoney } = useDisplayCurrency();

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      const next = PLAN_ORDER[(idx + 1) % PLAN_ORDER.length];
      onSelectPlan(next);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      const prev = PLAN_ORDER[(idx - 1 + PLAN_ORDER.length) % PLAN_ORDER.length];
      onSelectPlan(prev);
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label="Select subscription plan"
      className="grid grid-cols-1 md:grid-cols-3 gap-4"
    >
      {PLAN_ORDER.map((planId, idx) => {
        const plan = plans[planId];
        const isSelected = selectedPlan === planId;
        const tenantCount = tenants.filter((t) => t.plan === planId).length;

        const onCount = features.filter((f) => f.planEntitlements[planId] === "on").length;
        const addonCount = features.filter((f) => f.planEntitlements[planId] === "addon").length;
        const offCount = features.filter((f) => f.planEntitlements[planId] === "off").length;

        return (
          <button
            key={planId}
            type="button"
            role="radio"
            aria-checked={isSelected}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => onSelectPlan(planId)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              "text-left p-5 rounded-card border bg-surface shadow-card transition-all flex flex-col justify-between gap-4 focus:outline-none",
              isSelected
                ? "border-primary ring-2 ring-primary/30 bg-selected/35 opacity-100"
                : "border-border opacity-70 hover:opacity-95 hover:border-primary/40"
            )}
          >
            {/* Top Row: Name + Badge + Checkmark */}
            <div className="space-y-2.5 w-full">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-default">{plan.name}</h2>
                    <Lozenge
                      appearance="subtle"
                      variant={
                        planId === "enterprise"
                          ? "discovery"
                          : planId === "mid"
                          ? "info"
                          : "neutral"
                      }
                      size="sm"
                    >
                      {planId}
                    </Lozenge>
                    {plan.popular && (
                      <Lozenge appearance="subtle" variant="success" size="sm">
                        Popular
                      </Lozenge>
                    )}
                  </div>
                  <p className="text-xs text-secondary leading-relaxed">{plan.tagline}</p>
                </div>

                <span
                  className={cn(
                    "w-6 h-6 rounded-full border flex items-center justify-center shrink-0 transition-colors",
                    isSelected
                      ? "bg-primary border-primary text-white"
                      : "bg-sunken border-border-strong text-transparent"
                  )}
                  aria-hidden="true"
                >
                  <Check className="w-3.5 h-3.5" />
                </span>
              </div>

              {/* Price */}
              <div className="flex items-baseline justify-between gap-2 pt-1">
                <div>
                  <span className="text-2xl font-bold text-default tabular-nums">
                    {formatDisplayMoney(plan.priceMonthlyUsd).formatted}
                  </span>
                  <span className="text-xs text-muted"> / mo</span>
                </div>
                <span className="text-[11px] font-mono text-muted tabular-nums">
                  {formatDisplayMoney(plan.priceAnnualUsd).formatted}/yr
                </span>
              </div>
            </div>

            {/* Limits Strip */}
            <div className="w-full pt-3 border-t border-border/60 space-y-2.5 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div className="flex items-center gap-1 text-secondary">
                  <Database className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="font-mono font-semibold text-default tabular-nums">
                    {plan.ciLimit.toLocaleString()}
                    {planId === "enterprise" ? "+" : ""}
                  </span>
                </div>
                <div className="flex items-center gap-1 text-secondary">
                  <Users className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="font-mono font-semibold text-default tabular-nums">
                    {plan.userLimit.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center gap-1 text-secondary">
                  <Radio className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="font-mono font-semibold text-default tabular-nums">
                    {plan.maxConnectors >= 999 ? "999" : plan.maxConnectors}
                  </span>
                </div>
              </div>

              {/* Feature Counts + Tenant Count */}
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-muted">
                  <Layers className="w-3.5 h-3.5 text-info" />
                  <span className="text-success font-semibold">{onCount} on</span>
                  <span>·</span>
                  <span className="text-warning font-semibold">{addonCount} addon</span>
                  <span>·</span>
                  <span>{offCount} off</span>
                </span>

                <span className="inline-flex items-center gap-1 font-mono font-semibold text-default tabular-nums">
                  <Building2 className="w-3.5 h-3.5 text-muted" />
                  {tenantCount}
                </span>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
