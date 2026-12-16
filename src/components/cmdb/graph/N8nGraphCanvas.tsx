"use client";

import React, { useMemo, useState } from "react";
import { Node, Edge, type Connection } from "@xyflow/react";
import { CIItem, CIRelationship } from "@/types/cmdb";
import { CustomCINode } from "./CustomCINode";
import { CustomCIEdge } from "./CustomCIEdge";
import { GraphLegend } from "./GraphLegend";
import { DependencyCanvas } from "./DependencyCanvas";
import { extractVisibleSubgraph, type GraphLayoutMode } from "./graph-layout";
import type { ChaosVisualState } from "@/lib/relationships/chaos-simulation";

const nodeTypes = {
  ciNode: CustomCINode,
};

const edgeTypes = {
  ciEdge: CustomCIEdge,
};

interface N8nGraphCanvasProps {
  selectedCiId: string | null;
  selectedEdgeId: string | null;
  cis: CIItem[];
  relationships: CIRelationship[];
  graphMode: "all" | "upstream" | "downstream";
  focusMode: boolean;
  focusDepth: 1 | 2 | 3 | 4 | 5 | "all";
  hopDepth?: 1 | 2 | 3 | 4 | 5;
  upstreamHopMap: Map<string, number>;
  downstreamHopMap: Map<string, number>;
  upstreamEdgeIds: Set<string>;
  downstreamEdgeIds: Set<string>;
  spofIds?: Set<string>;
  chaosState?: ChaosVisualState;
  hasSevereRisk?: boolean;
  filterPredicate?: (ci: CIItem) => boolean;
  edgeFilterPredicate?: (rel: CIRelationship) => boolean;
  onNodeClick: (id: string) => void;
  onEdgeClick: (rel: CIRelationship) => void;
  nodesConnectable?: boolean;
  onConnect?: (connection: Connection) => void;
  onPaneClick?: () => void;
  fitTriggerKey?: string | number;
  layoutMode?: GraphLayoutMode;
  pathHighlight?: { nodeIds: Set<string>; edgeIds: Set<string> } | null;
}

export function N8nGraphCanvas({
  selectedCiId,
  cis,
  relationships,
  graphMode,
  focusMode,
  focusDepth,
  hopDepth = 3,
  upstreamHopMap,
  downstreamHopMap,
  upstreamEdgeIds,
  downstreamEdgeIds,
  spofIds,
  chaosState,
  hasSevereRisk,
  filterPredicate,
  edgeFilterPredicate,
  onNodeClick,
  onEdgeClick,
  nodesConnectable = false,
  onConnect,
  onPaneClick,
  fitTriggerKey,
  layoutMode = "tiered",
  pathHighlight = null,
}: N8nGraphCanvasProps) {
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [expandedClasses, setExpandedClasses] = useState<Set<string>>(new Set());

  // 1. Extract visible subgraph around selected CI (1 to 5 hops)
  const effectiveDepth = focusMode ? focusDepth : hopDepth;
  const { subgraphCis, subgraphRelationships } = useMemo(() => {
    return extractVisibleSubgraph(
      selectedCiId,
      cis,
      relationships,
      focusMode,
      effectiveDepth,
      filterPredicate,
      edgeFilterPredicate,
      graphMode
    );
  }, [
    selectedCiId,
    cis,
    relationships,
    focusMode,
    effectiveDepth,
    filterPredicate,
    edgeFilterPredicate,
    graphMode,
  ]);

  // Cluster collapse: if > 5 non-selected nodes share a ciClass, collapse into "+N <Class>s"
  const { visibleCis, visibleRels, clusterCounts } = useMemo(() => {
    const byClass = new Map<string, CIItem[]>();
    subgraphCis.forEach((ci) => {
      if (ci.id === selectedCiId) return;
      const arr = byClass.get(ci.ciClass) ?? [];
      arr.push(ci);
      byClass.set(ci.ciClass, arr);
    });

    const collapsedClasses = new Set<string>();
    const redirectMap = new Map<string, string>();
    const clusterNodes: CIItem[] = [];
    const counts = new Map<string, number>();

    byClass.forEach((items, ciClass) => {
      if (items.length > 5 && !expandedClasses.has(ciClass)) {
        collapsedClasses.add(ciClass);
        const clusterId = `cluster-${ciClass}`;
        counts.set(clusterId, items.length);
        items.forEach((it) => redirectMap.set(it.id, clusterId));
        clusterNodes.push({
          ...items[0],
          id: clusterId,
          name: `+${items.length} ${ciClass}s`,
          description: `Click to expand ${items.length} ${ciClass} nodes`,
        });
      }
    });

    const keptCis = subgraphCis.filter((ci) => !collapsedClasses.has(ci.ciClass) || ci.id === selectedCiId);
    const mergedCis = [...keptCis, ...clusterNodes];

    const seenPairs = new Set<string>();
    const mergedRels: CIRelationship[] = [];
    subgraphRelationships.forEach((r) => {
      const s = redirectMap.get(r.parentCiId) ?? r.parentCiId;
      const t = redirectMap.get(r.childCiId) ?? r.childCiId;
      if (s === t) return;
      const key = `${s}->${t}`;
      if (redirectMap.has(r.parentCiId) || redirectMap.has(r.childCiId)) {
        if (seenPairs.has(key)) return;
        seenPairs.add(key);
        mergedRels.push({ ...r, id: `crel-${key}`, parentCiId: s, childCiId: t });
      } else {
        mergedRels.push(r);
      }
    });

    return { visibleCis: mergedCis, visibleRels: mergedRels, clusterCounts: counts };
  }, [subgraphCis, subgraphRelationships, selectedCiId, expandedClasses]);

  const activeHighlightId = hoveredNodeId || (focusMode ? selectedCiId : null);

  // Direct edge IDs for hovered/focused node highlight
  const directEdgeIds = useMemo(() => {
    if (!activeHighlightId) return null;
    const set = new Set<string>();
    visibleRels.forEach((r) => {
      if (r.parentCiId === activeHighlightId || r.childCiId === activeHighlightId) {
        set.add(r.id);
      }
    });
    return set;
  }, [activeHighlightId, visibleRels]);

  // 2. Build React Flow Nodes
  const initialNodes = useMemo<Node[]>(() => {
    return visibleCis.map((ci) => {
      const isSelected = ci.id === selectedCiId;
      const isCluster = clusterCounts.has(ci.id);
      const isFaded =
        (pathHighlight !== null && !pathHighlight.nodeIds.has(ci.id)) ||
        (activeHighlightId !== null &&
          activeHighlightId !== ci.id &&
          !visibleRels.some(
            (r) =>
              (r.parentCiId === activeHighlightId && r.childCiId === ci.id) ||
              (r.childCiId === activeHighlightId && r.parentCiId === ci.id)
          ));

      let hopBadge: { type: "upstream" | "downstream" | "hub"; label: string } | undefined;
      if (isSelected) {
        hopBadge = { type: "hub", label: "HUB" };
      } else if (
        (graphMode === "all" || graphMode === "upstream") &&
        upstreamHopMap.has(ci.id)
      ) {
        hopBadge = { type: "upstream", label: `U${upstreamHopMap.get(ci.id)}` };
      } else if (
        (graphMode === "all" || graphMode === "downstream") &&
        downstreamHopMap.has(ci.id)
      ) {
        hopBadge = { type: "downstream", label: `D${downstreamHopMap.get(ci.id)}` };
      }

      const isChaosActive = Boolean(chaosState?.active);
      const isChaosTarget = isChaosActive && chaosState?.sourceCiId === ci.id;
      const isChaosImpacted = isChaosActive && Boolean(chaosState?.failedNodeIds.has(ci.id));
      const isChaosRipple = isChaosActive && Boolean(chaosState?.rippleNodeIds.has(ci.id));
      const isChaosDownService = isChaosActive && Boolean(chaosState?.downServiceIds.has(ci.id));

      return {
        id: ci.id,
        type: "ciNode",
        position: { x: 0, y: 0 },
        data: {
          ci,
          isSelected,
          isFaded,
          isHovered: hoveredNodeId === ci.id,
          hopBadge,
          hasSevereRisk: isSelected && hasSevereRisk,
          isSpof: Boolean(spofIds?.has(ci.id)),
          isChaosTarget,
          isChaosImpacted,
          isChaosRipple,
          isChaosDownService,
          graphMode,
          onNodeClick: isCluster
            ? () =>
                setExpandedClasses((prev) => {
                  const next = new Set(prev);
                  next.add(ci.ciClass);
                  return next;
                })
            : onNodeClick,
          onNodeMouseEnter: (id: string) => setHoveredNodeId(id),
          onNodeMouseLeave: () => setHoveredNodeId(null),
        },
      };
    });
  }, [
    visibleCis,
    visibleRels,
    clusterCounts,
    pathHighlight,
    selectedCiId,
    activeHighlightId,
    hoveredNodeId,
    graphMode,
    upstreamHopMap,
    downstreamHopMap,
    spofIds,
    chaosState,
    hasSevereRisk,
    onNodeClick,
  ]);

  // 3. Build React Flow Edges
  const initialEdges = useMemo<Edge[]>(() => {
    return visibleRels.map((rel) => {
      const isUpstreamImpacted = upstreamEdgeIds.has(rel.id);
      const isDownstreamImpacted = downstreamEdgeIds.has(rel.id);
      const isHighlighted =
        (pathHighlight ? pathHighlight.edgeIds.has(rel.id) : false) ||
        (directEdgeIds ? directEdgeIds.has(rel.id) : false);
      const isFaded =
        (pathHighlight ? !pathHighlight.edgeIds.has(rel.id) : false) ||
        (directEdgeIds ? !directEdgeIds.has(rel.id) : false);

      let sourceHandle = "right";
      const targetHandle = "left";

      if (
        rel.parentCiId === selectedCiId &&
        (rel.relationshipType === "Hosted on" ||
          rel.relationshipType === "Runs on" ||
          rel.relationshipType === "Contains")
      ) {
        sourceHandle = "bottom";
      }

      const isChaosActive = Boolean(chaosState?.active);
      const isChaosFailedEdge = isChaosActive && Boolean(chaosState?.failedEdgeIds.has(rel.id));

      return {
        id: rel.id,
        source: rel.parentCiId,
        target: rel.childCiId,
        sourceHandle,
        targetHandle,
        type: "ciEdge",
        data: {
          relationship: rel,
          isUpstreamImpacted,
          isDownstreamImpacted,
          isChaosActive,
          isChaosFailedEdge,
          graphMode,
          isFaded,
          isHighlighted,
          onEdgeClick,
        },
      };
    });
  }, [
    visibleRels,
    upstreamEdgeIds,
    downstreamEdgeIds,
    directEdgeIds,
    pathHighlight,
    selectedCiId,
    chaosState,
    graphMode,
    onEdgeClick,
  ]);

  const headerStrip = (
    <div className="absolute top-2.5 left-4 right-4 z-10 pointer-events-none flex items-center justify-between gap-2 overflow-hidden">
      <div className="flex items-center gap-2 bg-surface/80 dark:bg-[#111726]/80 backdrop-blur-md px-3 py-1 rounded-full border border-border/60 text-[10px] font-mono text-text-muted shadow-xs">
        <span className="w-2 h-2 rounded-full bg-blue-500" />
        <span className="font-semibold text-text-secondary">Upstream (Left)</span>
        <span>&rarr;</span>
        <span className="font-semibold text-primary">Hub (Center)</span>
        <span>&rarr;</span>
        <span className="font-semibold text-text-secondary">Downstream (Right)</span>
      </div>

      <div className="hidden md:flex items-center gap-3 bg-surface/80 dark:bg-[#111726]/80 backdrop-blur-md px-3 py-1 rounded-full border border-border/60 text-[10px] text-text-muted">
        <span>Tier 0 &bull; Services</span>
        <span>&rarr;</span>
        <span>Tier 1 &bull; Apps</span>
        <span>&rarr;</span>
        <span>Tier 2 &bull; Compute</span>
        <span>&rarr;</span>
        <span>Tier 3 &bull; Data</span>
        <span>&rarr;</span>
        <span>Tier 4 &bull; Network</span>
      </div>
    </div>
  );

  return (
    <DependencyCanvas
      nodes={initialNodes}
      edges={initialEdges}
      hubId={selectedCiId}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      layoutOptions={{ layoutMode }}
      headerStrip={headerStrip}
      legendSlot={<GraphLegend />}
      themeVariant="dark"
      heightClassName="h-[650px] min-h-[550px]"
      showZoomToolbar={false}
      showControls={true}
      showMiniMap={true}
      centerOnHub={true}
      defaultZoom={0.95}
      fitTriggerKey={fitTriggerKey ?? `${selectedCiId}-${effectiveDepth}-${graphMode}-${focusMode}-${layoutMode}`}
      nodesConnectable={nodesConnectable}
      onConnect={onConnect}
      onPaneClick={onPaneClick}
    />
  );
}
