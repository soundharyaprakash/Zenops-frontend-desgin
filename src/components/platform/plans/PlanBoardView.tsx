"use client";

import React, { useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { GripVertical, MoreHorizontal } from "lucide-react";
import { Lozenge } from "@/components/ui/Lozenge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import {
  ADDON_PRICE_USD_PER_MONTH,
  type CatalogFeature,
  type FeatureEntitlementState,
} from "@/lib/platform/catalog";
import type { TenantPlan } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

const BUCKET_ORDER: FeatureEntitlementState[] = ["on", "addon", "off"];

interface PlanBoardViewProps {
  selectedPlan: TenantPlan;
  planName: string;
  features: CatalogFeature[];
  onRequestMove: (feature: CatalogFeature, targetBucket: FeatureEntitlementState) => void;
  onSelectFeature: (feature: CatalogFeature) => void;
}

export function PlanBoardView({
  selectedPlan,
  planName,
  features,
  onRequestMove,
  onSelectFeature,
}: PlanBoardViewProps) {
  const { formatDisplayMoney } = useDisplayCurrency();
  const addonPrice = formatDisplayMoney(ADDON_PRICE_USD_PER_MONTH).formatted;

  const [dragFeature, setDragFeature] = useState<{
    feature: CatalogFeature;
    fromBucket: FeatureEntitlementState;
  } | null>(null);
  const [hoverBucket, setHoverBucket] = useState<FeatureEntitlementState | null>(null);
  const [kbGrab, setKbGrab] = useState<{
    feature: CatalogFeature;
    fromBucket: FeatureEntitlementState;
    targetIdx: number;
  } | null>(null);

  const columns: Array<{
    id: FeatureEntitlementState;
    title: string;
    subtitle: string;
    containerClass: string;
    badgeVariant: "success" | "warning" | "neutral";
  }> = [
    {
      id: "on",
      title: "Included",
      subtitle: `Enabled by default in ${planName}`,
      containerClass: "border-success/40 bg-success-bg/15",
      badgeVariant: "success",
    },
    {
      id: "addon",
      title: "Paid Add-on",
      subtitle: `Optional +${addonPrice}/mo per tenant`,
      containerClass: "border-warning/40 bg-warning-bg/15",
      badgeVariant: "warning",
    },
    {
      id: "off",
      title: "Hidden / Locked",
      subtitle: `Unavailable on ${planName}`,
      containerClass: "border-border bg-sunken/40",
      badgeVariant: "neutral",
    },
  ];

  const handleCardKeyDown = (
    e: React.KeyboardEvent,
    feature: CatalogFeature,
    bucket: FeatureEntitlementState
  ) => {
    if (!kbGrab) {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        setKbGrab({
          feature,
          fromBucket: bucket,
          targetIdx: BUCKET_ORDER.indexOf(bucket),
        });
      }
      return;
    }

    if (kbGrab.feature.id !== feature.id) return;

    if (e.key === "ArrowRight") {
      e.preventDefault();
      setKbGrab((prev) =>
        prev ? { ...prev, targetIdx: (prev.targetIdx + 1) % BUCKET_ORDER.length } : null
      );
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setKbGrab((prev) =>
        prev
          ? {
              ...prev,
              targetIdx: (prev.targetIdx - 1 + BUCKET_ORDER.length) % BUCKET_ORDER.length,
            }
          : null
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const targetBucket = BUCKET_ORDER[kbGrab.targetIdx];
      if (targetBucket !== kbGrab.fromBucket) {
        onRequestMove(kbGrab.feature, targetBucket);
      }
      setKbGrab(null);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setKbGrab(null);
    }
  };

  if (features.length === 0) {
    return (
      <EmptyState
        title="No features match your filters"
        description="Try clearing your search, category pill, or Modified only filter."
      />
    );
  }

  return (
    <div className="space-y-3">
      {kbGrab && (
        <div
          role="status"
          className="px-3.5 py-2 rounded-button-sm bg-primary/10 border border-primary/30 text-xs text-default flex items-center justify-between gap-2"
        >
          <span>
            Moving <strong>{kbGrab.feature.name}</strong> to{" "}
            <strong className="text-primary">
              {columns.find((c) => c.id === BUCKET_ORDER[kbGrab.targetIdx])?.title}
            </strong>{" "}
            — Left/Right arrows, Enter to drop, Esc to cancel.
          </span>
          <button
            type="button"
            onClick={() => setKbGrab(null)}
            className="font-semibold text-primary hover:underline"
          >
            Cancel
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {columns.map((col) => {
          const list = features.filter(
            (f) => (f.planEntitlements[selectedPlan] || "off") === col.id
          );
          const isDropTarget =
            hoverBucket === col.id ||
            (kbGrab && BUCKET_ORDER[kbGrab.targetIdx] === col.id);

          return (
            <div
              key={col.id}
              onDragOver={(e) => {
                e.preventDefault();
                setHoverBucket(col.id);
              }}
              onDragLeave={() => setHoverBucket((prev) => (prev === col.id ? null : prev))}
              onDrop={(e) => {
                e.preventDefault();
                setHoverBucket(null);
                if (dragFeature && dragFeature.fromBucket !== col.id) {
                  onRequestMove(dragFeature.feature, col.id);
                }
                setDragFeature(null);
              }}
              className={cn(
                "rounded-card border p-3.5 space-y-3 min-h-[260px] transition-colors",
                col.containerClass,
                isDropTarget && "ring-2 ring-primary/40 border-primary"
              )}
            >
              {/* Column Header */}
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-border/60">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-default">
                    {col.title}
                  </h3>
                  <p className="text-[11px] text-muted mt-0.5">{col.subtitle}</p>
                </div>
                <Lozenge appearance="subtle" variant={col.badgeVariant} size="sm">
                  {list.length}
                </Lozenge>
              </div>

              {/* Feature Cards */}
              <div className="space-y-2">
                {list.map((feat) => {
                  const isGrabbed = kbGrab?.feature.id === feat.id;
                  return (
                    <div
                      key={feat.id}
                      draggable
                      onDragStart={() =>
                        setDragFeature({ feature: feat, fromBucket: col.id })
                      }
                      onDragEnd={() => {
                        setDragFeature(null);
                        setHoverBucket(null);
                      }}
                      className={cn(
                        "group rounded-button-sm bg-surface border p-3 shadow-subtle transition-all space-y-2",
                        isGrabbed
                          ? "border-primary ring-2 ring-primary/30"
                          : "border-border hover:border-primary/40"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectFeature(feat)}
                          className="text-left min-w-0 flex-1 focus:outline-none"
                        >
                          <p className="text-xs font-semibold text-default group-hover:text-primary transition-colors">
                            {feat.name}
                          </p>
                          <p className="text-[10px] font-mono text-muted mt-0.5">
                            {feat.key}
                          </p>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <Popover.Root>
                            <Popover.Trigger asChild>
                              <button
                                type="button"
                                className="p-1 rounded text-muted hover:text-default hover:bg-sunken transition-colors"
                                aria-label={`Move ${feat.name}`}
                                title="Move to..."
                              >
                                <MoreHorizontal className="w-3.5 h-3.5" />
                              </button>
                            </Popover.Trigger>
                            <Popover.Portal>
                              <Popover.Content
                                align="end"
                                sideOffset={4}
                                className="z-50 w-44 rounded-card bg-surface border border-border shadow-dropdown p-1.5 text-xs"
                              >
                                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted border-b border-border mb-1">
                                  Move to...
                                </div>
                                {columns
                                  .filter((c) => c.id !== col.id)
                                  .map((target) => (
                                    <button
                                      key={target.id}
                                      type="button"
                                      onClick={() => onRequestMove(feat, target.id)}
                                      className="w-full text-left px-2 py-1.5 rounded-[5px] hover:bg-sunken text-default transition-colors"
                                    >
                                      {target.title}
                                    </button>
                                  ))}
                              </Popover.Content>
                            </Popover.Portal>
                          </Popover.Root>

                          <button
                            type="button"
                            onKeyDown={(e) => handleCardKeyDown(e, feat, col.id)}
                            className="p-1 rounded text-muted hover:text-default hover:bg-sunken cursor-grab active:cursor-grabbing"
                            aria-label={`Drag or press Space to move ${feat.name}`}
                            title="Drag or press Space + Arrow keys"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <p className="text-[11px] text-secondary line-clamp-2 leading-relaxed">
                        {feat.description}
                      </p>

                      <div className="flex items-center justify-between gap-2">
                        <Lozenge appearance="subtle" variant="neutral" size="sm">
                          {feat.category}
                        </Lozenge>
                      </div>
                    </div>
                  );
                })}

                {list.length === 0 && (
                  <div className="py-8 text-center text-[11px] text-muted border border-dashed border-border/70 rounded-button-sm">
                    {col.id === "off" && selectedPlan === "enterprise"
                      ? "All features enabled on Enterprise"
                      : "Drop features here"}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
