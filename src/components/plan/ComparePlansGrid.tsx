"use client";

import React, { useState } from "react";
import { ArrowUpRight, Check, Crown, Mail, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { ANNUAL_DISCOUNT_LABEL, ANNUAL_DISCOUNT_MULTIPLIER } from "@/lib/plan/constants";
import type { UpgradeCheckoutOrder } from "@/lib/plan/checkout-helpers";
import { getFeatureStateForPlan, type PlanCatalogSnapshot } from "@/lib/plan/plan-selectors";
import { PLAN_ORDER } from "@/lib/platform/plans";
import type { TenantPlan } from "@/lib/platform/types";
import { cn } from "@/lib/utils";
import { usePermissionStrict } from "@/lib/rbac/usePermissionStrict";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { AskAdminButton } from "./AskAdminButton";

interface ComparePlansGridProps {
  snapshot: PlanCatalogSnapshot;
  currentPlan: TenantPlan;
  onStartUpgrade: (order: UpgradeCheckoutOrder) => void;
  onContactSales: (note?: string) => void;
}

export function ComparePlansGrid({
  snapshot,
  currentPlan,
  onStartUpgrade,
  onContactSales,
}: ComparePlansGridProps) {
  const { formatDisplayMoney } = useDisplayCurrency();
  const { allowed: canManagePlan } = usePermissionStrict(PERMISSIONS.PLAN_MANAGE);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");

  const currentIdx = PLAN_ORDER.indexOf(currentPlan);

  return (
    <div className="space-y-5">
      {/* Monthly / Annual Billing Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-button border border-border bg-sunken p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setBillingCycle("monthly")}
            className={cn(
              "px-3 py-1.5 rounded-button-sm transition-colors",
              billingCycle === "monthly"
                ? "bg-surface text-default shadow-2xs"
                : "text-muted hover:text-default"
            )}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle("annual")}
            className={cn(
              "px-3 py-1.5 rounded-button-sm transition-colors inline-flex items-center gap-1.5",
              billingCycle === "annual"
                ? "bg-surface text-default shadow-2xs"
                : "text-muted hover:text-default"
            )}
          >
            Annual
            <span className="px-1.5 py-0.5 rounded-full bg-success/15 text-success text-[10px] font-bold">
              -15%
            </span>
          </button>
        </div>
        {billingCycle === "annual" && (
          <span className="text-xs font-medium text-success">{ANNUAL_DISCOUNT_LABEL}</span>
        )}
      </div>

      {/* 3-Column Plan Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {PLAN_ORDER.map((planId) => {
          const plan = snapshot.plans[planId];
          const planIdx = PLAN_ORDER.indexOf(planId);
          const isCurrent = planId === currentPlan;
          const isHigher = planIdx > currentIdx;
          const isLower = planIdx < currentIdx;
          const isPopular = Boolean(plan.popular) || planId === "mid";

          const effectiveMonthlyUsd =
            billingCycle === "annual"
              ? Math.round(plan.priceMonthlyUsd * ANNUAL_DISCOUNT_MULTIPLIER)
              : plan.priceMonthlyUsd;

          const includedFeatures = snapshot.features.filter(
            (f) => getFeatureStateForPlan(snapshot, f, planId) === "on"
          );

          return (
            <div
              key={planId}
              className={cn(
                "relative rounded-card flex flex-col justify-between p-5 transition-shadow",
                isPopular
                  ? "bg-surface border-2 border-primary shadow-raised"
                  : "bg-surface border border-border shadow-card",
                isCurrent && "ring-2 ring-primary/25"
              )}
            >
              {/* Top Ribbon */}
              {isPopular && (
                <div className="absolute -top-3 left-5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary text-white text-[10px] font-bold uppercase tracking-wider shadow-sm">
                  <Sparkles className="w-3 h-3" />
                  Most popular
                </div>
              )}

              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2 pt-1">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-default">{plan.name}</h3>
                      {planId === "enterprise" && (
                        <Crown className="w-4 h-4 text-primary shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-secondary mt-0.5">{plan.tagline}</p>
                  </div>
                  {isCurrent && (
                    <Lozenge appearance="subtle" variant="info" size="sm">
                      Your current plan
                    </Lozenge>
                  )}
                </div>

                <div className="pt-1 border-b border-border/70 pb-4">
                  <div className="flex items-baseline gap-1.5 tabular-nums">
                    <span className="text-3xl font-bold text-default">
                      {formatDisplayMoney(effectiveMonthlyUsd, "USD").formatted}
                    </span>
                    <span className="text-xs text-muted">/ month</span>
                  </div>
                  {billingCycle === "annual" ? (
                    <p className="text-[11px] text-success mt-1 tabular-nums">
                      {formatDisplayMoney(effectiveMonthlyUsd * 12, "USD").formatted} / year ({ANNUAL_DISCOUNT_LABEL})
                    </p>
                  ) : (
                    <p className="text-[11px] text-muted mt-1 tabular-nums">
                      Up to {plan.ciLimit.toLocaleString()}
                      {planId === "enterprise" ? "+" : ""} CIs · {plan.userLimit.toLocaleString()} users
                    </p>
                  )}
                </div>

                {/* Feature Checklist */}
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                    Included ({includedFeatures.length})
                  </p>
                  <ul className="space-y-1.5 text-xs text-secondary max-h-60 overflow-y-auto pr-1">
                    {includedFeatures.map((feat) => (
                      <li key={feat.id} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />
                        <span className="text-default">{feat.name}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* CTA Footer */}
              <div className="pt-5 mt-5 border-t border-border/70 space-y-2">
                {isCurrent ? (
                  <Button type="button" variant="outline" className="w-full" disabled>
                    Current plan
                  </Button>
                ) : isHigher ? (
                  canManagePlan ? (
                    <Button
                      type="button"
                      variant="primary"
                      className="w-full"
                      rightIcon={<ArrowUpRight className="w-4 h-4" />}
                      onClick={() => {
                        const currentPlanCfg = snapshot.plans[currentPlan];
                        const currentIncludedIds = new Set(
                          snapshot.features
                            .filter((f) => getFeatureStateForPlan(snapshot, f, currentPlan) === "on")
                            .map((f) => f.id)
                        );
                        const unlockedFeatures = includedFeatures
                          .filter((f) => !currentIncludedIds.has(f.id))
                          .map((f) => f.name);
                        onStartUpgrade({
                          kind: "upgrade",
                          fromPlan: currentPlan,
                          fromPlanName: currentPlanCfg.name,
                          toPlan: planId,
                          toPlanName: plan.name,
                          newPlanPriceUsd: plan.priceMonthlyUsd,
                          creditUsd: currentPlanCfg.priceMonthlyUsd,
                          billingCycle,
                          unlockedFeatures,
                        });
                      }}
                    >
                      Upgrade to {plan.name}
                    </Button>
                  ) : (
                    <AskAdminButton className="w-full" />
                  )
                ) : isLower ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() =>
                      onContactSales(`Requesting plan change from ${snapshot.plans[currentPlan].name} to ${plan.name}.`)
                    }
                  >
                    Contact sales to change plan
                  </Button>
                ) : null}

                {planId === "enterprise" && (
                  <Button
                    type="button"
                    variant={isCurrent ? "primary" : "outline"}
                    className="w-full"
                    leftIcon={<Mail className="w-3.5 h-3.5" />}
                    onClick={() =>
                      onContactSales("Interested in Enterprise capabilities and custom SLA.")
                    }
                  >
                    Contact sales
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
