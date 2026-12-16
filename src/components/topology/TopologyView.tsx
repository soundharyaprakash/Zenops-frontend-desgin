"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Boxes,
  Cloud,
  Database,
  ExternalLink,
  Filter,
  GitFork,
  Layers,
  Network,
  Plus,
  Radio,
  RotateCcw,
  Server,
  Shield,
  Sparkles,
  Crosshair,
} from "lucide-react";
import {
  CIClass,
  CriticalityWeight,
  DirectionType,
  RelationshipType,
} from "@/types/cmdb";
import { useCMDB } from "@/context/cmdb-context";
import {
  getCiRelationships,
  type TopologyDepth,
  type TopologyDirection,
  type TopologyEdgeItem,
  type TopologyNodeItem,
} from "@/lib/topology/getCiRelationships";
import { RelationshipGraph } from "@/components/cmdb/RelationshipGraph";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Lozenge, OperationalBadge } from "@/components/ui/Lozenge";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";

export interface TopologyViewProps {
  mode: "global" | "ci";
  focusCiId?: string;
  depth?: TopologyDepth;
  onFocusChange?: (ciId: string) => void;
}

const RELATIONSHIP_TYPE_OPTIONS: RelationshipType[] = [
  "Depends on",
  "Runs on",
  "Hosted on",
  "Connects to",
  "Contains",
  "Backs up",
  "Used by",
  "Owned by",
  "Provides to",
  "Managed by",
];

function getClassIcon(ciClass: CIClass) {
  switch (ciClass) {
    case "Server/VM":
      return Server;
    case "Database":
      return Database;
    case "Cloud Resource":
      return Cloud;
    case "Network Device":
    case "Network":
      return Radio;
    case "Security Devices":
      return Shield;
    case "Business Service":
    case "Service Offering":
      return Layers;
    case "Container/Pod":
      return Boxes;
    default:
      return Network;
  }
}

interface PositionedNode extends TopologyNodeItem {
  x: number;
  y: number;
  width: number;
  height: number;
}

function computeBlastSet(
  targetId: string,
  edges: TopologyEdgeItem[]
): { nodes: Set<string>; edges: Set<string> } {
  const nodes = new Set<string>([targetId]);
  const edgeIds = new Set<string>();

  const upQ = [targetId];
  const upSeen = new Set([targetId]);
  while (upQ.length > 0) {
    const curr = upQ.shift()!;
    for (const e of edges) {
      if (e.target === curr) {
        edgeIds.add(e.id);
        nodes.add(e.source);
        if (!upSeen.has(e.source)) {
          upSeen.add(e.source);
          upQ.push(e.source);
        }
      }
    }
  }

  const downQ = [targetId];
  const downSeen = new Set([targetId]);
  while (downQ.length > 0) {
    const curr = downQ.shift()!;
    for (const e of edges) {
      if (e.source === curr) {
        edgeIds.add(e.id);
        nodes.add(e.target);
        if (!downSeen.has(e.target)) {
          downSeen.add(e.target);
          downQ.push(e.target);
        }
      }
    }
  }

  return { nodes, edges: edgeIds };
}

function TopologySkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading topology">
      <div className="h-14 rounded-xl bg-sunken border border-border" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 h-80 rounded-xl bg-sunken border border-border" />
        <div className="lg:col-span-5 h-80 rounded-xl bg-sunken border border-border" />
      </div>
    </div>
  );
}

export function TopologyView({
  mode,
  focusCiId,
  depth: initialDepth = 1,
  onFocusChange,
}: TopologyViewProps) {
  if (mode === "global") {
    return <RelationshipGraph initialFocusCiId={focusCiId} />;
  }

  return (
    <CiScopedTopologyView
      focusCiId={focusCiId || ""}
      initialDepth={initialDepth}
      onFocusChange={onFocusChange}
    />
  );
}

function CiScopedTopologyView({
  focusCiId,
  initialDepth,
  onFocusChange,
}: {
  focusCiId: string;
  initialDepth: TopologyDepth;
  onFocusChange?: (ciId: string) => void;
}) {
  const router = useRouter();
  const { cis, relationships, activeTenant, isLoaded, canEdit, addRelationship } = useCMDB();

  const [activeFocusId, setActiveFocusId] = useState<string>(focusCiId);
  const [depth, setDepth] = useState<TopologyDepth>(initialDepth);
  const [direction, setDirection] = useState<TopologyDirection>("both");
  const [selectedTypes, setSelectedTypes] = useState<RelationshipType[]>([]);
  const [maxNodes, setMaxNodes] = useState<number>(60);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Add relationship modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newRelType, setNewRelType] = useState<RelationshipType>("Depends on");
  const [newRelDirection, setNewRelDirection] = useState<"upstream" | "downstream">("upstream");
  const [newTargetCiId, setNewTargetCiId] = useState<string>("");
  const [newCriticality, setNewCriticality] = useState<CriticalityWeight>("High");

  useEffect(() => {
    setActiveFocusId(focusCiId);
    setDepth(initialDepth);
    setDirection("both");
    setSelectedTypes([]);
    setMaxNodes(60);
    setHoveredNodeId(null);
    setSelectedNodeId(null);
  }, [focusCiId, initialDepth]);

  const result = useMemo(
    () =>
      getCiRelationships(activeFocusId, {
        cis,
        relationships,
        activeTenant,
        depth,
        direction,
        types: selectedTypes,
        maxNodes,
      }),
    [activeFocusId, cis, relationships, activeTenant, depth, direction, selectedTypes, maxNodes]
  );

  // Layout nodes into columns by hop (-3..-1 left, 0 center, +1..+3 right)
  const layout = useMemo(() => {
    const columns = new Map<number, TopologyNodeItem[]>();
    for (const node of result.nodes) {
      const list = columns.get(node.hop) ?? [];
      list.push(node);
      columns.set(node.hop, list);
    }

    const sortedHops = Array.from(columns.keys()).sort((a, b) => a - b);
    const maxRows = Math.max(1, ...Array.from(columns.values()).map((c) => c.length));

    const colSpacing = 220;
    const rowSpacing = 68;
    const paddingX = 40;
    const paddingY = 36;
    const width = Math.max(660, paddingX * 2 + Math.max(1, sortedHops.length - 1) * colSpacing + 180);
    const height = Math.max(260, paddingY * 2 + maxRows * rowSpacing);

    const positioned: PositionedNode[] = [];
    const nodePosMap = new Map<string, PositionedNode>();

    sortedHops.forEach((hop, colIdx) => {
      const colNodes = columns.get(hop) || [];
      const colX =
        sortedHops.length === 1
          ? width / 2
          : paddingX + 85 + (colIdx * (width - paddingX * 2 - 170)) / Math.max(1, sortedHops.length - 1);
      const totalColHeight = colNodes.length * rowSpacing;
      const startY = (height - totalColHeight) / 2 + rowSpacing / 2;

      colNodes.forEach((node, rowIdx) => {
        const isFocus = node.role === "focus";
        const w = isFocus ? 176 : 154;
        const h = isFocus ? 56 : 46;
        const pos: PositionedNode = {
          ...node,
          x: colX - w / 2,
          y: startY + rowIdx * rowSpacing - h / 2,
          width: w,
          height: h,
        };
        positioned.push(pos);
        nodePosMap.set(node.id, pos);
      });
    });

    return { width, height, nodes: positioned, nodePosMap };
  }, [result.nodes]);

  const blastHighlight = useMemo(() => {
    const target = hoveredNodeId || selectedNodeId;
    if (!target) return null;
    return computeBlastSet(target, result.edges);
  }, [hoveredNodeId, selectedNodeId, result.edges]);

  const hoveredNode = useMemo(
    () => result.nodes.find((n) => n.id === hoveredNodeId) || null,
    [hoveredNodeId, result.nodes]
  );

  const selectedNode = useMemo(
    () => result.nodes.find((n) => n.id === selectedNodeId) || null,
    [selectedNodeId, result.nodes]
  );

  const allRelationshipRows = useMemo(
    () => [...result.upstream, ...result.downstream],
    [result.upstream, result.downstream]
  );

  const candidateTargets = useMemo(
    () => cis.filter((c) => c.id !== activeFocusId && (!activeTenant || c.company === activeTenant)),
    [cis, activeFocusId, activeTenant]
  );

  const handleToggleType = (relType: RelationshipType) => {
    setSelectedTypes((prev) =>
      prev.includes(relType) ? prev.filter((t) => t !== relType) : [...prev, relType]
    );
  };

  const handleMakeFocus = (ciId: string) => {
    setActiveFocusId(ciId);
    setSelectedNodeId(null);
    setHoveredNodeId(null);
    onFocusChange?.(ciId);
  };

  const handleCreateRelationship = (e: React.FormEvent) => {
    e.preventDefault();
    if (!result.focusCi || !newTargetCiId) return;
    const targetCi = cis.find((c) => c.id === newTargetCiId);
    if (!targetCi) return;

    const parentCi = newRelDirection === "upstream" ? targetCi : result.focusCi;
    const childCi = newRelDirection === "upstream" ? result.focusCi : targetCi;

    addRelationship({
      parentCiId: parentCi.id,
      parentCiName: parentCi.name,
      parentCiClass: parentCi.ciClass,
      childCiId: childCi.id,
      childCiName: childCi.name,
      childCiClass: childCi.ciClass,
      relationshipType: newRelType,
      direction: (newRelDirection === "upstream" ? "Upstream" : "Downstream") as DirectionType,
      criticalityWeight: newCriticality,
      source: "manual",
      status: "active",
    });

    setAddModalOpen(false);
    setNewTargetCiId("");
  };

  if (!isLoaded) {
    return <TopologySkeleton />;
  }

  if (!result.focusCi) {
    return (
      <Card className="bg-surface border-border">
        <CardContent className="py-10 text-center text-sm text-text-muted">
          Configuration Item <span className="font-mono font-semibold">{activeFocusId}</span> was not found in {activeTenant}.
        </CardContent>
      </Card>
    );
  }

  const focusCi = result.focusCi;
  const hoverDepsIn = hoveredNode
    ? result.edges.filter((e) => e.target === hoveredNode.id).length
    : 0;
  const hoverImpactsOut = hoveredNode
    ? result.edges.filter((e) => e.source === hoveredNode.id).length
    : 0;

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {/* Top Summary Strip & Full Topology Link */}
      <div className="p-3.5 rounded-xl bg-surface border border-border shadow-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Lozenge appearance="bold" variant="info">
            Focus: {focusCi.name}
          </Lozenge>
          <span className="font-mono text-text-default font-medium">
            Depends on {result.summary.dependsOnCount} &middot; Impacts {result.summary.impactsCount} &middot; Business services affected {result.summary.businessServicesAffected} &middot; {result.summary.criticality}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {activeFocusId !== focusCiId && (
            <Button
              size="xs"
              variant="secondary"
              leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
              onClick={() => handleMakeFocus(focusCiId)}
            >
              Reset to {focusCiId}
            </Button>
          )}
          <Link href={`/relationships?focus=${encodeURIComponent(activeFocusId)}`}>
            <Button
              size="xs"
              variant="primary"
              rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
            >
              Open in full Topology
            </Button>
          </Link>
        </div>
      </div>

      {/* Filter Bar: Depth (1/2/3), Direction (Upstream/Downstream/Both), Relationship Type */}
      <div className="p-3 rounded-xl bg-sunken/70 border border-border flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Depth Selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              Depth
            </span>
            <div className="inline-flex rounded-lg bg-surface border border-border p-0.5">
              {([1, 2, 3] as TopologyDepth[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDepth(d)}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-xs font-mono font-semibold transition-colors",
                    depth === d
                      ? "bg-primary text-white"
                      : "text-text-secondary hover:text-text-default hover:bg-sunken"
                  )}
                >
                  {d} {d === 1 ? "hop" : "hops"}
                </button>
              ))}
            </div>
          </div>

          {/* Direction Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              Direction
            </span>
            <div className="inline-flex rounded-lg bg-surface border border-border p-0.5">
              {(["both", "upstream", "downstream"] as TopologyDirection[]).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => setDirection(dir)}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-xs font-semibold capitalize transition-colors",
                    direction === dir
                      ? "bg-primary text-white"
                      : "text-text-secondary hover:text-text-default hover:bg-sunken"
                  )}
                >
                  {dir}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Relationship Type Filter */}
        {result.availableTypes.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-text-muted" />
            <button
              type="button"
              onClick={() => setSelectedTypes([])}
              className={cn(
                "px-2 py-0.5 rounded text-[11px] font-medium border transition-colors",
                selectedTypes.length === 0
                  ? "bg-selected text-primary border-primary/30"
                  : "bg-surface text-text-secondary border-border hover:text-text-default"
              )}
            >
              All types
            </button>
            {result.availableTypes.map((relType) => {
              const active = selectedTypes.includes(relType);
              return (
                <button
                  key={relType}
                  type="button"
                  onClick={() => handleToggleType(relType)}
                  className={cn(
                    "px-2 py-0.5 rounded text-[11px] font-medium border transition-colors",
                    active
                      ? "bg-selected text-primary border-primary/40 font-semibold"
                      : "bg-surface text-text-secondary border-border hover:text-text-default"
                  )}
                >
                  {relType}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Empty State */}
      {result.edges.length === 0 ? (
        <Card className="bg-surface border-border">
          <CardContent className="py-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-sunken border border-border mx-auto flex items-center justify-center text-text-muted">
              <GitFork className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-text-default">No relationships yet</h4>
              <p className="text-xs text-text-muted max-w-md mx-auto">
                {selectedTypes.length > 0 || direction !== "both"
                  ? "No relationships match the active direction or relationship-type filters."
                  : `${focusCi.name} (${focusCi.id}) has no upstream or downstream dependencies mapped in ${activeTenant}.`}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              {(selectedTypes.length > 0 || direction !== "both") && (
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={() => {
                    setSelectedTypes([]);
                    setDirection("both");
                  }}
                >
                  Clear filters
                </Button>
              )}
              {canEdit && (
                <Button
                  size="xs"
                  variant="primary"
                  leftIcon={<Plus className="w-3.5 h-3.5" />}
                  onClick={() => setAddModalOpen(true)}
                >
                  Add relationship
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Left: Interactive CI-Scoped SVG Graph */}
          <Card className="xl:col-span-7 bg-surface border-border overflow-hidden">
            <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-xs flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                  CI Dependency Graph ({result.nodes.length} nodes &middot; {result.edges.length} edges)
                </CardTitle>
                <CardDescription className="text-[11px]">
                  Upstream dependencies on left &middot; Focus CI centered &middot; Downstream impacts on right
                </CardDescription>
              </div>
              {hoveredNode && (
                <span className="px-2 py-0.5 rounded bg-sunken border border-primary/30 text-[11px] font-mono text-text-default">
                  {hoveredNode.name} &middot; Depends on {hoverDepsIn} &middot; Impacts {hoverImpactsOut}
                </span>
              )}
            </CardHeader>

            <CardContent className="p-3 space-y-2">
              {/* Click action bar for selected node */}
              {selectedNode && selectedNode.id !== activeFocusId && (
                <div className="px-3 py-2 rounded-lg bg-selected/60 border border-primary/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-primary">{selectedNode.name}</span>
                    <span className="text-text-muted">({selectedNode.ciClass})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="xs"
                      variant="primary"
                      leftIcon={<Crosshair className="w-3 h-3" />}
                      onClick={() => handleMakeFocus(selectedNode.id)}
                    >
                      Make focus
                    </Button>
                    <Button
                      size="xs"
                      variant="secondary"
                      rightIcon={<ExternalLink className="w-3 h-3" />}
                      onClick={() => router.push(`/cis/${selectedNode.id}`)}
                    >
                      Open CI
                    </Button>
                  </div>
                </div>
              )}

              <div className="w-full overflow-x-auto rounded-lg bg-sunken/70 border border-border/80 p-2">
                <svg
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  preserveAspectRatio="xMidYMid meet"
                  role="img"
                  aria-label={`Dependency topology centered on ${focusCi.name}`}
                  className="w-full h-auto min-w-[540px] block select-none"
                  onMouseLeave={() => setHoveredNodeId(null)}
                >
                  <title>{`CI-scoped topology for ${focusCi.name}`}</title>
                  <defs>
                    <linearGradient id="ci-topo-edge-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.5" />
                      <stop offset="100%" stopColor="var(--brand-cyan)" stopOpacity="0.65" />
                    </linearGradient>
                    <linearGradient id="ci-topo-edge-active" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity="1" />
                      <stop offset="100%" stopColor="var(--brand-cyan)" stopOpacity="1" />
                    </linearGradient>
                  </defs>

                  {/* Curved Bezier Edges */}
                  {result.edges.map((edge) => {
                    const src = layout.nodePosMap.get(edge.source);
                    const tgt = layout.nodePosMap.get(edge.target);
                    if (!src || !tgt) return null;

                    const x1 = src.x + src.width;
                    const y1 = src.y + src.height / 2;
                    const x2 = tgt.x;
                    const y2 = tgt.y + tgt.height / 2;
                    const dx = Math.max(40, Math.abs(x2 - x1) * 0.48);
                    const path = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

                    const isHighlighted = blastHighlight ? blastHighlight.edges.has(edge.id) : false;
                    const isDimmed = blastHighlight ? !isHighlighted : false;
                    const midX = (x1 + x2) / 2;
                    const midY = (y1 + y2) / 2 - 6;

                    return (
                      <g
                        key={edge.id}
                        className="transition-opacity duration-200"
                        style={{ opacity: isDimmed ? 0.22 : 1 }}
                      >
                        <path
                          d={path}
                          fill="none"
                          stroke={isHighlighted ? "url(#ci-topo-edge-active)" : "url(#ci-topo-edge-grad)"}
                          strokeWidth={isHighlighted ? 2.4 : 1.7}
                          strokeLinecap="round"
                        />
                        <text
                          x={midX}
                          y={midY}
                          textAnchor="middle"
                          fill="currentColor"
                          className="text-text-muted font-mono"
                          style={{ fontSize: "9px" }}
                        >
                          {edge.relationshipType}
                        </text>
                      </g>
                    );
                  })}

                  {/* Nodes */}
                  {layout.nodes.map((node) => {
                    const isFocus = node.role === "focus";
                    const isHighlighted = blastHighlight ? blastHighlight.nodes.has(node.id) : isFocus;
                    const isDimmed = blastHighlight ? !isHighlighted : false;
                    const Icon = getClassIcon(node.ciClass);

                    return (
                      <g
                        key={node.id}
                        tabIndex={0}
                        role="button"
                        aria-label={`${node.name} (${node.ciClass})`}
                        className="cursor-pointer outline-none transition-opacity duration-200"
                        style={{ opacity: isDimmed ? 0.25 : 1 }}
                        onMouseEnter={() => setHoveredNodeId(node.id)}
                        onClick={() => setSelectedNodeId(node.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedNodeId(node.id);
                          }
                        }}
                      >
                        {isFocus && (
                          <rect
                            x={node.x - 4}
                            y={node.y - 4}
                            width={node.width + 8}
                            height={node.height + 8}
                            rx="13"
                            className="fill-primary/10 stroke-primary/40"
                            strokeWidth="1.5"
                          />
                        )}
                        <rect
                          x={node.x}
                          y={node.y}
                          width={node.width}
                          height={node.height}
                          rx="10"
                          className={cn(
                            "fill-surface transition-colors duration-150",
                            isFocus || isHighlighted ? "stroke-primary" : "stroke-border-strong"
                          )}
                          strokeWidth={isFocus || isHighlighted ? 2 : 1.25}
                        />
                        <foreignObject
                          x={node.x}
                          y={node.y}
                          width={node.width}
                          height={node.height}
                          className="pointer-events-none"
                        >
                          <div className="w-full h-full px-2.5 flex items-center gap-2">
                            <span
                              className={cn(
                                "w-6 h-6 rounded-md flex items-center justify-center shrink-0",
                                isFocus ? "bg-primary text-white" : "bg-primary/10 text-primary"
                              )}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1">
                                <span className="font-mono font-semibold text-[10.5px] text-text-default truncate">
                                  {node.name}
                                </span>
                                {isFocus && (
                                  <span className="px-1 py-0.2 rounded bg-primary/15 text-primary text-[8px] font-bold uppercase shrink-0">
                                    Focus
                                  </span>
                                )}
                              </div>
                              <div className="text-[9px] text-text-muted truncate">{node.ciClass}</div>
                            </div>
                          </div>
                        </foreignObject>
                        {/* Health Dot */}
                        <circle
                          cx={node.x + node.width - 7}
                          cy={node.y + 7}
                          r="3.2"
                          fill={node.isHealthy ? "var(--success)" : "var(--warning)"}
                          className="stroke-surface"
                          strokeWidth="1.25"
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>

              {result.isCapped && (
                <div className="flex items-center justify-between text-xs text-text-muted px-1">
                  <span>
                    Showing {result.nodes.length} of {result.totalNodeCount} connected CIs
                  </span>
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => setMaxNodes((prev) => prev + 60)}
                  >
                    Show more
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Right: Relationship Detail Table */}
          <Card className="xl:col-span-5 bg-surface border-border">
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs">
                  Connected Relationships ({allRelationshipRows.length})
                </CardTitle>
                <CardDescription className="text-[11px]">
                  Click any CI row to open its detail page
                </CardDescription>
              </div>
              {canEdit && (
                <Button
                  size="xs"
                  variant="secondary"
                  leftIcon={<Plus className="w-3 h-3" />}
                  onClick={() => setAddModalOpen(true)}
                >
                  Add
                </Button>
              )}
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-sunken border-y border-border text-[10px] uppercase tracking-wider text-text-muted">
                    <tr>
                      <th className="py-2 px-3 font-semibold">Type</th>
                      <th className="py-2 px-3 font-semibold">CI Name</th>
                      <th className="py-2 px-3 font-semibold">Class</th>
                      <th className="py-2 px-3 font-semibold">Status</th>
                      <th className="py-2 px-3 font-semibold">Env</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {allRelationshipRows.map((row) => (
                      <tr
                        key={`${row.relationshipId}-${row.direction}`}
                        className="hover:bg-sunken/60 cursor-pointer transition-colors"
                        onClick={() => router.push(`/cis/${row.ciId}`)}
                      >
                        <td className="py-2 px-3 whitespace-nowrap">
                          <Lozenge
                            appearance="subtle"
                            variant={row.direction === "upstream" ? "neutral" : "info"}
                          >
                            {row.relationshipType}
                          </Lozenge>
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-semibold text-text-default hover:text-primary">
                            {row.ciName}
                          </div>
                          <div className="text-[10px] font-mono text-text-muted">
                            {row.ciId} &middot; {row.direction} (hop {row.hop})
                          </div>
                        </td>
                        <td className="py-2 px-3 text-text-secondary whitespace-nowrap">
                          {row.ciClass}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <OperationalBadge status={row.operationalStatus} />
                        </td>
                        <td className="py-2 px-3 text-text-muted whitespace-nowrap">
                          {row.environment}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Add Relationship Modal */}
      <Modal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title={`Add Relationship for ${focusCi.name}`}
        size="sm"
        footer={
          <ModalFooter>
            <Button size="sm" variant="secondary" onClick={() => setAddModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!newTargetCiId}
              onClick={handleCreateRelationship}
            >
              Link CI
            </Button>
          </ModalFooter>
        }
      >
        <form onSubmit={handleCreateRelationship} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-text-default mb-1">Direction</label>
            <Select
              value={newRelDirection}
              onChange={(e) => setNewRelDirection(e.target.value as "upstream" | "downstream")}
            >
              <option value="upstream">Upstream (This CI depends on target)</option>
              <option value="downstream">Downstream (Target depends on this CI)</option>
            </Select>
          </div>
          <div>
            <label className="block font-semibold text-text-default mb-1">Relationship Type</label>
            <Select
              value={newRelType}
              onChange={(e) => setNewRelType(e.target.value as RelationshipType)}
            >
              {RELATIONSHIP_TYPE_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block font-semibold text-text-default mb-1">Target CI</label>
            <Select
              value={newTargetCiId}
              onChange={(e) => setNewTargetCiId(e.target.value)}
            >
              <option value="">Select a CI...</option>
              {candidateTargets.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.id} &middot; {c.ciClass})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block font-semibold text-text-default mb-1">Criticality</label>
            <Select
              value={newCriticality}
              onChange={(e) => setNewCriticality(e.target.value as CriticalityWeight)}
            >
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </Select>
          </div>
        </form>
      </Modal>
    </div>
  );
}
