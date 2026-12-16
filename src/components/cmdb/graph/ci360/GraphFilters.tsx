"use client";

import React from "react";
import {
  Bug,
  Maximize2,
  Minimize2,
  RotateCcw,
  Scan,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { RelationshipType } from "@/types/cmdb";
import type { GraphDepth, GraphDirection } from "@/lib/cmdb/graphLayout";
import { cn } from "@/lib/utils";

export interface GraphFiltersProps {
  depth: GraphDepth;
  direction: GraphDirection;
  selectedTypes: RelationshipType[];
  availableTypeCounts: Array<{ type: RelationshipType; count: number }>;
  isFullscreen: boolean;
  debugOpen?: boolean;
  onToggleDebug?: () => void;
  onChangeDepth: (d: GraphDepth) => void;
  onChangeDirection: (dir: GraphDirection) => void;
  onToggleType: (type: RelationshipType) => void;
  onClearTypes: () => void;
  onReset: () => void;
  onFit: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleFullscreen: () => void;
}

const DIRECTION_OPTIONS: Array<{
  value: GraphDirection;
  label: string;
  hint: string;
}> = [
  { value: "both", label: "Both", hint: "Show both upstream dependencies and downstream impact" },
  { value: "upstream", label: "Upstream", hint: "Upstream: what this CI depends on" },
  { value: "downstream", label: "Downstream", hint: "Downstream: what is impacted if this CI fails" },
];

export function GraphFilters({
  depth,
  direction,
  selectedTypes,
  availableTypeCounts,
  isFullscreen,
  debugOpen,
  onToggleDebug,
  onChangeDepth,
  onChangeDirection,
  onToggleType,
  onClearTypes,
  onReset,
  onFit,
  onZoomIn,
  onZoomOut,
  onToggleFullscreen,
}: GraphFiltersProps) {
  const totalCount = availableTypeCounts.reduce((sum, item) => sum + item.count, 0);

  return (
    <div className="space-y-2">
      {/* Row 1: Depth + Direction + Right-aligned Action Icons */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          {/* Depth Segmented Control */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] uppercase tracking-wide text-muted font-medium">
              Depth
            </span>
            <div
              role="group"
              aria-label="Hop depth"
              className="inline-flex items-center rounded-lg bg-muted/20 p-0.5"
            >
              {([1, 2, 3] as GraphDepth[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChangeDepth(d)}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-xs font-medium tabular-nums transition-all",
                    depth === d
                      ? "bg-surface text-default shadow-sm"
                      : "text-muted hover:text-default"
                  )}
                >
                  {d} {d === 1 ? "hop" : "hops"}
                </button>
              ))}
            </div>
          </div>

          {/* Direction Segmented Control */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] uppercase tracking-wide text-muted font-medium">
              Direction
            </span>
            <div
              role="group"
              aria-label="Dependency direction"
              className="inline-flex items-center rounded-lg bg-muted/20 p-0.5"
            >
              {DIRECTION_OPTIONS.map((opt) => (
                <div key={opt.value} className="relative group">
                  <button
                    type="button"
                    title={opt.hint}
                    onClick={() => onChangeDirection(opt.value)}
                    className={cn(
                      "px-2.5 py-1 rounded-md text-xs font-medium transition-all",
                      direction === opt.value
                        ? "bg-surface text-default shadow-sm"
                        : "text-muted hover:text-default"
                    )}
                  >
                    {opt.label}
                  </button>
                  <div
                    role="tooltip"
                    className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 z-[150] whitespace-nowrap rounded-md bg-surface px-2.5 py-1 text-[11px] text-default shadow-dropdown ring-1 ring-border"
                  >
                    {opt.hint}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Reset, Fit, Zoom Out, Zoom In, Fullscreen (+ Dev Debug) */}
        <div className="inline-flex items-center gap-1 rounded-lg bg-muted/20 p-0.5">
          {onToggleDebug && (
            <button
              type="button"
              onClick={onToggleDebug}
              title="Toggle layout debug overlay"
              aria-label="Toggle layout debug overlay"
              className={cn(
                "p-1.5 rounded-md transition-colors",
                debugOpen
                  ? "bg-primary/15 text-primary"
                  : "text-muted hover:text-default hover:bg-surface"
              )}
            >
              <Bug className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onReset}
            title="Reset filters & view"
            aria-label="Reset filters and view"
            className="p-1.5 rounded-md text-muted hover:text-default hover:bg-surface transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onFit}
            title="Fit to screen (0)"
            aria-label="Fit graph to screen"
            className="p-1.5 rounded-md text-muted hover:text-default hover:bg-surface transition-colors"
          >
            <Scan className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onZoomOut}
            title="Zoom out (-)"
            aria-label="Zoom out"
            className="p-1.5 rounded-md text-muted hover:text-default hover:bg-surface transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onZoomIn}
            title="Zoom in (+)"
            aria-label="Zoom in"
            className="p-1.5 rounded-md text-muted hover:text-default hover:bg-surface transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            className="p-1.5 rounded-md text-muted hover:text-default hover:bg-surface transition-colors"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Row 2: Relationship Type Chips */}
      {availableTypeCounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onClearTypes}
            className={cn(
              "px-2.5 py-1 rounded-full text-[11px] font-medium tabular-nums transition-colors",
              selectedTypes.length === 0
                ? "bg-primary/15 text-primary"
                : "bg-muted/20 text-muted hover:text-default"
            )}
          >
            All types ({totalCount})
          </button>
          {availableTypeCounts.map(({ type, count }) => {
            const active = selectedTypes.includes(type);
            return (
              <button
                key={type}
                type="button"
                onClick={() => onToggleType(type)}
                className={cn(
                  "px-2.5 py-1 rounded-full text-[11px] font-medium tabular-nums transition-colors",
                  active
                    ? "bg-primary text-white shadow-xs"
                    : "bg-muted/20 text-secondary hover:text-default"
                )}
              >
                {type} ({count})
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
