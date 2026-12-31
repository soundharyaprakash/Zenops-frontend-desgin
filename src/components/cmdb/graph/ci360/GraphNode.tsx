"use client";

import React from "react";
import {
  Boxes,
  Cloud,
  Database,
  Laptop,
  Layers,
  Network,
  Radio,
  Server,
  Shield,
} from "lucide-react";
import type { CIClass } from "@/types/cmdb";
import type { LayoutGraphNode } from "@/lib/cmdb/graphLayout";

export interface GraphNodeProps {
  node: LayoutGraphNode;
  isSelected: boolean;
  isHovered: boolean;
  isHighlighted: boolean;
  isDimmed: boolean;
  impactHop?: number; // 0 = failed root, 1+ = impacted hop
  prefersReducedMotion: boolean;
  entranceDelayMs: number;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onClick: () => void;
  onDoubleClick: () => void;
  onKeyDown: (e: React.KeyboardEvent<SVGGElement>) => void;
}

function getClassAccent(ciClass: CIClass): string {
  switch (ciClass) {
    case "Business Service":
    case "Service Offering":
      return "var(--discovery)";
    case "Application":
      return "var(--primary)";
    case "Database":
      return "var(--brand-cyan)";
    case "Cloud Resource":
      return "var(--info)";
    case "Security Devices":
      return "var(--danger)";
    default:
      return "var(--success)";
  }
}

function getStatusVisual(status: string): {
  color: string;
  label: string;
  pulse: boolean;
} {
  switch (status) {
    case "Operational":
      return { color: "var(--success)", label: "healthy", pulse: false };
    case "Degraded":
    case "Maintenance":
      return { color: "var(--warning)", label: "degraded", pulse: true };
    case "Non-operational":
    case "Offline":
      return { color: "var(--danger)", label: "down", pulse: true };
    default:
      return { color: "var(--neutral)", label: "unknown", pulse: false };
  }
}

function renderClassIcon(ciClass: CIClass, color: string) {
  const props = { width: 14, height: 14, color, strokeWidth: 2 };
  switch (ciClass) {
    case "Server/VM":
      return <Server {...props} />;
    case "Database":
      return <Database {...props} />;
    case "Cloud Resource":
      return <Cloud {...props} />;
    case "Network Device":
    case "Network":
      return <Radio {...props} />;
    case "Security Devices":
      return <Shield {...props} />;
    case "Endpoint":
      return <Laptop {...props} />;
    case "Business Service":
    case "Service Offering":
      return <Layers {...props} />;
    case "Container/Pod":
      return <Boxes {...props} />;
    default:
      return <Network {...props} />;
  }
}

function truncateText(value: string, maxChars: number): { text: string; truncated: boolean } {
  if (value.length <= maxChars) return { text: value, truncated: false };
  return { text: `${value.slice(0, maxChars - 1)}…`, truncated: true };
}

function shortEnv(env: string): string {
  if (env === "Production") return "Prod";
  if (env === "Development") return "Dev";
  if (env === "DR / Disaster Recovery") return "DR";
  return env;
}

export function GraphNode({
  node,
  isSelected,
  isHovered,
  isHighlighted,
  isDimmed,
  impactHop,
  prefersReducedMotion,
  entranceDelayMs,
  onMouseEnter,
  onMouseLeave,
  onClick,
  onDoubleClick,
  onKeyDown,
}: GraphNodeProps) {
  const { width, height, isFocus } = node;
  const classAccent = getClassAccent(node.ciClass);
  const statusVis = getStatusVisual(node.operationalStatus);
  const nameFit = truncateText(node.name, isFocus ? 22 : 20);
  const envLabel = shortEnv(node.environment);

  const isFailedRoot = impactHop === 0;
  const isImpactedHop1 = impactHop === 1;
  const isImpactedHop2Plus = typeof impactHop === "number" && impactHop >= 2;

  const strokeColor = isFailedRoot || isImpactedHop1
    ? "var(--danger)"
    : isImpactedHop2Plus
    ? "var(--warning)"
    : isFocus || isSelected || isHovered || isHighlighted
    ? "var(--primary)"
    : "var(--border-strong)";

  const fillColor = isFailedRoot
    ? "var(--danger-bg)"
    : isImpactedHop1
    ? "var(--danger-bg)"
    : isImpactedHop2Plus
    ? "var(--warning-bg)"
    : "var(--surface)";

  const ariaLabel = node.isCollapsedGroup
    ? `${node.name}, click to expand`
    : `${node.name}, ${node.ciClass}, ${statusVis.label}, ${node.dependentCount} dependents`;

  return (
    <g
      data-ci-node={node.id}
      tabIndex={0}
      role="button"
      aria-label={ariaLabel}
      transform={`translate(${node.x}, ${node.y + (isHovered ? -2 : 0)})`}
      className="cursor-pointer outline-none transition-opacity duration-200"
      style={{
        opacity: isDimmed ? 0.25 : 1,
      }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick();
      }}
      onKeyDown={onKeyDown}
    >
      <g
        className="ci360-node-anim"
        style={{ animationDelay: `${entranceDelayMs}ms` }}
      >
      <title>{node.name}</title>

      {/* Focus soft glow ring (hairline, NO black border) */}
      {(isFocus || isSelected || isHovered) && (
        <rect
          x={-3}
          y={-3}
          width={width + 6}
          height={height + 6}
          rx={14}
          fill="none"
          stroke={isFailedRoot ? "var(--danger)" : "var(--primary)"}
          strokeOpacity={isFocus ? 0.35 : 0.28}
          strokeWidth={1.5}
          filter="url(#ci360-glow)"
        />
      )}

      {/* Main Card Surface */}
      <rect
        x={0}
        y={0}
        width={width}
        height={height}
        rx={12}
        fill={fillColor}
        stroke={strokeColor}
        strokeWidth={isFocus || isSelected || isHovered ? 1.5 : 1}
      />

      {/* Left 3px Color Tick by CI Class */}
      <rect
        x={0}
        y={8}
        width={3}
        height={height - 16}
        rx={1.5}
        fill={isFailedRoot ? "var(--danger)" : classAccent}
      />

      {/* Icon Tile */}
      <rect
        x={12}
        y={isFocus ? 14 : 12}
        width={28}
        height={28}
        rx={8}
        fill={isFocus ? "var(--primary)" : classAccent}
        fillOpacity={isFocus ? 1 : 0.12}
      />
      <g transform={`translate(${19}, ${isFocus ? 21 : 19})`}>
        {renderClassIcon(node.ciClass, isFocus ? "var(--surface)" : classAccent)}
      </g>

      {/* Line 1: Name (13px font-medium) */}
      <text
        x={48}
        y={isFocus ? 22 : 20}
        fill="var(--text-default)"
        fontSize="13"
        fontWeight="500"
        className="font-sans"
      >
        {nameFit.text}
      </text>

      {/* FOCUS Chip */}
      {isFocus && (
        <g transform={`translate(${width - 62}, 8)`}>
          <rect
            width={44}
            height={16}
            rx={5}
            fill="var(--info-bg)"
            stroke="var(--primary)"
            strokeOpacity={0.3}
            strokeWidth={0.75}
          />
          <text
            x={22}
            y={8}
            textAnchor="middle"
            dominantBaseline="central"
            fill="var(--primary)"
            fontSize="8.5"
            fontWeight="700"
            className="font-mono"
          >
            FOCUS
          </text>
        </g>
      )}

      {/* Line 2: CI Class (11px muted) */}
      <text
        x={48}
        y={isFocus ? 38 : 35}
        fill="var(--text-muted)"
        fontSize="11"
        fontWeight="500"
      >
        {node.ciClass}
      </text>

      {/* Line 3: Env Chip + Dependent Blast-Radius Badge */}
      {!node.isCollapsedGroup && (
        <g transform={`translate(48, ${isFocus ? 48 : 44})`}>
          <rect width={38} height={14} rx={4} fill="var(--sunken)" />
          <text
            x={19}
            y={7}
            textAnchor="middle"
            dominantBaseline="central"
            fill="var(--text-secondary)"
            fontSize="9"
            fontWeight="500"
            className="font-mono"
          >
            {envLabel}
          </text>

          {/* Criticality Dot */}
          <circle
            cx={47}
            cy={7}
            r={2.8}
            fill={
              node.businessCriticality.includes("Tier 0") ||
              node.businessCriticality.includes("Tier 1")
                ? "var(--danger)"
                : node.businessCriticality.includes("Tier 2")
                ? "var(--warning)"
                : "var(--neutral)"
            }
          />

          {/* Blast-Radius Dependent Count Badge */}
          {node.dependentCount > 0 && (
            <g transform="translate(56, 0)">
              <rect width={44} height={14} rx={4} fill="var(--info-bg)" />
              <text
                x={22}
                y={7}
                textAnchor="middle"
                dominantBaseline="central"
                fill="var(--primary)"
                fontSize="8.5"
                fontWeight="600"
                className="font-mono"
              >
                {node.dependentCount} dep
              </text>
            </g>
          )}
        </g>
      )}

      {/* Top-Right Status Dot (pulse-soft on red/amber) */}
      <g transform={`translate(${width - 11}, 12)`}>
        {statusVis.pulse && !prefersReducedMotion && (
          <circle
            r={5.5}
            fill={statusVis.color}
            fillOpacity={0.3}
            className="animate-ping"
          />
        )}
        <circle
          r={3.5}
          fill={statusVis.color}
          stroke="var(--surface)"
          strokeWidth={1.25}
        />
      </g>
      </g>
    </g>
  );
}
