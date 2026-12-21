"use client";

import React, { memo, useState } from "react";
import {
  EdgeProps,
  getBezierPath,
  EdgeLabelRenderer,
  BaseEdge,
  useViewport,
} from "@xyflow/react";
import {
  Server,
  Clock,
  AlertTriangle,
  Zap,
  ArrowRight,
  Database,
  Cloud,
} from "lucide-react";
import { CIRelationship, RelationshipType } from "@/types/cmdb";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { getEdgeBaseColor, getCriticalityStrokeWidth } from "./graph-theme";
import { cn } from "@/lib/utils";

export interface CustomCIEdgeData {
  relationship: CIRelationship;
  isUpstreamImpacted: boolean;
  isDownstreamImpacted: boolean;
  isChaosActive?: boolean;
  isChaosFailedEdge?: boolean;
  graphMode: "all" | "upstream" | "downstream";
  isFaded: boolean;
  isHighlighted: boolean;
  onEdgeClick: (rel: CIRelationship) => void;
}

export const CustomCIEdge = memo(function CustomCIEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  data,
  markerEnd,
}: EdgeProps) {
  const { formatDateTime } = useTimezone();
  const edgeData = data as unknown as CustomCIEdgeData;
  const {
    relationship,
    isUpstreamImpacted,
    isDownstreamImpacted,
    isChaosActive,
    isChaosFailedEdge,
    graphMode,
    isFaded,
    isHighlighted,
    onEdgeClick,
  } = edgeData;

  const [isHovered, setIsHovered] = useState(false);
  const { zoom } = useViewport();
  const showLabel = isHovered || isHighlighted || zoom >= 0.6;

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const isStale =
    relationship.status === "stale" ||
    (relationship.lastSeen &&
      Date.now() - new Date(relationship.lastSeen).getTime() > 30 * 24 * 60 * 60 * 1000);

  const isPending =
    relationship.status === "pending-review" || relationship.status === "pending";

  const relType = relationship.relationshipType;

  // Determine edge stroke color (during Chaos simulation, failed paths turn animated red hop-by-hop)
  let strokeColor = getEdgeBaseColor(relType);
  let strokeDasharray = undefined as string | undefined;
  let isAnimatedFlow = false;

  if (isChaosFailedEdge) {
    strokeColor = "#EF4444"; // red-500
    strokeDasharray = "6 4";
    isAnimatedFlow = true;
  } else if (!isChaosActive && isUpstreamImpacted && (graphMode === "all" || graphMode === "upstream")) {
    strokeColor = "#EF4444"; // red-500
    strokeDasharray = "6 4";
    isAnimatedFlow = true;
  } else if (!isChaosActive && isDownstreamImpacted && (graphMode === "all" || graphMode === "downstream")) {
    strokeColor = "#3B82F6"; // blue-500
    strokeDasharray = "6 4";
    isAnimatedFlow = true;
  } else if (isStale) {
    strokeColor = "#F59E0B"; // amber-500
    strokeDasharray = "5 3";
  } else if (isPending) {
    strokeColor = "#94A3B8"; // slate-400
    strokeDasharray = "4 4";
  } else if (relType === "Runs on" || relType === "Hosted on") {
    strokeDasharray = "6 3";
  } else if (relType === "Connects to") {
    strokeDasharray = "3 3";
  }

  const baseStrokeWidth = getCriticalityStrokeWidth(relationship.criticalityWeight);
  const strokeWidth = isHovered || isHighlighted ? baseStrokeWidth + 1.5 : baseStrokeWidth;

  // Extract protocol/port if present in notes or relType
  let portLabel = "";
  if (relType === "Connects to" && relationship.notes) {
    const match = relationship.notes.match(/(?:TCP|UDP|Port|port)\s*[:#]?\s*(\d+)/i);
    if (match) {
      portLabel = `TCP ${match[1]}`;
    }
  }

  return (
    <>
      {/* Invisible wider path for effortless hover & click */}
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={20}
        className="cursor-pointer"
        onClick={() => onEdgeClick(relationship)}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      />

      {/* Visible Bezier Edge */}
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={
          relType === "Contains"
            ? "url(#marker-diamond)"
            : isChaosFailedEdge || (!isChaosActive && isUpstreamImpacted)
            ? "url(#marker-arrow-red)"
            : !isChaosActive && isDownstreamImpacted
            ? "url(#marker-arrow-blue)"
            : isPending
            ? "url(#marker-arrow-pending)"
            : isStale
            ? "url(#marker-arrow-stale)"
            : "url(#marker-arrow-default)"
        }
        style={{
          ...style,
          stroke: strokeColor,
          strokeWidth,
          strokeDasharray,
          opacity: isFaded ? 0.2 : isHovered ? 1 : 0.85,
          transition: "stroke 300ms ease, stroke-width 200ms ease, opacity 200ms ease",
        }}
        className={cn(isAnimatedFlow && "animate-flow-dash")}
      />

      {/* Edge Label on Bezier Midpoint (hidden below 60% zoom unless hovered/highlighted) */}
      {showLabel && (
        <EdgeLabelRenderer>
        <div
          style={{
            position: "absolute",
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: "all",
          }}
          className={cn(
            "transition-all duration-200 cursor-pointer z-20",
            isFaded && "opacity-25"
          )}
          onClick={() => onEdgeClick(relationship)}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          {/* Label Pill */}
          <div
            className={cn(
              "px-2 py-0.5 rounded-full text-[10px] font-mono font-medium flex items-center gap-1 shadow-sm border transition-all",
              "bg-surface/95 dark:bg-[#111726]/95 backdrop-blur-md",
              isHovered
                ? "border-primary text-primary scale-110 shadow-glass"
                : isUpstreamImpacted && graphMode === "upstream"
                ? "border-red-500 text-red-400"
                : isDownstreamImpacted && graphMode === "downstream"
                ? "border-blue-500 text-blue-400"
                : "border-border text-text-secondary"
            )}
          >
            {relType === "Runs on" && <Server className="w-2.5 h-2.5 text-purple-400" />}
            {relType === "Hosted on" && <Cloud className="w-2.5 h-2.5 text-teal-400" />}
            {isStale && <AlertTriangle className="w-2.5 h-2.5 text-amber-500" />}
            {isPending && <Clock className="w-2.5 h-2.5 text-amber-400" />}

            <span>{portLabel || relType}</span>

            {isStale && (
              <span className="px-1 py-0.2 rounded text-[8px] bg-amber-500/20 text-amber-400 font-bold">
                Stale
              </span>
            )}
            {isPending && (
              <span className="px-1 py-0.2 rounded text-[8px] bg-slate-500/20 text-slate-300 font-bold">
                Review
              </span>
            )}
          </div>

          {/* Interactive Tooltip on Hover */}
          {isHovered && (
            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 p-2 rounded-lg bg-raised/95 border border-border shadow-xl backdrop-blur-md text-[11px] whitespace-nowrap z-50 pointer-events-none min-w-[180px] text-left animate-fade-in-up">
              <div className="font-bold text-text-default flex items-center justify-between gap-2 border-b border-border/50 pb-1">
                <span>{relType}</span>
                <span className="font-mono text-[9px] text-text-muted">{relationship.criticalityWeight}</span>
              </div>
              <div className="space-y-0.5 pt-1 text-[10px] text-text-muted">
                <p>
                  <span className="text-text-secondary">From:</span> {relationship.parentCiName}
                </p>
                <p>
                  <span className="text-text-secondary">To:</span> {relationship.childCiName}
                </p>
                <p>
                  <span className="text-text-secondary">Source:</span>{" "}
                  {relationship.source === "discovered" ? "Discovered (AI)" : "Manual"}
                </p>
                {relationship.lastSeen && (
                  <p>
                    <span className="text-text-secondary">Last Seen:</span>{" "}
                    {formatDateTime(relationship.lastSeen, { style: "date" })}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </EdgeLabelRenderer>
      )}
    </>
  );
});
