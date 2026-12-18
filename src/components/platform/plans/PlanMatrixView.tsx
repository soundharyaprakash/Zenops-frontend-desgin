"use client";

import React from "react";
import { Check, Minus, Sparkles } from "lucide-react";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { ADDON_PRICE_USD_PER_MONTH, FEATURE_CATEGORIES, type CatalogFeature } from "@/lib/platform/catalog";
import { PLAN_ORDER } from "@/lib/platform/plans";
import type { PlatformPlanConfig } from "@/lib/platform/plans-store";
import type { Tenant, TenantPlan } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

interface PlanMatrixViewProps {
  plans: Record<TenantPlan, PlatformPlanConfig>;
  features: CatalogFeature[];
  planFeatures: Record<TenantPlan, string[]>;
  tenants: Tenant[];
  onToggleFeature: (feature: CatalogFeature, planId: TenantPlan, nextIncluded: boolean) => void;
  onSelectFeature: (feature: CatalogFeature) => void;
}

export function PlanMatrixView({
  plans,
  features,
  planFeatures,
  tenants,
  onToggleFeature,
  onSelectFeature,
}: PlanMatrixViewProps) {
  const { formatDisplayMoney } = useDisplayCurrency();
  const addonPriceLabel = formatDisplayMoney(ADDON_PRICE_USD_PER_MONTH).formatted;
  return (
    <div className="w-full overflow-x-auto rounded-card border border-border bg-surface shadow-card">
      <table className="w-full border-collapse text-left text-xs min-w-[680px]">
        <thead className="sticky top-0 z-20 bg-elevated border-b border-border">
          <tr>
            <th className="sticky left-0 z-30 bg-elevated px-4 py-3 font-semibold uppercase tracking-wider text-secondary min-w-[260px] border-r border-border/60">
              Feature / Capability
            </th>
            {PLAN_ORDER.map((planId) => {
              const plan = plans[planId];
              const count = tenants.filter((t) => t.plan === planId).length;
              return (
                <th
                  key={planId}
                  className="px-4 py-3 text-center font-semibold text-default min-w-[140px]"
                >
                  <div className="flex flex-col items-center gap-0.5">
                    <span>{plan.name}</span>
                    <span className="text-[10px] font-mono text-muted tabular-nums">
                      {count} tenants
                    </span>
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody className="divide-y divide-border/60">
          {FEATURE_CATEGORIES.map((category) => {
            const catFeatures = features.filter((f) => f.category === category);
            if (catFeatures.length === 0) return null;

            return (
              <React.Fragment key={category}>
                <tr className="bg-sunken/70">
                  <td
                    colSpan={4}
                    className="sticky left-0 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-muted"
                  >
                    {category} ({catFeatures.length})
                  </td>
                </tr>

                {catFeatures.map((feat) => (
                  <tr key={feat.id} className="hover:bg-sunken/40 transition-colors">
                    <td className="sticky left-0 z-10 bg-surface px-4 py-3 border-r border-border/60">
                      <button
                        type="button"
                        onClick={() => onSelectFeature(feat)}
                        className="text-left group focus:outline-none"
                      >
                        <p className="font-semibold text-default group-hover:text-primary transition-colors">
                          {feat.name}
                        </p>
                        <p className="text-[11px] text-muted line-clamp-1 mt-0.5">
                          {feat.description}
                        </p>
                      </button>
                    </td>

                    {PLAN_ORDER.map((planId) => {
                      const included = (planFeatures[planId] || []).includes(feat.id);
                      const isAddon = !included && feat.planEntitlements?.[planId] === "addon";
                      return (
                        <td key={planId} className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => onToggleFeature(feat, planId, !included)}
                            aria-label={`${included ? "Remove" : "Include"} ${feat.name} in ${plans[planId].name}`}
                            title={
                              included
                                ? "Included"
                                : isAddon
                                ? `Paid Add-on (${addonPriceLabel}/mo)`
                                : "Hidden / Locked"
                            }
                            className={cn(
                              "inline-flex items-center justify-center gap-1 rounded-button-sm border transition-all",
                              included
                                ? "w-8 h-8 bg-success-bg/70 border-success/40 text-success hover:bg-success-bg"
                                : isAddon
                                ? "px-2 h-8 bg-warning-bg/70 border-warning/40 text-warning text-[10px] font-mono font-semibold hover:bg-warning-bg"
                                : "w-8 h-8 bg-sunken/60 border-border text-muted hover:text-default hover:border-border-strong"
                            )}
                          >
                            {included ? (
                              <Check className="w-4 h-4" />
                            ) : isAddon ? (
                              <>
                                <Sparkles className="w-3 h-3" />
                                +{addonPriceLabel}
                              </>
                            ) : (
                              <Minus className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
