"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, Layers, HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export function GraphLegend() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="absolute bottom-3 left-3 z-30 select-none">
      <div className="rounded-xl border border-border bg-surface/95 dark:bg-[#111726]/95 backdrop-blur-md shadow-raised overflow-hidden transition-all duration-200 max-w-sm">
        {/* Header Toggle */}
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="w-full px-3 py-2 flex items-center justify-between gap-3 text-xs font-semibold text-text-default hover:bg-sunken/50 transition-colors"
        >
          <div className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-primary" />
            <span>Workflow Edge Legend</span>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-text-muted">
            <span>{isOpen ? "Hide" : "Show"}</span>
            {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </div>
        </button>

        {/* Collapsible Content */}
        {isOpen && (
          <div className="p-3 pt-1 border-t border-border/60 space-y-2.5 text-[11px] text-text-secondary animate-fade-in-up">
            {/* Relationship Types */}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1.5">
                Relationship Types
              </p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-4 h-0.5 bg-[#64748B] shrink-0" />
                  <span>Depends on</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-4 border-b border-dashed border-[#A855F7] shrink-0" />
                  <span>Runs on (App/OS)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-4 border-b border-dashed border-[#14B8A6] shrink-0" />
                  <span>Hosted on (Cloud)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-4 border-b border-dotted border-[#F97316] shrink-0" />
                  <span>Connects to (TCP)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-4 border-b border-[#94A3B8] shrink-0" />
                  <span>Contains (Cluster)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-4 h-0.5 bg-[#22C55E] shrink-0" />
                  <span>Provides to</span>
                </div>
              </div>
            </div>

            {/* Impact Flow Modes */}
            <div className="border-t border-border/40 pt-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1.5">
                View Modes & Status
              </p>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-danger font-medium">
                  <span className="w-4 border-b-2 border-dashed border-red-500 animate-pulse shrink-0" />
                  <span>Upstream Failure Flow (U1, U2, U3)</span>
                </div>
                <div className="flex items-center gap-2 text-primary font-medium">
                  <span className="w-4 border-b-2 border-dashed border-blue-500 animate-pulse shrink-0" />
                  <span>Downstream Root Cause (D1, D2, D3)</span>
                </div>
                <div className="flex items-center gap-2 text-amber-500">
                  <span className="w-4 border-b border-dashed border-amber-500 shrink-0" />
                  <span>Stale Relationship (&gt;30d no telemetry)</span>
                </div>
                <div className="flex items-center gap-2 text-slate-400">
                  <span className="w-4 border-b border-dashed border-slate-400 shrink-0" />
                  <span>Pending Dual-Custody Approval</span>
                </div>
              </div>
            </div>

            {/* Hint */}
            <div className="text-[10px] text-text-muted italic border-t border-border/40 pt-1.5">
              Hover over any node or edge to inspect full metadata and dependencies.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
