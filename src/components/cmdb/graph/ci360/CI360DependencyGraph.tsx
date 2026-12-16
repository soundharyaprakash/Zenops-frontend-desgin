"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  Download,
  Flame,
  Plus,
} from "lucide-react";
import type {
  CriticalityWeight,
  DirectionType,
  RelationshipType,
} from "@/types/cmdb";
import { useCMDB } from "@/context/cmdb-context";
import {
  buildCI360GraphLayout,
  computeSimulatedImpact,
  type GraphDepth,
  type GraphDirection,
  type LayoutGraphEdge,
  type LayoutGraphNode,
} from "@/lib/cmdb/graphLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Lozenge, OperationalBadge } from "@/components/ui/Lozenge";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { GraphFilters } from "./GraphFilters";
import { GraphNode } from "./GraphNode";
import { GraphEdge } from "./GraphEdge";
import { CI360GraphLegend } from "./CI360GraphLegend";
import { NodeDetailsDrawer } from "./NodeDetailsDrawer";
import { ImpactSummary } from "./ImpactSummary";
import { cn } from "@/lib/utils";

export interface CI360DependencyGraphProps {
  focusCiId: string;
}

interface CanvasTransform {
  tx: number;
  ty: number;
  scale: number;
}

const MIN_FIT_SCALE = 0.4;
const MAX_FIT_SCALE = 1.25;
const MIN_ZOOM_SCALE = 0.25;
const MAX_ZOOM_SCALE = 2.0;
const IS_DEV = process.env.NODE_ENV !== "production";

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

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

function computeConnectedPath(
  targetId: string,
  edges: LayoutGraphEdge[]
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

function parseInitialParams(): {
  depth: GraphDepth;
  direction: GraphDirection;
  types: RelationshipType[];
} {
  if (typeof window === "undefined") {
    return { depth: 1, direction: "both", types: [] };
  }
  const params = new URLSearchParams(window.location.search);
  const rawDepth = Number(params.get("depth"));
  const depth: GraphDepth = rawDepth === 2 || rawDepth === 3 ? rawDepth : 1;
  const rawDir = params.get("dir");
  const direction: GraphDirection =
    rawDir === "upstream" || rawDir === "downstream" ? rawDir : "both";
  const rawTypes = params.get("types");
  const types = rawTypes
    ? (rawTypes
        .split(",")
        .map((t) => t.trim())
        .filter((t) => RELATIONSHIP_TYPE_OPTIONS.includes(t as RelationshipType)) as RelationshipType[])
    : [];

  return { depth, direction, types };
}

export function CI360DependencyGraph({ focusCiId }: CI360DependencyGraphProps) {
  const router = useRouter();
  const { cis, relationships, activeTenant, isLoaded, canEdit, addRelationship } = useCMDB();
  const prefersReducedMotion = usePrefersReducedMotion();

  const initialParams = useMemo(() => parseInitialParams(), []);
  const [activeFocusId, setActiveFocusId] = useState<string>(focusCiId);
  const [focusBreadcrumb, setFocusBreadcrumb] = useState<Array<{ id: string; name: string }>>([]);
  const [depth, setDepth] = useState<GraphDepth>(initialParams.depth);
  const [direction, setDirection] = useState<GraphDirection>(initialParams.direction);
  const [selectedTypes, setSelectedTypes] = useState<RelationshipType[]>(initialParams.types);
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<string[]>([]);

  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [simulatedRootId, setSimulatedRootId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);

  // Add Relationship Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newRelDirection, setNewRelDirection] = useState<"upstream" | "downstream">("upstream");
  const [newRelType, setNewRelType] = useState<RelationshipType>("Depends on");
  const [newTargetCiId, setNewTargetCiId] = useState<string>("");
  const [newCriticality, setNewCriticality] = useState<CriticalityWeight>("High");

  // Container measurement via ResizeObserver
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  // Single transform state (translate + scale)
  const [transform, setTransform] = useState<CanvasTransform>({ tx: 0, ty: 0, scale: 1 });
  const [animTransform, setAnimTransform] = useState<CanvasTransform>({ tx: 0, ty: 0, scale: 1 });
  const animTransformRef = useRef<CanvasTransform>({ tx: 0, ty: 0, scale: 1 });
  const animRef = useRef<number | null>(null);
  const panRef = useRef<{ clientX: number; clientY: number; startTx: number; startTy: number } | null>(
    null
  );
  const [isPanning, setIsPanning] = useState(false);
  const [isLargerThanView, setIsLargerThanView] = useState(false);

  useEffect(() => {
    setActiveFocusId(focusCiId);
    setFocusBreadcrumb([]);
    setSelectedNodeId(null);
    setHoveredNodeId(null);
    setSimulatedRootId(null);
  }, [focusCiId]);

  // Persist filters in URL query (?depth=2&dir=both&types=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("depth", String(depth));
    url.searchParams.set("dir", direction);
    if (selectedTypes.length > 0) {
      url.searchParams.set("types", selectedTypes.join(","));
    } else {
      url.searchParams.delete("types");
    }
    window.history.replaceState({}, "", url.toString());
  }, [depth, direction, selectedTypes]);

  const layout = useMemo(
    () =>
      buildCI360GraphLayout(activeFocusId, {
        cis,
        relationships,
        activeTenant,
        depth,
        direction,
        types: selectedTypes,
        expandedGroupKeys,
      }),
    [activeFocusId, cis, relationships, activeTenant, depth, direction, selectedTypes, expandedGroupKeys]
  );

  // Dev-only console.table for layout inspection
  useEffect(() => {
    if (!IS_DEV || !debugOpen) return;
    console.table(
      layout.nodes.map((n) => ({
        id: n.id,
        name: n.name,
        col: n.column,
        x: n.x,
        y: n.y,
        w: n.width,
        h: n.height,
      }))
    );
    console.table(
      layout.edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: e.relationshipType,
        count: e.count,
      }))
    );
  }, [layout, debugOpen]);

  // Measure container with ResizeObserver (handles tab switches & window/card resizes)
  useEffect(() => {
    const el = canvasWrapperRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;

    const updateSize = (w: number, h: number) => {
      if (w > 0 && h > 0) {
        setContainerSize((prev) =>
          Math.abs(prev.width - w) < 1 && Math.abs(prev.height - h) < 1
            ? prev
            : { width: w, height: h }
        );
      }
    };

    const rect = el.getBoundingClientRect();
    updateSize(rect.width, rect.height);

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateSize(entry.contentRect.width, entry.contentRect.height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [isLoaded]);

  // Compute fit-to-view transform
  const computeFitTransform = useCallback((): CanvasTransform | null => {
    const { width: cw, height: ch } = containerSize;
    if (cw <= 0 || ch <= 0) return null;

    const bw = Math.max(1, layout.bounds.width);
    const bh = Math.max(1, layout.bounds.height);
    const rawScale = Math.min(cw / bw, ch / bh) * 0.9;
    const scale = Math.max(MIN_FIT_SCALE, Math.min(MAX_FIT_SCALE, rawScale));
    setIsLargerThanView(rawScale < MIN_FIT_SCALE);

    const boundsCenterX = (layout.bounds.minX + layout.bounds.maxX) / 2;
    const boundsCenterY = (layout.bounds.minY + layout.bounds.maxY) / 2;
    const tx = cw / 2 - boundsCenterX * scale;
    const ty = ch / 2 - boundsCenterY * scale;

    return { tx, ty, scale };
  }, [containerSize, layout.bounds]);

  const fitToScreen = useCallback(() => {
    const next = computeFitTransform();
    if (next) {
      setTransform(next);
    }
  }, [computeFitTransform]);

  // Auto-fit on mount (once measured), filter change, focus change, and resize
  useEffect(() => {
    fitToScreen();
  }, [fitToScreen]);

  // Animate transform smoothly over 250ms (skip under prefers-reduced-motion)
  useEffect(() => {
    if (prefersReducedMotion) {
      animTransformRef.current = transform;
      setAnimTransform(transform);
      return;
    }

    const start = { ...animTransformRef.current };
    const target = { ...transform };
    const startTime = performance.now();
    const duration = 250;

    if (animRef.current) cancelAnimationFrame(animRef.current);

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next: CanvasTransform = {
        tx: start.tx + (target.tx - start.tx) * eased,
        ty: start.ty + (target.ty - start.ty) * eased,
        scale: start.scale + (target.scale - start.scale) * eased,
      };
      animTransformRef.current = next;
      setAnimTransform(next);
      if (t < 1) {
        animRef.current = requestAnimationFrame(step);
      }
    };

    animRef.current = requestAnimationFrame(step);
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [transform, prefersReducedMotion]);

  const handleZoomAt = useCallback(
    (factor: number, clientPoint?: { x: number; y: number }) => {
      const cw = containerSize.width || 600;
      const ch = containerSize.height || 420;
      const px = clientPoint ? clientPoint.x : cw / 2;
      const py = clientPoint ? clientPoint.y : ch / 2;

      setTransform((prev) => {
        const nextScale = Math.max(MIN_ZOOM_SCALE, Math.min(MAX_ZOOM_SCALE, prev.scale * factor));
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          tx: px - (px - prev.tx) * ratio,
          ty: py - (py - prev.ty) * ratio,
        };
      });
    },
    [containerSize]
  );

  const highlightTarget = hoveredNodeId || selectedNodeId;
  const connectedPath = useMemo(() => {
    if (!highlightTarget) return null;
    return computeConnectedPath(highlightTarget, layout.edges);
  }, [highlightTarget, layout.edges]);

  const simulatedImpact = useMemo(() => {
    if (!simulatedRootId) return null;
    return computeSimulatedImpact(simulatedRootId, layout.nodes, layout.edges);
  }, [simulatedRootId, layout.nodes, layout.edges]);

  const selectedNode: LayoutGraphNode | null = useMemo(
    () => layout.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [layout.nodes, selectedNodeId]
  );

  const selectedNodeRelCount = useMemo(() => {
    if (!selectedNodeId) return 0;
    return layout.edges.filter(
      (e) => e.source === selectedNodeId || e.target === selectedNodeId
    ).length;
  }, [layout.edges, selectedNodeId]);

  const handleSetFocus = (nextId: string) => {
    if (nextId === activeFocusId) return;
    if (layout.focusCi) {
      setFocusBreadcrumb((prev) => [...prev, { id: layout.focusCi!.id, name: layout.focusCi!.name }]);
    }
    setActiveFocusId(nextId);
    setSelectedNodeId(null);
    setHoveredNodeId(null);
    setSimulatedRootId(null);
  };

  const handleResetAll = () => {
    setDepth(1);
    setDirection("both");
    setSelectedTypes([]);
    setExpandedGroupKeys([]);
    setSelectedNodeId(null);
    setSimulatedRootId(null);
    setActiveFocusId(focusCiId);
    setFocusBreadcrumb([]);
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rect = canvasWrapperRef.current?.getBoundingClientRect();
    const pt = rect
      ? { x: e.clientX - rect.left, y: e.clientY - rect.top }
      : undefined;
    handleZoomAt(e.deltaY < 0 ? 1.16 : 0.86, pt);
  };

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    setIsPanning(true);
    panRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startTx: transform.tx,
      startTy: transform.ty,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isPanning || !panRef.current) return;
    const dx = e.clientX - panRef.current.clientX;
    const dy = e.clientY - panRef.current.clientY;
    const next: CanvasTransform = {
      ...transform,
      tx: panRef.current.startTx + dx,
      ty: panRef.current.startTy + dy,
    };
    animTransformRef.current = next;
    setTransform(next);
    setAnimTransform(next);
  };

  const stopPan = () => {
    setIsPanning(false);
    panRef.current = null;
  };

  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      handleZoomAt(1.2);
    } else if (e.key === "-") {
      e.preventDefault();
      handleZoomAt(0.82);
    } else if (e.key === "0") {
      e.preventDefault();
      fitToScreen();
    } else if (e.key === "Escape") {
      setSelectedNodeId(null);
      setExportMenuOpen(false);
    }
  };

  const handleNodeKeyDown = (node: LayoutGraphNode, e: React.KeyboardEvent<SVGGElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (node.isCollapsedGroup && node.collapsedGroupKey) {
        setExpandedGroupKeys((prev) => [...prev, node.collapsedGroupKey!]);
      } else {
        setSelectedNodeId(node.id);
      }
      return;
    }

    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      let candidate: LayoutGraphNode | undefined;
      if (e.key === "ArrowLeft") {
        const upEdge = layout.edges.find((ed) => ed.target === node.id);
        candidate = layout.nodes.find((n) => n.id === upEdge?.source);
      } else if (e.key === "ArrowRight") {
        const downEdge = layout.edges.find((ed) => ed.source === node.id);
        candidate = layout.nodes.find((n) => n.id === downEdge?.target);
      } else {
        const sameCol = layout.nodes.filter((n) => n.column === node.column);
        const idx = sameCol.findIndex((n) => n.id === node.id);
        const nextIdx = e.key === "ArrowDown" ? idx + 1 : idx - 1;
        candidate = sameCol[nextIdx];
      }
      if (candidate) {
        setSelectedNodeId(candidate.id);
        const el = svgRef.current?.querySelector(`[data-ci-node="${candidate.id}"]`) as SVGGElement | null;
        el?.focus();
      }
    }
  };

  // Export handlers
  const handleExportCsv = () => {
    const header = "Source ID,Source Name,Relationship Type,Target ID,Target Name\n";
    const nodeMap = new Map(layout.nodes.map((n) => [n.id, n]));
    const rows = layout.edges
      .map((e) => {
        const s = nodeMap.get(e.source);
        const t = nodeMap.get(e.target);
        return `"${e.source}","${s?.name || e.source}","${e.relationshipType}","${e.target}","${t?.name || e.target}"`;
      })
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeFocusId}-dependencies.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
  };

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svgRef.current);
    const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeFocusId}-topology.svg`;
    a.click();
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
  };

  const handleExportPng = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svgRef.current);
    const img = new Image();
    const svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = pngUrl;
        a.download = `${activeFocusId}-topology.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
    setExportMenuOpen(false);
  };

  const connectedTableRows = useMemo(() => {
    const nodeMap = new Map(cis.map((c) => [c.id, c]));
    return relationships
      .filter((r) => r.parentCiId === activeFocusId || r.childCiId === activeFocusId)
      .map((r) => {
        const isUpstream = r.childCiId === activeFocusId;
        const otherId = isUpstream ? r.parentCiId : r.childCiId;
        const otherCi = nodeMap.get(otherId);
        return {
          id: r.id,
          ciId: otherId,
          ciName: otherCi?.name || (isUpstream ? r.parentCiName : r.childCiName),
          ciClass: otherCi?.ciClass || (isUpstream ? r.parentCiClass : r.childCiClass),
          status: otherCi?.operationalStatus || "Unknown",
          environment: otherCi?.environment || "Production",
          relationshipType: r.relationshipType,
          direction: isUpstream ? ("upstream" as const) : ("downstream" as const),
        };
      });
  }, [cis, relationships, activeFocusId]);

  const candidateTargets = useMemo(
    () => cis.filter((c) => c.id !== activeFocusId && (!activeTenant || c.company === activeTenant)),
    [cis, activeFocusId, activeTenant]
  );

  const handleCreateRelationship = (e: React.FormEvent) => {
    e.preventDefault();
    if (!layout.focusCi || !newTargetCiId) return;
    const targetCi = cis.find((c) => c.id === newTargetCiId);
    if (!targetCi) return;
    const parentCi = newRelDirection === "upstream" ? targetCi : layout.focusCi;
    const childCi = newRelDirection === "upstream" ? layout.focusCi : targetCi;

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
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true">
        <div className="h-[460px] rounded-xl bg-sunken ring-1 ring-border" />
        <div className="h-48 rounded-xl bg-sunken ring-1 ring-border" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Main CI Dependency Graph Card */}
      <Card
        className={cn(
          "bg-surface border border-border rounded-xl p-5 space-y-4 shadow-card dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]",
          isFullscreen && "fixed inset-4 z-[140] overflow-auto shadow-2xl"
        )}
      >
        {/* Opacity-only animations — NEVER animate CSS transform on <g> so SVG translate(x, y) is preserved */}
        <style>{`
          @keyframes ci360-node-fade {
            0% { opacity: 0; }
            100% { opacity: 1; }
          }
          @keyframes ci360-edge-draw {
            0% { stroke-dashoffset: 300; }
            100% { stroke-dashoffset: 0; }
          }
          @keyframes ci360-flow-dash {
            to { stroke-dashoffset: -28; }
          }
          .ci360-node-anim {
            animation: ci360-node-fade 240ms ease-out both;
          }
          .ci360-edge-anim {
            stroke-dasharray: 300;
            animation: ci360-edge-draw 380ms ease-out both;
          }
          .ci360-flow-particles {
            animation: ci360-flow-dash 900ms linear infinite;
          }
          @media (prefers-reduced-motion: reduce) {
            .ci360-node-anim,
            .ci360-edge-anim,
            .ci360-flow-particles {
              animation: none !important;
              stroke-dasharray: none !important;
            }
          }
        `}</style>

        {/* Card Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-default">CI Dependency Graph</h3>
            <span className="px-2 py-0.5 rounded-full bg-sunken text-[11px] font-mono font-medium tabular-nums text-secondary">
              {layout.nodes.length} {layout.nodes.length === 1 ? "node" : "nodes"} &middot;{" "}
              {layout.edges.length} {layout.edges.length === 1 ? "edge" : "edges"}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-sunken text-[11px] font-medium text-muted capitalize">
              {depth} {depth === 1 ? "hop" : "hops"} &middot; {direction}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="xs"
              variant={simulatedRootId ? "danger" : "outline"}
              leftIcon={<Flame className="w-3.5 h-3.5" />}
              onClick={() =>
                setSimulatedRootId((prev) => (prev ? null : activeFocusId))
              }
            >
              {simulatedRootId ? "Exit Impact Mode" : "Impact simulation"}
            </Button>

            <div className="relative">
              <Button
                size="xs"
                variant="outline"
                leftIcon={<Download className="w-3.5 h-3.5" />}
                onClick={() => setExportMenuOpen((p) => !p)}
              >
                Export
              </Button>
              {exportMenuOpen && (
                <div className="absolute right-0 mt-1 w-36 rounded-lg bg-surface ring-1 ring-border shadow-dropdown p-1 z-30 text-xs">
                  <button
                    type="button"
                    onClick={handleExportSvg}
                    className="w-full text-left px-2.5 py-1.5 rounded hover:bg-sunken text-default"
                  >
                    Export SVG
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPng}
                    className="w-full text-left px-2.5 py-1.5 rounded hover:bg-sunken text-default"
                  >
                    Export PNG
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="w-full text-left px-2.5 py-1.5 rounded hover:bg-sunken text-default"
                  >
                    Export CSV (edges)
                  </button>
                </div>
              )}
            </div>

            <Link href={`/relationships?focus=${encodeURIComponent(activeFocusId)}`}>
              <Button size="xs" variant="primary" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                Open in full Topology
              </Button>
            </Link>
          </div>
        </div>

        {/* Focus Breadcrumb */}
        {focusBreadcrumb.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-xs text-muted">
            {focusBreadcrumb.map((crumb, idx) => (
              <React.Fragment key={`${crumb.id}-${idx}`}>
                <button
                  type="button"
                  onClick={() => {
                    setFocusBreadcrumb((prev) => prev.slice(0, idx));
                    setActiveFocusId(crumb.id);
                    setSelectedNodeId(null);
                  }}
                  className="font-mono hover:text-primary hover:underline"
                >
                  {crumb.name}
                </button>
                <ChevronRight className="w-3.5 h-3.5" />
              </React.Fragment>
            ))}
            <span className="font-mono font-semibold text-default">
              {layout.focusCi?.name || activeFocusId}
            </span>
          </div>
        )}

        {/* Compact 2-Row Filter Bar */}
        <GraphFilters
          depth={depth}
          direction={direction}
          selectedTypes={selectedTypes}
          availableTypeCounts={layout.availableTypeCounts}
          isFullscreen={isFullscreen}
          debugOpen={IS_DEV ? debugOpen : undefined}
          onToggleDebug={IS_DEV ? () => setDebugOpen((p) => !p) : undefined}
          onChangeDepth={setDepth}
          onChangeDirection={setDirection}
          onToggleType={(t) =>
            setSelectedTypes((prev) =>
              prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
            )
          }
          onClearTypes={() => setSelectedTypes([])}
          onReset={handleResetAll}
          onFit={fitToScreen}
          onZoomIn={() => handleZoomAt(1.22)}
          onZoomOut={() => handleZoomAt(0.82)}
          onToggleFullscreen={() => setIsFullscreen((p) => !p)}
        />

        {/* Large Graph Cap Warning */}
        {layout.isCapped && (
          <div className="px-3 py-2 rounded-lg bg-warning-bg text-warning text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Showing top 150 by criticality ({layout.totalNodesBeforeCap} total). Refine filters to narrow the view.
            </span>
          </div>
        )}

        {/* Impact Simulation Summary Strip */}
        {simulatedImpact && (
          <ImpactSummary
            rootCiName={
              layout.nodes.find((n) => n.id === simulatedImpact.rootCiId)?.name ||
              simulatedImpact.rootCiId
            }
            impact={simulatedImpact}
            onReset={() => setSimulatedRootId(null)}
          />
        )}

        {/* Canvas + Side Drawer */}
        <div className="flex flex-col lg:flex-row gap-4 items-stretch">
          <div
            ref={canvasWrapperRef}
            role="group"
            aria-label={`Interactive dependency graph for ${layout.focusCi?.name || activeFocusId} with ${layout.nodes.length} nodes and ${layout.edges.length} edges`}
            tabIndex={0}
            onKeyDown={handleCanvasKeyDown}
            className="relative flex-1 min-w-0 min-h-[420px] h-[clamp(420px,60vh,640px)] resize-y overflow-hidden rounded-xl bg-sunken/40 ring-1 ring-border outline-none focus-visible:ring-primary"
          >
            {/* Single-transform SVG: width/height 100%, NO viewBox */}
            <svg
              ref={svgRef}
              width="100%"
              height="100%"
              className={cn(
                "w-full h-full block select-none",
                isPanning ? "cursor-grabbing" : "cursor-grab"
              )}
              onWheel={handleWheel}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={stopPan}
              onMouseLeave={() => {
                stopPan();
                setHoveredNodeId(null);
              }}
              onClick={() => setSelectedNodeId(null)}
            >
              <title>{`CI Dependency Graph for ${layout.focusCi?.name || activeFocusId}`}</title>
              <defs>
                <pattern id="ci360-dot-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                  <circle cx="2" cy="2" r="0.9" fill="var(--border-strong)" fillOpacity="0.45" />
                </pattern>

                <filter id="ci360-glow" x="-25%" y="-25%" width="150%" height="150%">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>

                {[
                  { id: "ci360-arrow-primary", color: "var(--primary)" },
                  { id: "ci360-arrow-discovery", color: "var(--discovery)" },
                  { id: "ci360-arrow-muted", color: "var(--text-muted)" },
                  { id: "ci360-arrow-secondary", color: "var(--text-secondary)" },
                  { id: "ci360-arrow-danger", color: "var(--danger)" },
                ].map((m) => (
                  <marker
                    key={m.id}
                    id={m.id}
                    viewBox="0 0 10 10"
                    refX="8.5"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={m.color} />
                  </marker>
                ))}
              </defs>

              {/* Dotted grid background (always behind nodes) */}
              <rect width="100%" height="100%" fill="url(#ci360-dot-grid)" />

              {/* Single Transform Group */}
              <g
                transform={`translate(${animTransform.tx}, ${animTransform.ty}) scale(${animTransform.scale})`}
              >
                {/* Faint empty-side hints */}
                {layout.edges.length > 0 && !layout.hasUpstream && direction !== "downstream" && (
                  <text
                    x={-260}
                    y={0}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="var(--text-muted)"
                    fillOpacity={0.65}
                    fontSize="11.5"
                  >
                    No upstream dependencies within {depth} {depth === 1 ? "hop" : "hops"}
                  </text>
                )}
                {layout.edges.length > 0 && !layout.hasDownstream && direction !== "upstream" && (
                  <text
                    x={260}
                    y={0}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="var(--text-muted)"
                    fillOpacity={0.65}
                    fontSize="11.5"
                  >
                    No downstream impact within {depth} {depth === 1 ? "hop" : "hops"}
                  </text>
                )}

                {/* Edges */}
                <g>
                  {layout.edges.map((edge, idx) => {
                    const isHighlighted = connectedPath
                      ? connectedPath.edges.has(edge.id)
                      : false;
                    const isDimmed = connectedPath ? !isHighlighted : false;
                    const isImpactEdge = simulatedImpact
                      ? (edge.source === simulatedImpact.rootCiId ||
                          simulatedImpact.impactedByHop.has(edge.source)) &&
                        simulatedImpact.impactedByHop.has(edge.target)
                      : false;

                    return (
                      <GraphEdge
                        key={edge.id}
                        edge={edge}
                        zoom={animTransform.scale}
                        isHighlighted={isHighlighted}
                        isDimmed={isDimmed}
                        isImpactActive={isImpactEdge}
                        prefersReducedMotion={prefersReducedMotion}
                        entranceDelayMs={Math.min(240, idx * 20)}
                      />
                    );
                  })}
                </g>

                {/* Nodes */}
                <g>
                  {layout.nodes.map((node, idx) => {
                    const isHighlighted = connectedPath
                      ? connectedPath.nodes.has(node.id)
                      : false;
                    const isDimmed = connectedPath ? !isHighlighted : false;
                    const impactHop = simulatedImpact
                      ? node.id === simulatedImpact.rootCiId
                        ? 0
                        : simulatedImpact.impactedByHop.get(node.id)
                      : undefined;

                    return (
                      <GraphNode
                        key={node.id}
                        node={node}
                        isSelected={selectedNodeId === node.id}
                        isHovered={hoveredNodeId === node.id}
                        isHighlighted={isHighlighted}
                        isDimmed={isDimmed}
                        impactHop={impactHop}
                        prefersReducedMotion={prefersReducedMotion}
                        entranceDelayMs={Math.min(300, idx * 25)}
                        onMouseEnter={() => setHoveredNodeId(node.id)}
                        onMouseLeave={() => setHoveredNodeId(null)}
                        onClick={() => {
                          if (node.isCollapsedGroup && node.collapsedGroupKey) {
                            setExpandedGroupKeys((prev) => [...prev, node.collapsedGroupKey!]);
                          } else {
                            setSelectedNodeId(node.id);
                          }
                        }}
                        onDoubleClick={() => {
                          if (!node.isCollapsedGroup) {
                            handleSetFocus(node.id);
                          }
                        }}
                        onKeyDown={(e) => handleNodeKeyDown(node, e)}
                      />
                    );
                  })}
                </g>
              </g>
            </svg>

            {/* Zero-relationship floating notice (keeps focus node centered on canvas) */}
            {layout.edges.length === 0 && (
              <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface/95 ring-1 ring-border text-xs text-muted shadow-xs">
                <span>
                  {selectedTypes.length > 0 || direction !== "both"
                    ? `No relationships match filters within ${depth} ${depth === 1 ? "hop" : "hops"}`
                    : `No relationships within ${depth} ${depth === 1 ? "hop" : "hops"}`}
                </span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setAddModalOpen(true)}
                    className="pointer-events-auto text-primary font-semibold hover:underline"
                  >
                    + Add relationship
                  </button>
                )}
              </div>
            )}

            {/* Large-graph pan hint when clamped at MIN_FIT_SCALE */}
            {isLargerThanView && (
              <div className="pointer-events-none absolute top-3 right-3 px-2.5 py-1 rounded-md bg-surface/90 ring-1 ring-border text-[10.5px] text-muted">
                Graph is larger than the view, use Fit or pan
              </div>
            )}

            {/* Dev-only Debug Overlay */}
            {IS_DEV && debugOpen && (
              <div className="absolute top-3 left-3 max-w-xs rounded-lg bg-surface/95 ring-1 ring-border p-2.5 text-[10px] font-mono text-default space-y-1 shadow-dropdown pointer-events-none">
                <div>
                  Container: {Math.round(containerSize.width)} x {Math.round(containerSize.height)}
                </div>
                <div>
                  Bounds: [{Math.round(layout.bounds.minX)}, {Math.round(layout.bounds.minY)}] &rarr;{" "}
                  {Math.round(layout.bounds.width)} x {Math.round(layout.bounds.height)}
                </div>
                <div>
                  Transform: tx={animTransform.tx.toFixed(1)} ty={animTransform.ty.toFixed(1)} scale=
                  {animTransform.scale.toFixed(3)}
                </div>
                <div className="max-h-24 overflow-y-auto pt-1 border-t border-border/60">
                  {layout.nodes.map((n) => (
                    <div key={n.id}>
                      {n.id}: ({n.x}, {n.y}) col={n.column}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Bottom-left Edge Style Legend */}
            <div className="absolute bottom-3 left-3">
              <CI360GraphLegend />
            </div>

            {/* Bottom-right Minimap when > 15 nodes */}
            {layout.nodes.length > 15 && (
              <div
                aria-label="Graph minimap"
                className="absolute bottom-3 right-3 w-32 h-20 rounded-lg bg-surface/90 ring-1 ring-border p-1 shadow-xs pointer-events-none"
              >
                <svg
                  viewBox={`${layout.bounds.minX} ${layout.bounds.minY} ${layout.bounds.width} ${layout.bounds.height}`}
                  className="w-full h-full"
                >
                  {layout.nodes.map((n) => (
                    <rect
                      key={n.id}
                      x={n.x}
                      y={n.y}
                      width={n.width}
                      height={n.height}
                      rx={12}
                      fill={n.isFocus ? "var(--primary)" : "var(--text-muted)"}
                      fillOpacity={n.isFocus ? 0.9 : 0.45}
                    />
                  ))}
                </svg>
              </div>
            )}
          </div>

          {/* Side Node Details Drawer */}
          <NodeDetailsDrawer
            node={selectedNode}
            relationshipCount={selectedNodeRelCount}
            isSimulatingThisNode={Boolean(selectedNode && simulatedRootId === selectedNode.id)}
            onClose={() => setSelectedNodeId(null)}
            onSetFocus={handleSetFocus}
            onSimulateFailure={(id) =>
              setSimulatedRootId((prev) => (prev === id ? null : id))
            }
          />
        </div>

        {/* One-line helper legend under the canvas */}
        <p className="text-[11px] text-muted">
          Arrow = depends on. Left: dependencies (what this CI relies on), Right: impacted CIs (what fails if this CI goes down).
        </p>
      </Card>

      {/* Connected Relationships Table (Stacked Below Graph Card) */}
      <Card className="w-full bg-surface border border-border rounded-xl">
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-semibold text-default">
              Connected Relationships ({connectedTableRows.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Click any CI row to open its CI 360 page
            </CardDescription>
          </div>
          {canEdit && (
            <Button
              size="xs"
              variant="secondary"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => setAddModalOpen(true)}
            >
              Add
            </Button>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {connectedTableRows.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted">
              No direct relationships mapped for this CI yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-sunken border-y border-border text-[11px] uppercase tracking-wide text-muted">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Type</th>
                    <th className="py-2.5 px-4 font-medium">CI Name</th>
                    <th className="py-2.5 px-4 font-medium">Class</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium">Environment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {connectedTableRows.map((row) => (
                    <tr
                      key={`${row.id}-${row.direction}`}
                      className="hover:bg-sunken/60 cursor-pointer transition-colors"
                      onClick={() => router.push(`/cis/${row.ciId}`)}
                    >
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <Lozenge
                          appearance="subtle"
                          variant={row.direction === "upstream" ? "neutral" : "info"}
                        >
                          {row.relationshipType}
                        </Lozenge>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-default hover:text-primary">
                          {row.ciName}
                        </div>
                        <div className="text-[11px] font-mono text-muted">
                          {row.ciId} &middot; {row.direction}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-secondary whitespace-nowrap">
                        {row.ciClass}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <OperationalBadge status={row.status} />
                      </td>
                      <td className="py-2.5 px-4 text-muted whitespace-nowrap">
                        {row.environment}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Relationship Modal */}
      <Modal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title={`Add Relationship for ${layout.focusCi?.name || activeFocusId}`}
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
            <label className="block font-semibold text-default mb-1">Direction</label>
            <Select
              value={newRelDirection}
              onChange={(e) => setNewRelDirection(e.target.value as "upstream" | "downstream")}
            >
              <option value="upstream">Upstream (This CI depends on target)</option>
              <option value="downstream">Downstream (Target depends on this CI)</option>
            </Select>
          </div>
          <div>
            <label className="block font-semibold text-default mb-1">Relationship Type</label>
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
            <label className="block font-semibold text-default mb-1">Target CI</label>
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
            <label className="block font-semibold text-default mb-1">Criticality</label>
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
