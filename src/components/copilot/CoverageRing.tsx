"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { CoverageRingCardData } from "@/lib/copilot/types";

export function CoverageRing({ card }: { card: CoverageRingCardData }) {
  const [hoveredSeg, setHoveredSeg] = useState<{ label: string; count: number; color: string } | null>(
    null
  );

  const total = Math.max(card.totalItems, 1);
  const radius = 36;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    { label: "Confirmed", count: card.confirmedCount, color: "#1F845A" },
    { label: "Changed", count: card.changedCount, color: "#1F6BFF" },
    { label: "Retire Req.", count: card.retireCount, color: "#F59E0B" },
    { label: "Pending", count: card.pendingCount, color: "#94A3B8" },
  ];

  let cumulativeOffset = 0;

  return (
    <div className="rounded-xl bg-surface dark:bg-raised border border-border dark:ring-1 dark:ring-white/10 p-3 shadow-xs space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-default text-xs truncate">{card.title}</p>
        {card.overdueCount > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 font-mono text-[10.5px] font-bold shrink-0">
            {card.overdueCount} Overdue
          </span>
        )}
      </div>

      <div className="flex items-center gap-3">
        <svg
          viewBox="0 0 100 100"
          className="w-[92px] h-[92px] shrink-0 select-none"
          role="img"
          aria-label={`Attestation coverage ring at ${card.coveragePct} percent`}
        >
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="currentColor"
            className="text-sunken dark:text-overlay"
            strokeWidth={11}
          />
          <g transform="rotate(-90 50 50)">
            {segments.map((seg) => {
              if (seg.count <= 0) return null;
              const segLen = (seg.count / total) * circumference;
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += segLen;
              return (
                <circle
                  key={seg.label}
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={hoveredSeg?.label === seg.label ? 13 : 11}
                  strokeDasharray={`${segLen} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  tabIndex={0}
                  role="button"
                  aria-label={`${seg.label}: ${seg.count} items`}
                  className="cursor-pointer focus:outline-none"
                  onMouseEnter={() => setHoveredSeg(seg)}
                  onMouseLeave={() => setHoveredSeg(null)}
                  onFocus={() => setHoveredSeg(seg)}
                  onBlur={() => setHoveredSeg(null)}
                />
              );
            })}
          </g>
          <text
            x="50"
            y="49"
            textAnchor="middle"
            className="fill-default font-mono font-bold text-[15px]"
          >
            {card.coveragePct}%
          </text>
          <text
            x="50"
            y="62"
            textAnchor="middle"
            className="fill-muted text-[8px]"
          >
            {card.totalItems} CIs
          </text>
        </svg>

        <div className="flex-1 min-w-0 space-y-1">
          {segments.map((seg) => (
            <button
              key={seg.label}
              type="button"
              onMouseEnter={() => setHoveredSeg(seg)}
              onMouseLeave={() => setHoveredSeg(null)}
              onFocus={() => setHoveredSeg(seg)}
              onBlur={() => setHoveredSeg(null)}
              className="w-full flex items-center justify-between gap-2 px-2 py-0.5 rounded bg-sunken/70 hover:bg-selected dark:bg-overlay/70 text-[11px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="inline-flex items-center gap-1.5 text-secondary truncate">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate">{seg.label}</span>
              </span>
              <span className="font-mono font-semibold text-default shrink-0">
                {seg.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {hoveredSeg && (
        <p className="text-[10.5px] text-muted px-2 py-1 rounded bg-sunken/70 dark:bg-overlay/70" aria-live="polite">
          <span className="font-semibold text-default">{hoveredSeg.label}</span>:{" "}
          <span className="font-mono font-semibold text-primary">{hoveredSeg.count}</span> of {card.totalItems} item(s)
        </p>
      )}

      <div className="flex justify-end">
        <Link
          href={card.href}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 hover:bg-primary/15 text-primary font-semibold text-[11px] transition-colors"
        >
          <span>Open Campaigns</span>
          <ArrowUpRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
}
