"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { BlastRadiusGraphCardData, BlastRadiusNodeItem } from "@/lib/copilot/types";

function getCriticalityFill(criticality: string): {
  fill: string;
  stroke: string;
  label: string;
} {
  const lower = (criticality || "").toLowerCase();
  if (lower.includes("tier 1") || lower.includes("tier 0") || lower.includes("mission")) {
    return { fill: "#F43F5E", stroke: "#E11D48", label: "Tier 1 Critical" };
  }
  if (lower.includes("tier 2") || lower.includes("important")) {
    return { fill: "#F59E0B", stroke: "#D97706", label: "Tier 2 Important" };
  }
  return { fill: "#19C8F0", stroke: "#0284C7", label: "Tier 3 Operational" };
}

export function BlastRadiusGraph({ card }: { card: BlastRadiusGraphCardData }) {
  const [hovered, setHovered] = useState<
    | { id: string; name: string; criticality: string; detail: string }
    | null
  >(null);

  const cx = 150;
  const cy = 92;
  const radius = 64;
  const nodes = card.nodes.slice(0, 8);
  const centerStyle = getCriticalityFill(card.centerCriticality);

  const positioned = nodes.map((node, idx) => {
    const angle = (idx / Math.max(nodes.length, 1)) * Math.PI * 2 - Math.PI / 2;
    return {
      node,
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
      style: getCriticalityFill(node.criticality),
    };
  });

  const handleInspectNode = (node: BlastRadiusNodeItem, label: string) => {
    setHovered({
      id: node.id,
      name: node.name,
      criticality: label,
      detail: `${node.direction === "upstream" ? "Upstream consumer" : "Downstream dep"} · Depth ${node.depth}${node.revenueDisplay ? ` · ${node.revenueDisplay}` : ""}`,
    });
  };

  return (
    <div className="rounded-xl bg-surface dark:bg-raised border border-border dark:ring-1 dark:ring-white/10 p-3 shadow-xs space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-default text-xs truncate">
          Blast Radius Map · {card.centerId}
        </p>
        <div className="flex items-center gap-2 text-[10px] text-muted shrink-0">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-rose-500" /> T1
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-amber-500" /> T2
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-sky-400" /> T3
          </span>
        </div>
      </div>

      <div className="rounded-lg bg-sunken/70 dark:bg-overlay/70 p-1.5 flex flex-col items-center">
        <svg
          viewBox="0 0 300 184"
          className="w-full h-[156px] select-none overflow-visible"
          role="img"
          aria-label={`Blast radius radial graph centered on ${card.centerName} with ${nodes.length} connected nodes`}
        >
          {/* Blast rings */}
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="currentColor"
            className="text-border dark:text-white/10"
            strokeDasharray="3 3"
          />

          {/* Connecting edges */}
          {positioned.map(({ node, x, y, style }) => (
            <line
              key={`edge-${node.id}`}
              x1={cx}
              y1={cy}
              x2={x}
              y2={y}
              stroke={style.stroke}
              strokeOpacity={hovered?.id === node.id ? 0.95 : 0.45}
              strokeWidth={hovered?.id === node.id ? 2.2 : 1.4}
            />
          ))}

          {/* Outer dependent nodes */}
          {positioned.map(({ node, x, y, style }) => {
            const isSelected = hovered?.id === node.id;
            return (
              <g
                key={node.id}
                tabIndex={0}
                role="button"
                aria-label={`${node.id} ${node.name}, ${style.label}, ${node.direction}`}
                className="cursor-pointer focus:outline-none"
                onMouseEnter={() => handleInspectNode(node, style.label)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => handleInspectNode(node, style.label)}
                onBlur={() => setHovered(null)}
              >
                <circle
                  cx={x}
                  cy={y}
                  r={isSelected ? 12 : 9.5}
                  fill={style.fill}
                  stroke={isSelected ? "#FFFFFF" : style.stroke}
                  strokeWidth={isSelected ? 2 : 1.5}
                />
                <text
                  x={x}
                  y={y + 20}
                  textAnchor="middle"
                  className="fill-secondary text-[8.5px] font-mono pointer-events-none"
                >
                  {node.id}
                </text>
              </g>
            );
          })}

          {/* Center target CI node */}
          <g
            tabIndex={0}
            role="button"
            aria-label={`Center CI ${card.centerId} ${card.centerName}, ${centerStyle.label}`}
            className="cursor-pointer focus:outline-none"
            onMouseEnter={() =>
              setHovered({
                id: card.centerId,
                name: card.centerName,
                criticality: centerStyle.label,
                detail: `Origin CI · ${nodes.length} connected dependent(s)`,
              })
            }
            onMouseLeave={() => setHovered(null)}
            onFocus={() =>
              setHovered({
                id: card.centerId,
                name: card.centerName,
                criticality: centerStyle.label,
                detail: `Origin CI · ${nodes.length} connected dependent(s)`,
              })
            }
            onBlur={() => setHovered(null)}
          >
            <circle
              cx={cx}
              cy={cy}
              r={16}
              fill={centerStyle.fill}
              stroke="#FFFFFF"
              strokeWidth={2.5}
            />
            <text
              x={cx}
              y={cy + 3}
              textAnchor="middle"
              className="fill-white text-[8.5px] font-bold pointer-events-none"
            >
              CI
            </text>
          </g>
        </svg>

        <div
          className="w-full px-2 py-1 rounded bg-surface/90 dark:bg-raised/90 border border-border/70 dark:border-white/10 text-[11px] min-h-[34px] flex items-center justify-between gap-2"
          aria-live="polite"
        >
          {hovered ? (
            <div className="min-w-0">
              <p className="font-semibold text-default truncate">
                <span className="font-mono text-primary mr-1">{hovered.id}</span>
                {hovered.name}
              </p>
              <p className="text-[10.5px] text-muted truncate">
                {hovered.criticality} · {hovered.detail}
              </p>
            </div>
          ) : (
            <p className="text-[10.5px] text-muted truncate">
              Hover or focus a node to inspect criticality &amp; dependency path
            </p>
          )}
        </div>
      </div>

      <div className="flex justify-end">
        <Link
          href={card.href}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 hover:bg-primary/15 text-primary font-semibold text-[11px] transition-colors"
        >
          <span>Open Full Topology</span>
          <ArrowUpRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
}
