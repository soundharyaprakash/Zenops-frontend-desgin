"use client";

import React, { useState } from "react";
import {
  HelpCircle,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  RotateCcw,
  Scan,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface GraphControlsProps {
  zoomPct: number;
  isFullscreen: boolean;
  miniMapVisible: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitView: () => void;
  onResetZoom: () => void;
  onToggleFullscreen: () => void;
  onToggleMiniMap: () => void;
}

const SHORTCUTS = [
  { keys: "+", desc: "Zoom in" },
  { keys: "-", desc: "Zoom out" },
  { keys: "0", desc: "Reset to 100%" },
  { keys: "F", desc: "Fit to view" },
  { keys: "Space + Drag", desc: "Pan canvas" },
  { keys: "Esc", desc: "Exit fullscreen / clear focus" },
];

export function GraphControls({
  zoomPct,
  isFullscreen,
  miniMapVisible,
  onZoomIn,
  onZoomOut,
  onFitView,
  onResetZoom,
  onToggleFullscreen,
  onToggleMiniMap,
}: GraphControlsProps) {
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  return (
    <div
      role="toolbar"
      aria-label="Canvas controls"
      className="absolute bottom-20 right-3 z-30 flex flex-col items-center gap-1 rounded-xl border border-border bg-surface/95 dark:bg-[#111726]/95 backdrop-blur-md p-1 shadow-raised"
    >
      <button
        type="button"
        onClick={onZoomIn}
        title="Zoom in (+)"
        aria-label="Zoom in"
        className="p-1.5 rounded-lg text-text-secondary hover:text-text-default hover:bg-sunken transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <ZoomIn className="w-4 h-4" />
      </button>

      <span
        aria-label={`Current zoom ${zoomPct}%`}
        className="text-[10px] font-mono font-semibold tabular-nums text-text-muted px-1 select-none"
      >
        {zoomPct}%
      </span>

      <button
        type="button"
        onClick={onZoomOut}
        title="Zoom out (-)"
        aria-label="Zoom out"
        className="p-1.5 rounded-lg text-text-secondary hover:text-text-default hover:bg-sunken transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <ZoomOut className="w-4 h-4" />
      </button>

      <div className="w-5 h-px bg-border my-0.5" />

      <button
        type="button"
        onClick={onFitView}
        title="Fit to view (F)"
        aria-label="Fit to view"
        className="p-1.5 rounded-lg text-text-secondary hover:text-text-default hover:bg-sunken transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Scan className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onResetZoom}
        title="Reset to 100% (0)"
        aria-label="Reset zoom to 100%"
        className="p-1.5 rounded-lg text-text-secondary hover:text-text-default hover:bg-sunken transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <RotateCcw className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onToggleMiniMap}
        title={miniMapVisible ? "Hide minimap" : "Show minimap"}
        aria-label={miniMapVisible ? "Hide minimap" : "Show minimap"}
        className={cn(
          "p-1.5 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
          miniMapVisible
            ? "bg-primary/15 text-primary"
            : "text-text-secondary hover:text-text-default hover:bg-sunken"
        )}
      >
        <MapIcon className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onToggleFullscreen}
        title={isFullscreen ? "Exit fullscreen (Esc)" : "Fullscreen"}
        aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
        className="p-1.5 rounded-lg text-text-secondary hover:text-text-default hover:bg-sunken transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {isFullscreen ? (
          <Minimize2 className="w-4 h-4" />
        ) : (
          <Maximize2 className="w-4 h-4" />
        )}
      </button>

      <div className="relative">
        <button
          type="button"
          onClick={() => setShortcutsOpen((p) => !p)}
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
          aria-expanded={shortcutsOpen}
          className={cn(
            "p-1.5 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
            shortcutsOpen
              ? "bg-primary/15 text-primary"
              : "text-text-secondary hover:text-text-default hover:bg-sunken"
          )}
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        {shortcutsOpen && (
          <div
            role="dialog"
            aria-label="Graph keyboard shortcuts"
            className="absolute right-full bottom-0 mr-2 w-56 rounded-xl border border-border bg-surface/95 dark:bg-[#111726]/95 backdrop-blur-md p-3 shadow-dropdown text-xs space-y-2 z-50"
          >
            <div className="font-semibold text-text-default border-b border-border/60 pb-1">
              Keyboard Shortcuts
            </div>
            <div className="space-y-1.5">
              {SHORTCUTS.map((s) => (
                <div key={s.keys} className="flex items-center justify-between gap-2">
                  <span className="text-text-secondary">{s.desc}</span>
                  <kbd className="px-1.5 py-0.5 rounded bg-sunken border border-border font-mono text-[10px] text-text-default">
                    {s.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
