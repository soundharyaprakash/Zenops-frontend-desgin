"use client";

import React, { memo } from "react";
import { Handle, Position, NodeProps, EdgeProps, getBezierPath, BaseEdge, EdgeLabelRenderer } from "@xyflow/react";
import { useTimezone } from "@/lib/timezone/timezone-context";
import {
  Activity,
  Briefcase,
  Cloud,
  Cpu,
  Database,
  GitMerge,
  Layers,
  Radio,
  Server,
  ShieldCheck,
  UserCheck,
  Boxes,
} from "lucide-react";
import {
  RuleClassNodeModel,
  RuleEdgeStyleKind,
  RuleHubNodeModel,
  RuleServiceNodeModel,
  RuleSourceNodeModel,
} from "@/lib/cmdb/ruleImpactGraph";
import { cn } from "@/lib/utils";

function getSourceIcon(name: string) {
  const lower = name.toLowerCase();
  if (lower.includes("aws") || lower.includes("azure") || lower.includes("cloud")) {
    return <Cloud className="w-5 h-5 text-primary" />;
  }
  if (lower.includes("kubernetes") || lower.includes("container")) {
    return <Layers className="w-5 h-5 text-brand-cyan" />;
  }
  if (lower.includes("dynatrace") || lower.includes("falcon") || lower.includes("crowdstrike")) {
    return <Activity className="w-5 h-5 text-emerald-500" />;
  }
  if (lower.includes("network") || lower.includes("snmp")) {
    return <Radio className="w-5 h-5 text-warning" />;
  }
  if (lower.includes("manual")) {
    return <UserCheck className="w-5 h-5 text-text-secondary" />;
  }
  return <Database className="w-5 h-5 text-brand-blue" />;
}

function getClassIcon(ciClass: string) {
  switch (ciClass) {
    case "Server/VM":
      return <Server className="w-5 h-5 text-brand-cyan" />;
    case "Container/Pod":
      return <Layers className="w-5 h-5 text-brand-cyan" />;
    case "Database":
      return <Database className="w-5 h-5 text-emerald-500" />;
    case "Application":
      return <Boxes className="w-5 h-5 text-brand-blue" />;
    case "Network Device":
      return <Radio className="w-5 h-5 text-warning" />;
    case "Security Devices":
      return <ShieldCheck className="w-5 h-5 text-warning" />;
    case "Business Service":
    case "Service Offering":
      return <Briefcase className="w-5 h-5 text-primary" />;
    default:
      return <Cpu className="w-5 h-5 text-text-secondary" />;
  }
}

export interface RuleSourceNodePropsData {
  model: RuleSourceNodeModel;
  isSelected: boolean;
  isFaded: boolean;
  onSelectSource: (sourceId: string) => void;
}

export const RuleSourceNode = memo(function RuleSourceNode({ data }: NodeProps) {
  useTimezone();
  const d = data as unknown as RuleSourceNodePropsData;
  const { model, isSelected, isFaded, onSelectSource } = d;

  const isFailed = model.healthStatus === "Failed";
  const isLate = model.healthStatus === "Late" || model.healthStatus === "Needs Review";

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onSelectSource(model.id);
      }}
      className={cn(
        "group relative flex flex-col items-center select-none cursor-pointer transition-all duration-200",
        isFaded && "opacity-30 hover:opacity-100"
      )}
      style={{ width: 152 }}
    >
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        className="!w-2.5 !h-2.5 !-right-1.5 !bg-surface !border-2 !border-border-strong !rounded-full"
      />

      <div
        className={cn(
          "w-full rounded-xl p-2.5 bg-surface dark:bg-raised border-2 transition-all shadow-card flex items-center gap-2.5 relative",
          isSelected
            ? "border-primary ring-4 ring-primary/20 shadow-glass-hover"
            : "border-border-strong hover:border-primary/70"
        )}
      >
        <div className="w-9 h-9 rounded-lg bg-sunken border border-border flex items-center justify-center shrink-0">
          {getSourceIcon(model.name)}
        </div>
        <div className="min-w-0 flex-1 text-left">
          <p className="text-[11px] font-semibold text-text-default leading-tight line-clamp-2" title={model.name}>
            {model.name}
          </p>
          <p className="text-[10px] text-text-muted font-mono mt-0.5 flex items-center gap-1">
            <span
              className={cn(
                "w-1.5 h-1.5 rounded-full inline-block",
                isFailed
                  ? "bg-danger"
                  : isLate
                  ? "bg-warning"
                  : model.edgeStyle === "manual"
                  ? "bg-text-muted"
                  : "bg-success"
              )}
            />
            <span>{model.healthStatus || "Active"}</span>
          </p>
        </div>

        {/* Rank badge matching U1/U2 hop badge position */}
        <div
          className={cn(
            "absolute -top-2 -right-2 px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold shadow-sm border",
            model.rank === 1
              ? "bg-primary text-white border-primary"
              : "bg-surface dark:bg-overlay text-text-default border-border-strong"
          )}
          title={`Source Precedence Rank #${model.rank}`}
        >
          {model.rank}
        </div>
      </div>
    </div>
  );
});

export interface RuleHubNodePropsData {
  model: RuleHubNodeModel;
  isFaded: boolean;
}

export const RuleHubNode = memo(function RuleHubNode({ data }: NodeProps) {
  useTimezone();
  const { model, isFaded } = data as unknown as RuleHubNodePropsData;

  return (
    <div
      className={cn(
        "relative select-none transition-all duration-200",
        isFaded && "opacity-40"
      )}
      style={{ width: 224 }}
    >
      <Handle
        type="target"
        position={Position.Left}
        id="left"
        className="!w-3 !h-3 !-left-1.5 !bg-surface !border-2 !border-primary !rounded-full"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        className="!w-3 !h-3 !-right-1.5 !bg-surface !border-2 !border-primary !rounded-full"
      />

      <div className="rounded-2xl p-3 bg-surface dark:bg-raised border-2 border-primary ring-4 ring-primary/15 shadow-raised space-y-2 relative">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
              <GitMerge className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[11px] font-bold text-primary">
                  {model.ruleId}
                </span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-sunken border border-border text-text-secondary font-medium">
                  {model.ciClass}
                </span>
              </div>
              <p className="text-xs font-bold text-text-default leading-tight line-clamp-1 mt-0.5" title={model.name}>
                {model.name}
              </p>
            </div>
          </div>
        </div>

        {/* Identification Keys rendered in configured order */}
        <div className="pt-1.5 border-t border-border/70">
          <span className="text-[9px] uppercase tracking-wider font-bold text-text-muted block mb-1">
            Identification Keys (Order)
          </span>
          {model.identificationKeys.length === 0 ? (
            <span className="text-[10px] text-warning italic">All CIs in class (no key filter)</span>
          ) : (
            <div className="flex flex-wrap gap-1">
              {model.identificationKeys.map((key, idx) => (
                <span
                  key={key}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sunken border border-border text-[10px] font-mono text-text-default"
                >
                  <span className="text-primary font-bold">{idx + 1}</span>
                  <span>{key}</span>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between text-[10px] text-text-muted pt-1 border-t border-border/50">
          <span>{model.mergeAction}</span>
          <span className={model.active ? "text-success font-semibold" : "text-text-muted"}>
            {model.active ? "Active" : "Disabled"}
          </span>
        </div>

        {/* HUB Pill Badge */}
        <div className="absolute -top-2.5 -right-2 px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-primary text-white shadow-sm">
          HUB
        </div>
      </div>
    </div>
  );
});

export interface RuleClassNodePropsData {
  model: RuleClassNodeModel;
  isSelected: boolean;
  isFaded: boolean;
  onSelectClass: () => void;
}

export const RuleClassNode = memo(function RuleClassNode({ data }: NodeProps) {
  useTimezone();
  const { model, isSelected, isFaded, onSelectClass } =
    data as unknown as RuleClassNodePropsData;

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onSelectClass();
      }}
      className={cn(
        "group relative select-none cursor-pointer transition-all duration-200",
        isFaded && "opacity-30 hover:opacity-100"
      )}
      style={{ width: 176 }}
    >
      <Handle
        type="target"
        position={Position.Left}
        id="left"
        className="!w-2.5 !h-2.5 !-left-1.5 !bg-surface !border-2 !border-border-strong !rounded-full"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        className="!w-2.5 !h-2.5 !-right-1.5 !bg-surface !border-2 !border-border-strong !rounded-full"
      />

      <div
        className={cn(
          "rounded-xl p-2.5 bg-surface dark:bg-raised border-2 shadow-card transition-all space-y-2 relative",
          isSelected
            ? "border-primary ring-4 ring-primary/20 shadow-glass-hover"
            : "border-border-strong hover:border-primary/70"
        )}
      >
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-sunken border border-border flex items-center justify-center shrink-0">
            {getClassIcon(model.ciClass)}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-text-default truncate">{model.ciClass}</p>
            <p className="text-[10px] text-text-muted">Click to inspect CIs</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1 pt-1.5 border-t border-border/60 text-center">
          <div className="rounded bg-sunken px-1 py-1">
            <span className="font-mono font-bold text-xs text-text-default block tabular-nums">
              {model.matchedCount}
            </span>
            <span className="text-[9px] text-text-muted block">Matched</span>
          </div>
          <div className="rounded bg-sunken px-1 py-1">
            <span className="font-mono font-bold text-xs text-primary block tabular-nums">
              {model.wouldUpdateCount}
            </span>
            <span className="text-[9px] text-text-muted block">Updates</span>
          </div>
          <div className="rounded bg-sunken px-1 py-1">
            <span
              className={cn(
                "font-mono font-bold text-xs block tabular-nums",
                model.needsReviewCount > 0 ? "text-warning" : "text-success"
              )}
            >
              {model.needsReviewCount}
            </span>
            <span className="text-[9px] text-text-muted block">Review</span>
          </div>
        </div>

        <div className="absolute -top-2 -right-2 px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold bg-blue-600 text-white shadow-sm">
          D1
        </div>
      </div>
    </div>
  );
});

export interface RuleServiceNodePropsData {
  model: RuleServiceNodeModel;
  isFaded: boolean;
}

export const RuleServiceNode = memo(function RuleServiceNode({ data }: NodeProps) {
  useTimezone();
  const { model, isFaded } = data as unknown as RuleServiceNodePropsData;

  return (
    <div
      className={cn(
        "relative select-none transition-all duration-200",
        isFaded && "opacity-30"
      )}
      style={{ width: 164 }}
    >
      <Handle
        type="target"
        position={Position.Left}
        id="left"
        className="!w-2.5 !h-2.5 !-left-1.5 !bg-surface !border-2 !border-border-strong !rounded-full"
      />

      <div className="rounded-xl p-2.5 bg-surface dark:bg-raised border-2 border-border-strong shadow-card space-y-1.5 relative">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
            <Briefcase className="w-4 h-4 text-primary" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-text-default truncate" title={model.name}>
              {model.name}
            </p>
            <p className="text-[10px] text-text-muted font-mono truncate">
              {model.ciId} &bull; {model.impactedByCount} CI{model.impactedByCount === 1 ? "" : "s"}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between text-[10px] text-text-secondary pt-1 border-t border-border/50">
          <span className="truncate">{model.criticality.split(" - ")[0]}</span>
          <span className="inline-flex items-center gap-1 text-success shrink-0">
            <ShieldCheck className="w-3 h-3" />
            Service
          </span>
        </div>

        <div className="absolute -top-2 -right-2 px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold bg-blue-600 text-white shadow-sm">
          D2
        </div>
      </div>
    </div>
  );
});

export interface RuleImpactEdgePropsData {
  edgeStyle: RuleEdgeStyleKind;
  label: string;
  isHighlighted: boolean;
  isFaded: boolean;
}

export const RuleImpactEdge = memo(function RuleImpactEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps) {
  useTimezone();
  const { edgeStyle, label, isHighlighted, isFaded } =
    (data as unknown as RuleImpactEdgePropsData) || {
      edgeStyle: "discovered",
      label: "",
      isHighlighted: false,
      isFaded: false,
    };

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  // Reuse legend convention:
  // solid = manual | dashed animated = discovered | dotted = pending review / conflict
  const stroke =
    edgeStyle === "review"
      ? "#F59E0B"
      : edgeStyle === "discovered"
      ? "#3B82F6"
      : "#64748B";
  const strokeDasharray =
    edgeStyle === "review"
      ? "3 3"
      : edgeStyle === "discovered"
      ? "6 4"
      : undefined;
  const markerEnd =
    edgeStyle === "review"
      ? "url(#marker-arrow-stale)"
      : edgeStyle === "discovered"
      ? "url(#marker-arrow-blue)"
      : "url(#marker-arrow-default)";

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          stroke,
          strokeWidth: isHighlighted ? 3.5 : 2,
          strokeDasharray,
          opacity: isFaded ? 0.2 : isHighlighted ? 1 : 0.85,
          transition: "opacity 200ms ease, stroke-width 200ms ease",
        }}
        className={cn(edgeStyle === "discovered" && "animate-flow-dash")}
      />

      {label && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: "none",
            }}
            className={cn(
              "px-1.5 py-0.5 rounded-full text-[9px] font-mono font-medium bg-surface/95 dark:bg-overlay/95 border shadow-2xs transition-opacity",
              isHighlighted
                ? "border-primary text-primary font-bold"
                : "border-border text-text-secondary",
              isFaded && "opacity-25"
            )}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});
