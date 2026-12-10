"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { TrustGaugeCardData } from "@/lib/copilot/types";

export function TrustGauge({ card }: { card: TrustGaugeCardData }) {
  const [hoveredPillar, setHoveredPillar] = useState<{ label: string; score: number } | null>(
    null
  );

  const clamped = Math.max(0, Math.min(100, card.score));
  const target = card.target ?? 80;
  const r = 46;
  const circumference = Math.PI * r; // semi-circle arc length
  const filled = (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 80 ? "#1F845A" : clamped >= 60 ? "#F59E0B" : "#DC2626";
  const bandLabel =
    clamped >= 80 ? "Healthy" : clamped >= 60 ? "At Risk" : "Critical";

  // Target tick angle (-180 deg left -> 0 deg right)
  const targetAngleRad = Math.PI - (target / 100) * Math.PI;
  const tx1 = 70 + (r - 5) * Math.cos(targetAngleRad);
  const ty1 = 62 - (r - 5) * Math.sin(targetAngleRad);
  const tx2 = 70 + (r + 5) * Math.cos(targetAngleRad);
  const ty2 = 62 - (r + 5) * Math.sin(targetAngleRad);

  return (
    <div className="rounded-xl bg-surface dark:bg-raised border border-border dark:ring-1 dark:ring-white/10 p-3 shadow-xs space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-default text-xs truncate">{card.title}</p>
        <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-sunken dark:bg-overlay text-secondary shrink-0">
          {bandLabel} · {card.ciCount} CI{card.ciCount === 1 ? "" : "s"}
        </span>
      </div>

      <div className="flex items-center gap-3">
        <svg
          viewBox="0 0 140 76"
          className="w-[128px] h-[72px] shrink-0 select-none"
          role="img"
          aria-label={`Trust Score gauge ${clamped} percent out of 100, target ${target} percent`}
        >
          <path
            d={`M ${70 - r} 62 A ${r} ${r} 0 0 1 ${70 + r} 62`}
            fill="none"
            stroke="currentColor"
            className="text-sunken dark:text-overlay"
            strokeWidth={10}
            strokeLinecap="round"
          />
          <path
            d={`M ${70 - r} 62 A ${r} ${r} 0 0 1 ${70 + r} 62`}
            fill="none"
            stroke={strokeColor}
            strokeWidth={10}
            strokeLinecap="round"
            strokeDasharray={`${filled} ${circumference}`}
          />
          <line
            x1={tx1}
            y1={ty1}
            x2={tx2}
            y2={ty2}
            stroke="currentColor"
            className="text-default"
            strokeWidth={2}
          />
          <text
            x="70"
            y="53"
            textAnchor="middle"
            className="fill-default font-mono font-bold text-[18px]"
          >
            {clamped}%
          </text>
          <text
            x="70"
            y="66"
            textAnchor="middle"
            className="fill-muted text-[8.5px]"
          >
            Target {target}%
          </text>
        </svg>

        <div className="flex-1 min-w-0 space-y-1">
          {card.pillars.slice(0, 5).map((p) => (
            <button
              key={p.label}
              type="button"
              onMouseEnter={() => setHoveredPillar(p)}
              onMouseLeave={() => setHoveredPillar(null)}
              onFocus={() => setHoveredPillar(p)}
              onBlur={() => setHoveredPillar(null)}
              className="w-full flex items-center justify-between gap-2 px-2 py-0.5 rounded bg-sunken/70 hover:bg-selected dark:bg-overlay/70 text-[11px] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="text-secondary truncate">{p.label}</span>
              <span className="font-mono font-semibold text-default shrink-0">
                {p.score}%
              </span>
            </button>
          ))}
        </div>
      </div>

      {hoveredPillar && (
        <p className="text-[10.5px] text-muted px-2 py-1 rounded bg-sunken/60 dark:bg-overlay/60">
          Pillar <span className="font-semibold text-default">{hoveredPillar.label}</span>: currently scoring{" "}
          <span className="font-mono font-semibold text-primary">{hoveredPillar.score}%</span> against {target}% target.
        </p>
      )}

      <div className="flex justify-end">
        <Link
          href={card.href}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 hover:bg-primary/15 text-primary font-semibold text-[11px] transition-colors"
        >
          <span>Inspect Trust Policy</span>
          <ArrowUpRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
}
