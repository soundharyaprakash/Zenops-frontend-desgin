"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { DQBarChartCardData } from "@/lib/copilot/types";

const BAR_COLORS: Record<"Critical" | "High" | "Medium" | "Low", string> = {
  Critical: "#DC2626",
  High: "#F59E0B",
  Medium: "#1F6BFF",
  Low: "#1F845A",
};

export function DQBarChart({ card }: { card: DQBarChartCardData }) {
  const [activeBar, setActiveBar] = useState<{ label: string; count: number; pct: number } | null>(
    null
  );

  const maxCount = Math.max(1, ...card.bars.map((b) => b.count));

  return (
    <div className="rounded-xl bg-surface dark:bg-raised border border-border dark:ring-1 dark:ring-white/10 p-3 shadow-xs space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-default text-xs truncate">{card.title}</p>
        <span className="font-mono text-[10.5px] font-semibold text-secondary shrink-0">
          {card.totalPending} open
        </span>
      </div>

      <svg
        viewBox="0 0 280 98"
        className="w-full h-[94px] select-none"
        role="img"
        aria-label={`Data Quality bar chart showing ${card.totalPending} pending tasks across severities`}
      >
        {card.bars.map((bar, idx) => {
          const y = 8 + idx * 22;
          const barMaxWidth = 165;
          const barWidth = Math.max(bar.count > 0 ? 12 : 3, (bar.count / maxCount) * barMaxWidth);
          const pct = card.totalPending > 0 ? Math.round((bar.count / card.totalPending) * 100) : 0;

          return (
            <g
              key={bar.label}
              tabIndex={0}
              role="button"
              aria-label={`${bar.label} severity: ${bar.count} tasks (${pct} percent)`}
              className="cursor-pointer focus:outline-none"
              onMouseEnter={() => setActiveBar({ label: bar.label, count: bar.count, pct })}
              onMouseLeave={() => setActiveBar(null)}
              onFocus={() => setActiveBar({ label: bar.label, count: bar.count, pct })}
              onBlur={() => setActiveBar(null)}
            >
              <text
                x="4"
                y={y + 12}
                className="fill-secondary text-[10px] font-medium"
              >
                {bar.label}
              </text>
              <rect
                x="62"
                y={y + 2}
                width={barMaxWidth}
                height={13}
                rx={4}
                className="fill-sunken dark:fill-overlay"
              />
              <rect
                x="62"
                y={y + 2}
                width={barWidth}
                height={13}
                rx={4}
                fill={BAR_COLORS[bar.severity]}
                fillOpacity={activeBar?.label === bar.label ? 1 : 0.85}
              />
              <text
                x="236"
                y={y + 12}
                className="fill-default font-mono text-[10px] font-semibold"
              >
                {bar.count}
              </text>
            </g>
          );
        })}
      </svg>

      {activeBar && (
        <p className="text-[10.5px] text-muted px-2 py-1 rounded bg-sunken/70 dark:bg-overlay/70" aria-live="polite">
          <span className="font-semibold text-default">{activeBar.label}</span>:{" "}
          <span className="font-mono font-semibold text-primary">{activeBar.count}</span> task(s) ({activeBar.pct}% of open queue)
        </p>
      )}

      <div className="flex justify-end">
        <Link
          href={card.href}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 hover:bg-primary/15 text-primary font-semibold text-[11px] transition-colors"
        >
          <span>Open Data Quality</span>
          <ArrowUpRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
}
