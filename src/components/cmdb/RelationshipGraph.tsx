"use client";

import React, { useState, useMemo, useRef, useEffect, useCallback, useLayoutEffect } from "react";
import Link from "next/link";
import * as Popover from "@radix-ui/react-popover";
import {
  Network,
  Plus,
  Trash2,
  Filter,
  ArrowRight,
  Layers,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Sliders,
  ExternalLink,
  Shield,
  Activity,
  Zap,
  ArrowUpRight,
  ArrowDownRight,
  DollarSign,
  Paperclip,
  Check,
  Lock,
  Boxes,
  Database,
  Server,
  Cloud,
  Radio,
  Briefcase,
  Search,
  Download,
  FileJson,
  X,
  AlertTriangle,
  AlertCircle,
  CheckCircle,
  Info,
  ChevronDown,
  ChevronRight,
  Maximize2,
  Sparkles,
  RefreshCw,
  Eye,
  CheckCircle2,
  XCircle,
  Clock,
  Crosshair,
  GitFork,
  ArrowDownLeft,
  ArrowUpLeft,
  Copy,
  Archive,
  Flame,
  Square,
  RotateCw,
  HeartPulse,
  Lightbulb,
  ArrowLeftRight,
  MoreHorizontal,
  Share2,
  Route,
  Calendar,
} from "lucide-react";
import type { Connection } from "@xyflow/react";
import {
  CIRelationship,
  CIItem,
  RelationshipType,
  DirectionType,
  CriticalityWeight,
  RelationshipSource,
  RelationshipStatus,
  CIClass,
} from "@/types/cmdb";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Lozenge, OperationalBadge, CriticalityBadge, TrustScoreBadge } from "@/components/ui/Lozenge";
import { Modal, ModalHeader, ModalFooter } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { useCMDB, detectDependencyCycle, getNormalizedDependencies } from "@/context/cmdb-context";
import { useLocationFilter } from "@/lib/location/location-context";
import { useTimezone } from "@/lib/timezone/timezone-context";
import {
  computeImpactAnalysis,
  getNodeRelationships,
  NodeNeighborRelationship,
  validateCandidateRelationship,
} from "@/lib/relationships/impact-logic";
import { computeGraphHealthScore, computeSpofMitigationSuggestions } from "@/lib/relationships/spof";
import {
  CHAOS_HOP_INTERVAL_MS,
  buildChaosSimulationPlan,
  deriveChaosVisualState,
  type ChaosSimulationPlan,
} from "@/lib/relationships/chaos-simulation";
import { formatMoney } from "@/lib/currency";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { N8nGraphCanvas } from "./graph/N8nGraphCanvas";
import {
  computeHighestImpactCi,
  findShortestDependencyPath,
  type GraphLayoutMode,
} from "./graph/graph-layout";
import { cn } from "@/lib/utils";

type GraphMode = "all" | "upstream" | "downstream";

interface ServiceImpactRank {
  id: string;
  serviceName: string;
  ciCount: number;
  revenueDisplay: string;
  revenueValue: number;
  isRevenueConfigured: boolean;
  topologyLayer: string;
  criticality: string;
}

function getTierNumber(ciClass: CIClass): number {
  switch (ciClass) {
    case "Business Service":
    case "Service Offering":
      return 0;
    case "Application":
    case "SaaS Subscription":
      return 1;
    case "Container/Pod":
    case "Server/VM":
      return 2;
    case "Database":
      return 3;
    case "Network Device":
    case "Security Devices":
    case "Cloud Resource":
      return 4;
    default:
      return 2;
  }
}

function getClassIcon(ciClass: CIClass) {
  switch (ciClass) {
    case "Business Service":
    case "Service Offering":
      return <Briefcase className="w-3.5 h-3.5 text-primary shrink-0" />;
    case "Application":
    case "SaaS Subscription":
      return <Boxes className="w-3.5 h-3.5 text-brand-blue shrink-0" />;
    case "Container/Pod":
    case "Server/VM":
      return <Server className="w-3.5 h-3.5 text-brand-cyan shrink-0" />;
    case "Database":
      return <Database className="w-3.5 h-3.5 text-success shrink-0" />;
    case "Network Device":
    case "Security Devices":
    case "Cloud Resource":
      return <Cloud className="w-3.5 h-3.5 text-warning shrink-0" />;
    default:
      return <Boxes className="w-3.5 h-3.5 text-secondary shrink-0" />;
  }
}

function isEdgeStale(rel: CIRelationship): boolean {
  if (rel.status === "stale") return true;
  if (!rel.lastSeen) return false;
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  return Date.now() - new Date(rel.lastSeen).getTime() > thirtyDaysMs;
}

export interface RelationshipGraphProps {
  initialFocusCiId?: string;
}

export function RelationshipGraph({ initialFocusCiId }: RelationshipGraphProps = {}) {
  const {
    cis,
    relationships,
    activeTenant,
    addRelationship,
    deleteRelationship,
    approveRelationship,
    rejectRelationship,
    getImpactAnalysis,
    canEdit,
    showToast,
  } = useCMDB();
  const {
    filteredCIsByLocation: scopedCis,
    filteredCIIdSet,
    isLocationFilterActive,
  } = useLocationFilter();
  const { displayCurrency, formatDisplayMoney, formatExactMoney, convertAmount } = useDisplayCurrency();
  const { formatDateTime } = useTimezone();

  const scopedRelationships = useMemo(
    () =>
      isLocationFilterActive
        ? relationships.filter(
            (r) => filteredCIIdSet.has(r.parentCiId) && filteredCIIdSet.has(r.childCiId)
          )
        : relationships,
    [relationships, isLocationFilterActive, filteredCIIdSet]
  );

  // Initial State: Compute highest dependency score on page load (Requirement 3: Do NOT hardcode CI-1002)
  const initialComputedCiId = useMemo(() => {
    return computeHighestImpactCi(scopedCis, getImpactAnalysis);
  }, [scopedCis, getImpactAnalysis]);

  const [selectedCiId, setSelectedCiId] = useState<string>(
    initialFocusCiId || initialComputedCiId || "CI-1002"
  );

  useEffect(() => {
    if (initialFocusCiId && scopedCis.some((c) => c.id === initialFocusCiId)) {
      setSelectedCiId(initialFocusCiId);
      setFocusMode(true);
      return;
    }
    if (
      !initialFocusCiId &&
      initialComputedCiId &&
      (!selectedCiId || selectedCiId === "CI-1002" || !scopedCis.some((c) => c.id === selectedCiId))
    ) {
      setSelectedCiId(initialComputedCiId);
    }
  }, [initialFocusCiId, initialComputedCiId, scopedCis, selectedCiId]);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<string>("");
  const [filterClass, setFilterClass] = useState<string>("");
  const [filterTier, setFilterTier] = useState<string>("");
  const [filterCriticality, setFilterCriticality] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [filterEnv, setFilterEnv] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchDropdownOpen, setSearchDropdownOpen] = useState<boolean>(false);
  const [searchPulseKey, setSearchPulseKey] = useState<number>(0);
  const [graphMode, setGraphMode] = useState<GraphMode>("all");
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState<boolean>(false);
  const [liveTraffic, setLiveTraffic] = useState<boolean>(true);
  const [collapsedTiers, setCollapsedTiers] = useState<Set<number>>(new Set());

  // Focus View State
  const [focusMode, setFocusMode] = useState<boolean>(Boolean(initialFocusCiId));
  const [focusDepth, setFocusDepth] = useState<1 | 2 | "all">(1);
  const [hopDepth, setHopDepth] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [layoutMode, setLayoutMode] = useState<GraphLayoutMode>("tiered");
  const [pathFromId, setPathFromId] = useState<string>("");
  const [pathToId, setPathToId] = useState<string>("");
  const [timeTravelDays, setTimeTravelDays] = useState<0 | 7 | 14 | 30>(0);
  const [showSpofsOnly, setShowSpofsOnly] = useState<boolean>(false);

  // Restore hops, dir, layout from URL query params on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const h = Number(params.get("hops"));
    if (h >= 1 && h <= 5) setHopDepth(h as 1 | 2 | 3 | 4 | 5);
    const d = params.get("dir");
    if (d === "upstream" || d === "downstream" || d === "all") setGraphMode(d);
    const l = params.get("layout");
    if (l === "tiered" || l === "hierarchical" || l === "force" || l === "radial") setLayoutMode(l);
  }, []);

  const shortestPathResult = useMemo(() => {
    if (!pathFromId || !pathToId) return null;
    return findShortestDependencyPath(pathFromId, pathToId, scopedRelationships);
  }, [pathFromId, pathToId, scopedRelationships]);

  const timeFilteredRelationships = useMemo(() => {
    if (timeTravelDays === 0) return scopedRelationships;
    const cutoff = Date.now() - timeTravelDays * 24 * 60 * 60 * 1000;
    return scopedRelationships.filter((r) => {
      if (!r.createdAt) return true;
      const t = new Date(r.createdAt).getTime();
      return Number.isNaN(t) || t <= cutoff;
    });
  }, [scopedRelationships, timeTravelDays]);

  const handleCopyShareLink = () => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("focus", selectedCiId);
    url.searchParams.set("hops", String(hopDepth));
    url.searchParams.set("dir", graphMode);
    url.searchParams.set("layout", layoutMode);
    navigator.clipboard?.writeText(url.toString());
    showToast("success", "Share Link Copied", "Graph state URL copied to clipboard.");
  };

  // Chaos Mode Simulation State (visual only; never mutates relationships or localStorage)
  const [chaosPlan, setChaosPlan] = useState<ChaosSimulationPlan | null>(null);
  const [chaosActive, setChaosActive] = useState<boolean>(false);
  const [chaosHop, setChaosHop] = useState<number>(-1);
  const [chaosDownServiceCount, setChaosDownServiceCount] = useState<number>(0);
  const [chaosRevenueLost, setChaosRevenueLost] = useState<number>(0);
  const chaosTimeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const chaosTickerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const chaosProgressRef = useRef<number>(0);
  const chaosTotalRevenueRef = useRef<number>(0);

  // Grouped CIs by Tier for CI Selector Dropdown (Tier 0 to Tier 4)
  const groupedCisByTier = useMemo(() => {
    const t0: CIItem[] = [];
    const t1: CIItem[] = [];
    const t2: CIItem[] = [];
    const t3: CIItem[] = [];
    const t4: CIItem[] = [];

    scopedCis.forEach((c) => {
      const tier = getTierNumber(c.ciClass);
      if (tier === 0) t0.push(c);
      else if (tier === 1) t1.push(c);
      else if (tier === 2) t2.push(c);
      else if (tier === 3 || c.id === "CI-1006") t3.push(c);
      else t4.push(c);
    });

    const sortByName = (a: CIItem, b: CIItem) => a.name.localeCompare(b.name);
    t0.sort(sortByName);
    t1.sort(sortByName);
    t2.sort(sortByName);
    t3.sort(sortByName);
    t4.sort(sortByName);

    return [
      { label: "Tier 0 - Business Services", items: t0 },
      { label: "Tier 1 - Applications", items: t1 },
      { label: "Tier 2 - Compute & Containers", items: t2 },
      { label: "Tier 3 - Databases & Storage", items: t3 },
      { label: "Tier 4 - Network & Security", items: t4 },
    ];
  }, [scopedCis]);

  // Add Edge Form State
  const [parentCiId, setParentCiId] = useState(cis[0]?.id || "");
  const [childCiId, setChildCiId] = useState(cis[1]?.id || "");
  const [relType, setRelType] = useState<RelationshipType>("Depends on");
  const [direction, setDirection] = useState<DirectionType>("Downstream");
  const [critWeight, setCritWeight] = useState<CriticalityWeight>("High");
  const [numericWeight, setNumericWeight] = useState<number>(1);
  const [edgeSource, setEdgeSource] = useState<RelationshipSource>("manual");
  const [edgeStatus, setEdgeStatus] = useState<RelationshipStatus>("active");
  const [notes, setNotes] = useState("");
  const [addEdgeError, setAddEdgeError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const canvasInnerRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [nodePositions, setNodePositions] = useState<Map<string, { x: number; y: number; width: number; height: number }>>(new Map());

  // Active filter count and Clear all handler
  const activeFilterCount =
    (searchQuery.trim() ? 1 : 0) +
    (filterClass ? 1 : 0) +
    (filterTier !== "" ? 1 : 0) +
    (filterCriticality ? 1 : 0) +
    (filterType ? 1 : 0) +
    (showSpofsOnly ? 1 : 0);

  const handleClearAllFilters = () => {
    setSearchQuery("");
    setFilterClass("");
    setFilterTier("");
    setFilterCriticality("");
    setFilterType("");
    setShowSpofsOnly(false);
  };

  // Feature 2: SPOF Detection, Graph Health Score (0-100), and In-Memory Mitigation Suggestions
  const healthScore = useMemo(
    () => computeGraphHealthScore(scopedCis, scopedRelationships),
    [scopedCis, scopedRelationships]
  );
  const spofIds = healthScore.spofResult.spofIds;

  // Task 3: In-memory score delta badge shown after user approves/deletes/adds an edge
  const [scoreDelta, setScoreDelta] = useState<number | null>(null);
  const prevScoreActionRef = useRef<number | null>(null);

  useEffect(() => {
    if (prevScoreActionRef.current !== null) {
      const diff = healthScore.score - prevScoreActionRef.current;
      prevScoreActionRef.current = null;
      setScoreDelta(diff !== 0 ? diff : null);
    }
  }, [healthScore.score]);

  useEffect(() => {
    prevScoreActionRef.current = null;
    setScoreDelta(null);
  }, [activeTenant, isLocationFilterActive, filteredCIIdSet]);

  const mitigationSuggestions = useMemo(
    () => computeSpofMitigationSuggestions(scopedCis, scopedRelationships, displayCurrency),
    [scopedCis, scopedRelationships, displayCurrency]
  );

  // Feature 1: Chaos Simulation Timer Lifecycle & Reset
  const clearChaosTimers = useCallback(() => {
    chaosTimeoutsRef.current.forEach((t) => clearTimeout(t));
    chaosTimeoutsRef.current = [];
    if (chaosTickerRef.current) {
      clearInterval(chaosTickerRef.current);
      chaosTickerRef.current = null;
    }
  }, []);

  const stopChaosSimulation = useCallback(() => {
    clearChaosTimers();
    chaosProgressRef.current = 0;
    chaosTotalRevenueRef.current = 0;
    setChaosActive(false);
    setChaosPlan(null);
    setChaosHop(-1);
    setChaosDownServiceCount(0);
    setChaosRevenueLost(0);
  }, [clearChaosTimers]);

  const startChaosSimulation = useCallback(
    (overrideCiId?: string) => {
      const targetId = overrideCiId || selectedCiId;
      if (!targetId) return;
      const plan = buildChaosSimulationPlan(
        targetId,
        scopedCis,
        scopedRelationships,
        displayCurrency
      );
      if (!plan) return;

      clearChaosTimers();
      if (targetId !== selectedCiId) {
        setSelectedCiId(targetId);
      }
      setDrawerOpen(false);
      setSelectedEdgeId(null);
      setChaosPlan(plan);
      setChaosActive(true);
      setChaosHop(0);
      setChaosDownServiceCount(
        plan.affectedServices[0]?.id === plan.sourceCiId ? 1 : 0
      );
      chaosProgressRef.current = plan.hopSteps.length === 0 ? 1 : 0;
      chaosTotalRevenueRef.current = plan.totalRevenuePerHour;
      setChaosRevenueLost(
        plan.hopSteps.length === 0 ? plan.totalRevenuePerHour : 0
      );

      // Schedule hop cascade every 700ms per upstream hop level (U1 -> U2 -> U3...)
      plan.hopSteps.forEach((step, idx) => {
        const delayMs = (idx + 1) * CHAOS_HOP_INTERVAL_MS;
        const timer = setTimeout(() => {
          setChaosHop(step.depth);
        }, delayMs);
        chaosTimeoutsRef.current.push(timer);
      });

      // Blink affected Tier 0 Business Services DOWN sequentially as their hop arrives
      plan.affectedServices.forEach((svc, svcIdx) => {
        const arrivalHopIdx = plan.hopSteps.findIndex((s) =>
          s.serviceIds.includes(svc.id)
        );
        const baseDelay =
          arrivalHopIdx >= 0
            ? (arrivalHopIdx + 1) * CHAOS_HOP_INTERVAL_MS + svcIdx * 220
            : (svcIdx + 1) * 350;
        const svcTimer = setTimeout(() => {
          setChaosDownServiceCount((prev) => Math.max(prev, svcIdx + 1));
        }, baseDelay);
        chaosTimeoutsRef.current.push(svcTimer);
      });

      // Smooth "Revenue Lost" count-up ticker from 0 -> totalRevenuePerHour
      if (plan.totalRevenuePerHour > 0 && plan.hopSteps.length > 0) {
        const totalDurationMs = Math.max(
          CHAOS_HOP_INTERVAL_MS,
          plan.hopSteps.length * CHAOS_HOP_INTERVAL_MS
        );
        const startMs = Date.now();
        chaosTickerRef.current = setInterval(() => {
          const elapsed = Date.now() - startMs;
          const progress = Math.min(1, elapsed / totalDurationMs);
          chaosProgressRef.current = progress;
          setChaosRevenueLost(Math.round(chaosTotalRevenueRef.current * progress));
          if (progress >= 1 && chaosTickerRef.current) {
            clearInterval(chaosTickerRef.current);
            chaosTickerRef.current = null;
          }
        }, 50);
      }
    },
    [selectedCiId, scopedCis, scopedRelationships, displayCurrency, clearChaosTimers]
  );

  // Clean up all timers on unmount, and stop simulation on tenant or location filter changes
  useEffect(() => {
    return () => clearChaosTimers();
  }, [clearChaosTimers]);

  useEffect(() => {
    stopChaosSimulation();
  }, [activeTenant, isLocationFilterActive, filteredCIIdSet, stopChaosSimulation]);

  // Reset Add Edge modal state on tenant switch so stale cross-tenant CI IDs never linger
  useEffect(() => {
    setIsAddModalOpen(false);
    setAddEdgeError(null);
    setNotes("");
    setParentCiId("");
    setChildCiId("");
  }, [activeTenant]);

  // Live validation for Add Edge / Drag-to-Connect modal (self-connect, duplicates across pending/stale, cycles)
  const addEdgeValidation = useMemo(() => {
    if (!parentCiId || !childCiId) {
      return { valid: false, error: "Select both Source CI and Target CI." };
    }
    return validateCandidateRelationship(
      { parentCiId, childCiId, relationshipType: relType },
      relationships,
      cis
    );
  }, [parentCiId, childCiId, relType, relationships, cis]);

  const openAddEdgeModal = useCallback(
    (prefillSourceId?: string, prefillTargetId?: string) => {
      const pool = scopedCis.length > 0 ? scopedCis : cis;
      const nextParent = prefillSourceId || selectedCiId || pool[0]?.id || "";
      const nextChild =
        prefillTargetId ||
        pool.find((c) => c.id !== nextParent)?.id ||
        nextParent;
      setParentCiId(nextParent);
      setChildCiId(nextChild);
      setRelType("Depends on");
      setDirection("Downstream");
      setCritWeight("High");
      setNumericWeight(1);
      setEdgeSource("manual");
      setEdgeStatus("active");
      setNotes("");
      setAddEdgeError(null);
      setIsAddModalOpen(true);
    },
    [scopedCis, cis, selectedCiId]
  );

  // Canvas drag-to-connect: open modal pre-filled without saving immediately
  const handleGraphConnect = useCallback(
    (connection: Connection) => {
      if (!canEdit || chaosActive) return;
      if (!connection.source || !connection.target) return;
      openAddEdgeModal(connection.source, connection.target);
    },
    [canEdit, chaosActive, openAddEdgeModal]
  );

  const handleSwapEdgeDirection = () => {
    setParentCiId(childCiId);
    setChildCiId(parentCiId);
    setAddEdgeError(null);
  };

  // Re-convert Chaos Revenue Lost & total dynamically when displayCurrency changes (e.g. INR -> USD -> EUR)
  useEffect(() => {
    if (!chaosActive || !chaosPlan) return;
    const refreshed = buildChaosSimulationPlan(
      chaosPlan.sourceCiId,
      scopedCis,
      scopedRelationships,
      displayCurrency
    );
    if (!refreshed) return;
    chaosTotalRevenueRef.current = refreshed.totalRevenuePerHour;
    setChaosPlan(refreshed);
    setChaosRevenueLost(
      Math.round(refreshed.totalRevenuePerHour * chaosProgressRef.current)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayCurrency]);

  const chaosState = useMemo(
    () =>
      deriveChaosVisualState(
        chaosPlan,
        chaosActive,
        chaosHop,
        chaosDownServiceCount
      ),
    [chaosPlan, chaosActive, chaosHop, chaosDownServiceCount]
  );

  // Keyboard navigation: Escape clears selection / exits focus / closes drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        setSelectedEdgeId(null);
        setFocusMode(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Filtered Relationships
  const filteredRelationships = useMemo(() => {
    if (!filterType) return scopedRelationships;
    if (filterType === "manual") return scopedRelationships.filter((r) => r.source === "manual" || !r.source);
    if (filterType === "discovered") return scopedRelationships.filter((r) => r.source === "discovered");
    if (filterType === "pending-review") return scopedRelationships.filter((r) => r.status === "pending-review" || r.status === "pending");
    if (filterType === "stale") return scopedRelationships.filter((r) => isEdgeStale(r));
    return scopedRelationships.filter((r) => r.relationshipType === filterType);
  }, [scopedRelationships, filterType]);

  // Selected CI & Impact Analysis Result (BFS Traversal)
  const selectedCi = useMemo(() => scopedCis.find((c) => c.id === selectedCiId), [scopedCis, selectedCiId]);

  // Dual Impact Analysis: Upstream (Change Impact) & Downstream (Root Cause), location-scoped
  const upstreamImpact = useMemo(() => {
    if (!selectedCi) return null;
    return computeImpactAnalysis(
      selectedCi.id,
      scopedCis,
      scopedRelationships,
      "upstream",
      6,
      undefined,
      displayCurrency
    );
  }, [selectedCi, scopedCis, scopedRelationships, displayCurrency]);

  const downstreamImpact = useMemo(() => {
    if (!selectedCi) return null;
    return computeImpactAnalysis(
      selectedCi.id,
      scopedCis,
      scopedRelationships,
      "downstream",
      6,
      undefined,
      displayCurrency
    );
  }, [selectedCi, scopedCis, scopedRelationships, displayCurrency]);

  const selectedImpact = useMemo(() => {
    if (graphMode === "downstream") return downstreamImpact;
    return upstreamImpact;
  }, [graphMode, upstreamImpact, downstreamImpact]);

  // Selected Edge
  const selectedEdge = useMemo(
    () => relationships.find((r) => r.id === selectedEdgeId) || null,
    [relationships, selectedEdgeId]
  );

  // Hop Depth Maps: U1, U2, U3 for Upstream; D1, D2, D3 for Downstream
  const upstreamNodeHopMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!upstreamImpact) return map;
    upstreamImpact.dependentCis.forEach((d) => {
      map.set(d.ci.id, d.depth);
    });
    return map;
  }, [upstreamImpact]);

  const downstreamNodeHopMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!downstreamImpact) return map;
    downstreamImpact.dependentCis.forEach((d) => {
      map.set(d.ci.id, d.depth);
    });
    return map;
  }, [downstreamImpact]);

  // Sets of Impacted Edge IDs for Highlighting
  const upstreamEdgeIds = useMemo(() => {
    if (!upstreamImpact) return new Set<string>();
    return new Set<string>(upstreamImpact.dependentCis.map((d) => d.relationship.id));
  }, [upstreamImpact]);

  const downstreamEdgeIds = useMemo(() => {
    if (!downstreamImpact) return new Set<string>();
    return new Set<string>(downstreamImpact.dependentCis.map((d) => d.relationship.id));
  }, [downstreamImpact]);

  // Focused Node IDs in Focus Mode
  const focusedNodeIds = useMemo(() => {
    if (!focusMode || !selectedCiId) return null;
    const set = new Set<string>();
    set.add(selectedCiId);

    const queue: { id: string; depth: number }[] = [{ id: selectedCiId, depth: 0 }];
    const maxD = focusDepth === "all" ? 99 : focusDepth;

    while (queue.length > 0) {
      const { id, depth } = queue.shift()!;
      if (depth < maxD) {
        relationships.forEach((r) => {
          if (r.parentCiId === id && !set.has(r.childCiId)) {
            set.add(r.childCiId);
            queue.push({ id: r.childCiId, depth: depth + 1 });
          } else if (r.childCiId === id && !set.has(r.parentCiId)) {
            set.add(r.parentCiId);
            queue.push({ id: r.parentCiId, depth: depth + 1 });
          }
        });
      }
    }

    return set;
  }, [focusMode, selectedCiId, focusDepth, relationships]);

  // Node Focus Relationships: Depends on (outgoing) and Used by (incoming)
  const nodeRelBreakdown = useMemo(() => {
    if (!selectedCiId) return { dependsOn: [], usedBy: [] };
    return getNodeRelationships(selectedCiId, scopedRelationships, scopedCis);
  }, [selectedCiId, scopedRelationships, scopedCis]);

  // Filter matching
  const matchesFilter = useCallback(
    (ci: CIItem) => {
      if (isLocationFilterActive && !filteredCIIdSet.has(ci.id)) return false;
      if (showSpofsOnly && !spofIds.has(ci.id)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = ci.name.toLowerCase().includes(q);
        const matchesId = ci.id.toLowerCase().includes(q);
        if (!matchesName && !matchesId) return false;
      }
      if (filterClass && ci.ciClass !== filterClass) return false;
      if (filterCriticality && !ci.businessCriticality.includes(filterCriticality)) return false;
      if (filterTier !== "") {
        if (filterTier === "0" && ci.ciClass !== "Business Service" && ci.ciClass !== "Service Offering") return false;
        if (filterTier === "1" && ci.ciClass !== "Application" && ci.ciClass !== "SaaS Subscription") return false;
        if (filterTier === "2" && ci.ciClass !== "Container/Pod" && ci.ciClass !== "Server/VM") return false;
        if (filterTier === "3" && ci.ciClass !== "Database" && ci.id !== "CI-1006") return false;
        if (
          filterTier === "4" &&
          ci.ciClass !== "Network Device" &&
          ci.ciClass !== "Security Devices" &&
          ci.ciClass !== "Cloud Resource" &&
          ci.ciClass !== "Network" &&
          ci.ciClass !== "Storage"
        )
          return false;
      }
      return true;
    },
    [
      searchQuery,
      filterClass,
      filterCriticality,
      filterTier,
      showSpofsOnly,
      spofIds,
      isLocationFilterActive,
      filteredCIIdSet,
    ]
  );

  // Group CIs into 5 Architectural Tiers
  const tier0CIs = useMemo(
    () =>
      scopedCis.filter(
        (c) =>
          (c.ciClass === "Business Service" || c.ciClass === "Service Offering") && matchesFilter(c)
      ),
    [scopedCis, matchesFilter]
  );

  const tier1CIs = useMemo(
    () =>
      scopedCis.filter(
        (c) =>
          (c.ciClass === "Application" || c.ciClass === "SaaS Subscription") && matchesFilter(c)
      ),
    [scopedCis, matchesFilter]
  );

  const tier2CIs = useMemo(
    () =>
      scopedCis.filter(
        (c) => (c.ciClass === "Container/Pod" || c.ciClass === "Server/VM") && matchesFilter(c)
      ),
    [scopedCis, matchesFilter]
  );

  const tier3CIs = useMemo(
    () =>
      scopedCis.filter(
        (c) => (c.ciClass === "Database" || c.id === "CI-1006") && matchesFilter(c)
      ),
    [scopedCis, matchesFilter]
  );

  const tier4CIs = useMemo(
    () =>
      scopedCis.filter(
        (c) =>
          (c.ciClass === "Network Device" ||
            c.ciClass === "Security Devices" ||
            (c.ciClass === "Cloud Resource" && c.id !== "CI-1006") ||
            c.ciClass === "Network" ||
            c.ciClass === "Storage") &&
          matchesFilter(c)
      ),
    [scopedCis, matchesFilter]
  );

  const isFilterActive = activeFilterCount > 0;
  const safeTier0 = tier0CIs;
  const safeTier1 = tier1CIs;
  const safeTier2 = tier2CIs;
  const safeTier3 = tier3CIs;
  const safeTier4 = tier4CIs;

  const totalVisibleNodes =
    safeTier0.length + safeTier1.length + safeTier2.length + safeTier3.length + safeTier4.length;

  // Measure card element positions for drawing exact SVG connector lines
  const updateNodePositions = useCallback(() => {
    if (!canvasInnerRef.current) return;
    const canvasRect = canvasInnerRef.current.getBoundingClientRect();
    const newPositions = new Map<string, { x: number; y: number; width: number; height: number }>();

    nodeRefs.current.forEach((el, id) => {
      if (el) {
        const rect = el.getBoundingClientRect();
        newPositions.set(id, {
          x: (rect.left + rect.right) / 2 - canvasRect.left,
          y: (rect.top + rect.bottom) / 2 - canvasRect.top,
          width: rect.width,
          height: rect.height,
        });
      }
    });

    setNodePositions((prev) => {
      if (prev.size !== newPositions.size) return newPositions;
      for (const [id, pos] of newPositions.entries()) {
        const p = prev.get(id);
        if (
          !p ||
          Math.abs(p.x - pos.x) > 0.5 ||
          Math.abs(p.y - pos.y) > 0.5 ||
          Math.abs(p.width - pos.width) > 0.5 ||
          Math.abs(p.height - pos.height) > 0.5
        ) {
          return newPositions;
        }
      }
      return prev;
    });
  }, []);

  const visibleNodesHash = useMemo(() => {
    return [
      safeTier0.map((c) => c.id).join(","),
      safeTier1.map((c) => c.id).join(","),
      safeTier2.map((c) => c.id).join(","),
      safeTier3.map((c) => c.id).join(","),
      safeTier4.map((c) => c.id).join(","),
      Array.from(collapsedTiers).sort().join(","),
      zoomLevel,
      panOffset.x,
      panOffset.y,
      focusMode ? selectedCiId : "",
      focusDepth,
    ].join("|");
  }, [
    safeTier0,
    safeTier1,
    safeTier2,
    safeTier3,
    safeTier4,
    collapsedTiers,
    zoomLevel,
    panOffset.x,
    panOffset.y,
    focusMode,
    selectedCiId,
    focusDepth,
  ]);

  useLayoutEffect(() => {
    updateNodePositions();
    const timer = setTimeout(updateNodePositions, 80);
    return () => clearTimeout(timer);
  }, [visibleNodesHash, updateNodePositions]);

  useEffect(() => {
    window.addEventListener("resize", updateNodePositions);
    return () => window.removeEventListener("resize", updateNodePositions);
  }, [updateNodePositions]);

  // Ranked Business Service Revenue Exposure List
  const rankedImpacts = useMemo<ServiceImpactRank[]>(() => {
    const allServices = cis.filter(
      (c) =>
        c.ciClass === "Business Service" ||
        c.ciClass === "Service Offering" ||
        c.revenuePerHour !== undefined
    );

    return allServices
      .map((svc) => {
        const linkedCount = relationships.filter(
          (r) => r.parentCiId === svc.id || r.childCiId === svc.id
        ).length;

        const rawRev =
          typeof svc.revenuePerHour === "number"
            ? svc.revenuePerHour
            : Number(svc.revenuePerHour);
        const isConfigured = Number.isFinite(rawRev);
        const srcCurr = svc.revenueCurrency || svc.currency || "USD";
        const conv = isConfigured
          ? formatDisplayMoney(rawRev, srcCurr, { compact: false, unit: "hr" })
          : null;
        const usdVal = isConfigured ? convertAmount(rawRev, srcCurr, displayCurrency) : null;

        return {
          id: svc.id,
          serviceName: svc.name,
          ciCount: linkedCount > 0 ? linkedCount : 1,
          revenueDisplay: conv ? conv.formatted : "Revenue impact not configured",
          revenueValue: usdVal ?? -1,
          isRevenueConfigured: isConfigured,
          topologyLayer: "Layer 0 • Business Service",
          criticality: svc.businessCriticality || "Tier 1 - Mission Critical",
        };
      })
      .sort((a, b) => b.revenueValue - a.revenueValue);
  }, [cis, relationships, formatDisplayMoney, convertAmount, displayCurrency]);

  // Banner text calculation
  const bannerInfo = useMemo(() => {
    if (!selectedCi) {
      return {
        headline:
          "Select a CI from the Configuration Item dropdown or click any node to evaluate blast radius, impacted business services, and downstream root cause dependencies.",
        isWarning: false,
      };
    }

    if (graphMode === "all") {
      const tier0Services = upstreamImpact?.affectedBusinessServices || [];
      const tier0Count = tier0Services.length;
      const revenue = upstreamImpact?.revenueAtRisk || 0;
      const serviceNames = tier0Services.map((s) => s.name).join(", ");
      const downCount = downstreamImpact?.dependentCis.length || 0;
      const upCount = upstreamImpact?.dependentCis.length || 0;

      if (tier0Count > 0) {
        const revFormatted =
          revenue > 0
            ? formatExactMoney(revenue, displayCurrency, { compact: false, unit: "hr" })
            : "unquantified revenue impact";
        return {
          headline: `All Relations: If ${selectedCi.name} fails, ${tier0Count} business service${
            tier0Count === 1 ? "" : "s"
          } stop (${serviceNames}) risking ${revFormatted} • Tracing ${downCount} downstream infrastructure root cause dependenc${
            downCount === 1 ? "y" : "ies"
          }.`,
          isWarning: true,
        };
      } else {
        const zeroRev = formatExactMoney(0, displayCurrency, { compact: false, unit: "hr" });
        return {
          headline: `All Relations: ${upCount} upstream consumer${
            upCount === 1 ? "" : "s"
          } affected (${zeroRev} direct revenue risk) • Tracing ${downCount} downstream infrastructure root cause dependenc${
            downCount === 1 ? "y" : "ies"
          }.`,
          isWarning: false,
        };
      }
    } else if (graphMode === "upstream") {
      const tier0Services = upstreamImpact?.affectedBusinessServices || [];
      const tier0Count = tier0Services.length;
      const revenue = upstreamImpact?.revenueAtRisk || 0;
      const serviceNames = tier0Services.map((s) => s.name).join(", ");

      if (tier0Count > 0) {
        const revText =
          revenue > 0
            ? `the company loses ${formatExactMoney(revenue, displayCurrency, { compact: false })} every hour.`
            : `financial downtime exposure is unconfigured.`;
        return {
          headline: `If ${selectedCi.name} goes down, ${tier0Count} business service${
            tier0Count === 1 ? "" : "s"
          } stop (${serviceNames}) and ${revText}`,
          isWarning: true,
        };
      } else {
        const count = upstreamImpact?.dependentCis.length || 0;
        const zeroRev = formatExactMoney(0, displayCurrency, { compact: false, unit: "hr" });
        return {
          headline: `If ${selectedCi.name} goes down, ${count} component${
            count === 1 ? "" : "s"
          } are affected with no direct business service revenue disruption (${zeroRev}).`,
          isWarning: false,
        };
      }
    } else {
      const candidates = downstreamImpact?.rootCauseCandidates || downstreamImpact?.dependentCis || [];
      return {
        headline: `Analyzing root cause dependencies for ${selectedCi.name}: walking down to ${
          candidates.length
        } underlying infrastructure component${candidates.length === 1 ? "" : "s"} across the stack.`,
        isWarning: false,
      };
    }
  }, [selectedCi, graphMode, upstreamImpact, downstreamImpact, formatExactMoney, displayCurrency]);

  // Node selection handler (opens drawer, updates single source of truth)
  const handleNodeClick = (id: string) => {
    setSelectedCiId(id);
    setSelectedEdgeId(null);
    setDrawerOpen(true);
  };

  // Dropdown CI selection handler (one source of truth)
  const handleCiDropdownChange = (id: string) => {
    if (!id) {
      setSelectedCiId("");
      setSelectedEdgeId(null);
      setDrawerOpen(false);
    } else {
      setSelectedCiId(id);
      setSelectedEdgeId(null);
      setDrawerOpen(true);
    }
  };

  // Edge selection handler
  const handleEdgeClick = (rel: CIRelationship) => {
    setSelectedEdgeId(rel.id);
    setDrawerOpen(true);
  };

  // Attach to change action
  const handleAttachToChange = () => {
    showToast(
      "success",
      "Attached to Change Record",
      `Attached ${selectedCi?.name} and its ${selectedImpact?.dependentCis.length || 0} dependent CIs to CHG-2024-8812.`
    );
  };

  // Edge approval & rejection
  const handleApproveEdge = (relId: string) => {
    prevScoreActionRef.current = healthScore.score;
    approveRelationship(relId);
    showToast("success", "Edge Approved", "Relationship verified and included in blast radius calculations.");
  };

  const handleRejectEdge = (relId: string) => {
    if (confirm("Are you sure you want to reject this discovered edge?")) {
      prevScoreActionRef.current = healthScore.score;
      rejectRelationship(relId);
      if (selectedEdgeId === relId) setSelectedEdgeId(null);
      showToast("info", "Edge Rejected", "Discovered relationship removed from topology.");
    }
  };

  const handleArchiveEdge = (relId: string) => {
    if (confirm("Archive this stale relationship?")) {
      prevScoreActionRef.current = healthScore.score;
      deleteRelationship(relId);
      if (selectedEdgeId === relId) setSelectedEdgeId(null);
      showToast("info", "Edge Archived", "Stale relationship archived and removed.");
    }
  };

  const handleDeleteEdge = (relId: string) => {
    if (confirm("Remove this relationship from the CMDB estate?")) {
      prevScoreActionRef.current = healthScore.score;
      deleteRelationship(relId);
      if (selectedEdgeId === relId) setSelectedEdgeId(null);
      showToast("info", "Relationship Removed", "Relationship deleted successfully.");
    }
  };

  // Canvas pan & zoom handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.target !== canvasRef.current && (e.target as HTMLElement).closest("[role='button']")) {
      return;
    }
    setIsDragging(true);
    setDragStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setPanOffset({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
  };

  const handleMouseUp = () => setIsDragging(false);

  const handleZoomIn = () => setZoomLevel((z) => Math.min(1.8, +(z + 0.15).toFixed(2)));
  const handleZoomOut = () => setZoomLevel((z) => Math.max(0.5, +(z - 0.15).toFixed(2)));
  const handleResetZoom = () => {
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
  };
  const handleFitToScreen = () => {
    setZoomLevel(0.9);
    setPanOffset({ x: 0, y: 0 });
  };

  // Tier collapse toggle
  const toggleTierCollapse = (tier: number) => {
    setCollapsedTiers((prev) => {
      const next = new Set(prev);
      if (next.has(tier)) next.delete(tier);
      else next.add(tier);
      return next;
    });
  };

  // Copy JSON handler
  const handleCopyJSON = () => {
    const payload = JSON.stringify(
      {
        nodes: cis.map((c) => ({
          id: c.id,
          name: c.name,
          class: c.ciClass,
          tier: getTierNumber(c.ciClass),
          revenuePerHour: c.revenuePerHour || null,
        })),
        edges: relationships.map((r) => ({
          id: r.id,
          source: r.parentCiId,
          target: r.childCiId,
          type: r.relationshipType,
          direction: r.direction,
          criticality: r.criticalityWeight,
          status: r.status || "manual",
        })),
      },
      null,
      2
    );
    navigator.clipboard.writeText(payload);
    showToast("success", "Topology Copied", "Full relationship topology copied to clipboard as JSON.");
  };

  // Add edge submit (uses unified pure validator so drag-to-connect & + Add Edge share identical rules)
  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateCandidateRelationship(
      { parentCiId, childCiId, relationshipType: relType },
      relationships,
      cis
    );
    if (!validation.valid) {
      setAddEdgeError(validation.error || "Invalid relationship.");
      return;
    }

    const p = cis.find((c) => c.id === parentCiId);
    const ch = cis.find((c) => c.id === childCiId);
    if (!p || !ch) {
      setAddEdgeError("Selected Source or Target CI could not be found in active tenant.");
      return;
    }

    prevScoreActionRef.current = healthScore.score;
    addRelationship({
      parentCiId: p.id,
      parentCiName: p.name,
      parentCiClass: p.ciClass,
      childCiId: ch.id,
      childCiName: ch.name,
      childCiClass: ch.ciClass,
      relationshipType: relType,
      direction: relType === "Connects to" ? "Bidirectional" : "Downstream",
      criticalityWeight: critWeight,
      numericWeight: Number(numericWeight) || 1,
      notes: notes || "Manually provisioned architectural edge",
      status: edgeStatus,
      source: edgeSource,
    });

    setIsAddModalOpen(false);
    setAddEdgeError(null);
    setNotes("");
    showToast("success", "Relationship Added", `Linked ${p.name} to ${ch.name}`);
  };

  return (
    <div className="space-y-4">
      {/* ----------------------------------------------------------------------- */}
      {/* 1. TOP TOOLBAR & CONTROLS */}
      {/* ----------------------------------------------------------------------- */}
      <div className="p-3.5 rounded-card bg-surface border border-border shadow-xs flex flex-wrap items-center justify-between gap-3">
        {/* Left: CI Selector Dropdown, View Mode Segmented Control, & Filters */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* 1. Configuration Item Dropdown (First control in toolbar) */}
          <div className="relative min-w-[260px]">
            <select
              aria-label="Configuration Item"
              value={selectedCiId || ""}
              onChange={(e) => handleCiDropdownChange(e.target.value)}
              className="w-full py-1.5 pl-3 pr-8 rounded-input text-xs font-semibold bg-sunken border border-border text-text-default focus:border-primary focus:outline-none cursor-pointer shadow-xs transition-colors"
            >
              <option value="">Select a CI...</option>
              {groupedCisByTier.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.items.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.id})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {/* 2. View Mode Segmented Control: [All relations | Upstream (Change Impact) | Downstream (Root Cause)] */}
          <div className="flex items-center bg-sunken rounded-button p-0.5 border border-border">
            <button
              type="button"
              onClick={() => setGraphMode("all")}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1 rounded-xs text-xs font-semibold transition-all",
                graphMode === "all"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-text-muted hover:text-text-default"
              )}
              title="Show both upstream blast radius and downstream root cause relations"
            >
              <Network className="w-3.5 h-3.5" />
              <span>All relations</span>
            </button>
            <button
              type="button"
              onClick={() => setGraphMode("upstream")}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1 rounded-xs text-xs font-semibold transition-all",
                graphMode === "upstream"
                  ? "bg-danger text-white shadow-xs"
                  : "text-text-muted hover:text-text-default"
              )}
              title="Walk upward to consumers to evaluate blast radius when this CI fails"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Upstream (Change Impact)</span>
            </button>
            <button
              type="button"
              onClick={() => setGraphMode("downstream")}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1 rounded-xs text-xs font-semibold transition-all",
                graphMode === "downstream"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-text-muted hover:text-text-default"
              )}
              title="Walk downward to underlying compute, databases and network to find root cause"
            >
              <ArrowDownRight className="w-3.5 h-3.5" />
              <span>Downstream (Root Cause)</span>
            </button>
          </div>

          {/* Search CI in Graph (with instant jump & center) */}
          <div className="relative min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchDropdownOpen(true)}
              onBlur={() => setTimeout(() => setSearchDropdownOpen(false), 150)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchDropdownOpen(true);
              }}
              placeholder="Search CI in graph..."
              aria-label="Search CI in graph"
              className="w-full pl-8 pr-7 py-1 rounded-input text-xs bg-sunken border border-border focus:border-primary focus:outline-none text-text-default placeholder:text-text-muted"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-default"
              >
                <X className="w-3 h-3" />
              </button>
            )}
            {searchDropdownOpen && searchQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-xl bg-surface border border-border shadow-dropdown p-1 z-50 text-xs">
                {scopedCis
                  .filter(
                    (c) =>
                      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                      c.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
                      c.ciClass.toLowerCase().includes(searchQuery.toLowerCase())
                  )
                  .slice(0, 8)
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSelectedCiId(c.id);
                        setSearchPulseKey((k) => k + 1);
                        setSearchQuery("");
                        setSearchDropdownOpen(false);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-sunken flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold text-text-default truncate">{c.name}</span>
                      <span className="text-[10px] font-mono text-text-muted shrink-0">
                        {c.id} &middot; {c.ciClass}
                      </span>
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* Filters Popover (Class, Tier, Status, Environment, Edge Source) */}
          <Popover.Root>
            <Popover.Trigger asChild>
              <button
                type="button"
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-input text-xs font-semibold border transition-colors",
                  activeFilterCount > 0 || filterStatus || filterEnv
                    ? "bg-primary/10 border-primary/40 text-primary"
                    : "bg-sunken border-border text-text-secondary hover:text-text-default"
                )}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Filters</span>
                {(activeFilterCount + (filterStatus ? 1 : 0) + (filterEnv ? 1 : 0)) > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-primary text-white text-[10px] font-mono">
                    {activeFilterCount + (filterStatus ? 1 : 0) + (filterEnv ? 1 : 0)}
                  </span>
                )}
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="start"
                sideOffset={6}
                className="z-50 w-72 rounded-xl border border-border bg-surface p-3 shadow-dropdown text-xs space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-border pb-1.5">
                  <span className="font-bold text-text-default">Graph Filters</span>
                  <button
                    type="button"
                    onClick={() => {
                      handleClearAllFilters();
                      setFilterStatus("");
                      setFilterEnv("");
                    }}
                    className="text-[11px] text-primary hover:underline font-medium"
                  >
                    Clear all
                  </button>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-text-muted mb-1">CI Type</label>
                  <select
                    value={filterClass}
                    onChange={(e) => setFilterClass(e.target.value)}
                    className="w-full py-1 px-2 rounded-input bg-sunken border border-border text-text-default"
                  >
                    <option value="">All Classes</option>
                    <option value="Business Service">Business Service</option>
                    <option value="Application">Application</option>
                    <option value="Database">Database</option>
                    <option value="Server/VM">Server/VM</option>
                    <option value="Container/Pod">Container/Pod</option>
                    <option value="Network Device">Network Device</option>
                    <option value="Security Devices">Security Devices</option>
                    <option value="Cloud Resource">Cloud Resource</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-text-muted mb-1">Tier</label>
                  <select
                    value={filterTier}
                    onChange={(e) => setFilterTier(e.target.value)}
                    className="w-full py-1 px-2 rounded-input bg-sunken border border-border text-text-default"
                  >
                    <option value="">All Tiers</option>
                    <option value="0">Tier 0 (Business Services)</option>
                    <option value="1">Tier 1 (Applications)</option>
                    <option value="2">Tier 2 (Compute &amp; Pods)</option>
                    <option value="3">Tier 3 (Databases &amp; Storage)</option>
                    <option value="4">Tier 4 (Network &amp; Security)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-text-muted mb-1">Status</label>
                    <select
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value)}
                      className="w-full py-1 px-2 rounded-input bg-sunken border border-border text-text-default"
                    >
                      <option value="">All</option>
                      <option value="Operational">Operational</option>
                      <option value="Degraded">Degraded</option>
                      <option value="Non-operational">Non-operational</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-text-muted mb-1">Environment</label>
                    <select
                      value={filterEnv}
                      onChange={(e) => setFilterEnv(e.target.value)}
                      className="w-full py-1 px-2 rounded-input bg-sunken border border-border text-text-default"
                    >
                      <option value="">All</option>
                      <option value="Production">Production</option>
                      <option value="Staging">Staging</option>
                      <option value="Development">Development</option>
                    </select>
                  </div>
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>

          <div className="flex items-center gap-2">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="py-1 px-2.5 rounded-input text-xs bg-sunken border border-border text-text-default focus:border-primary focus:outline-none cursor-pointer"
            >
              <option value="">All Edges ({relationships.length})</option>
              <option value="manual">Manual Edges</option>
              <option value="discovered">Discovered (AI)</option>
              <option value="pending-review">Pending Review</option>
              <option value="stale">Stale (&gt;30d)</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setShowSpofsOnly((prev) => {
                  const next = !prev;
                  if (
                    next &&
                    healthScore.spofResult.spofs.length > 0 &&
                    !spofIds.has(selectedCiId)
                  ) {
                    setSelectedCiId(healthScore.spofResult.spofs[0].ciId);
                  }
                  return next;
                });
              }}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-input text-xs font-semibold border transition-colors cursor-pointer",
                showSpofsOnly
                  ? "bg-amber-500/15 border-amber-500/45 text-amber-800 dark:text-amber-300"
                  : "bg-sunken border-border text-text-secondary hover:text-text-default"
              )}
              title="Filter graph to Single Points of Failure only"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              <span>Show SPOFs only ({healthScore.spofResult.spofs.length})</span>
            </button>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-danger/10 text-danger hover:bg-danger/20 font-medium transition-colors"
              >
                <X className="w-3 h-3" />
                <span>Clear all ({activeFilterCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* Right: Hop Depth Stepper, Direction Toggle, Focus Controls, Signals, Add Edge */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* 1-5 Hop Depth Stepper */}
          <div
            className="inline-flex items-center bg-sunken rounded-button p-0.5 border border-border text-xs"
            role="group"
            aria-label="Hop depth"
          >
            <button
              type="button"
              disabled={hopDepth <= 1}
              onClick={() => setHopDepth((h) => Math.max(1, h - 1) as 1 | 2 | 3 | 4 | 5)}
              className="px-2 py-1 rounded hover:bg-surface text-text-secondary disabled:opacity-40 font-bold"
              title="Decrease hop depth"
              aria-label="Decrease hop depth"
            >
              -
            </button>
            <span className="px-2 font-mono font-semibold tabular-nums text-text-default">
              {hopDepth} {hopDepth === 1 ? "hop" : "hops"}
            </span>
            <button
              type="button"
              disabled={hopDepth >= 5}
              onClick={() => setHopDepth((h) => Math.min(5, h + 1) as 1 | 2 | 3 | 4 | 5)}
              className="px-2 py-1 rounded hover:bg-surface text-text-secondary disabled:opacity-40 font-bold"
              title="Increase hop depth"
              aria-label="Increase hop depth"
            >
              +
            </button>
          </div>

          {/* Direction Toggle: Upstream / Downstream / Both */}
          <div
            className="inline-flex items-center bg-sunken rounded-button p-0.5 border border-border text-xs"
            role="group"
            aria-label="Graph direction"
          >
            {(
              [
                { value: "upstream", label: "Upstream" },
                { value: "downstream", label: "Downstream" },
                { value: "all", label: "Both" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setGraphMode(opt.value)}
                className={cn(
                  "px-2.5 py-1 rounded-xs font-semibold transition-all",
                  graphMode === opt.value
                    ? "bg-surface text-primary shadow-xs"
                    : "text-text-muted hover:text-text-default"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Layout Switcher, Path Finder, Time Travel, Share Link */}
          <select
            value={layoutMode}
            onChange={(e) => setLayoutMode(e.target.value as GraphLayoutMode)}
            aria-label="Graph layout mode"
            title="Switch graph layout"
            className="py-1 px-2 rounded-input text-xs bg-sunken border border-border text-text-default focus:border-primary focus:outline-none cursor-pointer"
          >
            <option value="tiered">Layout: Tiered</option>
            <option value="hierarchical">Layout: Hierarchical</option>
            <option value="force">Layout: Force</option>
            <option value="radial">Layout: Radial</option>
          </select>

          <Popover.Root>
            <Popover.Trigger asChild>
              <button
                type="button"
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-input text-xs font-semibold border transition-colors",
                  shortestPathResult
                    ? "bg-primary/15 border-primary/40 text-primary"
                    : "bg-sunken border-border text-text-secondary hover:text-text-default"
                )}
                title="Find shortest dependency path between two CIs"
              >
                <Route className="w-3.5 h-3.5" />
                <span>Path Finder</span>
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="end"
                sideOffset={6}
                className="z-50 w-72 rounded-xl border border-border bg-surface p-3 shadow-dropdown text-xs space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-border pb-1.5">
                  <span className="font-bold text-text-default">Shortest Path Finder</span>
                  {(pathFromId || pathToId) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPathFromId("");
                        setPathToId("");
                      }}
                      className="text-[11px] text-primary hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-text-muted mb-1">CI A (Start)</label>
                  <select
                    value={pathFromId}
                    onChange={(e) => setPathFromId(e.target.value)}
                    className="w-full py-1 px-2 rounded-input bg-sunken border border-border text-text-default"
                  >
                    <option value="">Select CI A...</option>
                    {scopedCis.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.id})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-text-muted mb-1">CI B (Target)</label>
                  <select
                    value={pathToId}
                    onChange={(e) => setPathToId(e.target.value)}
                    className="w-full py-1 px-2 rounded-input bg-sunken border border-border text-text-default"
                  >
                    <option value="">Select CI B...</option>
                    {scopedCis.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.id})
                      </option>
                    ))}
                  </select>
                </div>
                {pathFromId && pathToId && (
                  <p className="text-[11px] font-mono text-primary">
                    {shortestPathResult
                      ? `Shortest path: ${shortestPathResult.pathLength} hops (${shortestPathResult.nodeIds.size} CIs)`
                      : "No connecting path found in current scope."}
                  </p>
                )}
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>

          <select
            value={timeTravelDays}
            onChange={(e) => setTimeTravelDays(Number(e.target.value) as 0 | 7 | 14 | 30)}
            aria-label="Time travel snapshot"
            title="View relationships as of a past date (mock snapshot)"
            className="hidden xl:block py-1 px-2 rounded-input text-xs bg-sunken border border-border text-text-default focus:border-primary focus:outline-none cursor-pointer"
          >
            <option value={0}>As of: Live</option>
            <option value={7}>As of: 7d ago</option>
            <option value={14}>As of: 14d ago</option>
            <option value={30}>As of: 30d ago</option>
          </select>

          <Button
            size="sm"
            variant="outline"
            leftIcon={<Share2 className="w-3.5 h-3.5" />}
            onClick={handleCopyShareLink}
            title="Copy share link with current graph state"
          >
            Share
          </Button>

          {/* Focus Toggle & Depth Controls */}
          <div className="flex items-center bg-sunken rounded-button p-0.5 border border-border">
            <button
              type="button"
              onClick={() => setFocusMode((f) => !f)}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 rounded-xs text-xs font-semibold transition-all",
                focusMode
                  ? "bg-brand-500 text-white shadow-xs"
                  : "text-text-muted hover:text-text-default"
              )}
              title="Isolate focus to selected CI and its direct neighbors"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>Focus {focusMode ? "ON" : "OFF"}</span>
            </button>
            {focusMode && (
              <div className="flex items-center pl-1 pr-1 border-l border-border/60 gap-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setFocusDepth(1)}
                  className={cn(
                    "px-1.5 py-0.5 rounded font-mono font-bold",
                    focusDepth === 1 ? "bg-primary/20 text-primary" : "text-text-muted hover:text-text-default"
                  )}
                >
                  1h
                </button>
                <button
                  type="button"
                  onClick={() => setFocusDepth(2)}
                  className={cn(
                    "px-1.5 py-0.5 rounded font-mono font-bold",
                    focusDepth === 2 ? "bg-primary/20 text-primary" : "text-text-muted hover:text-text-default"
                  )}
                >
                  2h
                </button>
                <button
                  type="button"
                  onClick={() => setFocusDepth("all")}
                  className={cn(
                    "px-1.5 py-0.5 rounded font-mono font-bold",
                    focusDepth === "all" ? "bg-primary/20 text-primary" : "text-text-muted hover:text-text-default"
                  )}
                >
                  All
                </button>
              </div>
            )}
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center gap-1 bg-sunken rounded-button p-0.5 border border-border">
            <button
              onClick={handleZoomIn}
              className="p-1 rounded-button hover:bg-surface text-text-muted hover:text-text-default transition-colors"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleZoomOut}
              className="p-1 rounded-button hover:bg-surface text-text-muted hover:text-text-default transition-colors"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleResetZoom}
              className="px-1.5 py-0.5 rounded-button hover:bg-surface text-[10px] font-mono text-text-muted hover:text-text-default"
              title="100% Zoom"
            >
              100%
            </button>
            <button
              onClick={handleFitToScreen}
              className="p-1 rounded-button hover:bg-surface text-text-muted hover:text-text-default transition-colors"
              title="Fit to Screen"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Live Signals Toggle (Desktop) */}
          <div className="hidden lg:flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLiveTraffic((prev) => !prev)}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 rounded-button text-xs border transition-all cursor-pointer",
                liveTraffic
                  ? "bg-brand-500/10 border-brand-500/30 text-brand-500 font-semibold"
                  : "bg-surface border-border text-text-muted hover:text-text-default"
              )}
              title="Toggle live telemetry pulse animation across nodes"
            >
              <Activity className={cn("w-3.5 h-3.5", liveTraffic && "animate-pulse text-brand-cyan")} />
              <span>Live Signals</span>
              <span
                className={cn(
                  "w-1.5 h-1.5 rounded-full",
                  liveTraffic ? "bg-success animate-ping" : "bg-text-muted"
                )}
              />
            </button>

            {/* Copy JSON */}
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<Copy className="w-3.5 h-3.5" />}
              onClick={handleCopyJSON}
              title="Copy graph topology JSON to clipboard"
            >
              Copy JSON
            </Button>

            {/* Chaos Mode Controls: Simulate Failure / Stop / Replay */}
            {!chaosActive ? (
              <Button
                size="sm"
                variant="outline"
                disabled={!selectedCi}
                leftIcon={<Flame className="w-3.5 h-3.5 text-rose-500" />}
                onClick={() => startChaosSimulation()}
                title="Simulate cascade failure from the selected CI (visual only)"
              >
                Simulate Failure
              </Button>
            ) : (
              <div className="inline-flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<RotateCw className="w-3.5 h-3.5" />}
                  onClick={() => startChaosSimulation(chaosPlan?.sourceCiId)}
                >
                  Replay
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  leftIcon={<Square className="w-3 h-3 fill-current" />}
                  onClick={stopChaosSimulation}
                >
                  Stop
                </Button>
              </div>
            )}
          </div>

          {/* Responsive More Menu (< lg) */}
          <div className="relative lg:hidden">
            <Button
              size="sm"
              variant="outline"
              leftIcon={<MoreHorizontal className="w-3.5 h-3.5" />}
              onClick={() => setMoreActionsOpen((p) => !p)}
              aria-label="More graph actions"
            >
              More
            </Button>
            {moreActionsOpen && (
              <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-surface border border-border shadow-dropdown p-1.5 z-40 text-xs space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setLiveTraffic((p) => !p);
                    setMoreActionsOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-sunken flex items-center justify-between"
                >
                  <span>Live Signals</span>
                  <span className={cn("text-[10px] font-mono", liveTraffic ? "text-success" : "text-muted")}>
                    {liveTraffic ? "ON" : "OFF"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleCopyJSON();
                    setMoreActionsOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-sunken"
                >
                  Copy Topology JSON
                </button>
                <button
                  type="button"
                  disabled={!selectedCi && !chaosActive}
                  onClick={() => {
                    if (chaosActive) stopChaosSimulation();
                    else startChaosSimulation();
                    setMoreActionsOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-sunken text-rose-500 font-medium disabled:opacity-40"
                >
                  {chaosActive ? "Stop Failure Simulation" : "Simulate Failure"}
                </button>
              </div>
            )}
          </div>

          {/* Add Edge Button (Editors Only) */}
          {canEdit && (
            <Button
              size="sm"
              variant="primary"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => openAddEdgeModal()}
            >
              Add Edge
            </Button>
          )}

          {/* Toolbar link hint to create CIs on dedicated creation page */}
          <Link
            href="/cis/new"
            className="text-[11px] font-medium text-text-muted hover:text-primary underline underline-offset-2 transition-colors whitespace-nowrap"
          >
            Need a new CI? Create it in /cis/new
          </Link>
        </div>
      </div>

      {/* ----------------------------------------------------------------------- */}
      {/* 2. PLAIN-LANGUAGE BANNER ABOVE GRAPH (ALWAYS VISIBLE) */}
      {/* ----------------------------------------------------------------------- */}
      {chaosActive && chaosPlan && (
        <div
          role="status"
          aria-live="polite"
          className="p-3.5 rounded-card border border-rose-500/45 bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in duration-150"
        >
          <div className="flex items-center gap-2.5">
            <Flame className="w-4 h-4 text-rose-500 animate-pulse shrink-0" />
            <div className="text-xs">
              <p className="font-bold text-rose-700 dark:text-rose-300">
                Simulating failure of {chaosPlan.sourceCiName}:{" "}
                {chaosState.failedNodeIds.size} CIs impacted,{" "}
                {chaosState.downServiceIds.size} business services,{" "}
                ~{(chaosState.downServiceIds.size * 450).toLocaleString()} affected users,{" "}
                {Math.max(1, chaosState.downServiceIds.size)} SLA risks,{" "}
                {formatMoney(chaosRevenueLost, displayCurrency, {
                  compact: false,
                  showDecimals: false,
                  unit: "hr",
                })}{" "}
                at risk
              </p>
              <p className="text-[11px] text-text-secondary">
                Visual failure propagation only (hop {Math.max(0, chaosHop)}/{chaosPlan.maxDepth}). Active edges only; no relationships or localStorage are modified.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="xs"
              variant="outline"
              leftIcon={<RotateCw className="w-3 h-3" />}
              onClick={() => startChaosSimulation(chaosPlan.sourceCiId)}
            >
              Replay
            </Button>
            <Button
              size="xs"
              variant="danger"
              leftIcon={<Square className="w-3 h-3 fill-current" />}
              onClick={stopChaosSimulation}
            >
              Stop
            </Button>
          </div>
        </div>
      )}

      <div
        className={cn(
          "p-3.5 rounded-card border shadow-xs space-y-2 transition-colors",
          bannerInfo.isWarning
            ? "bg-danger/10 border-danger/30 text-text-default"
            : "bg-surface border-border text-text-default"
        )}
      >
        <div className="flex items-start gap-2.5">
          <AlertCircle
            className={cn(
              "w-4 h-4 shrink-0 mt-0.5",
              bannerInfo.isWarning ? "text-danger" : "text-primary"
            )}
          />
          <div className="space-y-1.5 flex-1">
            <p className="text-xs font-semibold leading-relaxed text-text-default">
              {bannerInfo.headline}
            </p>
            {/* One-Line Legend Strip */}
            <div className="flex items-center gap-2 flex-wrap text-[11px] text-text-muted pt-0.5 border-t border-border/40">
              <span className="font-medium text-text-secondary">top = business services</span>
              <span>&bull;</span>
              <span className="font-medium text-text-secondary">bottom = infrastructure</span>
              <span>&bull;</span>
              {(graphMode === "all" || graphMode === "upstream") && (
                <>
                  <span className="inline-flex items-center gap-1 text-danger font-semibold">
                    <span className="w-2.5 h-2.5 rounded-xs border border-danger bg-danger/20" />
                    red box = upstream failure
                  </span>
                  <span>&bull;</span>
                  <span className="text-danger font-mono font-bold">U1/U2/U3 = upstream hops</span>
                  <span>&bull;</span>
                  <span className="inline-flex items-center gap-1 text-danger font-semibold">
                    <span className="w-4 border-b-2 border-dashed border-danger animate-pulse" />
                    animated red line = failure path
                  </span>
                </>
              )}
              {graphMode === "all" && <span>&bull;</span>}
              {(graphMode === "all" || graphMode === "downstream") && (
                <>
                  <span className="inline-flex items-center gap-1 text-brand-blue font-semibold">
                    <span className="w-2.5 h-2.5 rounded-xs border border-primary bg-primary/20" />
                    blue box = downstream root cause
                  </span>
                  <span>&bull;</span>
                  <span className="text-brand-blue font-mono font-bold">D1/D2/D3 = downstream hops</span>
                  <span>&bull;</span>
                  <span className="inline-flex items-center gap-1 text-brand-blue font-semibold">
                    <span className="w-4 border-b-2 border-dashed border-blue-500 animate-pulse" />
                    animated blue line = dependency path
                  </span>
                </>
              )}
            </div>
          </div>

          {focusMode && (
            <button
              onClick={() => setFocusMode(false)}
              className="text-[11px] px-2 py-0.5 rounded bg-surface border border-border hover:bg-sunken text-primary font-semibold shrink-0"
            >
              Show full graph
            </button>
          )}
        </div>
      </div>

      {/* ----------------------------------------------------------------------- */}
      {/* 3. FULL-WIDTH WORKFLOW CANVAS (N8N ENGINE) */}
      {/* ----------------------------------------------------------------------- */}
      <Card className="bg-surface border-border overflow-hidden shadow-card relative w-full">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2 pb-2 pt-3 px-4 sm:px-6">
          <div>
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <span>Interactive Dependency Workflow Canvas</span>
              <Lozenge appearance="bold" variant="info" size="xs">
                n8n Engine
              </Lozenge>
            </CardTitle>
            <CardDescription className="text-xs">
              {selectedCi
                ? `Displaying ${focusMode ? (focusDepth === "all" ? hopDepth : focusDepth) : hopDepth}-hop relationship subgraph centered on ${selectedCi.name}`
                : "Select a CI to inspect blast radius, impacted business services and root-cause dependencies"}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Lozenge appearance="subtle" variant="info" size="xs">
              {filteredRelationships.length} Mapped Edges
            </Lozenge>
            <Lozenge appearance="subtle" variant="neutral" size="xs">
              {scopedCis.length} Total CIs
            </Lozenge>
          </div>
        </CardHeader>

        {/* n8n-Style Workflow Canvas */}
        <div className="p-2 sm:p-3 bg-sunken/40">
          <N8nGraphCanvas
            selectedCiId={selectedCiId}
            selectedEdgeId={selectedEdgeId}
            cis={scopedCis}
            relationships={timeFilteredRelationships}
            graphMode={graphMode}
            focusMode={focusMode}
            focusDepth={focusDepth}
            hopDepth={hopDepth}
            layoutMode={layoutMode}
            pathHighlight={shortestPathResult}
            upstreamHopMap={upstreamNodeHopMap}
            downstreamHopMap={downstreamNodeHopMap}
            upstreamEdgeIds={upstreamEdgeIds}
            downstreamEdgeIds={downstreamEdgeIds}
            spofIds={spofIds}
            chaosState={chaosState}
            hasSevereRisk={upstreamImpact?.riskLevel === "Severe"}
            filterPredicate={(ci) =>
              matchesFilter(ci) &&
              (!filterStatus || ci.operationalStatus === filterStatus) &&
              (!filterEnv || ci.environment === filterEnv)
            }
            edgeFilterPredicate={(r) =>
              filterType === "" || filteredRelationships.some((fr) => fr.id === r.id)
            }
            onNodeClick={handleNodeClick}
            onEdgeClick={handleEdgeClick}
            onPaneClick={() => setFocusMode(false)}
            fitTriggerKey={`${selectedCiId}-${hopDepth}-${graphMode}-${focusMode}-${searchPulseKey}`}
            nodesConnectable={canEdit && !chaosActive}
            onConnect={handleGraphConnect}
          />
        </div>
      </Card>

      {/* ----------------------------------------------------------------------- */}
      {/* 4. BOTTOM PANELS: GRAPH HEALTH SCORE + RANKED RISK & SELECTED CI IMPACT */}
      {/* ----------------------------------------------------------------------- */}
      <Card className="bg-surface border-border shadow-card">
        <CardHeader className="pb-3 border-b border-border/50">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <HeartPulse className="w-4 h-4 text-primary shrink-0" />
              <CardTitle className="text-sm font-bold">Graph Health Score</CardTitle>
              <span
                className="inline-flex items-center gap-1 text-xs text-text-muted cursor-help"
                title={healthScore.penalties.map((p) => p.detail).join(" | ")}
                aria-label={`Penalty breakdown: ${healthScore.penalties.map((p) => p.detail).join(", ")}`}
              >
                <Info className="w-3.5 h-3.5" />
                <span className="hidden md:inline text-[11px]">
                  {healthScore.penalties.map((p) => p.detail).join(" · ")}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {scoreDelta !== null && scoreDelta !== 0 && (
                <Lozenge
                  appearance="bold"
                  variant={scoreDelta > 0 ? "success" : "danger"}
                  size="sm"
                >
                  {scoreDelta > 0 ? `+${scoreDelta}` : `${scoreDelta}`}
                </Lozenge>
              )}
              <Lozenge
                appearance="subtle"
                variant={healthScore.spofResult.spofs.length > 0 ? "warning" : "success"}
                size="sm"
              >
                {healthScore.spofResult.spofs.length} {healthScore.spofResult.spofs.length === 1 ? "SPOF" : "SPOFs"}
              </Lozenge>
              <Lozenge
                appearance="bold"
                variant={
                  healthScore.band === "green"
                    ? "success"
                    : healthScore.band === "amber"
                    ? "warning"
                    : "danger"
                }
                size="sm"
              >
                {healthScore.score}/100 &bull; {healthScore.bandLabel}
              </Lozenge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-3.5 space-y-2.5 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-text-default">
            <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>Suggestions</span>
          </div>
          {mitigationSuggestions.length === 0 ? (
            <p className="text-[11px] text-text-muted">
              No high-impact SPOF remediation suggestions for the current tenant graph.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {mitigationSuggestions.map((sug) => (
                <button
                  key={sug.ciId}
                  type="button"
                  onClick={() => setSelectedCiId(sug.ciId)}
                  className={cn(
                    "text-left p-2.5 rounded-lg border transition-all flex items-center justify-between gap-2 cursor-pointer",
                    selectedCiId === sug.ciId
                      ? "bg-primary/10 border-primary/40 text-text-default"
                      : "bg-sunken/50 border-border hover:border-primary/40 hover:bg-sunken text-text-default"
                  )}
                >
                  <span className="text-xs font-medium">{sug.message}</span>
                  <Lozenge appearance="subtle" variant="success" size="xs" className="shrink-0">
                    &minus;{sug.reduction} risk
                  </Lozenge>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Card 1: Ranked Business Service Risk */}
        <Card className="bg-surface border-border shadow-card flex flex-col justify-between">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CardTitle className="text-sm font-bold">Ranked Business Service Risk</CardTitle>
                <Lozenge appearance="subtle" variant="danger" size="xs">
                  Financial Exposure
                </Lozenge>
              </div>
              <span className="text-xs text-text-muted font-mono">{rankedImpacts.length} Services</span>
            </div>
            <CardDescription className="text-xs">
              Dynamic downtime revenue exposure calculated from business services
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs flex-1 max-h-[360px] overflow-y-auto pr-1">
            {rankedImpacts.map((svc) => (
              <div
                key={svc.id}
                onClick={() => handleNodeClick(svc.id)}
                className={cn(
                  "p-2.5 rounded-card border transition-all cursor-pointer flex flex-col gap-1.5",
                  svc.id === selectedCiId
                    ? "bg-selected-bg border-primary ring-1 ring-primary/40 shadow-xs"
                    : "bg-sunken/40 border-border hover:border-border-strong hover:bg-sunken"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-text-default truncate">{svc.serviceName}</span>
                  {svc.isRevenueConfigured ? (
                    <span className="font-mono font-bold text-warning text-xs shrink-0">{svc.revenueDisplay}</span>
                  ) : (
                    <span className="text-[11px] text-text-muted italic shrink-0">{svc.revenueDisplay}</span>
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] text-text-muted gap-2">
                  <span className="truncate">{svc.ciCount} Linked CIs &bull; {svc.topologyLayer}</span>
                  <Lozenge
                    appearance="subtle"
                    variant={
                      svc.criticality.includes("Tier 1")
                        ? "danger"
                        : svc.criticality.includes("Tier 2")
                        ? "warning"
                        : "info"
                    }
                    size="xs"
                    className="shrink-0"
                  >
                    {svc.criticality}
                  </Lozenge>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Card 2: Selected Node Quick Info & Trigger for Drawer */}
        {selectedCi ? (
          <Card className="bg-surface border-border shadow-card flex flex-col justify-between">
            <CardHeader className="pb-3 border-b border-border/50">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CardTitle className="text-sm font-bold truncate">Selected: {selectedCi.name}</CardTitle>
                  <Lozenge appearance="subtle" variant="info" size="xs">
                    {selectedCi.ciClass}
                  </Lozenge>
                </div>
                <span className="font-mono text-xs text-text-muted px-2 py-0.5 rounded bg-sunken border border-border shrink-0">
                  {selectedCi.id}
                </span>
              </div>
              <CardDescription className="text-xs mt-0.5">
                {selectedCi.environment} &bull; {selectedCi.businessCriticality}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3.5 text-xs pt-4 flex-1 flex flex-col justify-between">
              <div className="space-y-3">
                {/* Chaos Mode Revenue Lost Ticker */}
                {chaosActive && chaosPlan && (
                  <div className="p-3.5 rounded-card border border-rose-500/45 bg-rose-500/10 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs uppercase tracking-wider text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 animate-pulse" />
                        Revenue Lost (Live Simulation)
                      </span>
                      <span className="font-mono font-extrabold text-base text-rose-600 dark:text-rose-400 tabular-nums">
                        {formatMoney(chaosRevenueLost, displayCurrency, {
                          compact: false,
                          showDecimals: false,
                          unit: "hr",
                        })}
                      </span>
                    </div>
                    <p className="text-[11px] text-text-secondary">
                      Counting up to {chaosPlan.totalRevenueFormatted} across{" "}
                      {chaosState.downServiceIds.size} of {chaosPlan.affectedServices.length}{" "}
                      affected Tier 0 service(s).
                    </p>
                  </div>
                )}

                {/* Upstream or All relations: Blast Radius */}
                {(graphMode === "all" || graphMode === "upstream") && upstreamImpact && (
                  <div
                    className={cn(
                      "p-3.5 rounded-card border space-y-2",
                      upstreamImpact.riskLevel === "Severe"
                        ? "bg-danger/10 border-danger/30 text-danger"
                        : upstreamImpact.riskLevel === "High"
                        ? "bg-warning/10 border-warning/30 text-warning"
                        : "bg-primary/10 border-primary/30 text-primary"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs uppercase tracking-wider">
                        Blast Radius: {upstreamImpact.riskLevel}
                      </span>
                      <span className="font-mono font-bold text-xs">{upstreamImpact.blastRadiusScore}/100</span>
                    </div>
                    <p className="text-[11px] text-text-secondary leading-snug">
                      {upstreamImpact.riskExplanation}
                    </p>
                    {upstreamImpact.affectedBusinessServices.length > 0 && (
                      <div className="pt-2 border-t border-border/40 text-[11px] text-text-muted flex flex-col gap-1.5">
                        <span className="font-semibold text-text-muted">Affected Business Services (Layer 0):</span>
                        <div className="flex flex-wrap gap-1.5">
                          {upstreamImpact.affectedBusinessServices.map((s) => {
                            const isServiceDown =
                              chaosActive && chaosState.downServiceIds.has(s.id);
                            return (
                              <div
                                key={s.id}
                                className={cn(
                                  "inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-surface border text-xs transition-colors",
                                  isServiceDown
                                    ? "border-rose-500/60 bg-rose-500/10"
                                    : "border-border"
                                )}
                              >
                                <span className="font-medium text-text-default">{s.name}</span>
                                {isServiceDown && (
                                  <span className="px-1.5 py-0.2 rounded bg-red-600 text-white text-[10px] font-mono font-bold animate-pulse">
                                    DOWN
                                  </span>
                                )}
                                <Lozenge
                                  appearance="subtle"
                                  variant={
                                    s.businessCriticality?.includes("Tier 1")
                                      ? "danger"
                                      : s.businessCriticality?.includes("Tier 2")
                                      ? "warning"
                                      : "info"
                                  }
                                  size="xs"
                                >
                                  {s.businessCriticality || "Tier 1 - Mission Critical"}
                                </Lozenge>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Downstream Root Cause Info (when in Downstream mode) */}
                {graphMode === "downstream" && downstreamImpact && (
                  <div className="p-3.5 rounded-card border border-primary/30 bg-primary/10 text-primary space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs uppercase tracking-wider">Root Cause Dependencies</span>
                      <span className="font-mono font-bold text-xs">{downstreamImpact.dependentCis.length} CIs</span>
                    </div>
                    <p className="text-[11px] text-text-secondary leading-snug">
                      {downstreamImpact.dependentCis.length === 0
                        ? "No downstream infrastructure dependencies."
                        : `Tracing ${downstreamImpact.dependentCis.length} underlying dependencies across the stack.`}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-border/50 gap-2">
                <Button size="sm" variant="primary" onClick={handleAttachToChange}>
                  Attach to Change
                </Button>
                <Button size="sm" variant="outline" onClick={() => setDrawerOpen(true)}>
                  View Full Impact Popup &rarr;
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card className="bg-surface border-border shadow-card flex flex-col justify-center items-center p-8 text-center text-text-muted space-y-2.5">
            <Crosshair className="w-8 h-8 text-primary/60 animate-pulse" />
            <p className="text-sm font-semibold text-text-default">Select a Configuration Item</p>
            <p className="text-xs max-w-sm">
              Click any node on the workflow canvas or choose a CI from the top dropdown to inspect its blast radius, revenue at risk, and dependency chain.
            </p>
          </Card>
        )}
      </div>

      {/* ----------------------------------------------------------------------- */}
      {/* 5. CENTERED FULL INSPECTION MODAL (CI CLICKED OR EDGE CLICKED) */}
      {/* ----------------------------------------------------------------------- */}
      <Modal
        isOpen={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setSelectedEdgeId(null);
        }}
        maxWidth="5xl"
        showCloseButton={false}
        header={
          <div className="px-6 py-4 border-b border-border bg-elevated/40 flex items-center justify-between shrink-0 rounded-t-2xl backdrop-blur-md">
            <div className="flex items-center gap-3 min-w-0">
              <span className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
                {selectedEdge ? <Network className="w-5 h-5 text-primary" /> : selectedCi ? getClassIcon(selectedCi.ciClass) : null}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-foreground truncate">
                    {selectedEdge ? `Relationship: ${selectedEdge.id}` : selectedCi?.name}
                  </h3>
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-sunken border border-border text-text-muted">
                    {selectedEdge ? `${selectedEdge.relationshipType}` : selectedCi?.id}
                  </span>
                  {selectedCi && (
                    <Lozenge appearance="subtle" variant="info">
                      {selectedCi.ciClass}
                    </Lozenge>
                  )}
                </div>
                <p className="text-xs text-text-muted mt-0.5 truncate">
                  {selectedEdge
                    ? `${selectedEdge.parentCiName} (${selectedEdge.parentCiId}) → ${selectedEdge.childCiName} (${selectedEdge.childCiId})`
                    : `${selectedCi?.ciClass} • ${selectedCi?.businessCriticality} • ${selectedCi?.environment}`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {selectedCi && <OperationalBadge status={selectedCi.operationalStatus} />}
              <button
                onClick={() => {
                  setDrawerOpen(false);
                  setSelectedEdgeId(null);
                }}
                className="p-1.5 rounded-lg text-text-muted hover:text-foreground hover:bg-elevated transition-colors"
                aria-label="Close dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        }
        footer={
          <ModalFooter
            link={
              <div className="flex items-center gap-2 flex-wrap">
                {!selectedEdge && selectedCi && (
                  <Button
                    size="sm"
                    variant="outline"
                    leftIcon={<Flame className="w-3.5 h-3.5 text-rose-500" />}
                    onClick={() => startChaosSimulation(selectedCi.id)}
                  >
                    Simulate Failure
                  </Button>
                )}
                <Button size="sm" variant="primary" onClick={handleAttachToChange}>
                  Attach to Change Record
                </Button>
                {selectedCi && (
                  <Link href={`/cis/${selectedCi.id}`}>
                    <Button size="sm" variant="outline">
                      Open CI Full Profile &rarr;
                    </Button>
                  </Link>
                )}
              </div>
            }
          >
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setDrawerOpen(false);
                setSelectedEdgeId(null);
              }}
            >
              Close
            </Button>
          </ModalFooter>
        }
      >
        <div className="text-xs text-text-default flex-1">
          {/* =================================================================== */}
          {/* A. EDGE DETAILS DRAWER VIEW (WHEN AN EDGE IS CLICKED) */}
          {/* =================================================================== */}
          {selectedEdge ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div>
                  <span className="font-mono font-bold text-sm text-text-default">{selectedEdge.id}</span>
                  <p className="text-text-muted text-[11px]">
                    {selectedEdge.parentCiName} &rarr; {selectedEdge.childCiName}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Lozenge
                    appearance="subtle"
                    variant={
                      selectedEdge.status === "pending-review" || selectedEdge.status === "pending"
                        ? "warning"
                        : selectedEdge.status === "stale"
                        ? "danger"
                        : "success"
                    }
                  >
                    {selectedEdge.status || "manual"}
                  </Lozenge>
                  <CriticalityBadge criticality={`Tier 1 - ${selectedEdge.criticalityWeight}` as any} />
                </div>
              </div>

              {/* Edge Metadata Grid */}
              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-card bg-sunken/60 border border-border">
                <div>
                  <span className="text-[10px] text-text-muted block">Source / Parent CI</span>
                  <span className="font-semibold text-text-default">{selectedEdge.parentCiName}</span>
                  <span className="font-mono text-[10px] text-text-muted block">({selectedEdge.parentCiId})</span>
                </div>
                <div>
                  <span className="text-[10px] text-text-muted block">Target / Child CI</span>
                  <span className="font-semibold text-text-default">{selectedEdge.childCiName}</span>
                  <span className="font-mono text-[10px] text-text-muted block">({selectedEdge.childCiId})</span>
                </div>
                <div>
                  <span className="text-[10px] text-text-muted block">Relationship Type</span>
                  <span className="font-medium text-text-default">{selectedEdge.relationshipType}</span>
                </div>
                <div>
                  <span className="text-[10px] text-text-muted block">Direction</span>
                  <span className="font-medium text-text-default">{selectedEdge.direction}</span>
                </div>
                {selectedEdge.confidence && (
                  <div>
                    <span className="text-[10px] text-text-muted block">Discovery Confidence</span>
                    <span className="font-mono font-bold text-brand-cyan">
                      {Math.round(selectedEdge.confidence * 100)}%
                    </span>
                  </div>
                )}
                {selectedEdge.lastSeen && (
                  <div>
                    <span className="text-[10px] text-text-muted block">Last confirmed</span>
                    <span className="font-mono text-[10px] text-text-default">
                      {formatDateTime(selectedEdge.lastSeen, { style: "date" })}
                    </span>
                  </div>
                )}
                <div>
                  <span className="text-[10px] text-text-muted block">Source &amp; Status</span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="font-medium text-text-default capitalize">
                      {selectedEdge.source || "manual"}
                    </span>
                    <Lozenge
                      appearance="subtle"
                      variant={isEdgeStale(selectedEdge) ? "warning" : selectedEdge.status === "retired" ? "neutral" : "success"}
                      size="xs"
                    >
                      {isEdgeStale(selectedEdge) ? "Stale" : selectedEdge.status || "active"}
                    </Lozenge>
                  </div>
                </div>
                <div>
                  <span className="text-[10px] text-text-muted block">Weight</span>
                  <span className="font-mono font-medium text-text-default">
                    {selectedEdge.numericWeight ?? 1} ({selectedEdge.criticalityWeight})
                  </span>
                </div>
              </div>

              {/* Plain Language Explanation */}
              <div className="p-3 rounded-card bg-surface border border-border space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-text-secondary">
                  Architectural Rationale
                </span>
                <p className="text-text-default text-xs leading-relaxed">
                  {selectedEdge.notes ||
                    `${selectedEdge.parentCiName} is linked to ${selectedEdge.childCiName} via a ${selectedEdge.relationshipType} relationship.`}
                </p>
              </div>

              {/* Actions for Editors */}
              {canEdit && (
                <div className="pt-3 border-t border-border flex items-center justify-between gap-2">
                  {(selectedEdge.status === "pending-review" || selectedEdge.status === "pending") ? (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        leftIcon={<Check className="w-3.5 h-3.5" />}
                        onClick={() => handleApproveEdge(selectedEdge.id)}
                      >
                        Approve Edge
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        leftIcon={<X className="w-3.5 h-3.5" />}
                        onClick={() => handleRejectEdge(selectedEdge.id)}
                      >
                        Reject
                      </Button>
                    </div>
                  ) : isEdgeStale(selectedEdge) ? (
                    <Button
                      size="sm"
                      variant="danger"
                      leftIcon={<Archive className="w-3.5 h-3.5" />}
                      onClick={() => handleArchiveEdge(selectedEdge.id)}
                    >
                      Archive Stale Edge
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="danger"
                      leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                      onClick={() => handleDeleteEdge(selectedEdge.id)}
                    >
                      Remove Relationship
                    </Button>
                  )}

                  <Button size="sm" variant="outline" onClick={() => setSelectedEdgeId(null)}>
                    Back to Node
                  </Button>
                </div>
              )}
            </div>
          ) : selectedCi ? (
            /* =================================================================== */
            /* B. CI INSPECTION VIEW (WHEN A NODE IS CLICKED) */
            /* =================================================================== */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* LEFT COLUMN: Blast Radius, Impact Metrics, Focus Controls */}
              <div className="lg:col-span-6 space-y-4">
                {/* Blast Radius Score & Revenue Metric Tiles (Upstream or All Relations) */}
                {(graphMode === "upstream" || graphMode === "all") && upstreamImpact && (
                  <div className="space-y-3">
                    <div
                      className={cn(
                        "p-4 rounded-card border space-y-2.5",
                        upstreamImpact.riskLevel === "Severe"
                          ? "bg-danger/10 border-danger/30"
                          : upstreamImpact.riskLevel === "High"
                          ? "bg-warning/10 border-warning/30"
                          : "bg-primary/10 border-primary/30"
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-text-default">
                          Blast Radius Score: {upstreamImpact.blastRadiusScore}/100
                        </span>
                        <span
                          className={cn(
                            "px-2.5 py-0.5 rounded text-[10px] font-bold uppercase",
                            upstreamImpact.riskLevel === "Severe"
                              ? "bg-danger text-white"
                              : upstreamImpact.riskLevel === "High"
                              ? "bg-warning text-black"
                              : "bg-primary text-white"
                          )}
                        >
                          {upstreamImpact.riskLevel}
                        </span>
                      </div>

                      {/* Progress Bar */}
                      <div className="w-full bg-border rounded-full h-2 overflow-hidden">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all duration-300",
                            upstreamImpact.riskLevel === "Severe"
                              ? "bg-danger"
                              : upstreamImpact.riskLevel === "High"
                              ? "bg-warning"
                              : "bg-primary"
                          )}
                          style={{ width: `${upstreamImpact.blastRadiusScore}%` }}
                        />
                      </div>

                      <p className="text-xs text-text-secondary leading-relaxed pt-1">
                        {upstreamImpact.riskExplanation}
                      </p>
                    </div>

                    {/* Impact Metric Tiles */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-card bg-sunken/60 border border-border">
                        <span className="text-[10px] text-text-muted uppercase block font-semibold">
                          Impacted CIs (Upstream)
                        </span>
                        <span className="font-mono font-bold text-xl text-text-default">
                          {upstreamImpact.dependentCis.length}
                        </span>
                        <span className="text-[10px] text-text-muted block mt-0.5">
                          across {upstreamImpact.affectedBusinessServices.length} business services
                        </span>
                      </div>

                      <div className="p-3.5 rounded-card bg-sunken/60 border border-border">
                        <span className="text-[10px] text-text-muted uppercase block font-semibold">
                          Revenue At Risk
                        </span>
                        <span className="font-mono font-bold text-xl text-warning tabular-nums">
                          {formatExactMoney(upstreamImpact.revenueAtRisk || 0, displayCurrency, {
                            compact: false,
                            unit: "hr",
                          })}
                        </span>
                        <span className="text-[10px] text-text-muted block mt-0.5">instant downtime exposure</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Downstream Root Cause Analysis (Downstream or All Relations) */}
                {(graphMode === "downstream" || graphMode === "all") && downstreamImpact && (
                  <div className="space-y-3">
                    <div className="p-3 rounded-card bg-primary/10 border border-primary/30 space-y-1">
                      <span className="font-bold text-xs text-text-default">Downstream Root Cause Analysis</span>
                      <p className="text-[11px] text-text-secondary leading-snug">
                        Tracing all infrastructure providers and storage dependencies that {selectedCi.name} relies upon.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <h5 className="font-bold text-xs uppercase tracking-wider text-text-secondary">
                        Root Cause Candidates ({downstreamImpact.dependentCis.length})
                      </h5>

                      {downstreamImpact.dependentCis.length === 0 ? (
                        <div className="p-3 rounded-card bg-sunken text-center text-text-muted text-xs">
                          This CI does not depend on any underlying infrastructure components.
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-[190px] overflow-y-auto pr-1">
                          {downstreamImpact.dependentCis.map((dep, idx) => (
                            <div
                              key={`${dep.ci.id}-${idx}`}
                              onClick={() => handleNodeClick(dep.ci.id)}
                              className="p-2.5 rounded-card bg-sunken/50 hover:bg-sunken border border-border space-y-1 cursor-pointer transition-colors"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-xs text-text-default flex items-center gap-1.5">
                                  {getClassIcon(dep.ci.ciClass)}
                                  {dep.ci.name}
                                </span>
                                <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-primary text-white font-bold">
                                  D{dep.depth}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 text-[10px] font-mono text-text-muted">
                                <span>Path:</span>
                                {dep.path.map((step, sIdx) => (
                                  <React.Fragment key={step}>
                                    <span className="px-1 py-0.2 rounded bg-surface border border-border">{step}</span>
                                    {sIdx < dep.path.length - 1 && <span>&rarr;</span>}
                                  </React.Fragment>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Focus View Controls */}
                <div className="p-3.5 rounded-card bg-sunken/40 border border-border space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-text-default">Topology Graph Focus</span>
                    {focusMode && (
                      <button
                        onClick={() => setFocusMode(false)}
                        className="text-[11px] text-primary hover:underline font-semibold"
                      >
                        Reset full graph
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setFocusMode((f) => !f)}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold border transition-all",
                        focusMode ? "bg-brand-500 text-white border-brand-500 shadow-xs" : "bg-sunken text-text-muted border-border hover:bg-surface"
                      )}
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>Focus: {focusMode ? "ON" : "OFF"}</span>
                    </button>
                    {focusMode && (
                      <div className="flex items-center gap-1 pl-2 border-l border-border text-xs">
                        <span className="text-text-muted text-[11px]">Radius:</span>
                        <button
                          type="button"
                          onClick={() => setFocusDepth(1)}
                          className={cn("px-2 py-0.5 rounded font-mono font-bold", focusDepth === 1 ? "bg-primary text-white" : "bg-sunken text-text-muted")}
                        >
                          1h
                        </button>
                        <button
                          type="button"
                          onClick={() => setFocusDepth(2)}
                          className={cn("px-2 py-0.5 rounded font-mono font-bold", focusDepth === 2 ? "bg-primary text-white" : "bg-sunken text-text-muted")}
                        >
                          2h
                        </button>
                        <button
                          type="button"
                          onClick={() => setFocusDepth("all")}
                          className={cn("px-2 py-0.5 rounded font-mono font-bold", focusDepth === "all" ? "bg-primary text-white" : "bg-sunken text-text-muted")}
                        >
                          All
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN: Propagation Path Sequence, Depends On & Used By */}
              <div className="lg:col-span-6 space-y-4">
                {/* Propagation Path Sequence (Upstream or All Relations) */}
                {(graphMode === "upstream" || graphMode === "all") && upstreamImpact && (
                  <div className="space-y-2">
                    <h5 className="font-bold text-xs uppercase tracking-wider text-text-secondary flex items-center justify-between">
                      <span>Failure Propagation Paths ({upstreamImpact.dependentCis.length})</span>
                      <span className="font-normal text-[10px] text-text-muted">Topological hop trace</span>
                    </h5>

                    {upstreamImpact.dependentCis.length === 0 ? (
                      <div className="p-3.5 rounded-card bg-sunken text-center text-text-muted text-xs">
                        No upstream consumers affected by this CI.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-[190px] overflow-y-auto pr-1">
                        {upstreamImpact.dependentCis.map((dep, idx) => (
                          <div
                            key={`${dep.ci.id}-${idx}`}
                            onClick={() => handleNodeClick(dep.ci.id)}
                            className="p-2.5 rounded-card bg-sunken/60 hover:bg-sunken border border-border space-y-1.5 cursor-pointer transition-colors"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-xs text-text-default flex items-center gap-1.5">
                                {getClassIcon(dep.ci.ciClass)}
                                {dep.ci.name}
                              </span>
                              <span className="px-1.5 py-0.5 rounded font-mono text-[9px] bg-danger text-white font-bold">
                                U{dep.depth}
                              </span>
                            </div>

                            {/* Full Path Trace Pills */}
                            <div className="flex items-center gap-1 flex-wrap pt-0.5 text-[10px] font-mono text-text-muted">
                              <span className="text-text-secondary font-semibold">Path:</span>
                              {dep.path.map((stepId, sIdx) => (
                                <React.Fragment key={stepId}>
                                  <span
                                    className={cn(
                                      "px-1.5 py-0.2 rounded border border-border",
                                      stepId === selectedCiId
                                        ? "bg-primary/20 text-primary font-bold"
                                        : "bg-surface text-text-default"
                                    )}
                                  >
                                    {stepId}
                                  </span>
                                  {sIdx < dep.path.length - 1 && <span>&rarr;</span>}
                                </React.Fragment>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Split Relationship Lists */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {/* Depends on (Outgoing Dependencies) */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1">
                      <ArrowDownLeft className="w-3.5 h-3.5 text-cyan-400" />
                      Depends on ({nodeRelBreakdown.dependsOn.length})
                    </span>
                    {nodeRelBreakdown.dependsOn.length === 0 ? (
                      <p className="text-[11px] text-text-muted italic pl-1">No outgoing dependencies</p>
                    ) : (
                      <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-0.5">
                        {nodeRelBreakdown.dependsOn.map((item) => (
                          <div
                            key={item.ci.id}
                            onClick={() => handleNodeClick(item.ci.id)}
                            className="p-2 rounded bg-sunken/60 hover:bg-sunken border border-border/80 flex items-center justify-between cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-1.5 truncate">
                              {getClassIcon(item.ci.ciClass)}
                              <span className="font-semibold text-xs text-text-default truncate">{item.ci.name}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-[10px] text-text-muted font-mono">{item.relType}</span>
                              <Lozenge appearance="subtle" size="xs" variant={item.criticality === "Critical" ? "danger" : "info"}>
                                {item.criticality}
                              </Lozenge>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Used by (Incoming Dependents) */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1">
                      <ArrowUpRight className="w-3.5 h-3.5 text-primary" />
                      Used by ({nodeRelBreakdown.usedBy.length})
                    </span>
                    {nodeRelBreakdown.usedBy.length === 0 ? (
                      <p className="text-[11px] text-text-muted italic pl-1">No incoming dependents</p>
                    ) : (
                      <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-0.5">
                        {nodeRelBreakdown.usedBy.map((item) => (
                          <div
                            key={item.ci.id}
                            onClick={() => handleNodeClick(item.ci.id)}
                            className="p-2 rounded bg-sunken/60 hover:bg-sunken border border-border/80 flex items-center justify-between cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-1.5 truncate">
                              {getClassIcon(item.ci.ciClass)}
                              <span className="font-semibold text-xs text-text-default truncate">{item.ci.name}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-[10px] text-text-muted font-mono">{item.relType}</span>
                              <Lozenge appearance="subtle" size="xs" variant={item.criticality === "Critical" ? "danger" : "info"}>
                                {item.criticality}
                              </Lozenge>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </Modal>

      {/* ----------------------------------------------------------------------- */}
      {/* 6. ADD EDGE MODAL (Opened via + Add Edge OR Canvas Drag-to-Connect) */}
      {/* ----------------------------------------------------------------------- */}
      {isAddModalOpen && (() => {
        const modalPool = scopedCis.length > 0 ? scopedCis : cis;
        const sourceCi = cis.find((c) => c.id === parentCiId);
        const targetCi = cis.find((c) => c.id === childCiId);
        const relPhrase =
          relType === "Depends on"
            ? "depends on"
            : relType === "Runs on"
            ? "runs on"
            : relType === "Hosted on"
            ? "is hosted on"
            : "connects to";
        const displayError = addEdgeError || (!addEdgeValidation.valid ? addEdgeValidation.error : null);

        return (
          <Modal
            isOpen={isAddModalOpen}
            onClose={() => {
              setIsAddModalOpen(false);
              setAddEdgeError(null);
            }}
            title="Add Architectural Relationship"
            size="md"
            footer={
              <ModalFooter>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setAddEdgeError(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  form="add-relationship-form"
                  disabled={!addEdgeValidation.valid}
                >
                  Save Relationship
                </Button>
              </ModalFooter>
            }
          >
            <form id="add-relationship-form" onSubmit={handleAddSubmit} className="space-y-4 text-xs">
              {/* Relationship Preview Sentence + Swap Direction */}
              <div className="p-3 rounded-lg bg-sunken border border-border flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-text-default leading-snug">
                  <span className="font-bold text-primary">{sourceCi?.name || "Source CI"}</span>{" "}
                  <span className="text-text-secondary">{relPhrase}</span>{" "}
                  <span className="font-bold text-text-default">{targetCi?.name || "Target CI"}</span>
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  leftIcon={<ArrowLeftRight className="w-3.5 h-3.5" />}
                  onClick={handleSwapEdgeDirection}
                  title="Swap Source and Target CIs"
                  className="shrink-0"
                >
                  Swap direction
                </Button>
              </div>

              {displayError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg border border-danger/40 bg-danger/10 text-danger text-xs font-medium flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{displayError}</span>
                </div>
              )}

              <div>
                <label className="block font-semibold text-text-default mb-1">Source / Parent CI</label>
                <select
                  value={parentCiId}
                  onChange={(e) => {
                    setParentCiId(e.target.value);
                    setAddEdgeError(null);
                  }}
                  className="w-full p-2 rounded-input bg-sunken border border-border text-text-default text-xs"
                >
                  {modalPool.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.id} - {c.ciClass})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-text-default mb-1">Target / Child CI</label>
                <select
                  value={childCiId}
                  onChange={(e) => {
                    setChildCiId(e.target.value);
                    setAddEdgeError(null);
                  }}
                  className="w-full p-2 rounded-input bg-sunken border border-border text-text-default text-xs"
                >
                  {modalPool.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.id} - {c.ciClass})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-text-default mb-1">Relationship Type</label>
                  <select
                    value={relType}
                    onChange={(e) => {
                      setRelType(e.target.value as RelationshipType);
                      setAddEdgeError(null);
                    }}
                    className="w-full p-2 rounded-input bg-sunken border border-border text-text-default text-xs"
                  >
                    <option value="Depends on">Depends on</option>
                    <option value="Runs on">Runs on</option>
                    <option value="Hosted on">Hosted on</option>
                    <option value="Connects to">Connects to</option>
                    <option value="Contains">Contains</option>
                    <option value="Backs up">Backs up</option>
                    <option value="Used by">Used by</option>
                    <option value="Owned by">Owned by</option>
                    <option value="Provides to">Provides to</option>
                    <option value="Managed by">Managed by</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-text-default mb-1">Criticality</label>
                  <select
                    value={critWeight}
                    onChange={(e) => setCritWeight(e.target.value as CriticalityWeight)}
                    className="w-full p-2 rounded-input bg-sunken border border-border text-text-default text-xs"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-text-default mb-1">Weight (1–10)</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={numericWeight}
                    onChange={(e) => setNumericWeight(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full p-2 rounded-input bg-sunken border border-border text-text-default text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-text-default mb-1">Source</label>
                  <select
                    value={edgeSource}
                    onChange={(e) => setEdgeSource(e.target.value as RelationshipSource)}
                    className="w-full p-2 rounded-input bg-sunken border border-border text-text-default text-xs"
                  >
                    <option value="manual">Manual</option>
                    <option value="discovered">Discovery</option>
                    <option value="imported">Imported</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-text-default mb-1">Status</label>
                  <select
                    value={edgeStatus}
                    onChange={(e) => setEdgeStatus(e.target.value as RelationshipStatus)}
                    className="w-full p-2 rounded-input bg-sunken border border-border text-text-default text-xs"
                  >
                    <option value="active">Active</option>
                    <option value="stale">Stale</option>
                    <option value="retired">Retired</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-text-default mb-1">Architectural Notes</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Describe dependency context..."
                  className="w-full p-2 rounded-input bg-sunken border border-border text-text-default text-xs h-18 resize-none"
                />
              </div>
            </form>
          </Modal>
        );
      })()}
    </div>
  );
}
