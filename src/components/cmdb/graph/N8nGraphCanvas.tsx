"use client";

import React, { useMemo, useState } from "react";
import { Node, Edge, type Connection } from "@xyflow/react";
import { CIItem, CIRelationship } from "@/types/cmdb";
import { CustomCINode } from "./CustomCINode";
import { CustomCIEdge } from "./CustomCIEdge";
import { GraphLegend } from "./GraphLegend";
import { DependencyCanvas } from "./DependencyCanvas";
import { extractVisibleSubgraph } from "./graph-layout";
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
}: N8nGraphCanvasProps) {
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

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

  // Direct edge IDs for hovered node highlight
  const directEdgeIds = useMemo(() => {
    if (!hoveredNodeId) return null;
    const set = new Set<string>();
    subgraphRelationships.forEach((r) => {
      if (r.parentCiId === hoveredNodeId || r.childCiId === hoveredNodeId) {
        set.add(r.id);
      }
    });
    return set;
  }, [hoveredNodeId, subgraphRelationships]);

  // 2. Build React Flow Nodes
  const initialNodes = useMemo<Node[]>(() => {
    return subgraphCis.map((ci) => {
      const isSelected = ci.id === selectedCiId;
      const isFaded =
        (hoveredNodeId !== null &&
          hoveredNodeId !== ci.id &&
          !subgraphRelationships.some(
            (r) =>
              (r.parentCiId === hoveredNodeId && r.childCiId === ci.id) ||
              (r.childCiId === hoveredNodeId && r.parentCiId === ci.id)
          )) ||
        false;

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
          onNodeClick,
          onNodeMouseEnter: (id: string) => setHoveredNodeId(id),
          onNodeMouseLeave: () => setHoveredNodeId(null),
        },
      };
    });
  }, [
    subgraphCis,
    selectedCiId,
    hoveredNodeId,
    subgraphRelationships,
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
    return subgraphRelationships.map((rel) => {
      const isUpstreamImpacted = upstreamEdgeIds.has(rel.id);
      const isDownstreamImpacted = downstreamEdgeIds.has(rel.id);
      const isHighlighted = directEdgeIds ? directEdgeIds.has(rel.id) : false;
      const isFaded = directEdgeIds ? !directEdgeIds.has(rel.id) : false;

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
    subgraphRelationships,
    upstreamEdgeIds,
    downstreamEdgeIds,
    directEdgeIds,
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
      headerStrip={headerStrip}
      legendSlot={<GraphLegend />}
      themeVariant="dark"
      heightClassName="h-[650px] min-h-[550px]"
      showZoomToolbar={false}
      showControls={true}
      showMiniMap={true}
      centerOnHub={true}
      defaultZoom={0.95}
      nodesConnectable={nodesConnectable}
      onConnect={onConnect}
    />
  );
}
