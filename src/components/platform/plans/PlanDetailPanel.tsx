"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Grid3X3, Kanban, Search, Sliders } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Tabs } from "@/components/ui/Tabs";
import { Lozenge } from "@/components/ui/Lozenge";
import {
  FEATURE_CATEGORIES,
  type CatalogFeature,
  type FeatureCategory,
  type FeatureEntitlementState,
} from "@/lib/platform/catalog";
import { MOCK_CATALOG_FEATURES } from "@/data/mock/platform-mock-data";
import type { PlatformPlanConfig } from "@/lib/platform/plans-store";
import type { Tenant, TenantPlan } from "@/lib/platform/types";
import { PlanBoardView } from "./PlanBoardView";
import { PlanMatrixView } from "./PlanMatrixView";
import { cn } from "@/lib/utils";

interface PlanDetailPanelProps {
  selectedPlan: TenantPlan;
  plans: Record<TenantPlan, PlatformPlanConfig>;
  features: CatalogFeature[];
  planFeatures: Record<TenantPlan, string[]>;
  tenants: Tenant[];
  onRequestMove: (feature: CatalogFeature, targetBucket: FeatureEntitlementState) => void;
  onToggleMatrixCell: (
    feature: CatalogFeature,
    planId: TenantPlan,
    nextIncluded: boolean
  ) => void;
  onSelectFeature: (feature: CatalogFeature) => void;
  onOpenEditLimits: () => void;
}

export function PlanDetailPanel({
  selectedPlan,
  plans,
  features,
  planFeatures,
  tenants,
  onRequestMove,
  onToggleMatrixCell,
  onSelectFeature,
  onOpenEditLimits,
}: PlanDetailPanelProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [viewTab, setViewTab] = useState("board");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | FeatureCategory>("all");
  const [modifiedOnly, setModifiedOnly] = useState(false);

  const planConfig = plans[selectedPlan];

  // Focus search on `/` key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredFeatures = useMemo(() => {
    const q = search.trim().toLowerCase();
    return features.filter((feat) => {
      if (categoryFilter !== "all" && feat.category !== categoryFilter) return false;
      if (modifiedOnly) {
        const factory = MOCK_CATALOG_FEATURES.find((m) => m.id === feat.id);
        const defaultState = factory?.planEntitlements[selectedPlan] ?? "off";
        const currentState = feat.planEntitlements[selectedPlan] ?? "off";
        if (defaultState === currentState) return false;
      }
      if (q) {
        const hay = `${feat.name} ${feat.description} ${feat.category} ${feat.key}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [features, categoryFilter, modifiedOnly, search, selectedPlan]);

  return (
    <Card className="p-5 bg-surface border border-border rounded-card shadow-card space-y-5">
      {/* Selected Plan Header + Limits Summary */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-border">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-default">
              {planConfig.name} Entitlements
            </h2>
            <Lozenge appearance="subtle" variant="info" size="sm">
              {planConfig.ciLimit.toLocaleString()}
              {selectedPlan === "enterprise" ? "+" : ""} CIs
            </Lozenge>
            <Lozenge appearance="subtle" variant="neutral" size="sm">
              SoD: {planConfig.sodMode}
            </Lozenge>
            <Lozenge appearance="subtle" variant="neutral" size="sm">
              {planConfig.roles.length} roles
            </Lozenge>
          </div>
          <p className="text-xs text-secondary">{planConfig.tagline}</p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            leftIcon={<Sliders className="w-3.5 h-3.5" />}
            onClick={onOpenEditLimits}
          >
            Edit plan limits
          </Button>
          <Tabs
            activeTab={viewTab}
            onChange={setViewTab}
            variant="pills"
            tabs={[
              { id: "board", label: "Board", icon: <Kanban className="w-3.5 h-3.5" /> },
              { id: "matrix", label: "Matrix", icon: <Grid3X3 className="w-3.5 h-3.5" /> },
            ]}
          />
        </div>
      </div>

      {/* Toolbar: Search `/`, Category Pills, Modified Only */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="w-full sm:w-72">
            <Input
              ref={searchRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search features (press / to focus)..."
              leftIcon={<Search className="w-4 h-4" />}
              aria-label="Search features"
            />
          </div>

          <div
            className="inline-flex items-center p-1 rounded-button-sm bg-sunken border border-border overflow-x-auto"
            role="group"
            aria-label="Filter by category"
          >
            {(["all", ...FEATURE_CATEGORIES] as const).map((cat) => {
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={cn(
                    "px-2.5 py-1 rounded-[7px] text-xs font-medium transition-colors whitespace-nowrap",
                    active
                      ? "bg-surface text-default shadow-subtle font-semibold"
                      : "text-secondary hover:text-default"
                  )}
                >
                  {cat === "all" ? "All" : cat}
                </button>
              );
            })}
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-secondary cursor-pointer select-none shrink-0">
          <input
            type="checkbox"
            checked={modifiedOnly}
            onChange={(e) => setModifiedOnly(e.target.checked)}
            className="h-4 w-4 rounded border-border-strong text-primary focus:ring-primary/30"
          />
          Modified only
        </label>
      </div>

      {/* Board or Matrix View */}
      {viewTab === "board" ? (
        <PlanBoardView
          selectedPlan={selectedPlan}
          planName={planConfig.name}
          features={filteredFeatures}
          onRequestMove={onRequestMove}
          onSelectFeature={onSelectFeature}
        />
      ) : (
        <PlanMatrixView
          plans={plans}
          features={filteredFeatures}
          planFeatures={planFeatures}
          tenants={tenants}
          onToggleFeature={onToggleMatrixCell}
          onSelectFeature={onSelectFeature}
        />
      )}
    </Card>
  );
}
