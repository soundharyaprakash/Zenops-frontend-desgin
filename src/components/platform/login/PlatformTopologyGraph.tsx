"use client";

import React, { useId } from "react";

interface TopologyNode {
  id: string;
  label: string;
  sublabel: string;
  x: number;
  y: number;
  highlighted?: boolean;
}

const CENTER_NODE = {
  id: "control-plane",
  label: "Control Plane",
  sublabel: "Global Orchestrator",
  x: 260,
  y: 165,
};

const SPOKE_NODES: TopologyNode[] = [
  { id: "acme", label: "Acme Corp", sublabel: "Tenant · Enterprise", x: 92, y: 66 },
  { id: "zendev", label: "ZenDev", sublabel: "Tenant · Active", x: 428, y: 66, highlighted: true },
  { id: "apigw", label: "API Gateway", sublabel: "Edge Ingress", x: 76, y: 244 },
  { id: "ire", label: "IRE Engine", sublabel: "Reconciliation", x: 260, y: 284 },
  { id: "cmdb", label: "CMDB Graph", sublabel: "Topology Store", x: 444, y: 244 },
];

export function PlatformTopologyGraph() {
  const uid = useId().replace(/:/g, "");
  const gradId = `cp-grad-${uid}`;
  const glowId = `cp-glow-${uid}`;

  return (
    <div className="relative max-w-[430px] rounded-card border border-white/10 bg-[#0B1222]/90 p-3 shadow-raised overflow-hidden">
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "radial-gradient(circle at 50% 48%, rgba(31, 107, 255, 0.35), transparent 65%)",
        }}
        aria-hidden="true"
      />

      <svg
        viewBox="0 0 520 336"
        className="w-full max-h-[195px] xl:max-h-[225px] h-auto relative z-10"
        role="img"
        aria-label="ZenOps Control Plane topology connecting Acme Corp, ZenDev, API Gateway, IRE Engine, and CMDB Graph"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1F6BFF" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#19C8F0" stopOpacity="0.9" />
          </linearGradient>
          <filter id={glowId} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Dashed Connectors + Pulsing Particles */}
        {SPOKE_NODES.map((node, index) => {
          const pathId = `edge-${uid}-${node.id}`;
          const d = `M ${CENTER_NODE.x} ${CENTER_NODE.y} L ${node.x} ${node.y}`;
          const dur = `${2.6 + index * 0.35}s`;
          const begin = `${index * 0.4}s`;

          return (
            <g key={node.id}>
              <path
                id={pathId}
                d={d}
                fill="none"
                stroke={node.highlighted ? "#FFFFFF" : "#4B8AFF"}
                strokeOpacity={node.highlighted ? 0.55 : 0.4}
                strokeWidth={node.highlighted ? 1.75 : 1.35}
                strokeDasharray="5 5"
              />
              <circle
                r="3.2"
                fill={node.highlighted ? "#FFFFFF" : "#19C8F0"}
                className="motion-reduce:hidden"
              >
                <animateMotion dur={dur} begin={begin} repeatCount="indefinite" path={d} />
              </circle>
            </g>
          );
        })}

        {/* Spoke Nodes */}
        {SPOKE_NODES.map((node) => {
          const boxW = 126;
          const boxH = 44;
          const rx = node.x - boxW / 2;
          const ry = node.y - boxH / 2;

          return (
            <g key={node.id} filter={node.highlighted ? `url(#${glowId})` : undefined}>
              <rect
                x={rx}
                y={ry}
                width={boxW}
                height={boxH}
                rx="10"
                fill={node.highlighted ? "#162442" : "#111726"}
                stroke={node.highlighted ? "#FFFFFF" : "rgba(148, 163, 184, 0.28)"}
                strokeWidth={node.highlighted ? 1.6 : 1}
              />
              <circle
                cx={rx + 13}
                cy={node.y - 6}
                r="3.5"
                fill={node.highlighted ? "#3EF2B5" : "#4B8AFF"}
              />
              <text
                x={rx + 23}
                y={node.y - 3}
                fill="#F8FAFC"
                fontSize="11.5"
                fontWeight="600"
                fontFamily="Inter, sans-serif"
              >
                {node.label}
              </text>
              <text
                x={rx + 13}
                y={node.y + 12}
                fill={node.highlighted ? "#CBD5E1" : "#94A3B8"}
                fontSize="9.5"
                fontFamily="Geist Mono, monospace"
              >
                {node.sublabel}
              </text>
            </g>
          );
        })}

        {/* Center Control Plane Node */}
        <g filter={`url(#${glowId})`}>
          <circle
            cx={CENTER_NODE.x}
            cy={CENTER_NODE.y}
            r="48"
            fill="none"
            stroke="#1F6BFF"
            strokeOpacity="0.35"
            strokeWidth="1.5"
            className="motion-reduce:hidden"
          >
            <animate
              attributeName="r"
              values="46;54;46"
              dur="3.2s"
              repeatCount="indefinite"
            />
            <animate
              attributeName="stroke-opacity"
              values="0.45;0.1;0.45"
              dur="3.2s"
              repeatCount="indefinite"
            />
          </circle>
          <circle
            cx={CENTER_NODE.x}
            cy={CENTER_NODE.y}
            r="42"
            fill={`url(#${gradId})`}
            stroke="#FFFFFF"
            strokeOpacity="0.6"
            strokeWidth="1.5"
          />
          <text
            x={CENTER_NODE.x}
            y={CENTER_NODE.y - 4}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#FFFFFF"
            fontSize="11.5"
            fontWeight="700"
            fontFamily="Inter, sans-serif"
          >
            {CENTER_NODE.label}
          </text>
          <text
            x={CENTER_NODE.x}
            y={CENTER_NODE.y + 11}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="rgba(255,255,255,0.85)"
            fontSize="8.5"
            fontFamily="Geist Mono, monospace"
          >
            5 SPOKES
          </text>
        </g>
      </svg>

      <div className="mt-1.5 pt-1.5 border-t border-white/10 flex items-center justify-between text-[10px] text-[#94A3B8]">
        <span className="inline-flex items-center gap-1.5 font-mono">
          <span className="w-2 h-2 rounded-full bg-[#3EF2B5] animate-pulse motion-reduce:animate-none" />
          Topology: LIVE
        </span>
        <span className="font-mono">Multi-Tenant Control Plane</span>
      </div>
    </div>
  );
}
