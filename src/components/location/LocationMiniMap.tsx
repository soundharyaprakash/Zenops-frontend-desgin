"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Minus, Plus, RotateCcw } from "lucide-react";
import { safeGetItem, safeSetItem } from "@/lib/storage";
import {
  clusterMarkers,
  computeBoundsViewBox,
  WORLD_VIEWBOX_HEIGHT,
  WORLD_VIEWBOX_WIDTH,
  type MapClusterItem,
  type MapViewBox,
} from "@/lib/location/mapProjection";
import {
  INDIA_HIGHLIGHT_PATH,
  WORLD_CONTINENT_PATHS,
} from "@/lib/location/worldOutline";
import type {
  LocationPickerTab,
  MapLocationPoint,
  UnmappedLocationChip,
} from "@/lib/locations/pickerModel";
import { cn } from "@/lib/utils";

export const LOCATION_MAP_COLLAPSED_KEY = "zenops_location_map_collapsed";

export interface LocationMiniMapProps {
  tab: LocationPickerTab;
  markers: MapLocationPoint[];
  unmappedChips: UnmappedLocationChip[];
  selectedIds: string[];
  hoveredLocationId: string | null;
  searchQuery: string;
  onSelectLocation: (id: string) => void;
  onHoverLocation: (id: string | null) => void;
}

const DEFAULT_VIEWBOX: MapViewBox = {
  x: 0,
  y: 0,
  width: WORLD_VIEWBOX_WIDTH,
  height: WORLD_VIEWBOX_HEIGHT,
};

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

function getProviderColor(provider?: string): string {
  switch (provider) {
    case "AWS":
      return "#F59E0B";
    case "Azure":
      return "#0EA5E9";
    case "GCP":
      return "#10B981";
    default:
      return "#64748B";
  }
}

export function LocationMiniMap({
  tab,
  markers,
  unmappedChips,
  selectedIds,
  hoveredLocationId,
  searchQuery,
  onSelectLocation,
  onHoverLocation,
}: LocationMiniMapProps) {
  const prefersReducedMotion = usePrefersReducedMotion();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    return safeGetItem(LOCATION_MAP_COLLAPSED_KEY) === "true";
  });

  const [viewBox, setViewBox] = useState<MapViewBox>(DEFAULT_VIEWBOX);
  const [animatedViewBox, setAnimatedViewBox] = useState<MapViewBox>(DEFAULT_VIEWBOX);
  const [hoveredCluster, setHoveredCluster] = useState<MapClusterItem<MapLocationPoint> | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ clientX: number; clientY: number; box: MapViewBox } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const animFrameRef = useRef<number | null>(null);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const zoom = WORLD_VIEWBOX_WIDTH / Math.max(24, viewBox.width);
  const isZoomedIn = zoom > 1.08;

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      safeSetItem(LOCATION_MAP_COLLAPSED_KEY, String(next));
      return next;
    });
  };

  // Smoothly animate viewBox transitions (260ms, disabled when prefers-reduced-motion)
  useEffect(() => {
    if (prefersReducedMotion) {
      setAnimatedViewBox(viewBox);
      return;
    }

    const startBox = { ...animatedViewBox };
    const targetBox = { ...viewBox };
    const startTime = performance.now();
    const duration = 260;

    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimatedViewBox({
        x: startBox.x + (targetBox.x - startBox.x) * eased,
        y: startBox.y + (targetBox.y - startBox.y) * eased,
        width: startBox.width + (targetBox.width - startBox.width) * eased,
        height: startBox.height + (targetBox.height - startBox.height) * eased,
      });
      if (t < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      }
    };

    animFrameRef.current = requestAnimationFrame(step);
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewBox, prefersReducedMotion]);

  // Auto-fit when searchQuery changes
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      if (selectedIds.length === 0) {
        setViewBox(DEFAULT_VIEWBOX);
      }
      return;
    }
    const matched = markers.filter((m) => m.matchesSearch);
    if (matched.length > 0) {
      setViewBox(computeBoundsViewBox(matched, WORLD_VIEWBOX_WIDTH, WORLD_VIEWBOX_HEIGHT, 64));
    }
  }, [searchQuery, markers, selectedIds.length]);

  // Auto-zoom when a parent location with children (or "All locations") is selected
  useEffect(() => {
    if (selectedIds.length === 0) {
      if (!searchQuery.trim()) {
        setViewBox(DEFAULT_VIEWBOX);
      }
      return;
    }
    const selId = selectedIds[0];
    const children = markers.filter(
      (m) => m.id === selId || m.parentChain.includes(selId)
    );
    if (children.length > 1) {
      setViewBox(computeBoundsViewBox(children, WORLD_VIEWBOX_WIDTH, WORLD_VIEWBOX_HEIGHT, 56));
    }
  }, [selectedIds, markers, searchQuery]);

  const clusters = useMemo(
    () =>
      clusterMarkers(markers, {
        zoom,
        thresholdPx: 14,
        width: WORLD_VIEWBOX_WIDTH,
        height: WORLD_VIEWBOX_HEIGHT,
      }),
    [markers, zoom]
  );

  const handleZoomBy = (factor: number) => {
    setViewBox((prev) => {
      const nextW = Math.max(36, Math.min(WORLD_VIEWBOX_WIDTH, prev.width / factor));
      const nextH = (nextW / WORLD_VIEWBOX_WIDTH) * WORLD_VIEWBOX_HEIGHT;
      const cx = prev.x + prev.width / 2;
      const cy = prev.y + prev.height / 2;
      return {
        x: Math.max(0, Math.min(WORLD_VIEWBOX_WIDTH - nextW, cx - nextW / 2)),
        y: Math.max(0, Math.min(WORLD_VIEWBOX_HEIGHT - nextH, cy - nextH / 2)),
        width: nextW,
        height: nextH,
      };
    });
  };

  const handleResetView = () => {
    setViewBox(DEFAULT_VIEWBOX);
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.28 : 0.78;
    handleZoomBy(factor);
  };

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isZoomedIn) return;
    setIsPanning(true);
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      box: viewBox,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isPanning || !panStartRef.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxSvg = ((e.clientX - panStartRef.current.clientX) / rect.width) * panStartRef.current.box.width;
    const dySvg = ((e.clientY - panStartRef.current.clientY) / rect.height) * panStartRef.current.box.height;

    const nextX = Math.max(
      0,
      Math.min(WORLD_VIEWBOX_WIDTH - panStartRef.current.box.width, panStartRef.current.box.x - dxSvg)
    );
    const nextY = Math.max(
      0,
      Math.min(WORLD_VIEWBOX_HEIGHT - panStartRef.current.box.height, panStartRef.current.box.y - dySvg)
    );

    setViewBox({
      ...panStartRef.current.box,
      x: nextX,
      y: nextY,
    });
  };

  const stopPanning = () => {
    setIsPanning(false);
    panStartRef.current = null;
  };

  const hoveredSingleMarker = useMemo(() => {
    if (hoveredCluster && !hoveredCluster.isCluster) return hoveredCluster.markers[0];
    if (hoveredLocationId) return markers.find((m) => m.id === hoveredLocationId) || null;
    return null;
  }, [hoveredCluster, hoveredLocationId, markers]);

  const tooltipLabel = hoveredCluster?.isCluster
    ? `${hoveredCluster.count} locations · ${hoveredCluster.totalCiCount} CIs (click to zoom)`
    : hoveredSingleMarker
    ? `${hoveredSingleMarker.name} · ${hoveredSingleMarker.code} · ${hoveredSingleMarker.ciCount} CIs`
    : null;

  return (
    <div className="px-3 pb-2 shrink-0 space-y-1.5">
      {/* Compact Header Row */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
        >
          {collapsed ? (
            <ChevronRight className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
          <span>Map</span>
        </button>

        {!collapsed && tab === "cloud" && (
          <div className="flex items-center gap-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
              AWS
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#0EA5E9]" />
              Azure
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#10B981]" />
              GCP
            </span>
          </div>
        )}
      </div>

      {!collapsed && (
        <>
          <div className="relative w-full h-[128px] max-sm:h-[88px] rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B0F19] overflow-hidden select-none">
            <svg
              ref={svgRef}
              viewBox={`${animatedViewBox.x} ${animatedViewBox.y} ${animatedViewBox.width} ${animatedViewBox.height}`}
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label={`Interactive ${tab === "cloud" ? "cloud regions" : "sites"} mini map`}
              className={cn(
                "w-full h-full block",
                isZoomedIn ? (isPanning ? "cursor-grabbing" : "cursor-grab") : "cursor-default"
              )}
              onWheel={handleWheel}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={stopPanning}
              onMouseLeave={() => {
                stopPanning();
                setHoveredCluster(null);
                onHoverLocation(null);
              }}
            >
              <title>Global infrastructure location mini map</title>

              <defs>
                <pattern id="loc-map-dots" width="8" height="8" patternUnits="userSpaceOnUse">
                  <circle
                    cx="1.5"
                    cy="1.5"
                    r="0.55"
                    className="fill-slate-300/45 dark:fill-slate-700/45"
                  />
                </pattern>
              </defs>

              {/* Dotted-grid backdrop */}
              <rect
                x="0"
                y="0"
                width={WORLD_VIEWBOX_WIDTH}
                height={WORLD_VIEWBOX_HEIGHT}
                fill="url(#loc-map-dots)"
              />

              {/* World continents + India outline */}
              <g
                className="fill-slate-200/80 dark:fill-slate-800/85 stroke-slate-300/70 dark:stroke-slate-700/70"
                strokeWidth={0.5 / Math.sqrt(zoom)}
              >
                {WORLD_CONTINENT_PATHS.map((d, idx) => (
                  <path key={idx} d={d} />
                ))}
                <path d={INDIA_HIGHLIGHT_PATH} className="fill-slate-300/55 dark:fill-slate-700/55" />
              </g>

              {/* Location & Cluster Markers */}
              <g>
                {clusters.map((cluster) => {
                  const invScale = 1 / Math.sqrt(zoom);

                  if (cluster.isCluster) {
                    const anyMatch = cluster.markers.some((m) => m.matchesSearch);
                    const anySelected = cluster.markers.some((m) => selectedSet.has(m.id));
                    const r = 7.5 * invScale;

                    return (
                      <g
                        key={cluster.id}
                        tabIndex={0}
                        role="button"
                        aria-label={`${cluster.count} clustered locations, ${cluster.totalCiCount} CIs`}
                        className="cursor-pointer outline-none"
                        style={{ opacity: anyMatch ? 1 : 0.25 }}
                        onMouseEnter={() => {
                          setHoveredCluster(cluster);
                          onHoverLocation(cluster.markers[0]?.id ?? null);
                        }}
                        onMouseLeave={() => {
                          setHoveredCluster(null);
                          onHoverLocation(null);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setViewBox(
                            computeBoundsViewBox(
                              cluster.markers,
                              WORLD_VIEWBOX_WIDTH,
                              WORLD_VIEWBOX_HEIGHT,
                              36
                            )
                          );
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setViewBox(
                              computeBoundsViewBox(
                                cluster.markers,
                                WORLD_VIEWBOX_WIDTH,
                                WORLD_VIEWBOX_HEIGHT,
                                36
                              )
                            );
                          }
                        }}
                      >
                        <circle
                          cx={cluster.x}
                          cy={cluster.y}
                          r={r}
                          className={cn(
                            anySelected
                              ? "fill-[#1F6BFF] dark:fill-[#4B8AFF]"
                              : "fill-slate-700 dark:fill-slate-300",
                            "stroke-white dark:stroke-[#0B0F19]"
                          )}
                          strokeWidth={1.2 * invScale}
                        />
                        <text
                          x={cluster.x}
                          y={cluster.y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          className={cn(
                            "font-mono font-bold pointer-events-none",
                            anySelected
                              ? "fill-white"
                              : "fill-white dark:fill-[#0B0F19]"
                          )}
                          style={{ fontSize: `${6.8 * invScale}px` }}
                        >
                          {cluster.count}
                        </text>
                      </g>
                    );
                  }

                  const marker = cluster.markers[0];
                  const isSelected = selectedSet.has(marker.id);
                  const isHovered = hoveredLocationId === marker.id;
                  const isEmpty = marker.ciCount === 0;
                  // Radius 2.5px..6px (diameter 5px..12px) scaled lightly by ciCount
                  const baseRadius = Math.min(6, 2.5 + Math.sqrt(marker.ciCount) * 0.48);
                  const r = baseRadius * invScale;
                  const markerColor =
                    tab === "cloud" ? getProviderColor(marker.cloudProvider) : undefined;

                  return (
                    <g
                      key={marker.id}
                      tabIndex={0}
                      role="button"
                      aria-label={`${marker.name}, ${marker.ciCount} CIs`}
                      className="cursor-pointer outline-none transition-opacity duration-150"
                      style={{ opacity: marker.matchesSearch ? 1 : 0.25 }}
                      onMouseEnter={() => {
                        setHoveredCluster(cluster);
                        onHoverLocation(marker.id);
                      }}
                      onMouseLeave={() => {
                        setHoveredCluster(null);
                        onHoverLocation(null);
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectLocation(marker.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectLocation(marker.id);
                        }
                      }}
                    >
                      {isSelected && (
                        <circle
                          cx={cluster.x}
                          cy={cluster.y}
                          r={r + 4 * invScale}
                          className={cn(
                            "fill-[#1F6BFF]/20 dark:fill-[#4B8AFF]/25 stroke-[#1F6BFF] dark:stroke-[#4B8AFF]",
                            !prefersReducedMotion && "animate-pulse"
                          )}
                          strokeWidth={0.9 * invScale}
                        />
                      )}
                      {isHovered && !isSelected && (
                        <circle
                          cx={cluster.x}
                          cy={cluster.y}
                          r={r + 3 * invScale}
                          className="fill-transparent stroke-slate-500 dark:stroke-slate-300"
                          strokeWidth={0.8 * invScale}
                        />
                      )}
                      <circle
                        cx={cluster.x}
                        cy={cluster.y}
                        r={r}
                        fill={
                          isSelected
                            ? undefined
                            : isEmpty
                            ? "transparent"
                            : markerColor
                        }
                        className={cn(
                          isSelected
                            ? "fill-[#1F6BFF] dark:fill-[#4B8AFF] stroke-white dark:stroke-[#0B0F19]"
                            : isEmpty
                            ? "stroke-slate-400 dark:stroke-slate-500"
                            : !markerColor
                            ? "fill-slate-600 dark:fill-slate-300 stroke-white dark:stroke-[#0B0F19]"
                            : "stroke-white dark:stroke-[#0B0F19]"
                        )}
                        strokeWidth={1.1 * invScale}
                      />
                    </g>
                  );
                })}
              </g>
            </svg>

            {/* Hover Tooltip */}
            {tooltipLabel && (
              <div className="pointer-events-none absolute top-1.5 left-1.5 max-w-[calc(100%-64px)] truncate px-2 py-0.5 rounded bg-white/95 dark:bg-[#111726]/95 border border-slate-200 dark:border-[#1E293B] text-[10px] font-mono text-slate-800 dark:text-slate-100 shadow-xs">
                {tooltipLabel}
              </div>
            )}

            {/* Zoom & Reset Controls */}
            <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1">
              {isZoomedIn && (
                <button
                  type="button"
                  onClick={handleResetView}
                  title="Reset view"
                  aria-label="Reset map view"
                  className="p-1 rounded bg-white/90 dark:bg-[#111726]/90 border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleZoomBy(1.4)}
                title="Zoom in"
                aria-label="Zoom in map"
                className="p-1 rounded bg-white/90 dark:bg-[#111726]/90 border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                <Plus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => handleZoomBy(0.7)}
                disabled={!isZoomedIn}
                title="Zoom out"
                aria-label="Zoom out map"
                className="p-1 rounded bg-white/90 dark:bg-[#111726]/90 border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition-colors"
              >
                <Minus className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Unmapped Locations Chips (Remote, Unassigned) */}
          {unmappedChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {unmappedChips.map((chip) => {
                const isSelected = selectedSet.has(chip.id);
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => onSelectLocation(chip.id)}
                    onMouseEnter={() => onHoverLocation(chip.id)}
                    onMouseLeave={() => onHoverLocation(null)}
                    className={cn(
                      "px-2 py-0.5 rounded-full text-[10.5px] font-mono border transition-colors",
                      !chip.matchesSearch && "opacity-40",
                      isSelected
                        ? "bg-[#1F6BFF]/10 border-[#1F6BFF] text-[#1F6BFF] dark:text-[#4B8AFF] font-semibold"
                        : "bg-slate-100/80 dark:bg-[#0B0F19] border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
                    )}
                  >
                    {chip.name} &middot; {chip.ciCount}
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
