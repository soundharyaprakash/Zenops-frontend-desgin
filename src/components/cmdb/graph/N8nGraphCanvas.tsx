"use client";

import React, {
  useMemo,
  useState,
  useCallback,
  useEffect,
  useRef,
} from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  useReactFlow,
  Node,
  Edge,
  useNodesState,
  useEdgesState,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { CIItem, CIRelationship } from "@/types/cmdb";
import { CustomCINode } from "./CustomCINode";
import { CustomCIEdge } from "./CustomCIEdge";
import { GraphLegend } from "./GraphLegend";
import { layoutElementsWithDagre, extractVisibleSubgraph } from "./graph-layout";
import { TIER_CONFIG, getTierFromClass } from "./graph-theme";
import { cn } from "@/lib/utils";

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
  focusDepth: 1 | 2 | "all";
  upstreamHopMap: Map<string, number>;
  downstreamHopMap: Map<string, number>;
  upstreamEdgeIds: Set<string>;
  downstreamEdgeIds: Set<string>;
  hasSevereRisk?: boolean;
  filterPredicate?: (ci: CIItem) => boolean;
  edgeFilterPredicate?: (rel: CIRelationship) => boolean;
  onNodeClick: (id: string) => void;
  onEdgeClick: (rel: CIRelationship) => void;
}

function InnerGraphCanvas({
  selectedCiId,
  selectedEdgeId,
  cis,
  relationships,
  graphMode,
  focusMode,
  focusDepth,
  upstreamHopMap,
  downstreamHopMap,
  upstreamEdgeIds,
  downstreamEdgeIds,
  hasSevereRisk,
  filterPredicate,
  edgeFilterPredicate,
  onNodeClick,
  onEdgeClick,
}: N8nGraphCanvasProps) {
  const { fitView, setCenter } = useReactFlow();
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  // 1. Extract visible subgraph around selected CI (up to 3 hops each side)
  const { subgraphCis, subgraphRelationships } = useMemo(() => {
    return extractVisibleSubgraph(
      selectedCiId,
      cis,
      relationships,
      focusMode,
      focusDepth,
      filterPredicate,
      edgeFilterPredicate
    );
  }, [
    selectedCiId,
    cis,
    relationships,
    focusMode,
    focusDepth,
    filterPredicate,
    edgeFilterPredicate,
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

      // Calculate hop badge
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

      // Handle orientation: default Left -> Right
      let sourceHandle = "right";
      let targetHandle = "left";

      // If "Hosted on" or "Runs on" under the hub, use bottom source handle
      if (
        rel.parentCiId === selectedCiId &&
        (rel.relationshipType === "Hosted on" ||
          rel.relationshipType === "Runs on" ||
          rel.relationshipType === "Contains")
      ) {
        sourceHandle = "bottom";
      }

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
    graphMode,
    onEdgeClick,
  ]);

  // 4. Compute Dagre Left-to-Right layout
  const { nodes: layoutedNodes, edges: layoutedEdges } = useMemo(() => {
    return layoutElementsWithDagre(initialNodes, initialEdges, selectedCiId);
  }, [initialNodes, initialEdges, selectedCiId]);

  const [nodes, setNodes, onNodesChange] = useNodesState(layoutedNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(layoutedEdges);

  // Sync state when layouted nodes change
  useEffect(() => {
    setNodes(layoutedNodes);
    setEdges(layoutedEdges);
  }, [layoutedNodes, layoutedEdges, setNodes, setEdges]);

  // 5. Smooth fitView / Pan to selected node on selection change (600ms)
  useEffect(() => {
    if (layoutedNodes.length === 0) return;

    const timer = setTimeout(() => {
      if (selectedCiId) {
        const targetNode = layoutedNodes.find((n) => n.id === selectedCiId);
        if (targetNode) {
          setCenter(targetNode.position.x + 60, targetNode.position.y + 55, {
            zoom: 1.05,
            duration: 600,
          });
          return;
        }
      }
      fitView({ padding: 0.25, duration: 600 });
    }, 50);

    return () => clearTimeout(timer);
  }, [selectedCiId, layoutedNodes, setCenter, fitView]);

  return (
    <div className="w-full h-[650px] min-h-[550px] rounded-card border border-border bg-[#0B0F19] relative overflow-hidden shadow-inner select-none">
      {/* ----------------------------------------------------------------- */}
      {/* TIER COLUMN HEADER STRIP (LR Guide) */}
      {/* ----------------------------------------------------------------- */}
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

      {/* ----------------------------------------------------------------- */}
      {/* SVG MARKERS DEFS */}
      {/* ----------------------------------------------------------------- */}
      <svg className="absolute w-0 h-0 overflow-hidden pointer-events-none">
        <defs>
          <marker
            id="marker-arrow-default"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#64748B" />
          </marker>
          <marker
            id="marker-arrow-red"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#EF4444" />
          </marker>
          <marker
            id="marker-arrow-blue"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#3B82F6" />
          </marker>
          <marker
            id="marker-arrow-stale"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#F59E0B" />
          </marker>
          <marker
            id="marker-arrow-pending"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#94A3B8" />
          </marker>
          {/* Diamond Marker for 'Contains' parent end */}
          <marker
            id="marker-diamond"
            viewBox="0 0 12 12"
            refX="6"
            refY="6"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 6 0 L 12 6 L 6 12 L 0 6 z" fill="#94A3B8" />
          </marker>
        </defs>
      </svg>

      {/* ----------------------------------------------------------------- */}
      {/* REACT FLOW CANVAS */}
      {/* ----------------------------------------------------------------- */}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        minZoom={0.3}
        maxZoom={2.0}
        defaultViewport={{ x: 0, y: 0, zoom: 0.95 }}
        proOptions={{ hideAttribution: true }}
        fitView
      >
        {/* n8n-Style Dot Grid Background */}
        <Background
          variant={BackgroundVariant.Dots}
          gap={18}
          size={1.5}
          color="#1E293B"
          className="bg-[#0B0F19]"
        />

        {/* Controls (Zoom In, Zoom Out, Fit View) */}
        <Controls
          className="!bg-surface/90 dark:!bg-[#111726]/90 !border !border-border !rounded-xl !shadow-card !backdrop-blur-md"
          showInteractive={false}
        />

        {/* MiniMap in Bottom Right Corner */}
        <MiniMap
          nodeColor={(n) => {
            if (n.id === selectedCiId) return "#1F6BFF";
            return "#1E293B";
          }}
          maskColor="rgba(11, 15, 25, 0.75)"
          className="!rounded-xl !border !border-border !bg-[#0B0F19] !shadow-card hidden sm:block"
        />

        {/* Floating Legend in Bottom Left */}
        <GraphLegend />
      </ReactFlow>
    </div>
  );
}

export function N8nGraphCanvas(props: N8nGraphCanvasProps) {
  return (
    <ReactFlowProvider>
      <InnerGraphCanvas {...props} />
    </ReactFlowProvider>
  );
}
