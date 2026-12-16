"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  MiniMap,
  useReactFlow,
  useViewport,
  Node,
  Edge,
  NodeTypes,
  EdgeTypes,
  ConnectionMode,
  type Connection,
  useNodesState,
  useEdgesState,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Maximize2, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { layoutElementsWithDagre, DagreLayoutOptions } from "./graph-layout";
import { GraphControls } from "./GraphControls";
import { cn } from "@/lib/utils";

export interface DependencyCanvasProps {
  nodes: Node[];
  edges: Edge[];
  hubId?: string | null;
  nodeTypes: NodeTypes;
  edgeTypes: EdgeTypes;
  layoutOptions?: DagreLayoutOptions;
  headerStrip?: React.ReactNode;
  legendSlot?: React.ReactNode;
  overlaySlot?: React.ReactNode;
  themeVariant?: "dark" | "surface";
  heightClassName?: string;
  showZoomToolbar?: boolean;
  showControls?: boolean;
  showMiniMap?: boolean;
  miniMapNodeColor?: (n: Node) => string;
  centerOnHub?: boolean;
  defaultZoom?: number;
  fitTriggerKey?: string | number;
  nodesConnectable?: boolean;
  onConnect?: (connection: Connection) => void;
  onPaneClick?: () => void;
  className?: string;
}

function GraphSvgMarkers() {
  return (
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
        <marker
          id="marker-arrow-green"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#22C55E" />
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
  );
}

function InnerDependencyCanvas({
  nodes: rawNodes,
  edges: rawEdges,
  hubId = null,
  nodeTypes,
  edgeTypes,
  layoutOptions,
  headerStrip,
  legendSlot,
  overlaySlot,
  themeVariant = "dark",
  heightClassName = "h-[650px] min-h-[550px]",
  showZoomToolbar = false,
  showControls = true,
  showMiniMap = true,
  miniMapNodeColor,
  centerOnHub = true,
  defaultZoom = 0.95,
  fitTriggerKey,
  nodesConnectable = false,
  onConnect,
  onPaneClick,
  className,
}: DependencyCanvasProps) {
  const { fitView, setCenter, zoomIn, zoomOut, zoomTo } = useReactFlow();
  const { zoom } = useViewport();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [miniMapVisible, setMiniMapVisible] = useState(showMiniMap);

  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      zoomIn({ duration: 200 });
    } else if (e.key === "-") {
      e.preventDefault();
      zoomOut({ duration: 200 });
    } else if (e.key === "0") {
      e.preventDefault();
      zoomTo(1, { duration: 250 });
    } else if (e.key === "f" || e.key === "F") {
      e.preventDefault();
      fitView({ padding: 0.2, duration: 300 });
    } else if (e.key === "Escape") {
      if (isFullscreen) {
        setIsFullscreen(false);
      } else {
        onPaneClick?.();
      }
    }
  };

  const { nodes: layoutedNodes, edges: layoutedEdges } = useMemo(() => {
    return layoutElementsWithDagre(rawNodes, rawEdges, hubId, layoutOptions);
  }, [rawNodes, rawEdges, hubId, layoutOptions]);

  const [nodes, setNodes, onNodesChange] = useNodesState(layoutedNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(layoutedEdges);

  useEffect(() => {
    setNodes(layoutedNodes);
    setEdges(layoutedEdges);
  }, [layoutedNodes, layoutedEdges, setNodes, setEdges]);

  useEffect(() => {
    if (layoutedNodes.length === 0) return;

    const timer = setTimeout(() => {
      if (centerOnHub && hubId) {
        const targetNode = layoutedNodes.find((n) => n.id === hubId);
        if (targetNode) {
          setCenter(targetNode.position.x + 60, targetNode.position.y + 55, {
            zoom: 1.05,
            duration: 600,
          });
          return;
        }
      }
      fitView({ padding: 0.22, duration: 500 });
    }, 50);

    return () => clearTimeout(timer);
  }, [hubId, fitTriggerKey, centerOnHub, layoutedNodes, setCenter, fitView]);

  const isDarkTheme = themeVariant === "dark";

  return (
    <div
      tabIndex={0}
      onKeyDown={handleCanvasKeyDown}
      className={cn(
        "w-full rounded-card border border-border relative overflow-hidden shadow-inner select-none outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
        isFullscreen ? "fixed inset-3 z-[140] h-auto min-h-0" : heightClassName,
        isDarkTheme ? "bg-[#0B0F19]" : "bg-sunken/60 dark:bg-canvas",
        className
      )}
    >
      {headerStrip}

      {/* Optional Top-Right Zoom Toolbar (+ / - / fit-to-view / reset) */}
      {showZoomToolbar && (
        <div
          className="absolute top-3 right-3 z-20 flex items-center gap-1 bg-surface/95 dark:bg-overlay/95 backdrop-blur-md rounded-button p-0.5 border border-border shadow-card"
          role="toolbar"
          aria-label="Graph zoom controls"
        >
          <button
            type="button"
            onClick={() => zoomIn({ duration: 200 })}
            className="p-1.5 rounded-button hover:bg-sunken text-text-secondary hover:text-text-default transition-colors"
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zoomOut({ duration: 200 })}
            className="p-1.5 rounded-button hover:bg-sunken text-text-secondary hover:text-text-default transition-colors"
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fitView({ padding: 0.16, duration: 300 })}
            className="p-1.5 rounded-button hover:bg-sunken text-text-secondary hover:text-text-default transition-colors"
            title="Fit to view"
            aria-label="Fit to view"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fitView({ padding: 0.24, maxZoom: defaultZoom, duration: 300 })}
            className="p-1.5 rounded-button hover:bg-sunken text-text-secondary hover:text-text-default transition-colors"
            title="Reset view"
            aria-label="Reset view"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <GraphSvgMarkers />

      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={nodesConnectable ? onConnect : undefined}
        nodesConnectable={nodesConnectable}
        connectionMode={ConnectionMode.Loose}
        onPaneClick={onPaneClick}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        minZoom={0.1}
        maxZoom={4.0}
        panActivationKeyCode="Space"
        defaultViewport={{ x: 0, y: 0, zoom: defaultZoom }}
        proOptions={{ hideAttribution: true }}
        fitView
        zoomOnScroll
        zoomOnPinch
        panOnDrag
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={18}
          size={1.5}
          color={isDarkTheme ? "#1E293B" : "rgba(148, 163, 184, 0.35)"}
          className={isDarkTheme ? "bg-[#0B0F19]" : "bg-transparent"}
        />

        {showControls && (
          <GraphControls
            zoomPct={Math.round(zoom * 100)}
            isFullscreen={isFullscreen}
            miniMapVisible={miniMapVisible}
            onZoomIn={() => zoomIn({ duration: 200 })}
            onZoomOut={() => zoomOut({ duration: 200 })}
            onFitView={() => fitView({ padding: 0.2, duration: 300 })}
            onResetZoom={() => zoomTo(1, { duration: 250 })}
            onToggleFullscreen={() => setIsFullscreen((p) => !p)}
            onToggleMiniMap={() => setMiniMapVisible((p) => !p)}
          />
        )}

        {miniMapVisible && (
          <MiniMap
            pannable
            zoomable
            nodeColor={
              miniMapNodeColor ||
              ((n) => {
                if (n.id === hubId) return "#1F6BFF";
                return isDarkTheme ? "#475569" : "#94A3B8";
              })
            }
            nodeStrokeColor={isDarkTheme ? "#94A3B8" : "#475569"}
            nodeStrokeWidth={2}
            maskColor={isDarkTheme ? "rgba(11, 15, 25, 0.72)" : "rgba(15, 23, 42, 0.22)"}
            className="!rounded-xl !border !border-border-strong !bg-surface/95 dark:!bg-[#0B0F19]/95 !shadow-raised !right-16 !bottom-3 hidden sm:block"
          />
        )}

        {legendSlot}
      </ReactFlow>

      {overlaySlot}
    </div>
  );
}

/**
 * Shared prop-driven ReactFlow + Dagre canvas reused by Relationships and Rule Impact Graph.
 */
export function DependencyCanvas(props: DependencyCanvasProps) {
  return (
    <ReactFlowProvider>
      <InnerDependencyCanvas {...props} />
    </ReactFlowProvider>
  );
}
