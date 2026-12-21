"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ChevronDown,
  Layers,
  Lock,
  Plus,
  Radio,
  Search,
  Shield,
  ShieldCheck,
  Sliders,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Lozenge } from "@/components/ui/Lozenge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import {
  FEATURE_CATEGORIES,
  type FeatureCategory,
} from "@/lib/platform/catalog";
import type { ResolvedEntitlements } from "@/lib/platform/entitlements";
import type { TenantPlan } from "@/lib/platform/types";
import {
  buildTenantFeatureBreakdown,
  type CategorizedFeatureItem,
  type PlanCatalogSnapshot,
} from "@/lib/plan/plan-selectors";
import { cn } from "@/lib/utils";
import { usePermissionStrict } from "@/lib/rbac/usePermissionStrict";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { AskAdminButton } from "./AskAdminButton";
import styles from "./includedFeatures.module.css";

interface IncludedFeaturesPanelProps {
  tenantName: string;
  planId: TenantPlan;
  planName: string;
  snapshot: PlanCatalogSnapshot;
  entitlements: ResolvedEntitlements;
  onAddAddon: (item: CategorizedFeatureItem) => void;
  onOpenUpgrade: () => void;
}

type StateViewMode = "included" | "addons" | "locked";

// Verified existing customer routes only (skip when no dedicated route exists)
const FEATURE_ROUTES: Record<string, string> = {
  "getting.started": "/getting-started",
  "cmdb.dashboard": "/dashboard",
  "cmdb.cis": "/cis",
  "cmdb.services": "/services",
  "cmdb.relationships": "/relationships",
  "topology.graph": "/relationships",
  "discovery.connectors": "/discovery-sources",
  "ire.staging": "/staging",
  "ire.console": "/ire-console",
  "reconciliation.rules": "/reconciliation-rules",
  "data.quality": "/data-quality",
  attestation: "/attestation-campaigns",
  "audit.history": "/audit-history",
  "class.designer": "/settings/classes",
  "trust.weights": "/settings/trust-score",
  "security.rbac": "/settings/security/roles",
  "security.sod": "/settings/security/policy-rules",
  "security.jit": "/settings/security/temporary-access",
  "security.breakglass": "/settings/security/break-glass",
  "sso.scim": "/settings/security/group-mapping",
  "org.custom_roles": "/settings/roles",
};

const CATEGORY_META: Record<
  FeatureCategory,
  {
    icon: React.ComponentType<{ className?: string }>;
    tileGradient: string;
    barClass: string;
    hoverRing: string;
  }
> = {
  "Core CMDB": {
    icon: Layers,
    tileGradient: "from-brand-blue/20 to-brand-blue/5 text-brand-blue border-brand-blue/25",
    barClass: "bg-brand-blue",
    hoverRing: "hover:border-brand-blue/45",
  },
  "Discovery & IRE": {
    icon: Radio,
    tileGradient: "from-brand-cyan/20 to-brand-cyan/5 text-brand-cyan border-brand-cyan/25",
    barClass: "bg-brand-cyan",
    hoverRing: "hover:border-brand-cyan/45",
  },
  Governance: {
    icon: ShieldCheck,
    tileGradient: "from-brand-mint/20 to-brand-mint/5 text-success border-brand-mint/30",
    barClass: "bg-success",
    hoverRing: "hover:border-success/45",
  },
  Platform: {
    icon: Sliders,
    tileGradient: "from-info/20 to-info/5 text-info border-info/25",
    barClass: "bg-info",
    hoverRing: "hover:border-info/45",
  },
  Security: {
    icon: Shield,
    tileGradient: "from-warning/20 to-warning/5 text-warning border-warning/25",
    barClass: "bg-warning",
    hoverRing: "hover:border-warning/45",
  },
};

export function IncludedFeaturesPanel({
  tenantName,
  planId,
  planName,
  snapshot,
  entitlements,
  onAddAddon,
  onOpenUpgrade,
}: IncludedFeaturesPanelProps) {
  const { formatDisplayMoney } = useDisplayCurrency();
  const ringGradId = useId().replace(/:/g, "");
  const sectionRef = useRef<HTMLDivElement>(null);

  const [inView, setInView] = useState(false);
  const [displayCount, setDisplayCount] = useState(0);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<"All" | FeatureCategory>("All");
  const [viewMode, setViewMode] = useState<StateViewMode>("included");
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  const breakdown = useMemo(
    () => buildTenantFeatureBreakdown(snapshot, planId, entitlements),
    [snapshot, planId, entitlements]
  );
  const { allowed: canManagePlan } = usePermissionStrict(PERMISSIONS.PLAN_MANAGE);

  const totalCount = snapshot.features.length;
  const includedCount = breakdown.included.length;

  // IntersectionObserver (play once) + count-up animation (hydration-safe: starts at 0)
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inView) return;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion || includedCount === 0) {
      setDisplayCount(includedCount);
      return;
    }

    let rafId = 0;
    const durationMs = 620;
    const startTime = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayCount(Math.round(eased * includedCount));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [inView, includedCount]);

  // Active list for the selected state tab
  const activeItems = useMemo(() => {
    if (viewMode === "addons") return breakdown.addons;
    if (viewMode === "locked") return breakdown.locked;
    return breakdown.included;
  }, [viewMode, breakdown]);

  // Filter by category & search
  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return FEATURE_CATEGORIES.filter(
      (cat) => selectedCategory === "All" || selectedCategory === cat
    )
      .map((category) => {
        const totalInCategory = snapshot.features.filter(
          (f) => f.category === category
        ).length;
        const itemsInState = activeItems.filter(
          (i) => i.feature.category === category
        );
        const visibleItems = q
          ? itemsInState.filter(
              (i) =>
                i.feature.name.toLowerCase().includes(q) ||
                i.feature.description.toLowerCase().includes(q)
            )
          : itemsInState;
        return {
          category,
          totalInCategory,
          items: visibleItems,
        };
      })
      .filter((g) => g.items.length > 0);
  }, [activeItems, selectedCategory, search, snapshot.features]);

  const totalFilteredCount = useMemo(
    () => filteredGroups.reduce((sum, g) => sum + g.items.length, 0),
    [filteredGroups]
  );

  const allCollapsed =
    filteredGroups.length > 0 &&
    filteredGroups.every((g) => Boolean(collapsedCategories[g.category]));

  const toggleAll = () => {
    if (allCollapsed) {
      setCollapsedCategories({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of filteredGroups) next[g.category] = true;
      setCollapsedCategories(next);
    }
  };

  const toggleCategory = (cat: FeatureCategory) => {
    setCollapsedCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  // Ring geometry
  const ringRadius = 22;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringPct = totalCount > 0 ? (inView ? includedCount / totalCount : 0) : 0;
  const ringDashOffset = ringCircumference * (1 - ringPct);

  const planCardClass =
    planId === "enterprise"
      ? styles.enterpriseCard
      : planId === "mid"
        ? styles.midCard
        : styles.smallCard;

  return (
    <div ref={sectionRef}>
      <Card
        className="p-5 sm:p-6 bg-surface border border-border rounded-card shadow-card space-y-5"
      >
      {/* Header + Animated Progress Ring */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-default tracking-tight">
            What&apos;s included
          </h3>
          <p className="text-xs text-secondary mt-0.5">
            Active capabilities for{" "}
            <span className="font-semibold text-default">{tenantName}</span> on{" "}
            <span className="font-semibold text-default">{planName}</span>.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <div
            className={cn(
              "relative w-14 h-14 flex items-center justify-center shrink-0",
              planId === "enterprise" && styles.auroraRing
            )}
          >
            <svg viewBox="0 0 56 56" className="w-14 h-14 -rotate-90" aria-hidden="true">
              <defs>
                <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="var(--brand-blue)" />
                  <stop offset="50%" stopColor="var(--brand-cyan)" />
                  <stop offset="100%" stopColor="var(--brand-mint)" />
                </linearGradient>
              </defs>
              <circle
                cx="28"
                cy="28"
                r={ringRadius}
                fill="none"
                stroke="var(--border)"
                strokeWidth="4.5"
              />
              <circle
                cx="28"
                cy="28"
                r={ringRadius}
                fill="none"
                stroke={planId === "small" ? "var(--brand-blue)" : `url(#${ringGradId})`}
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
                className={styles.ringStroke}
              />
            </svg>
            <span className="absolute text-[11px] font-bold font-mono text-default tabular-nums">
              {displayCount}/{totalCount}
            </span>
          </div>
          <div className="text-xs">
            <p className="font-bold text-default tabular-nums">
              {displayCount} / {totalCount}
            </p>
            <p className="text-[11px] text-muted">capabilities active</p>
          </div>
        </div>
      </div>

      {/* Toolbar: Search + Category Chips + State Segmented Control + Collapse Toggle */}
      <div className="space-y-3 pt-1 border-t border-border/70">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2">
          <div className="w-full lg:w-72">
            <Input
              placeholder="Filter capabilities..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="w-3.5 h-3.5" />}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Segmented Control: Included | Add-ons | Locked */}
            <div
              role="group"
              aria-label="Capability state filter"
              className="inline-flex rounded-button border border-border bg-sunken p-0.5 text-xs font-semibold"
            >
              {(
                [
                  { id: "included" as const, label: "Included", count: breakdown.included.length },
                  { id: "addons" as const, label: "Add-ons", count: breakdown.addons.length },
                  { id: "locked" as const, label: "Locked", count: breakdown.locked.length },
                ]
              ).map((seg) => (
                <button
                  key={seg.id}
                  type="button"
                  data-state-seg={seg.id}
                  aria-pressed={viewMode === seg.id}
                  onClick={() => setViewMode(seg.id)}
                  className={cn(
                    "px-2.5 py-1 rounded-button-sm transition-colors inline-flex items-center gap-1.5",
                    viewMode === seg.id
                      ? "bg-surface text-default shadow-2xs"
                      : "text-muted hover:text-default"
                  )}
                >
                  <span>{seg.label}</span>
                  <span className="font-mono text-[10px] text-muted tabular-nums">
                    {seg.count}
                  </span>
                </button>
              ))}
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={toggleAll}
              disabled={filteredGroups.length === 0}
            >
              {allCollapsed ? "Expand all" : "Collapse all"}
            </Button>
          </div>
        </div>

        {/* Category Filter Chips + Live Count */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(["All", ...FEATURE_CATEGORIES] as const).map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  data-cat-chip={cat}
                  aria-pressed={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={cn(
                    "px-2.5 py-1 rounded-full text-xs font-medium border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                    active
                      ? "bg-selected border-primary text-primary font-semibold"
                      : "bg-surface border-border text-secondary hover:text-default"
                  )}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <span className="text-[11px] text-muted tabular-nums" aria-live="polite">
            Showing <strong className="text-default">{totalFilteredCount}</strong>{" "}
            {totalFilteredCount === 1 ? "capability" : "capabilities"}
          </span>
        </div>
      </div>

      {/* Empty State or Masonry Grid */}
      {filteredGroups.length === 0 ? (
        <EmptyState
          icon={<Search className="w-6 h-6" />}
          title="No matching capabilities"
          description={
            search.trim()
              ? `No capabilities matched "${search.trim()}" in this view.`
              : `No capabilities in the ${viewMode} state for ${planName}.`
          }
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch("");
                setSelectedCategory("All");
                setViewMode("included");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className={styles.masonry}>
          {filteredGroups.map((group, groupIdx) => {
            const meta = CATEGORY_META[group.category];
            const Icon = meta.icon;
            const isOpen = !collapsedCategories[group.category];
            const ratioPct =
              group.totalInCategory > 0
                ? Math.round((group.items.length / group.totalInCategory) * 100)
                : 0;

            return (
              <div
                key={group.category}
                data-included-card="true"
                style={inView ? { animationDelay: `${groupIdx * 70}ms` } : undefined}
                className={cn(
                  styles.masonryItem,
                  styles.categoryCard,
                  planCardClass,
                  meta.hoverRing,
                  "rounded-card border bg-sunken/35 hover:shadow-card overflow-hidden",
                  inView ? styles.fadeUpEnter : styles.fadeUpHidden
                )}
              >
                {/* Category Card Header (Accordion Trigger) */}
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleCategory(group.category)}
                  className="w-full text-left p-4 pb-3 flex items-center justify-between gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={cn(
                        "w-8 h-8 rounded-button-sm border bg-gradient-to-br flex items-center justify-center shrink-0",
                        meta.tileGradient
                      )}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-default truncate">
                        {group.category}
                      </h4>
                      <p className="text-[11px] text-muted tabular-nums">
                        {group.items.length} / {group.totalInCategory}{" "}
                        {viewMode === "included"
                          ? "enabled"
                          : viewMode === "addons"
                            ? "add-ons"
                            : "locked"}
                      </p>
                    </div>
                  </div>

                  <ChevronDown
                    className={cn(
                      "w-4 h-4 text-muted shrink-0 transition-transform duration-200",
                      isOpen && "rotate-180"
                    )}
                  />
                </button>

                {/* Thin Progress Bar */}
                <div className="px-4 pb-2">
                  <div className="h-1 w-full rounded-full bg-border/60 overflow-hidden">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all duration-500 ease-out",
                        meta.barClass
                      )}
                      style={{ width: `${inView ? ratioPct : 0}%` }}
                    />
                  </div>
                </div>

                {/* Collapsible Body */}
                <div className={styles.accordionBody} data-open={isOpen ? "true" : "false"}>
                  <div className={styles.accordionInner}>
                    <ul className="px-2 pb-2.5 space-y-0.5">
                      {group.items.map((item, itemIdx) => {
                        const routeHref =
                          viewMode === "included"
                            ? FEATURE_ROUTES[item.feature.key]
                            : undefined;

                        return (
                          <li
                            key={item.feature.id}
                            className={cn(
                              styles.featureRow,
                              "px-2.5 py-2 rounded-button-sm hover:bg-surface/90 focus-within:bg-surface/90 transition-colors flex items-start gap-2.5 text-xs"
                            )}
                          >
                            {/* Status Icon */}
                            {viewMode === "included" ? (
                              <svg
                                viewBox="0 0 16 16"
                                className="w-4 h-4 text-success shrink-0 mt-0.5"
                                fill="none"
                                aria-hidden="true"
                              >
                                <path
                                  d="M3.5 8.5L6.5 11.5L12.5 4.5"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  style={
                                    inView
                                      ? { animationDelay: `${groupIdx * 70 + itemIdx * 45}ms` }
                                      : undefined
                                  }
                                  className={cn(
                                    styles.checkPath,
                                    inView && styles.checkPathDrawn
                                  )}
                                />
                              </svg>
                            ) : viewMode === "addons" ? (
                              <Plus className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                            ) : (
                              <Lock className="w-4 h-4 text-muted shrink-0 mt-0.5" />
                            )}

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-default">
                                  {item.feature.name}
                                </span>

                                {routeHref && (
                                  <Link
                                    href={routeHref}
                                    className={cn(
                                      styles.openLink,
                                      "inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary hover:underline shrink-0"
                                    )}
                                  >
                                    Open
                                    <ArrowUpRight className="w-3 h-3" />
                                  </Link>
                                )}

                                {viewMode === "addons" && (
                                  <span className="font-mono text-[11px] font-bold text-primary tabular-nums shrink-0">
                                    {formatDisplayMoney(item.addonPriceUsd, "USD").formatted}/mo
                                  </span>
                                )}

                                {viewMode === "locked" && item.unlockPlanName && (
                                  <Lozenge appearance="subtle" variant="neutral" size="sm">
                                    {item.unlockPlanName}
                                  </Lozenge>
                                )}
                              </div>

                              <p className={cn(styles.descText, "text-[11px] text-muted leading-relaxed")}>
                                {item.feature.description}
                              </p>

                              {viewMode === "addons" && (
                                <div className="pt-1">
                                  {canManagePlan ? (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => onAddAddon(item)}
                                    >
                                      Add to plan
                                    </Button>
                                  ) : (
                                    <AskAdminButton />
                                  )}
                                </div>
                              )}

                              {viewMode === "locked" && (
                                <div className="pt-1">
                                  {canManagePlan ? (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={onOpenUpgrade}
                                    >
                                      Upgrade
                                    </Button>
                                  ) : (
                                    <AskAdminButton />
                                  )}
                                </div>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      </Card>
    </div>
  );
}
