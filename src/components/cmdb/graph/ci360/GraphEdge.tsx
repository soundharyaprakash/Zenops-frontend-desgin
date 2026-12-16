"use client";

import React, { useState } from "react";
import type { LayoutGraphEdge } from "@/lib/cmdb/graphLayout";
import type { RelationshipType } from "@/types/cmdb";

export interface GraphEdgeProps {
  edge: LayoutGraphEdge;
  zoom: number;
  isHighlighted: boolean;
  isDimmed: boolean;
  isImpactActive: boolean;
  prefersReducedMotion: boolean;
  entranceDelayMs: number;
}

function getEdgeStyle(relType: RelationshipType): {
  color: string;
  markerId: string;
  dashed: boolean;
} {
  switch (relType) {
    case "Depends on":
      return {
        color: "var(--primary)",
        markerId: "url(#ci360-arrow-primary)",
        dashed: false,
      };
    case "Runs on":
    case "Hosted on":
      return {
        color: "var(--discovery)",
        markerId: "url(#ci360-arrow-discovery)",
        dashed: false,
      };
    case "Connects to":
      return {
        color: "var(--text-muted)",
        markerId: "url(#ci360-arrow-muted)",
        dashed: true,
      };
    default:
      return {
        color: "var(--text-secondary)",
        markerId: "url(#ci360-arrow-secondary)",
        dashed: false,
      };
  }
}

export function GraphEdge({
  edge,
  zoom,
  isHighlighted,
  isDimmed,
  isImpactActive,
  prefersReducedMotion,
  entranceDelayMs,
}: GraphEdgeProps) {
  const [hovered, setHovered] = useState(false);
  const style = getEdgeStyle(edge.relationshipType);
  const strokeColor = isImpactActive ? "var(--danger)" : style.color;
  const markerEnd = isImpactActive ? "url(#ci360-arrow-danger)" : style.markerId;

  const showLabel = hovered || zoom > 1.2;
  const labelText =
    edge.count > 1
      ? `${edge.relationshipType} (${edge.count})`
      : edge.relationshipType;
  const pillWidth = Math.max(66, labelText.length * 6.2 + 16);

  return (
    <g
      className="ci360-edge-anim transition-opacity duration-200"
      style={{
        opacity: isDimmed ? 0.2 : hovered || isHighlighted ? 1 : 0.72,
        animationDelay: `${entranceDelayMs}ms`,
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Wide invisible hit target for easy hovering */}
      <path d={edge.path} fill="none" stroke="transparent" strokeWidth={14} />

      {/* Main Edge Stroke */}
      <path
        d={edge.path}
        fill="none"
        stroke={strokeColor}
        strokeWidth={hovered || isHighlighted ? 2.1 : 1.5}
        strokeDasharray={style.dashed ? "5 4" : undefined}
        strokeLinecap="round"
        markerEnd={markerEnd}
        filter={hovered || isHighlighted ? "url(#ci360-glow)" : undefined}
      />

      {/* Animated Flow Particles on Highlighted Path Only */}
      {(hovered || isHighlighted) && !prefersReducedMotion && (
        <path
          d={edge.path}
          fill="none"
          stroke={strokeColor}
          strokeWidth={2.2}
          strokeDasharray="4 10"
          strokeLinecap="round"
          className="ci360-flow-particles"
        />
      )}

      {/* Duplicate / Bi-directional Count Badge */}
      {edge.count > 1 && !showLabel && (
        <g transform={`translate(${edge.labelX}, ${edge.labelY})`}>
          <circle
            r="9"
            fill="var(--raised)"
            stroke="var(--border-strong)"
            strokeWidth="1"
          />
          <text
            textAnchor="middle"
            dominantBaseline="central"
            fill="var(--text-default)"
            fontSize="9.5"
            fontWeight="700"
            className="font-mono"
          >
            {edge.count}
          </text>
        </g>
      )}

      {/* Pill Label ONLY on hover or when zoom > 1.2 */}
      {showLabel && (
        <g transform={`translate(${edge.labelX}, ${edge.labelY})`} className="pointer-events-none">
          <rect
            x={-pillWidth / 2}
            y={-10}
            width={pillWidth}
            height={20}
            rx={6}
            fill="var(--raised)"
            stroke="var(--border)"
            strokeWidth="1"
          />
          <text
            textAnchor="middle"
            dominantBaseline="central"
            fill="var(--text-default)"
            fontSize="10"
            fontWeight="500"
            className="font-mono"
          >
            {labelText}
          </text>
        </g>
      )}
    </g>
  );
}
