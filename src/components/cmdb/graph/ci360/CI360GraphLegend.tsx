"use client";

import React from "react";

export function CI360GraphLegend() {
  return (
    <div
      aria-label="Edge style legend"
      className="pointer-events-none inline-flex flex-wrap items-center gap-3 px-2.5 py-1.5 rounded-lg bg-surface/90 backdrop-blur-xs ring-1 ring-border text-[10px] font-medium text-secondary shadow-xs"
    >
      <span className="inline-flex items-center gap-1.5">
        <span className="w-4 h-0.5 bg-primary rounded-full" />
        <span>Depends on</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-4 h-0.5 bg-discovery rounded-full" />
        <span>Runs on / Hosted on</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-4 border-t-[1.5px] border-dashed border-muted" />
        <span>Connects to</span>
      </span>
    </div>
  );
}
