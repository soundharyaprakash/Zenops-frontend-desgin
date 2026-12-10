"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Sparkles, X } from "lucide-react";
import { useCopilot } from "./CopilotProvider";
import { cn } from "@/lib/utils";

const LazyCopilotPanel = dynamic(
  () => import("./CopilotPanel").then((mod) => mod.CopilotPanel),
  { ssr: false }
);

export function CopilotLauncher() {
  const { isOpen, toggle, hasUnread, insights, launcherButtonRef } = useCopilot();
  const [hasLoadedPanel, setHasLoadedPanel] = useState(false);
  const insightCount = insights.length;

  // Lazy-mount panel bundle only on first open
  useEffect(() => {
    if (isOpen && !hasLoadedPanel) {
      setHasLoadedPanel(true);
    }
  }, [isOpen, hasLoadedPanel]);

  // Global Ctrl+J / Cmd+J shortcut (only active when launcher is mounted on authenticated pages)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggle]);

  return (
    <>
      {hasLoadedPanel && <LazyCopilotPanel />}

      <div
        className={cn(
          "fixed bottom-[24px] right-[24px] z-[70] group",
          isOpen && "max-sm:hidden"
        )}
      >
        {/* Hover / Focus Tooltip */}
        <div
          role="tooltip"
          className="pointer-events-none absolute right-0 bottom-full mb-2.5 px-2.5 py-1.5 rounded-lg bg-neutral-900 dark:bg-overlay text-white text-[11px] font-medium whitespace-nowrap shadow-lg opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-all duration-150"
        >
          {isOpen ? "Close Copilot (Esc)" : "Ask Copilot (Ctrl+J)"}
        </div>

        <button
          ref={launcherButtonRef}
          type="button"
          onClick={toggle}
          aria-label={
            isOpen
              ? "Close ZenOps Copilot"
              : insightCount > 0
              ? `Open ZenOps Copilot (${insightCount} insights for this page)`
              : "Open ZenOps Copilot"
          }
          aria-expanded={isOpen}
          aria-controls="zenops-copilot-dialog"
          style={{ background: "var(--brand-gradient)" }}
          className={cn(
            "relative w-14 h-14 rounded-full text-white flex items-center justify-center cursor-pointer select-none transition-all duration-200",
            "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-app",
            "hover:scale-[1.08] hover:brightness-110 hover:shadow-[0_0_26px_rgba(25,200,240,0.6)] active:scale-95",
            !isOpen && "animate-copilot-float animate-copilot-glow motion-reduce:animate-none",
            isOpen && "shadow-lg"
          )}
        >
          {/* Insight Count Badge (or unread fallback dot when closed) */}
          {!isOpen && insightCount > 0 ? (
            <span
              data-testid="copilot-insight-badge"
              className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-rose-500 text-white text-[10.5px] font-bold font-mono flex items-center justify-center ring-2 ring-surface shadow-sm"
              aria-hidden="true"
            >
              {insightCount > 9 ? "9+" : insightCount}
            </span>
          ) : (
            hasUnread &&
            !isOpen && (
              <span
                className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-rose-500 ring-2 ring-surface"
                aria-hidden="true"
              />
            )
          )}

          {/* Morphing Icon: Sparkles <-> X */}
          <span className="relative w-6 h-6 flex items-center justify-center" aria-hidden="true">
            <Sparkles
              className={cn(
                "w-6 h-6 text-white absolute transition-all duration-200",
                isOpen ? "opacity-0 rotate-90 scale-50" : "opacity-100 rotate-0 scale-100"
              )}
            />
            <X
              className={cn(
                "w-6 h-6 text-white absolute transition-all duration-200",
                isOpen ? "opacity-100 rotate-0 scale-100" : "opacity-0 -rotate-90 scale-50"
              )}
            />
          </span>
        </button>
      </div>
    </>
  );
}
