"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Lozenge } from "@/components/ui/Lozenge";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import type { PlatformPlanConfig } from "@/lib/platform/plans-store";
import type { Tenant, TenantPlan } from "@/lib/platform/types";

interface PlanLimitsDrawerProps {
  plan: PlatformPlanConfig | null;
  tenants: Tenant[];
  onClose: () => void;
  onSavePlan: (
    planId: TenantPlan,
    patch: { priceMonthlyUsd: number; ciLimit: number; userLimit: number; tagline: string }
  ) => void;
}

export function PlanLimitsDrawer({
  plan,
  tenants,
  onClose,
  onSavePlan,
}: PlanLimitsDrawerProps) {
  const { formatDisplayMoney } = useDisplayCurrency();
  const [priceUsd, setPriceUsd] = useState("");
  const [ciLimit, setCiLimit] = useState("");
  const [userLimit, setUserLimit] = useState("");
  const [tagline, setTagline] = useState("");

  useEffect(() => {
    if (plan) {
      setPriceUsd(String(plan.priceMonthlyUsd));
      setCiLimit(String(plan.ciLimit));
      setUserLimit(String(plan.userLimit));
      setTagline(plan.tagline);
    }
  }, [plan]);

  if (!plan) return null;

  const planTenants = tenants.filter((t) => t.plan === plan.id);
  const parsedPrice = Number(priceUsd) || 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSavePlan(plan.id, {
      priceMonthlyUsd: Math.max(0, Number(priceUsd) || plan.priceMonthlyUsd),
      ciLimit: Math.max(100, Number(ciLimit) || plan.ciLimit),
      userLimit: Math.max(1, Number(userLimit) || plan.userLimit),
      tagline: tagline.trim() || plan.tagline,
    });
    onClose();
  };

  return (
    <Drawer
      isOpen={Boolean(plan)}
      onClose={onClose}
      title={`${plan.name} Configuration`}
      description={`Pricing, limits, role presets, and ${planTenants.length} assigned tenants`}
      size="lg"
    >
      <div className="space-y-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Input
                label="Monthly Price (USD)"
                type="number"
                min={0}
                value={priceUsd}
                onChange={(e) => setPriceUsd(e.target.value)}
              />
              <p className="text-[11px] font-mono text-muted tabular-nums">
                Display: {formatDisplayMoney(parsedPrice).formatted}/mo
              </p>
            </div>
            <Input
              label="CI Limit"
              type="number"
              min={100}
              value={ciLimit}
              onChange={(e) => setCiLimit(e.target.value)}
            />
            <Input
              label="User Limit"
              type="number"
              min={1}
              value={userLimit}
              onChange={(e) => setUserLimit(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-secondary uppercase tracking-wider">
              Tagline
            </label>
            <textarea
              rows={2}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="w-full rounded-input bg-surface border border-border-strong p-3 text-sm text-default focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
            />
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              leftIcon={<Check className="w-3.5 h-3.5" />}
            >
              Save Plan Settings
            </Button>
          </div>
        </form>

        <div className="pt-4 border-t border-border space-y-3 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="p-2.5 rounded-button-sm bg-sunken/50 border border-border">
              <p className="text-muted">Max Connectors</p>
              <p className="font-mono font-semibold text-default mt-0.5">
                {plan.maxConnectors >= 999 ? "Unlimited" : plan.maxConnectors}
              </p>
            </div>
            <div className="p-2.5 rounded-button-sm bg-sunken/50 border border-border">
              <p className="text-muted">Audit Retention</p>
              <p className="font-mono font-semibold text-default mt-0.5">
                {plan.auditRetentionDays.toLocaleString()} days
              </p>
            </div>
            <div className="p-2.5 rounded-button-sm bg-sunken/50 border border-border">
              <p className="text-muted">Topology / SoD</p>
              <p className="font-mono font-semibold text-default mt-0.5">
                {plan.topologyHops} hop{plan.topologyHops > 1 ? "s" : ""} · {plan.sodMode}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold uppercase tracking-wider text-muted text-[11px]">
              Included Role Presets ({plan.roles.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {plan.roles.map((r) => (
                <Lozenge key={r} appearance="subtle" variant="neutral" size="sm">
                  {r}
                </Lozenge>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-border space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
            Tenants on {plan.name} ({planTenants.length})
          </h3>
          {planTenants.length === 0 ? (
            <p className="text-xs text-muted py-4 text-center border border-dashed border-border rounded-button-sm">
              No tenants are currently subscribed to this tier.
            </p>
          ) : (
            <div className="divide-y divide-border/60 border border-border rounded-card bg-surface">
              {planTenants.map((t) => (
                <Link
                  key={t.id}
                  href={`/platform/tenants/${t.id}`}
                  onClick={onClose}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-sunken/50 transition-colors text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-default truncate">{t.name}</p>
                    <p className="font-mono text-[11px] text-muted truncate">
                      {t.subdomain}.zenops.io · {t.ciUsed.toLocaleString()} /{" "}
                      {t.ciLimit.toLocaleString()} CIs
                    </p>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-muted shrink-0" />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </Drawer>
  );
}
