"use client";

import React, { memo } from "react";
import { Handle, Position, NodeProps } from "@xyflow/react";
import {
  Database,
  Server,
  Cloud,
  Layers,
  Radio,
  Boxes,
  Briefcase,
  Cpu,
  Shield,
  Activity,
  AlertTriangle,
} from "lucide-react";
import { CIItem, CIClass } from "@/types/cmdb";
import { cn } from "@/lib/utils";
import { useTimezone } from "@/lib/timezone/timezone-context";

export interface CustomCINodeData {
  ci: CIItem;
  isSelected: boolean;
  isFaded: boolean;
  isHovered: boolean;
  hopBadge?: {
    type: "upstream" | "downstream" | "hub";
    label: string;
  };
  hasSevereRisk?: boolean;
  isSpof?: boolean;
  isChaosTarget?: boolean;
  isChaosImpacted?: boolean;
  isChaosRipple?: boolean;
  isChaosDownService?: boolean;
  graphMode: "all" | "upstream" | "downstream";
  onNodeClick: (id: string) => void;
  onNodeMouseEnter: (id: string) => void;
  onNodeMouseLeave: (id: string) => void;
}

function getClassIcon(ciClass: CIClass) {
  const iconProps = { className: "w-6 h-6 shrink-0 transition-transform duration-200" };
  switch (ciClass) {
    case "Business Service":
    case "Service Offering":
      return <Briefcase {...iconProps} className="w-6 h-6 text-primary" />;
    case "Application":
    case "SaaS Subscription":
      return <Boxes {...iconProps} className="w-6 h-6 text-brand-blue" />;
    case "Container/Pod":
      return <Layers {...iconProps} className="w-6 h-6 text-brand-cyan" />;
    case "Server/VM":
      return <Server {...iconProps} className="w-6 h-6 text-brand-cyan" />;
    case "Database":
      return <Database {...iconProps} className="w-6 h-6 text-emerald-400" />;
    case "Network Device":
      return <Radio {...iconProps} className="w-6 h-6 text-warning" />;
    case "Security Devices":
      return <Shield {...iconProps} className="w-6 h-6 text-warning" />;
    case "Cloud Resource":
      return <Cloud {...iconProps} className="w-6 h-6 text-amber-400" />;
    default:
      return <Cpu {...iconProps} className="w-6 h-6 text-slate-400" />;
  }
}

function getStatusIndicatorColor(status: string) {
  switch (status) {
    case "Operational":
      return "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]";
    case "Degraded":
      return "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.7)]";
    case "Maintenance":
      return "bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.7)]";
    case "Offline":
    case "Non-operational":
      return "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.7)]";
    default:
      return "bg-emerald-500";
  }
}

export const CustomCINode = memo(function CustomCINode({ data }: NodeProps) {
  useTimezone();
  const nodeData = data as unknown as CustomCINodeData;
  const {
    ci,
    isSelected,
    isFaded,
    isHovered,
    hopBadge,
    hasSevereRisk,
    isSpof,
    isChaosTarget,
    isChaosImpacted,
    isChaosRipple,
    isChaosDownService,
  } = nodeData;

  const isInactive =
    ci.operationalStatus === "Offline" ||
    ci.operationalStatus === "Non-operational" ||
    ci.lifecycleStatus === "Retired" ||
    ci.lifecycleStatus === "Disposed" ||
    (ci as any).status === "inactive";

  const isUpstream = hopBadge?.type === "upstream";
  const isDownstream = hopBadge?.type === "downstream";

  return (
    <div
      onClick={() => nodeData.onNodeClick(ci.id)}
      onMouseEnter={() => nodeData.onNodeMouseEnter(ci.id)}
      onMouseLeave={() => nodeData.onNodeMouseLeave(ci.id)}
      className={cn(
        "group relative flex flex-col items-center select-none cursor-pointer outline-none transition-all duration-300",
        isFaded && "opacity-25 grayscale-[70%] hover:opacity-100 hover:grayscale-0",
        isInactive && "opacity-50 grayscale"
      )}
      style={{ width: 120 }}
    >
      {/* ------------------------------------------------------------------- */}
      {/* REACT FLOW CONNECTION HANDLES (n8n Ports) */}
      {/* ------------------------------------------------------------------- */}
      <Handle
        type="target"
        position={Position.Left}
        id="left"
        className="!w-3 !h-3 !-left-1.5 !bg-surface !border-2 !border-border-strong hover:!border-primary !rounded-full transition-colors"
        style={{ top: 32 }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        className="!w-3 !h-3 !-right-1.5 !bg-surface !border-2 !border-border-strong hover:!border-primary !rounded-full transition-colors"
        style={{ top: 32 }}
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        className="!w-2.5 !h-2.5 !bottom-10 !bg-surface !border-2 !border-border-strong hover:!border-primary !rounded-full transition-colors"
      />

      {/* ------------------------------------------------------------------- */}
      {/* N8N-STYLE ROUNDED SQUARE NODE CARD */}
      {/* ------------------------------------------------------------------- */}
      <div
        className={cn(
          "w-16 h-16 rounded-2xl flex items-center justify-center relative transition-all duration-300",
          "bg-[#111726] dark:bg-[#111726] border-2",
          // Base Border & Background (Chaos overrides take top priority)
          isChaosTarget
            ? "border-red-500 bg-red-500/25 ring-4 ring-red-500/50 shadow-[0_0_28px_rgba(239,68,68,0.75)] scale-110 animate-pulse"
            : isChaosImpacted
            ? "border-red-500 bg-red-500/20 ring-2 ring-red-500/45 shadow-[0_0_22px_rgba(239,68,68,0.55)]"
            : isSelected
            ? "border-primary bg-primary/10 ring-4 ring-primary/40 shadow-[0_0_24px_rgba(31,107,255,0.45)] scale-105"
            : isUpstream
            ? "border-red-500 bg-red-500/10 ring-2 ring-red-500/40 shadow-[0_0_18px_rgba(239,68,68,0.35)]"
            : isDownstream
            ? "border-blue-500 bg-blue-500/10 ring-2 ring-blue-500/40 shadow-[0_0_18px_rgba(59,130,246,0.35)]"
            : "border-border-strong hover:border-primary/80 hover:bg-[#161F33] hover:shadow-glass-hover",
          // Pulse on severe blast radius or active source
          hasSevereRisk && isSelected && !isChaosTarget && "animate-pulse",
          isChaosRipple && "animate-pulse-ripple"
        )}
      >
        {/* Expanding Ripple Overlay on Chaos Cascade */}
        {isChaosRipple && (
          <span
            aria-hidden="true"
            className="absolute -inset-1.5 rounded-2xl border-2 border-red-500 animate-ping opacity-75 pointer-events-none"
          />
        )}

        {/* Subtle Inner Glass Sheen */}
        <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-white/10 to-transparent pointer-events-none" />

        {/* Center Class Icon */}
        <div className="transform group-hover:scale-110 transition-transform duration-200">
          {getClassIcon(ci.ciClass)}
        </div>

        {/* Status Indicator Dot (Top Left) */}
        <div
          className={cn(
            "absolute top-1.5 left-1.5 w-2 h-2 rounded-full",
            isChaosTarget || isChaosImpacted
              ? "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]"
              : getStatusIndicatorColor(ci.operationalStatus)
          )}
          title={`Status: ${isChaosTarget || isChaosImpacted ? "SIMULATED FAILURE" : ci.operationalStatus}`}
        />

        {/* Blinking DOWN Badge for Tier 0 Business Services during Chaos */}
        {isChaosDownService && (
          <div
            className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-mono font-extrabold tracking-wider shadow-md animate-pulse whitespace-nowrap z-10"
            title="Business Service interrupted during failure simulation"
          >
            DOWN
          </div>
        )}

        {/* Hop Badge (Top Right) */}
        {hopBadge && (
          <div
            className={cn(
              "absolute -top-2 -right-2 px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold shadow-md",
              isChaosTarget || isChaosImpacted
                ? "bg-red-600 text-white"
                : hopBadge.type === "upstream"
                ? "bg-red-500 text-white"
                : hopBadge.type === "downstream"
                ? "bg-blue-600 text-white"
                : "bg-primary text-white"
            )}
          >
            {hopBadge.label}
          </div>
        )}

        {/* SPOF Warning Badge (Bottom Edge) */}
        {isSpof && (
          <div
            className="absolute -bottom-2 left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 text-[8.5px] font-bold tracking-tight shadow-md whitespace-nowrap"
            title="Single Point of Failure (SPOF)"
          >
            <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
            <span>SPOF</span>
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------------- */}
      {/* LABELS BELOW THE NODE (n8n Style) */}
      {/* ------------------------------------------------------------------- */}
      <div className="mt-2 text-center w-full px-1">
        {/* Primary CI Name Label */}
        <p
          className={cn(
            "text-xs font-semibold leading-tight truncate transition-colors",
            isSelected
              ? "text-primary font-bold"
              : isUpstream
              ? "text-red-400 font-bold"
              : isDownstream
              ? "text-blue-400 font-bold"
              : "text-text-default group-hover:text-primary",
            isInactive && "line-through text-text-muted"
          )}
          title={ci.name}
        >
          {ci.name}
        </p>

        {/* Small Grey Sub-Label (CI id · Class + Inactive indicator) */}
        <p className="text-[10px] text-text-muted font-mono leading-tight truncate mt-0.5">
          {ci.id} &bull; {ci.ciClass}
          {isInactive && (
            <span className="ml-1 text-amber-400 font-sans font-medium">(Inactive)</span>
          )}
        </p>
      </div>
    </div>
  );
});
