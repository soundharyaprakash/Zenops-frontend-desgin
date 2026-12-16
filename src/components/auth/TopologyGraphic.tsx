"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Database, Network, ShieldCheck, Zap, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type TopologyNodeId =
  | "ingress"
  | "api-gw"
  | "auth"
  | "aurora"
  | "redis"
  | "payments";

export interface TopologyNode {
  id: TopologyNodeId;
  label: string;
  kind: "anchor" | "service";
  x: number;
  y: number;
  width?: number;
  height?: number;
  radius?: number;
  icon?: LucideIcon;
  accent?: "primary" | "cyan" | "emerald" | "amber";
  entranceDelayMs: number;
}

export interface TopologyEdge {
  id: string;
  from: TopologyNodeId;
  to: TopologyNodeId;
  path: string;
  packetDurationSec: number;
  packetBeginSec: number;
  drawDelayMs: number;
}

const TOPOLOGY_NODES: readonly TopologyNode[] = [
  {
    id: "ingress",
    label: "INGRESS",
    kind: "anchor",
    x: 62,
    y: 105,
    radius: 34,
    accent: "primary",
    entranceDelayMs: 0,
  },
  {
    id: "api-gw",
    label: "API-GW",
    kind: "service",
    x: 160,
    y: 32,
    width: 104,
    height: 42,
    icon: Network,
    accent: "primary",
    entranceDelayMs: 90,
  },
  {
    id: "auth",
    label: "AUTH",
    kind: "service",
    x: 160,
    y: 136,
    width: 104,
    height: 42,
    icon: ShieldCheck,
    accent: "emerald",
    entranceDelayMs: 140,
  },
  {
    id: "aurora",
    label: "AURORA",
    kind: "service",
    x: 308,
    y: 32,
    width: 104,
    height: 42,
    icon: Database,
    accent: "cyan",
    entranceDelayMs: 200,
  },
  {
    id: "redis",
    label: "REDIS",
    kind: "service",
    x: 308,
    y: 136,
    width: 104,
    height: 42,
    icon: Zap,
    accent: "amber",
    entranceDelayMs: 250,
  },
  {
    id: "payments",
    label: "PAYMENTS",
    kind: "anchor",
    x: 478,
    y: 105,
    radius: 36,
    accent: "primary",
    entranceDelayMs: 320,
  },
] as const;

const TOPOLOGY_EDGES: readonly TopologyEdge[] = [
  {
    id: "edge-ingress-apigw",
    from: "ingress",
    to: "api-gw",
    path: "M 94 93 C 122 82, 128 53, 160 53",
    packetDurationSec: 2.6,
    packetBeginSec: 0,
    drawDelayMs: 60,
  },
  {
    id: "edge-ingress-auth",
    from: "ingress",
    to: "auth",
    path: "M 94 117 C 122 128, 128 157, 160 157",
    packetDurationSec: 2.8,
    packetBeginSec: 0.7,
    drawDelayMs: 100,
  },
  {
    id: "edge-apigw-aurora",
    from: "api-gw",
    to: "aurora",
    path: "M 264 53 C 282 53, 290 53, 308 53",
    packetDurationSec: 2.2,
    packetBeginSec: 0.35,
    drawDelayMs: 160,
  },
  {
    id: "edge-auth-redis",
    from: "auth",
    to: "redis",
    path: "M 264 157 C 282 157, 290 157, 308 157",
    packetDurationSec: 2.4,
    packetBeginSec: 1.05,
    drawDelayMs: 190,
  },
  {
    id: "edge-apigw-redis",
    from: "api-gw",
    to: "redis",
    path: "M 264 61 C 286 61, 286 149, 308 149",
    packetDurationSec: 3.1,
    packetBeginSec: 1.4,
    drawDelayMs: 220,
  },
  {
    id: "edge-auth-aurora",
    from: "auth",
    to: "aurora",
    path: "M 264 149 C 286 149, 286 61, 308 61",
    packetDurationSec: 3.2,
    packetBeginSec: 0.2,
    drawDelayMs: 240,
  },
  {
    id: "edge-aurora-payments",
    from: "aurora",
    to: "payments",
    path: "M 412 53 C 428 53, 434 82, 445 93",
    packetDurationSec: 2.5,
    packetBeginSec: 0.9,
    drawDelayMs: 290,
  },
  {
    id: "edge-redis-payments",
    from: "redis",
    to: "payments",
    path: "M 412 157 C 428 157, 434 128, 445 117",
    packetDurationSec: 2.7,
    packetBeginSec: 1.65,
    drawDelayMs: 320,
  },
] as const;

interface BlastRadiusResult {
  highlightedNodes: Set<TopologyNodeId>;
  highlightedEdges: Set<string>;
  dependsOnCount: number;
  impactsCount: number;
}

function computeBlastRadius(targetId: TopologyNodeId): BlastRadiusResult {
  const highlightedNodes = new Set<TopologyNodeId>([targetId]);
  const highlightedEdges = new Set<string>();

  // Upstream BFS
  const upQueue: TopologyNodeId[] = [targetId];
  const upVisited = new Set<TopologyNodeId>([targetId]);
  while (upQueue.length > 0) {
    const curr = upQueue.shift()!;
    for (const edge of TOPOLOGY_EDGES) {
      if (edge.to === curr) {
        highlightedEdges.add(edge.id);
        highlightedNodes.add(edge.from);
        if (!upVisited.has(edge.from)) {
          upVisited.add(edge.from);
          upQueue.push(edge.from);
        }
      }
    }
  }

  // Downstream BFS
  const downQueue: TopologyNodeId[] = [targetId];
  const downVisited = new Set<TopologyNodeId>([targetId]);
  while (downQueue.length > 0) {
    const curr = downQueue.shift()!;
    for (const edge of TOPOLOGY_EDGES) {
      if (edge.from === curr) {
        highlightedEdges.add(edge.id);
        highlightedNodes.add(edge.to);
        if (!downVisited.has(edge.to)) {
          downVisited.add(edge.to);
          downQueue.push(edge.to);
        }
      }
    }
  }

  const dependsOnCount = TOPOLOGY_EDGES.filter((e) => e.to === targetId).length;
  const impactsCount = TOPOLOGY_EDGES.filter((e) => e.from === targetId).length;

  return {
    highlightedNodes,
    highlightedEdges,
    dependsOnCount,
    impactsCount,
  };
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const handler = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  return reduced;
}

const ACCENT_CLASSES: Record<NonNullable<TopologyNode["accent"]>, string> = {
  primary: "text-primary bg-primary/10",
  cyan: "text-brand-cyan bg-brand-cyan/10",
  emerald: "text-success bg-success-bg",
  amber: "text-warning bg-warning-bg",
};

export function TopologyGraphic({ className }: { className?: string }) {
  const [hoveredNodeId, setHoveredNodeId] = useState<TopologyNodeId | null>(null);
  const prefersReducedMotion = usePrefersReducedMotion();

  const blastRadius = useMemo(() => {
    if (!hoveredNodeId) return null;
    return computeBlastRadius(hoveredNodeId);
  }, [hoveredNodeId]);

  const hoveredNode = useMemo(
    () => TOPOLOGY_NODES.find((n) => n.id === hoveredNodeId) || null,
    [hoveredNodeId]
  );

  const tooltipText =
    hoveredNode && blastRadius
      ? `${hoveredNode.label} · Depends on ${blastRadius.dependsOnCount} · Impacts ${blastRadius.impactsCount}`
      : null;

  return (
    <div
      className={cn(
        "relative w-full max-w-full overflow-hidden p-3 sm:p-4 rounded-xl bg-sunken/70 border border-border/80 shadow-subtle",
        className
      )}
    >
      <style>{`
        @keyframes topology-node-in {
          0% { opacity: 0; transform: scale(0.92); }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes topology-edge-draw {
          0% { stroke-dashoffset: 240; opacity: 0; }
          100% { stroke-dashoffset: 0; opacity: 1; }
        }
        @keyframes topology-halo-pulse {
          0%, 100% { opacity: 0.28; transform: scale(1); }
          50% { opacity: 0.6; transform: scale(1.07); }
        }
        .topology-node-anim {
          animation: topology-node-in 380ms cubic-bezier(0.16, 1, 0.3, 1) both;
          transform-box: fill-box;
          transform-origin: center;
        }
        .topology-edge-anim {
          stroke-dasharray: 240;
          animation: topology-edge-draw 560ms cubic-bezier(0.16, 1, 0.3, 1) both;
        }
        .topology-halo-anim {
          animation: topology-halo-pulse 3s ease-in-out infinite;
          transform-box: fill-box;
          transform-origin: center;
        }
        @media (prefers-reduced-motion: reduce) {
          .topology-node-anim,
          .topology-edge-anim,
          .topology-halo-anim {
            animation: none !important;
            stroke-dasharray: none !important;
            opacity: 1 !important;
            transform: none !important;
          }
        }
      `}</style>

      {/* Subtle radial ambient glow behind graphic */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          background:
            "radial-gradient(circle at 50% 45%, rgba(31, 107, 255, 0.10), transparent 70%)",
        }}
      />

      {/* Hover blast-radius tooltip */}
      <div className="relative z-10 min-h-[22px] mb-1 flex items-center justify-end">
        {tooltipText ? (
          <div
            role="status"
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-surface/95 border border-primary/30 text-[11px] font-mono text-default shadow-subtle animate-fade-in-down"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-primary" />
            <span>{tooltipText}</span>
          </div>
        ) : (
          <span className="text-[10px] font-mono text-muted/80">
            Hover a node to inspect blast radius
          </span>
        )}
      </div>

      <svg
        viewBox="0 0 540 210"
        preserveAspectRatio="xMidYMid meet"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Service topology: ingress to API gateway and auth, to Aurora and Redis, to payments"
        className="relative z-10 w-full h-auto block select-none"
        onMouseLeave={() => setHoveredNodeId(null)}
      >
        <title>
          Live service topology diagram connecting INGRESS to API-GW and AUTH, to AURORA and REDIS, and to PAYMENTS
        </title>

        <defs>
          {/* Subtle grid pattern */}
          <pattern id="topology-grid" width="18" height="18" patternUnits="userSpaceOnUse">
            <path
              d="M 18 0 L 0 0 0 18"
              fill="none"
              stroke="currentColor"
              strokeWidth="0.6"
              className="text-border/60"
            />
          </pattern>

          {/* Default edge gradient (blue -> cyan) */}
          <linearGradient id="topology-edge-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.45" />
            <stop offset="100%" stopColor="var(--brand-cyan)" stopOpacity="0.55" />
          </linearGradient>

          {/* Highlighted edge gradient */}
          <linearGradient id="topology-edge-active" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="1" />
            <stop offset="100%" stopColor="var(--brand-cyan)" stopOpacity="1" />
          </linearGradient>

          {/* Soft glow filter for anchor rings and packets */}
          <filter id="topology-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Faint background grid */}
        <rect x="0" y="0" width="540" height="210" rx="8" fill="url(#topology-grid)" opacity="0.55" />

        {/* Cubic-bezier edges + animated data packets */}
        <g>
          {TOPOLOGY_EDGES.map((edge) => {
            const isHighlighted = blastRadius ? blastRadius.highlightedEdges.has(edge.id) : false;
            const isDimmed = blastRadius ? !isHighlighted : false;

            return (
              <g
                key={edge.id}
                className="transition-opacity duration-200"
                style={{ opacity: isDimmed ? 0.22 : 1 }}
              >
                <path
                  id={edge.id}
                  d={edge.path}
                  stroke={
                    isHighlighted
                      ? "url(#topology-edge-active)"
                      : "url(#topology-edge-grad)"
                  }
                  strokeWidth={isHighlighted ? 2.4 : 1.75}
                  strokeLinecap="round"
                  className="topology-edge-anim transition-all duration-200"
                  style={{ animationDelay: `${edge.drawDelayMs}ms` }}
                  filter={isHighlighted ? "url(#topology-glow)" : undefined}
                />

                {!prefersReducedMotion && (
                  <circle
                    r={isHighlighted ? 3.1 : 2.3}
                    fill="var(--brand-cyan)"
                    filter="url(#topology-glow)"
                    opacity={isDimmed ? 0 : 0.95}
                  >
                    <animateMotion
                      dur={`${edge.packetDurationSec}s`}
                      begin={`${edge.packetBeginSec}s`}
                      repeatCount="indefinite"
                      rotate="auto"
                    >
                      <mpath href={`#${edge.id}`} />
                    </animateMotion>
                  </circle>
                )}
              </g>
            );
          })}
        </g>

        {/* Topology Nodes */}
        <g>
          {TOPOLOGY_NODES.map((node) => {
            const isHovered = hoveredNodeId === node.id;
            const isHighlighted = blastRadius ? blastRadius.highlightedNodes.has(node.id) : false;
            const isDimmed = blastRadius ? !isHighlighted : false;

            if (node.kind === "anchor") {
              const r = node.radius ?? 34;
              const healthX = node.x + r * 0.72;
              const healthY = node.y - r * 0.72;
              const isPayments = node.id === "payments";

              return (
                <g
                  key={node.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`${node.label} node`}
                  className="topology-node-anim cursor-pointer outline-none transition-opacity duration-200"
                  style={{
                    animationDelay: `${node.entranceDelayMs}ms`,
                    opacity: isDimmed ? 0.25 : 1,
                  }}
                  onMouseEnter={() => setHoveredNodeId(node.id)}
                  onFocus={() => setHoveredNodeId(node.id)}
                  onBlur={() => setHoveredNodeId(null)}
                >
                  {/* Slow pulsing outer halo */}
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={r + 8}
                    className="topology-halo-anim fill-primary/10 stroke-primary/25"
                    strokeWidth="1"
                  />
                  {/* Soft glow ring */}
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={r + 3.5}
                    className={cn(
                      "transition-all duration-200",
                      isHighlighted || isHovered
                        ? "stroke-primary/60 fill-primary/10"
                        : "stroke-primary/20 fill-transparent"
                    )}
                    strokeWidth="1.5"
                    filter={isHighlighted ? "url(#topology-glow)" : undefined}
                  />
                  {/* Anchor circle */}
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={r}
                    className={cn(
                      "fill-surface transition-all duration-200",
                      isPayments && "fill-surface",
                      isHighlighted || isHovered ? "stroke-primary" : "stroke-primary/80"
                    )}
                    strokeWidth={isHighlighted ? 2.4 : 2}
                  />
                  {isPayments && (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={r - 1}
                      className="fill-primary/10 pointer-events-none"
                    />
                  )}
                  <text
                    x={node.x}
                    y={node.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="currentColor"
                    className={cn(
                      "font-mono font-bold tracking-tight pointer-events-none",
                      isPayments || isHighlighted ? "text-primary" : "text-default"
                    )}
                    style={{ fontSize: "10.5px" }}
                  >
                    {node.label}
                  </text>
                  {/* Health dot */}
                  <circle
                    cx={healthX}
                    cy={healthY}
                    r="4"
                    fill="var(--success)"
                    className="stroke-surface"
                    strokeWidth="1.5"
                  />
                </g>
              );
            }

            const w = node.width ?? 104;
            const h = node.height ?? 42;
            const Icon = node.icon;
            const accentClass = ACCENT_CLASSES[node.accent ?? "primary"];

            return (
              <g
                key={node.id}
                tabIndex={0}
                role="button"
                aria-label={`${node.label} service node`}
                className="topology-node-anim cursor-pointer outline-none transition-opacity duration-200"
                style={{
                  animationDelay: `${node.entranceDelayMs}ms`,
                  opacity: isDimmed ? 0.25 : 1,
                }}
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onFocus={() => setHoveredNodeId(node.id)}
                onBlur={() => setHoveredNodeId(null)}
              >
                <rect
                  x={node.x}
                  y={node.y}
                  width={w}
                  height={h}
                  rx="10"
                  className={cn(
                    "fill-surface transition-all duration-200",
                    isHighlighted || isHovered
                      ? "stroke-primary"
                      : "stroke-border-strong"
                  )}
                  strokeWidth={isHighlighted || isHovered ? 2 : 1.25}
                  filter={isHighlighted ? "url(#topology-glow)" : undefined}
                />

                {/* Icon badge + Monospace label via foreignObject for crisp Lucide rendering */}
                <foreignObject x={node.x} y={node.y} width={w} height={h} className="pointer-events-none">
                  <div className="w-full h-full flex items-center gap-2 px-2.5">
                    {Icon && (
                      <span
                        className={cn(
                          "w-6 h-6 rounded-md flex items-center justify-center shrink-0",
                          isHighlighted ? "bg-primary/15 text-primary" : accentClass
                        )}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                    )}
                    <span
                      className={cn(
                        "font-mono font-semibold text-[11px] tracking-tight truncate",
                        isHighlighted ? "text-primary" : "text-default"
                      )}
                    >
                      {node.label}
                    </span>
                  </div>
                </foreignObject>

                {/* Health dot */}
                <circle
                  cx={node.x + w - 8}
                  cy={node.y + 8}
                  r="3"
                  fill="var(--success)"
                  className="stroke-surface"
                  strokeWidth="1.25"
                />
              </g>
            );
          })}
        </g>
      </svg>

      {/* Footer status bar */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mt-2 pt-2 border-t border-border/50 text-[11px] text-muted font-mono">
        <span className="inline-flex items-center gap-2">
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          <span>Topology: LIVE</span>
        </span>
        <span className="text-success font-semibold">Zero Critical Incidents</span>
      </div>
    </div>
  );
}
