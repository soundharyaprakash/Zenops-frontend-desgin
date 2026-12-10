"use client";

import React, { useEffect, useState } from "react";
import { Check, ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface ReasoningStepsProps {
  steps: string[];
  done: boolean;
}

export function ReasoningSteps({ steps, done }: ReasoningStepsProps) {
  const [completedCount, setCompletedCount] = useState(0);
  const [collapsed, setCollapsed] = useState(done);

  useEffect(() => {
    if (done) {
      setCompletedCount(steps.length);
      setCollapsed(true);
      return;
    }

    setCollapsed(false);

    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setCompletedCount(steps.length);
      return;
    }

    setCompletedCount(1);
    const interval = window.setInterval(() => {
      setCompletedCount((curr) => (curr < steps.length ? curr + 1 : curr));
    }, 220);

    return () => window.clearInterval(interval);
  }, [done, steps.length]);

  if (!steps || steps.length === 0) return null;

  const activeIdx = done ? -1 : Math.min(completedCount, steps.length - 1);

  return (
    <div
      className="rounded-xl bg-surface/80 dark:bg-raised/80 border border-border/80 dark:ring-1 dark:ring-white/10 px-2.5 py-2 text-[11px]"
      aria-live="polite"
    >
      {done ? (
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          aria-expanded={!collapsed}
          className="w-full flex items-center justify-between gap-2 text-left text-secondary hover:text-default transition-colors rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
              <Check className="w-2.5 h-2.5" aria-hidden="true" />
            </span>
            <span>Reasoned in {steps.length} steps</span>
          </span>
          {collapsed ? (
            <ChevronRight className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
          )}
        </button>
      ) : (
        <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted mb-1.5">
          Thinking through CMDB context...
        </p>
      )}

      {(!done || !collapsed) && (
        <ol className={cn("space-y-1", done && "mt-2 pt-1.5 border-t border-border/60 dark:border-white/10")}>
          {steps.map((step, idx) => {
            const isTicked = done || idx < completedCount - 1 || completedCount >= steps.length;
            const isCurrent = !done && idx === activeIdx && !isTicked;
            return (
              <li
                key={`${idx}-${step}`}
                className={cn(
                  "flex items-center gap-2 transition-opacity duration-200 motion-reduce:transition-none",
                  isTicked
                    ? "text-default"
                    : isCurrent
                    ? "text-primary font-medium"
                    : "text-muted opacity-70"
                )}
              >
                {isTicked ? (
                  <span
                    className="w-3.5 h-3.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    <Check className="w-2.5 h-2.5" />
                  </span>
                ) : isCurrent ? (
                  <Loader2
                    className="w-3.5 h-3.5 text-primary shrink-0 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-border dark:border-white/20 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className="truncate">{step}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
