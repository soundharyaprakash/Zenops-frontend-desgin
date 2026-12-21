"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { formatDateKeyInTimeZone } from "@/lib/timezone/timezone";
import * as Popover from "@radix-ui/react-popover";
import {
  Boxes,
  Award,
  Clock,
  Shield,
  DollarSign,
  ArrowRight,
  ExternalLink,
  Layers,
  Network,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Search,
  Filter,
  Download,
  LayoutGrid,
  List,
  Info,
  TrendingDown,
  TrendingUp,
  AlertOctagon,
  Users,
  Calendar,
  CheckCircle,
  Sparkles,
  Server,
  Database,
  Cpu,
  Cloud,
  X,
  Columns3,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  Square,
  SlidersHorizontal,
  ShieldCheck,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Lozenge } from "@/components/ui/Lozenge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { TrustScoreRing } from "@/components/ui/TrustScoreRing";
import { InfoHint } from "@/components/ui/InfoHint";
import { Modal, ModalHeader, ModalBody, ModalFooter } from "@/components/ui/Modal";
import { useCMDB } from "@/context/cmdb-context";
import { useLocationFilter } from "@/lib/location/location-context";
import { safeGetItem, safeSetItem } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { usePermission } from "@/components/rbac/usePermission";
import { AccessDenied } from "@/components/rbac/AccessDenied";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import {
  ServiceRecord,
  getCanonicalServiceRecords,
  getServiceDisplayRevenue,
  sumConvertedServiceRevenue,
  sumConvertedRtoExposure,
} from "@/lib/services/serviceRecord";
import {
  useDisplayCurrency,
  CURRENCY_METADATA,
  SUPPORTED_CURRENCIES,
} from "@/lib/currency/currency-context";
import { convert, formatMoney } from "@/lib/currency";
import { CurrencySelector } from "@/components/currency/CurrencySelector";
import {
  RevenueFormulaPopover,
  getRevenueConfidenceMeta,
} from "@/components/cmdb/services/RevenueFormulaPopover";
import { ServiceDetailDrawer } from "@/components/cmdb/services/ServiceDetailDrawer";
import { ServiceInsightsBar } from "@/components/cmdb/services/ServiceInsightsBar";
import { CICountHoverPreview } from "@/components/cmdb/services/CICountHoverPreview";
import { useCopilot } from "@/components/copilot/CopilotProvider";
import { RevenueFigureSource } from "@/types/cmdb";
import {
  TRUST_TARGET,
  HEALTH_BANDS,
  REVENUE_EXPOSURE_BANDS,
  getBand,
  getRevenueExposureLegend,
  isBelowTarget,
  isCriticalScore,
  BAND_LEGEND_ITEMS,
} from "@/lib/services/bands";
import {
  DEFAULT_SERVICES_FILTERS,
  filterAndSortServices,
  parseServicesQueryParams,
  serializeServicesQueryParams,
} from "@/lib/services/filterParams";

export function BusinessServicesView() {
  const router = useRouter();
  const { cis, relationships, activeTenant, showToast, updateCI, canEdit, session, isLoaded } = useCMDB();
  const { filteredCIsByLocation } = useLocationFilter();
  const { allowed: canViewCI, reason: denyReason } = usePermission(PERMISSIONS.CI_VIEW);
  const { allowed: canViewRevenue } = usePermission(PERMISSIONS.SERVICE_REVENUE_VIEW);
  const { open: openCopilot, sendMessage: sendCopilotMessage } = useCopilot();

  const handleAskCopilot = (svc: ServiceRecord) => {
    openCopilot();
    void sendCopilotMessage(`Why is ${svc.canonicalName} trust score ${svc.trustScore}?`);
  };
  const {
    displayCurrency,
    hydrated: currencyHydrated,
    setDisplayCurrency,
    compactNumbers,
    setCompactNumbers,
    formatDisplayMoney,
    convertAmount,
    ratesTable,
    ratesStale,
  } = useDisplayCurrency();
  const { timezone, formatDateTime } = useTimezone();

  // Single source of truth: canonical service records scoped by global location filter
  const allServices = useMemo(() => {
    return getCanonicalServiceRecords(filteredCIsByLocation, relationships);
  }, [filteredCIsByLocation, relationships]);

  // Ownership frequency across all services to identify people owning >= 2 services (Item 4)
  const ownerCounts = useMemo(() => {
    const counts = new Map<string, number>();
    allServices.forEach((s) => {
      const distinctOwnersForService = new Set<string>();
      if (s.businessOwner?.name && s.businessOwner.name !== "Unassigned") {
        distinctOwnersForService.add(s.businessOwner.name);
      }
      if (s.technicalOwner?.name && s.technicalOwner.name !== "Unassigned") {
        distinctOwnersForService.add(s.technicalOwner.name);
      }
      distinctOwnersForService.forEach((owner) => {
        counts.set(owner, (counts.get(owner) || 0) + 1);
      });
    });
    return counts;
  }, [allServices]);

  // View & Filter States (G9: Persistent view mode)
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  useEffect(() => {
    const saved = safeGetItem("zenops_services_view_mode");
    if (saved === "table" || saved === "cards") setViewMode(saved);
    else if (allServices.length > 6) setViewMode("table");
  }, [allServices.length]);

  const handleSetViewMode = (mode: "cards" | "table") => {
    setViewMode(mode);
    safeSetItem("zenops_services_view_mode", mode);
  };
  const [searchQuery, setSearchQuery] = useState("");
  const [tierFilter, setTierFilter] = useState<string>("All");
  const [bandFilter, setBandFilter] = useState<string>("All");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [ownerFilter, setOwnerFilter] = useState<string>("All");
  const [businessUnitFilter, setBusinessUnitFilter] = useState<string>("All");
  const [envFilter, setEnvFilter] = useState<string>("All");
  const [sourceCurrencies, setSourceCurrencies] = useState<string[]>([]);
  const [minRevenue, setMinRevenue] = useState<string>("");
  const [maxRevenue, setMaxRevenue] = useState<string>("");
  const [revenueSourceFilter, setRevenueSourceFilter] = useState<string>("All");
  const [exposureBandFilter, setExposureBandFilter] = useState<string>("All");
  const [savedView, setSavedView] = useState<"all" | "my-tier0" | "below-target">("all");
  const [sortBy, setSortBy] = useState<"risk" | "score" | "revenue" | "tier" | "name">(
    "risk"
  );
  const urlHydratedRef = useRef(false);
  const currencyInitDoneRef = useRef(false);
  const prevCurrencyRef = useRef(displayCurrency);

  // Hydrate filter state from URL query string on initial client mount
  useEffect(() => {
    try {
      const parsed = parseServicesQueryParams(window.location.search);
      if (parsed.searchQuery !== undefined) setSearchQuery(parsed.searchQuery);
      if (parsed.tierFilter !== undefined) setTierFilter(parsed.tierFilter);
      if (parsed.bandFilter !== undefined) setBandFilter(parsed.bandFilter);
      if (parsed.statusFilter !== undefined) setStatusFilter(parsed.statusFilter);
      if (parsed.ownerFilter !== undefined) setOwnerFilter(parsed.ownerFilter);
      if (parsed.businessUnitFilter !== undefined) setBusinessUnitFilter(parsed.businessUnitFilter);
      if (parsed.envFilter !== undefined) setEnvFilter(parsed.envFilter);
      if (parsed.sourceCurrencies !== undefined) setSourceCurrencies(parsed.sourceCurrencies);
      if (parsed.minRevenue !== undefined) setMinRevenue(parsed.minRevenue);
      if (parsed.maxRevenue !== undefined) setMaxRevenue(parsed.maxRevenue);
      if (parsed.revenueSourceFilter !== undefined) setRevenueSourceFilter(parsed.revenueSourceFilter);
      if (parsed.exposureBandFilter !== undefined) setExposureBandFilter(parsed.exposureBandFilter);
      if (parsed.savedView !== undefined) setSavedView(parsed.savedView);
      if (parsed.sortBy !== undefined) setSortBy(parsed.sortBy);
    } catch {
      // ignore URL errors
    }
    urlHydratedRef.current = true;
  }, []);

  // Re-express active min/max revenue range filters when user switches display currency (after hydration)
  useEffect(() => {
    if (!currencyHydrated) return;
    if (!currencyInitDoneRef.current) {
      currencyInitDoneRef.current = true;
      prevCurrencyRef.current = displayCurrency;
      return;
    }
    const prev = prevCurrencyRef.current;
    if (prev !== displayCurrency) {
      prevCurrencyRef.current = displayCurrency;
      setMinRevenue((curr) => {
        if (!curr.trim()) return curr;
        const num = Number(curr);
        if (!Number.isFinite(num)) return curr;
        const c = convert(num, prev, displayCurrency, ratesTable);
        return c !== null ? String(Math.round(c)) : curr;
      });
      setMaxRevenue((curr) => {
        if (!curr.trim()) return curr;
        const num = Number(curr);
        if (!Number.isFinite(num)) return curr;
        const c = convert(num, prev, displayCurrency, ratesTable);
        return c !== null ? String(Math.round(c)) : curr;
      });
    }
  }, [currencyHydrated, displayCurrency, ratesTable]);

  // Persist active filter state in URL query string
  useEffect(() => {
    if (!urlHydratedRef.current) return;
    try {
      const nextParams = serializeServicesQueryParams(
        {
          searchQuery,
          tierFilter,
          bandFilter,
          statusFilter,
          ownerFilter,
          businessUnitFilter,
          envFilter,
          sourceCurrencies,
          minRevenue,
          maxRevenue,
          revenueSourceFilter,
          exposureBandFilter,
          savedView,
          sortBy,
        },
        window.location.search
      );
      const url = new URL(window.location.href);
      url.search = nextParams.toString();
      window.history.replaceState({}, "", url.toString());
    } catch {
      // ignore history errors
    }
  }, [
    searchQuery,
    tierFilter,
    bandFilter,
    statusFilter,
    ownerFilter,
    businessUnitFilter,
    envFilter,
    sourceCurrencies,
    minRevenue,
    maxRevenue,
    revenueSourceFilter,
    exposureBandFilter,
    savedView,
    sortBy,
  ]);

  // Table enterprise controls (Phase 3)
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [groupBy, setGroupBy] = useState<"none" | "tier" | "businessUnit" | "owner" | "band">("none");
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({
    tier: true,
    businessUnit: true,
    environment: false,
    trustScore: true,
    targetStatus: false,
    dependentCIs: true,
    revenueRisk: true,
    rtoRpo: true,
    owners: true,
    lifecycle: false,
  });
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [drawerServiceId, setDrawerServiceId] = useState<string | null>(null);

  const drawerService = useMemo(
    () => (drawerServiceId ? allServices.find((s) => s.id === drawerServiceId) || null : null),
    [drawerServiceId, allServices]
  );

  // Clear stale selections on filter change
  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchQuery,
    tierFilter,
    bandFilter,
    statusFilter,
    ownerFilter,
    businessUnitFilter,
    envFilter,
    sourceCurrencies,
    minRevenue,
    maxRevenue,
    revenueSourceFilter,
    exposureBandFilter,
    sortBy,
    groupBy,
  ]);

  // Modal State for Dependent CIs breakdown & Valuation Edit (Phase 2 & 4)
  const [selectedServiceForModal, setSelectedServiceForModal] = useState<ServiceRecord | null>(null);
  const [editingValuation, setEditingValuation] = useState(false);
  const [valAmount, setValAmount] = useState("");
  const [valCurrency, setValCurrency] = useState("USD");
  const [valSource, setValSource] = useState<RevenueFigureSource>("Declared by owner");
  const [valValidFrom, setValValidFrom] = useState("");
  const [valRto, setValRto] = useState("");
  const [valRpo, setValRpo] = useState("");
  const [valError, setValError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedServiceForModal) {
      setEditingValuation(false);
      setValError(null);
      return;
    }
    setValAmount(
      selectedServiceForModal.revenueRisk.isKnown
        ? String(selectedServiceForModal.revenueRisk.sourceAmount)
        : ""
    );
    setValCurrency(selectedServiceForModal.revenueRisk.sourceCurrency || "USD");
    setValSource(selectedServiceForModal.revenueRisk.source || "Declared by owner");
    setValValidFrom(
      selectedServiceForModal.revenueRisk.validFrom !== "-"
        ? selectedServiceForModal.revenueRisk.validFrom
        : formatDateKeyInTimeZone(new Date(), timezone)
    );
    setValRto(
      selectedServiceForModal.rtoMinutes !== null ? String(selectedServiceForModal.rtoMinutes) : ""
    );
    setValRpo(
      selectedServiceForModal.rpoMinutes !== null ? String(selectedServiceForModal.rpoMinutes) : ""
    );
    setEditingValuation(false);
    setValError(null);
  }, [selectedServiceForModal, timezone]);

  const handleRequestRevenueFromOwner = (svc: ServiceRecord) => {
    showToast(
      "info",
      "Revenue Request Dispatched",
      `Requested hourly revenue declaration for ${svc.canonicalName} from ${svc.businessOwner.name}.`
    );
  };

  const handleSaveValuation = (svc: ServiceRecord) => {
    const trimmed = valAmount.trim();
    const num = Number(trimmed);
    if (!trimmed || Number.isNaN(num) || num <= 0) {
      setValError("Revenue per hour must be a positive number.");
      return;
    }
    if (!valCurrency.trim()) {
      setValError("Currency is required.");
      return;
    }
    const parsedRto = valRto.trim() === "" ? undefined : Number(valRto);
    const parsedRpo = valRpo.trim() === "" ? undefined : Number(valRpo);
    if (parsedRto !== undefined && (Number.isNaN(parsedRto) || parsedRto < 0)) {
      setValError("RTO minutes must be 0 or greater.");
      return;
    }
    if (parsedRpo !== undefined && (Number.isNaN(parsedRpo) || parsedRpo < 0)) {
      setValError("RPO minutes must be 0 or greater.");
      return;
    }

    const res = updateCI(
      svc.ciId,
      {
        revenuePerHour: num,
        currency: valCurrency,
        revenueCurrency: valCurrency,
        revenueSource: valSource,
        revenueValidFrom: valValidFrom || formatDateKeyInTimeZone(new Date(), timezone),
        revenueDeclaredBy: session?.name || svc.businessOwner.name,
        revenueDeclaredAt: formatDateKeyInTimeZone(new Date(), timezone),
        rtoMinutes: parsedRto,
        rpoMinutes: parsedRpo,
      },
      session?.name || "Service Owner",
      "SVC-VALUATION-EDIT"
    );
    if (res.success) {
      setEditingValuation(false);
      setValError(null);
      setSelectedServiceForModal(null);
    }
  };

  // Unique owners, business units & environments for filter dropdowns
  const uniqueOwners = useMemo(() => {
    const set = new Set<string>();
    allServices.forEach((s) => {
      if (s.businessOwner?.name) set.add(s.businessOwner.name);
      if (s.technicalOwner?.name) set.add(s.technicalOwner.name);
    });
    return Array.from(set).sort();
  }, [allServices]);

  const uniqueBusinessUnits = useMemo(() => {
    const set = new Set<string>();
    allServices.forEach((s) => {
      if (s.businessUnit) set.add(s.businessUnit);
    });
    return Array.from(set).sort();
  }, [allServices]);

  const uniqueEnvironments = useMemo(() => {
    const set = new Set<string>();
    allServices.forEach((s) => {
      if (s.environment) set.add(s.environment);
    });
    return Array.from(set).sort();
  }, [allServices]);

  const sourceCurrencyCounts = useMemo(() => {
    const counts = new Map<string, number>();
    allServices.forEach((s) => {
      if (!s.revenueRisk.isKnown) return;
      const code = s.revenueRisk.sourceCurrency.toUpperCase();
      counts.set(code, (counts.get(code) || 0) + 1);
    });
    return counts;
  }, [allServices]);

  const availableSourceCurrencies = useMemo(() => {
    const codes = new Set<string>(Array.from(sourceCurrencyCounts.keys()));
    return SUPPORTED_CURRENCIES.filter((c) => codes.has(c)).concat(
      Array.from(codes).filter((c) => !(SUPPORTED_CURRENCIES as readonly string[]).includes(c)) as any
    );
  }, [sourceCurrencyCounts]);

  const maxCatalogRevenueInDisplay = useMemo(() => {
    let maxVal = 0;
    for (const s of allServices) {
      const disp = getServiceDisplayRevenue(s, displayCurrency, ratesTable);
      if (disp !== null && disp > maxVal) maxVal = disp;
    }
    if (maxVal <= 0) return 100000;
    const magnitude = Math.pow(10, Math.max(0, Math.floor(Math.log10(maxVal)) - 1));
    return Math.ceil(maxVal / magnitude) * magnitude;
  }, [allServices, displayCurrency, ratesTable]);

  const applySavedView = (view: "all" | "my-tier0" | "below-target") => {
    setSavedView(view);
    if (view === "all") {
      setTierFilter("All");
      setBandFilter("All");
      setStatusFilter("All");
      setOwnerFilter("All");
      setBusinessUnitFilter("All");
      setEnvFilter("All");
      setSourceCurrencies([]);
      setMinRevenue("");
      setMaxRevenue("");
      setRevenueSourceFilter("All");
      setExposureBandFilter("All");
      setSearchQuery("");
      return;
    }
    if (view === "my-tier0") {
      setTierFilter("0");
      setBandFilter("All");
      setStatusFilter("All");
      setBusinessUnitFilter("All");
      setEnvFilter("All");
      setSourceCurrencies([]);
      setMinRevenue("");
      setMaxRevenue("");
      setRevenueSourceFilter("All");
      setExposureBandFilter("All");
      const actorName = session?.name?.trim();
      setOwnerFilter(actorName && uniqueOwners.includes(actorName) ? actorName : "All");
      return;
    }
    if (view === "below-target") {
      setTierFilter("All");
      setBandFilter("__BELOW_TARGET__");
      setStatusFilter("All");
      setOwnerFilter("All");
      setBusinessUnitFilter("All");
      setEnvFilter("All");
      setSourceCurrencies([]);
      setMinRevenue("");
      setMaxRevenue("");
      setRevenueSourceFilter("All");
      setExposureBandFilter("All");
    }
  };

  const clearAllFilters = () => {
    applySavedView("all");
  };

  // Filtered and Sorted Services (using single canonical filter pipeline)
  const filteredServices = useMemo(() => {
    return filterAndSortServices(
      allServices,
      {
        searchQuery,
        tierFilter,
        bandFilter,
        statusFilter,
        ownerFilter,
        businessUnitFilter,
        envFilter,
        sourceCurrencies,
        minRevenue,
        maxRevenue,
        revenueSourceFilter,
        exposureBandFilter,
        savedView,
        sortBy,
      },
      displayCurrency
    );
  }, [
    allServices,
    searchQuery,
    tierFilter,
    bandFilter,
    statusFilter,
    businessUnitFilter,
    envFilter,
    ownerFilter,
    sourceCurrencies,
    minRevenue,
    maxRevenue,
    revenueSourceFilter,
    exposureBandFilter,
    savedView,
    sortBy,
    displayCurrency,
  ]);

  // Top Summary Strip Metrics (reacts dynamically to active filters & Display Currency)
  const summaryStrip = useMemo(() => {
    const scopeList = filteredServices;
    const totalCount = scopeList.length;
    const belowTargetServices = scopeList.filter((s) => isBelowTarget(s.trustScore));
    const belowTargetCount = belowTargetServices.length;
    const criticalCount = scopeList.filter((s) => isCriticalScore(s.trustScore)).length;

    const totalRevSum = sumConvertedServiceRevenue(scopeList, displayCurrency, {
      compact: compactNumbers,
      unit: "hr",
      rateTable: ratesTable,
    });
    const belowTargetRevSum = sumConvertedServiceRevenue(
      belowTargetServices,
      displayCurrency,
      {
        compact: compactNumbers,
        unit: "hr",
        rateTable: ratesTable,
      }
    );
    const totalRtoSum = sumConvertedRtoExposure(scopeList, displayCurrency, {
      compact: compactNumbers,
      rateTable: ratesTable,
    });

    const timeBasis = scopeList[0]?.revenueRisk.basis || allServices[0]?.revenueRisk.basis || "per hour";
    const timeUnit = scopeList[0]?.revenueRisk.timeUnit || allServices[0]?.revenueRisk.timeUnit || "hr";

    const avgScore = totalCount
      ? Number((scopeList.reduce((sum, s) => sum + s.trustScore, 0) / totalCount).toFixed(1))
      : 0;
    const avgBand = getBand(avgScore);

    return {
      totalCount,
      belowTargetCount,
      criticalCount,
      totalRevRisk: totalRevSum.totalDisplayAmount,
      belowTargetRevRisk: belowTargetRevSum.totalDisplayAmount,
      totalRevRiskFormatted: totalRevSum.formatted,
      belowTargetRevRiskFormatted: belowTargetRevSum.formatted,
      totalRtoExposureFormatted: totalRtoSum.formatted,
      hasMissingRate: totalRevSum.hasMissingRate || belowTargetRevSum.hasMissingRate,
      timeBasis,
      timeUnit,
      avgScore,
      avgBand,
    };
  }, [filteredServices, allServices, displayCurrency, compactNumbers, ratesTable]);

  const totalPages = Math.max(1, Math.ceil(filteredServices.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedServices = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredServices.slice(start, start + pageSize);
  }, [filteredServices, safePage, pageSize]);

  const groupedServices = useMemo(() => {
    if (groupBy === "none") {
      return [{ groupLabel: null as string | null, items: paginatedServices }];
    }
    const groups = new Map<string, ServiceRecord[]>();
    for (const s of filteredServices) {
      const key =
        groupBy === "tier"
          ? s.tierLabel
          : groupBy === "businessUnit"
          ? s.businessUnit
          : groupBy === "owner"
          ? s.businessOwner.name
          : s.band.label;
      const list = groups.get(key) || [];
      list.push(s);
      groups.set(key, list);
    }
    return Array.from(groups.entries()).map(([groupLabel, items]) => ({ groupLabel, items }));
  }, [groupBy, paginatedServices, filteredServices]);

  const activeFilterChips = useMemo(() => {
    const chips: { key: string; label: string; clear: () => void }[] = [];
    if (searchQuery.trim()) {
      chips.push({ key: "q", label: `Search: "${searchQuery.trim()}"`, clear: () => setSearchQuery("") });
    }
    if (tierFilter !== "All") {
      chips.push({ key: "tier", label: `Tier: Tier ${tierFilter}`, clear: () => setTierFilter("All") });
    }
    if (bandFilter !== "All") {
      chips.push({
        key: "band",
        label: `Band: ${bandFilter === "__BELOW_TARGET__" ? `Below Target (<${TRUST_TARGET})` : bandFilter}`,
        clear: () => setBandFilter("All"),
      });
    }
    if (businessUnitFilter !== "All") {
      chips.push({
        key: "bu",
        label: `Business Unit: ${businessUnitFilter}`,
        clear: () => setBusinessUnitFilter("All"),
      });
    }
    if (envFilter !== "All") {
      chips.push({ key: "env", label: `Environment: ${envFilter}`, clear: () => setEnvFilter("All") });
    }
    if (statusFilter !== "All") {
      chips.push({ key: "status", label: `Status: ${statusFilter}`, clear: () => setStatusFilter("All") });
    }
    if (ownerFilter !== "All") {
      chips.push({ key: "owner", label: `Owner: ${ownerFilter}`, clear: () => setOwnerFilter("All") });
    }
    if (sourceCurrencies.length > 0) {
      chips.push({
        key: "srcCurrency",
        label: `Source currency: ${sourceCurrencies.join(", ")}`,
        clear: () => setSourceCurrencies([]),
      });
    }
    if (minRevenue.trim() || maxRevenue.trim()) {
      const sym = (CURRENCY_METADATA[displayCurrency] || CURRENCY_METADATA.USD).symbol;
      const minLbl = minRevenue.trim() ? `${sym}${minRevenue.trim()}` : "0";
      const maxLbl = maxRevenue.trim() ? `${sym}${maxRevenue.trim()}` : "∞";
      chips.push({
        key: "revRange",
        label: `Revenue (${displayCurrency}): ${minLbl} – ${maxLbl} / hr`,
        clear: () => {
          setMinRevenue("");
          setMaxRevenue("");
        },
      });
    }
    if (revenueSourceFilter !== "All") {
      chips.push({
        key: "revSource",
        label: `Revenue source: ${revenueSourceFilter}`,
        clear: () => setRevenueSourceFilter("All"),
      });
    }
    if (exposureBandFilter !== "All") {
      chips.push({
        key: "expBand",
        label: `Exposure band: ${exposureBandFilter}`,
        clear: () => setExposureBandFilter("All"),
      });
    }
    return chips;
  }, [
    searchQuery,
    tierFilter,
    bandFilter,
    businessUnitFilter,
    envFilter,
    statusFilter,
    ownerFilter,
    sourceCurrencies,
    minRevenue,
    maxRevenue,
    revenueSourceFilter,
    exposureBandFilter,
    displayCurrency,
  ]);

  // Export CSV (Priority 3, Item 11) - Exports only rows currently visible (or selected)
  const handleExportCSV = (overrideRows?: ServiceRecord[]) => {
    const exportList = overrideRows && overrideRows.length > 0 ? overrideRows : filteredServices;
    try {
      const headers = [
        "Service ID",
        "Canonical Name",
        "Tier",
        "Environment",
        "Trust Score (%)",
        "Health Band",
        "Target Status",
        "Dependent CIs",
        "Revenue Risk Display",
        "RTO",
        "RPO",
        "RTO Exposure Display",
        "source_amount",
        "source_currency",
        "display_amount",
        "display_currency",
        "fx_rate",
        "fx_as_of",
        "Business Owner",
        "Business Owner Team",
        "Business Owner Contact",
        "Technical Owner",
        "Technical Owner Team",
        "Technical Owner Contact",
        "Operational Status",
      ];

      const rows = exportList.map((s) => {
        const revConv = s.revenueRisk.isKnown
          ? formatDisplayMoney(s.revenueRisk.sourceAmount, s.revenueRisk.sourceCurrency, {
              compact: false,
              unit: "hr",
            })
          : null;
        const rtoConv =
          s.revenueRisk.isKnown && s.rtoExposure !== null
            ? formatDisplayMoney(s.rtoExposure, s.revenueRisk.sourceCurrency, {
                compact: false,
              })
            : null;
        return [
          `"${s.id}"`,
          `"${s.canonicalName}"`,
          `"${s.tierLabel}"`,
          `"${s.environment}"`,
          s.trustScore,
          `"${s.band.label}"`,
          `"${s.targetStatus.label}"`,
          s.ciCount,
          `"${!canViewRevenue ? "Restricted" : revConv ? revConv.formatted : "Not declared"}"`,
          `"${s.rtoFormatted}"`,
          `"${s.rpoFormatted}"`,
          `"${!canViewRevenue ? "Restricted" : rtoConv ? rtoConv.formatted : s.rtoMinutes === null ? "Not set" : "Not declared"}"`,
          canViewRevenue && s.revenueRisk.isKnown ? s.revenueRisk.sourceAmount : `""`,
          `"${canViewRevenue ? s.revenueRisk.sourceCurrency : "Restricted"}"`,
          canViewRevenue && revConv ? revConv.displayAmount : `""`,
          `"${canViewRevenue ? (revConv ? revConv.displayCurrency : displayCurrency) : "Restricted"}"`,
          canViewRevenue && revConv?.rate !== null && revConv?.rate !== undefined ? Number(revConv.rate.toFixed(6)) : `""`,
          `"${ratesTable.asOf}"`,
          `"${s.businessOwner.name}"`,
          `"${s.businessOwner.team}"`,
          `"${s.businessOwner.contact}"`,
          `"${s.technicalOwner.name}"`,
          `"${s.technicalOwner.team}"`,
          `"${s.technicalOwner.contact}"`,
          `"${s.operationalStatus}"`,
        ];
      });

      const csvContent =
        "\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.setAttribute(
        "download",
        `zenops-services-${activeTenant.toLowerCase().replace(/\s+/g, "-")}-${formatDateKeyInTimeZone(new Date(), timezone)}.csv`
      );
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);

      showToast(
        "success",
        "Services Catalog Exported",
        `Exported spreadsheet of ${exportList.length} business service(s).`
      );
    } catch {
      showToast("error", "Export Failed", "Could not trigger CSV export.");
    }
  };

  if (!canViewCI && canViewRevenue) {
    const bandCounts = {
      Healthy: allServices.filter((s) => s.band.key === "HEALTHY").length,
      "At risk": allServices.filter((s) => s.band.key === "AT_RISK").length,
      Critical: allServices.filter((s) => s.band.key === "CRITICAL").length,
    };
    return (
      <div className="space-y-6 pb-12 text-text-default animate-fade-in-up">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-default">
                Executive Business Services Summary
              </h1>
              <Lozenge appearance="subtle" variant="info" size="sm">
                Read-Only Aggregate View
              </Lozenge>
              <span className="inline-flex items-center gap-1.5 text-xs text-text-muted bg-sunken px-2.5 py-0.5 rounded border border-border/60">
                <Lock className="w-3.5 h-3.5 text-text-muted" />
                {activeTenant}
              </span>
            </div>
            <p className="text-sm text-text-secondary mt-1">
              Aggregate revenue exposure and health-band counts (individual CI details restricted by RBAC).
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <CurrencySelector showFullLabel triggerTestId="exec-currency-trigger" />
            <div className="inline-flex rounded-md border border-border bg-sunken p-0.5 select-none">
              <button
                type="button"
                onClick={() => setCompactNumbers(false)}
                className={cn(
                  "px-2 py-1 rounded text-[11px] font-medium transition-all",
                  !compactNumbers
                    ? "bg-surface text-primary shadow-xs font-semibold"
                    : "text-text-muted hover:text-text-default"
                )}
              >
                Full
              </button>
              <button
                type="button"
                onClick={() => setCompactNumbers(true)}
                className={cn(
                  "px-2 py-1 rounded text-[11px] font-medium transition-all",
                  compactNumbers
                    ? "bg-surface text-primary shadow-xs font-semibold"
                    : "text-text-muted hover:text-text-default"
                )}
              >
                Compact
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="p-5 bg-surface border-border shadow-card space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Total Revenue Exposure ({displayCurrency})
            </span>
            <p className="text-2xl font-bold font-mono text-warning">
              {summaryStrip.totalRevRiskFormatted}
            </p>
            <p className="text-xs text-danger font-mono font-semibold">
              Below target (&lt;{TRUST_TARGET}%): {summaryStrip.belowTargetRevRiskFormatted}
            </p>
            <p className="text-[11px] text-text-muted">
              Exposure over RTO: {summaryStrip.totalRtoExposureFormatted}
            </p>
          </Card>

          <Card className="p-5 bg-surface border-border shadow-card space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Service Band Counts ({allServices.length} total)
            </span>
            <div className="flex flex-wrap gap-2 pt-1">
              <Lozenge appearance="bold" variant="success" size="sm">
                Healthy: {bandCounts.Healthy}
              </Lozenge>
              <Lozenge appearance="bold" variant="warning" size="sm">
                At risk: {bandCounts["At risk"]}
              </Lozenge>
              <Lozenge appearance="bold" variant="danger" size="sm">
                Critical: {bandCounts.Critical}
              </Lozenge>
            </div>
            <p className="text-[11px] text-text-muted">
              Below target: {summaryStrip.belowTargetCount} &bull; Critical: {summaryStrip.criticalCount}
            </p>
          </Card>

          <Card className="p-5 bg-surface border-border shadow-card space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Catalog Avg Trust Score
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono">{summaryStrip.avgScore}%</span>
              <Lozenge appearance="bold" variant={summaryStrip.avgBand.lozengeVariant} size="xs">
                {summaryStrip.avgBand.label}
              </Lozenge>
            </div>
            <p className="text-[11px] text-text-muted">
              {ratesTable.label} &middot; {formatDateTime(ratesTable.asOf, { style: "date" })}
            </p>
          </Card>
        </div>
      </div>
    );
  }

  if (!canViewCI) {
    return (
      <AccessDenied
        requiredPermission={PERMISSIONS.CI_VIEW}
        reason={
          denyReason ||
          "Your current role lacks ci.view and service.revenue.view access for business service records."
        }
      />
    );
  }

  return (
    <div className="space-y-6 pb-12 text-text-default animate-fade-in-up">
      {/* ------------------------------------------------------------------- */}
      {/* PAGE HEADER */}
      {/* ------------------------------------------------------------------- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-default">
              Business Services Catalog
            </h1>
            <Lozenge appearance="subtle" variant="info" size="sm">
              {allServices.length} Canonical Services
            </Lozenge>
            <span className="inline-flex items-center gap-1.5 text-xs text-text-muted bg-sunken px-2.5 py-0.5 rounded border border-border/60">
              <Lock className="w-3.5 h-3.5 text-text-muted" />
              {activeTenant}
            </span>
          </div>
          <p className="text-sm text-text-secondary mt-1">
            Canonical business services, rolled-up dependency Trust Scores, and downtime financial impact
          </p>
        </div>

        {/* Action Group (RBAC Readiness: grouped for permission wrapping) */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleExportCSV()}
            leftIcon={<Download className="w-3.5 h-3.5" />}
            className="border border-border/80 shadow-xs"
          >
            Export CSV
          </Button>

          {/* Open Impact Map Button (Priority 2, Item 9: visible border & tooltip) */}
          <Link
            href="/relationships"
            title="Open the interactive CMDB dependency graph and blast-radius impact analysis map"
          >
            <Button
              variant="secondary"
              size="sm"
              className="border border-border shadow-xs hover:border-primary/60 font-semibold"
              rightIcon={<Network className="w-4 h-4 text-primary" />}
            >
              Open impact map
            </Button>
          </Link>
        </div>
      </div>

      {/* ------------------------------------------------------------------- */}
      {/* SUMMARY STRIP AT TOP (4 KPI Tiles)                                  */}
      {/* ------------------------------------------------------------------- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
        {/* Metric 1: Below-Target Status */}
        <Card className="p-4 bg-surface border-border flex items-center justify-between shadow-card">
          <div className="space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Below Target
            </span>
            <div className="space-y-0.5 pt-0.5">
              <span className="text-lg font-bold font-mono text-warning block">
                {summaryStrip.belowTargetCount} of {summaryStrip.totalCount}
              </span>
              <span className="text-xs font-semibold font-mono text-danger block">
                Critical (&lt;{HEALTH_BANDS.AT_RISK.min}): {summaryStrip.criticalCount}
              </span>
            </div>
            <p className="text-[11px] text-text-secondary">
              Target threshold: &ge;{TRUST_TARGET}%
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-warning/10 border border-warning/20 text-warning flex items-center justify-center flex-shrink-0">
            <AlertOctagon className="w-5 h-5" />
          </div>
        </Card>

        {/* Metric 2: Revenue at Risk */}
        <Card className="p-4 bg-surface border-border flex items-center justify-between shadow-card">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                Revenue at Risk
              </span>
              {canViewRevenue && (
                <RevenueFormulaPopover
                  summaryTotalFormatted={summaryStrip.totalRevRiskFormatted}
                  summaryBelowTargetFormatted={summaryStrip.belowTargetRevRiskFormatted}
                  belowTargetCount={summaryStrip.belowTargetCount}
                />
              )}
            </div>
            {!canViewRevenue ? (
              <div className="py-1 flex items-center gap-1.5 text-xs text-text-muted">
                <Lock className="w-3.5 h-3.5" />
                <span className="font-semibold text-text-default">Restricted</span>
              </div>
            ) : (
              <>
                <span
                  data-testid="summary-revenue-at-risk"
                  className="text-lg font-bold font-mono tabular-nums text-warning tracking-tight block"
                >
                  {summaryStrip.totalRevRiskFormatted}
                </span>
                <span
                  data-testid="summary-below-target-rev"
                  className="text-xs font-semibold font-mono tabular-nums text-danger block"
                >
                  Below target: {summaryStrip.belowTargetRevRiskFormatted}
                </span>
                <p className="text-[10px] text-text-muted flex items-center gap-1 flex-wrap">
                  <span>
                    {ratesTable.label} &middot; {formatDateTime(ratesTable.asOf, { style: "date" })}
                  </span>
                  {ratesStale && (
                    <Lozenge appearance="subtle" variant="warning" size="xs">
                      Stale rates
                    </Lozenge>
                  )}
                  {summaryStrip.hasMissingRate && (
                    <Lozenge appearance="subtle" variant="danger" size="xs">
                      Rate unavailable
                    </Lozenge>
                  )}
                </p>
              </>
            )}
          </div>
          <div className="w-10 h-10 rounded-lg bg-warning/10 border border-warning/20 text-warning flex items-center justify-center flex-shrink-0">
            <DollarSign className="w-5 h-5" />
          </div>
        </Card>

        {/* Metric 3: Average Trust Score */}
        <Card className="p-4 bg-surface border-border flex items-center justify-between shadow-card">
          <div className="space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Avg Trust Score
            </span>
            <div className="flex items-baseline gap-2 pt-0.5">
              <span className="text-2xl font-bold font-mono text-text-default">
                {summaryStrip.avgScore}%
              </span>
              <Lozenge
                appearance="bold"
                variant={summaryStrip.avgBand.lozengeVariant}
                size="xs"
              >
                {summaryStrip.avgBand.label}
              </Lozenge>
            </div>
            <p className="text-[11px] text-text-secondary">
              Across {summaryStrip.totalCount} canonical services
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center flex-shrink-0">
            <Award className="w-5 h-5" />
          </div>
        </Card>

        {/* Metric 4: Exposure over RTO */}
        <Card className="p-4 bg-surface border-border flex items-center justify-between shadow-card">
          <div className="space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Exposure over RTO
            </span>
            {!canViewRevenue ? (
              <div className="py-1 flex items-center gap-1.5 text-xs text-text-muted">
                <Lock className="w-3.5 h-3.5" />
                <span className="font-semibold text-text-default">Restricted</span>
              </div>
            ) : (
              <>
                <span
                  data-testid="summary-rto-exposure"
                  className="text-lg font-bold font-mono tabular-nums text-danger tracking-tight block"
                >
                  {summaryStrip.totalRtoExposureFormatted}
                </span>
                <p className="text-[11px] text-text-secondary">
                  Sum of hourly rate &times; (RTO / 60) ({displayCurrency})
                </p>
              </>
            )}
          </div>
          <div className="w-10 h-10 rounded-lg bg-danger/10 border border-danger/20 text-danger flex items-center justify-center flex-shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </Card>
      </div>

      {/* Band & Exposure Legend Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 rounded-lg bg-sunken/70 border border-border/70 text-[11px] text-text-secondary">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-text-muted uppercase tracking-wider text-[10px]">
            Health Bands:
          </span>
          {BAND_LEGEND_ITEMS.map((item) => (
            <span key={item.key} className="inline-flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full flex-shrink-0"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              <span className="font-semibold text-text-default">{item.label}</span>
              <span className="text-text-muted">&middot; {item.description}</span>
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-text-muted uppercase tracking-wider text-[10px]">
            Exposure Bands:
          </span>
          {getRevenueExposureLegend(displayCurrency).map((item) => (
            <span key={item.key} className="inline-flex items-center gap-1.5 tabular-nums">
              <span
                className="w-2 h-2 rounded-full flex-shrink-0"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              <span className="font-semibold text-text-default">{item.label}</span>
              <span className="text-text-muted">({item.description})</span>
            </span>
          ))}
          <span className="font-mono text-[10px] text-text-muted border-l border-border/70 pl-2">
            Trust Target: &ge;{TRUST_TARGET}%
          </span>
        </div>
      </div>

      {/* Phase 4: Needs Attention + Collapsible Risk Heatmap + Outage Impact Simulator */}
      <ServiceInsightsBar
        allServices={filteredServices}
        canViewRevenue={canViewRevenue}
        activeTierFilter={tierFilter}
        activeBandFilter={bandFilter}
        onSelectHeatmapCell={(tier, bandLabel) => {
          setSavedView("all");
          setTierFilter(tier);
          setBandFilter(bandLabel);
        }}
        onInspectService={(svc) => setDrawerServiceId(svc.id)}
        onRequestRevenue={handleRequestRevenueFromOwner}
      />

      {/* ------------------------------------------------------------------- */}
      {/* FILTER, SAVED VIEWS & TABLE TOOLBAR */}
      {/* ------------------------------------------------------------------- */}
      <Card className="p-3 sm:p-4 bg-surface border-border shadow-xs space-y-3">
        {/* Saved Views + Quick Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/50">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted mr-1">
              Views:
            </span>
            <button
              type="button"
              onClick={() => applySavedView("all")}
              className={cn(
                "px-2.5 py-1 rounded-md font-medium border transition-colors",
                savedView === "all" && activeFilterChips.length === 0
                  ? "bg-primary text-white border-primary"
                  : "bg-sunken hover:bg-border/50 text-text-secondary border-border"
              )}
            >
              All Services ({allServices.length})
            </button>
            <button
              type="button"
              onClick={() => applySavedView("my-tier0")}
              className={cn(
                "px-2.5 py-1 rounded-md font-medium border transition-colors",
                savedView === "my-tier0"
                  ? "bg-primary text-white border-primary"
                  : "bg-sunken hover:bg-border/50 text-text-secondary border-border"
              )}
            >
              My Tier 0 services
            </button>
            <button
              type="button"
              onClick={() => applySavedView("below-target")}
              className={cn(
                "px-2.5 py-1 rounded-md font-medium border transition-colors",
                savedView === "below-target"
                  ? "bg-primary text-white border-primary"
                  : "bg-sunken hover:bg-border/50 text-text-secondary border-border"
              )}
            >
              Below target ({summaryStrip.belowTargetCount})
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-text-muted font-mono">
            <span>
              Showing {filteredServices.length} of {allServices.length}
            </span>
          </div>
        </div>

        {/* Main Toolbar */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Search Box */}
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              placeholder="Search services by name, ID, owner, BU, capability..."
              aria-label="Search business services"
              value={searchQuery}
              onChange={(e) => {
                setSavedView("all");
                setSearchQuery(e.target.value);
              }}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-sunken rounded-md border border-border focus:outline-none focus:ring-1 focus:ring-primary text-text-default"
            />
          </div>

          {/* Tier Filter */}
          <select
            aria-label="Filter by Tier"
            value={tierFilter}
            onChange={(e) => {
              setSavedView("all");
              setTierFilter(e.target.value);
            }}
            className="bg-sunken border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="All">All Tiers</option>
            <option value="0">Tier 0 (Mission Critical)</option>
            <option value="1">Tier 1 (High)</option>
            <option value="2">Tier 2 (Medium)</option>
            <option value="3">Tier 3 (Low)</option>
          </select>

          {/* Health Band Filter */}
          <select
            aria-label="Filter by Health Band"
            value={bandFilter}
            onChange={(e) => {
              setSavedView("all");
              setBandFilter(e.target.value);
            }}
            className="bg-sunken border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="All">All Health Bands</option>
            <option value="__BELOW_TARGET__">Below Target (&lt;{TRUST_TARGET})</option>
            <option value={HEALTH_BANDS.HEALTHY.label}>
              {HEALTH_BANDS.HEALTHY.label} (&ge;{HEALTH_BANDS.HEALTHY.min})
            </option>
            <option value={HEALTH_BANDS.AT_RISK.label}>
              {HEALTH_BANDS.AT_RISK.label} ({HEALTH_BANDS.AT_RISK.rangeLabel})
            </option>
            <option value={HEALTH_BANDS.CRITICAL.label}>
              {HEALTH_BANDS.CRITICAL.label} (&lt;{HEALTH_BANDS.AT_RISK.min})
            </option>
          </select>

          {/* Owner Filter */}
          <select
            aria-label="Filter by Owner"
            value={ownerFilter}
            onChange={(e) => {
              setSavedView("all");
              setOwnerFilter(e.target.value);
            }}
            className="bg-sunken border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default focus:outline-none focus:ring-1 focus:ring-primary max-w-[150px] truncate"
          >
            <option value="All">All Owners</option>
            {uniqueOwners.map((owner) => (
              <option key={owner} value={owner}>
                {owner}
              </option>
            ))}
          </select>

          {/* Business Unit Filter */}
          <select
            aria-label="Filter by Business Unit"
            value={businessUnitFilter}
            onChange={(e) => setBusinessUnitFilter(e.target.value)}
            className="bg-sunken border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default focus:outline-none focus:ring-1 focus:ring-primary max-w-[155px] truncate"
          >
            <option value="All">All Business Units</option>
            {uniqueBusinessUnits.map((bu) => (
              <option key={bu} value={bu}>
                {bu}
              </option>
            ))}
          </select>

          {/* Environment Filter */}
          <select
            aria-label="Filter by Environment"
            value={envFilter}
            onChange={(e) => setEnvFilter(e.target.value)}
            className="bg-sunken border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="All">All Environments</option>
            {uniqueEnvironments.map((env) => (
              <option key={env} value={env}>
                {env}
              </option>
            ))}
          </select>

          {/* Operational Status Filter */}
          <select
            aria-label="Filter by Operational Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-sunken border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="All">All Statuses</option>
            <option value="Operational">Operational</option>
            <option value="Degraded">Degraded</option>
            <option value="Maintenance">Maintenance</option>
            <option value="Offline">Offline</option>
          </select>

          {/* Sort Dropdown */}
          <select
            aria-label="Sort services"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="bg-sunken border border-border rounded-md px-2.5 py-1.5 text-xs font-semibold text-text-default focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="risk">Sort: Risk (default)</option>
            <option value="score">Sort: Trust Score</option>
            <option value="revenue">Sort: Revenue exposure</option>
            <option value="tier">Sort: Tier</option>
            <option value="name">Sort: Name</option>
          </select>

          {/* Display Currency Control Bar + Quick Chips + Compact/Full */}
          <div className="w-full flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                Display currency
              </span>
              <CurrencySelector
                showFullLabel
                align="start"
                triggerTestId="services-currency-trigger"
              />
              <div className="inline-flex items-center gap-1" role="group" aria-label="Quick currency switcher">
                {(["USD", "INR", "EUR", "GBP"] as const).map((code) => {
                  const meta = CURRENCY_METADATA[code];
                  const active = displayCurrency === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      data-currency-chip={code}
                      aria-pressed={active}
                      onClick={() => setDisplayCurrency(code)}
                      className={cn(
                        "px-2 py-1 rounded border text-[11px] font-mono font-semibold transition-colors cursor-pointer",
                        active
                          ? "bg-primary text-white border-primary shadow-xs"
                          : "bg-sunken hover:bg-border/50 text-text-secondary border-border"
                      )}
                      title={`Switch display currency to ${meta.name} (${code})`}
                    >
                      {meta.symbol} {code}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="inline-flex rounded-md border border-border bg-sunken p-0.5 select-none">
              <button
                type="button"
                data-testid="toggle-full"
                onClick={() => setCompactNumbers(false)}
                className={cn(
                  "px-2 py-1 rounded text-[11px] font-medium transition-all",
                  !compactNumbers
                    ? "bg-surface text-primary shadow-xs font-semibold"
                    : "text-text-muted hover:text-text-default"
                )}
                title="Full currency precision"
              >
                Full
              </button>
              <button
                type="button"
                data-testid="toggle-compact"
                onClick={() => setCompactNumbers(true)}
                className={cn(
                  "px-2 py-1 rounded text-[11px] font-medium transition-all",
                  compactNumbers
                    ? "bg-surface text-primary shadow-xs font-semibold"
                    : "text-text-muted hover:text-text-default"
                )}
                title="Compact K/M/Cr display"
              >
                Compact
              </button>
            </div>
          </div>

          {/* Currency & Revenue Filters (Source currency, Display-currency range, Provenance, Exposure band) */}
          <div className="w-full flex flex-wrap items-center gap-2 pt-2 border-t border-border/50 text-xs">
            <Popover.Root>
              <Popover.Trigger asChild>
                <button
                  type="button"
                  data-testid="filter-source-currency-trigger"
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs transition-colors cursor-pointer",
                    sourceCurrencies.length > 0
                      ? "bg-primary/10 border-primary/40 text-primary font-semibold"
                      : "bg-sunken border-border text-text-default hover:bg-border/40"
                  )}
                >
                  <Filter className="w-3 h-3" />
                  <span>
                    {sourceCurrencies.length === 0
                      ? "Source Currency: All"
                      : `Source: ${sourceCurrencies.join(", ")}`}
                  </span>
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="start"
                  sideOffset={6}
                  className="z-50 w-56 rounded-card border border-border bg-surface text-default shadow-dropdown p-2.5 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between pb-1 border-b border-border/60">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                      Declared Source Currency
                    </span>
                    {sourceCurrencies.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSourceCurrencies([])}
                        className="text-[10px] text-primary hover:underline font-semibold"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {availableSourceCurrencies.map((code) => {
                    const checked = sourceCurrencies.includes(code);
                    const count = sourceCurrencyCounts.get(code) || 0;
                    const meta = CURRENCY_METADATA[code as keyof typeof CURRENCY_METADATA];
                    return (
                      <label
                        key={code}
                        className="flex items-center justify-between gap-2 py-0.5 cursor-pointer hover:text-primary"
                      >
                        <span className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            data-source-currency-checkbox={code}
                            checked={checked}
                            onChange={(e) => {
                              setSavedView("all");
                              if (e.target.checked) {
                                setSourceCurrencies((prev) =>
                                  prev.includes(code) ? prev : [...prev, code]
                                );
                              } else {
                                setSourceCurrencies((prev) => prev.filter((c) => c !== code));
                              }
                            }}
                            className="rounded border-border text-primary"
                          />
                          <span className="font-mono font-semibold">
                            {meta ? `${meta.symbol} ${code}` : code}
                          </span>
                        </span>
                        <span className="text-[10px] font-mono text-text-muted">{count}</span>
                      </label>
                    );
                  })}
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>

            {/* Revenue Source Provenance Filter */}
            <select
              aria-label="Filter by Revenue Source"
              data-testid="filter-revenue-source"
              value={revenueSourceFilter}
              onChange={(e) => {
                setSavedView("all");
                setRevenueSourceFilter(e.target.value);
              }}
              className="bg-sunken border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="All">All Revenue Sources</option>
              <option value="Finance validated">Finance validated</option>
              <option value="Declared by owner">Declared by owner</option>
              <option value="Estimated">Estimated</option>
              <option value="Not declared">Not declared</option>
            </select>

            {/* Revenue Exposure Band Filter */}
            <select
              aria-label="Filter by Revenue Exposure Band"
              data-testid="filter-exposure-band"
              value={exposureBandFilter}
              onChange={(e) => {
                setSavedView("all");
                setExposureBandFilter(e.target.value);
              }}
              className="bg-sunken border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="All">All Exposure Bands</option>
              <option value={REVENUE_EXPOSURE_BANDS.HIGH.label}>High Exposure</option>
              <option value={REVENUE_EXPOSURE_BANDS.MEDIUM.label}>Medium Exposure</option>
              <option value={REVENUE_EXPOSURE_BANDS.LOW.label}>Low Exposure</option>
            </select>

            {/* Revenue per hour Range (Min/Max + Slider in active Display Currency) */}
            <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-md bg-sunken border border-border tabular-nums">
              <span className="text-[11px] font-semibold text-text-muted">
                Rev/hr ({(CURRENCY_METADATA[displayCurrency] || CURRENCY_METADATA.USD).symbol}):
              </span>
              <input
                type="number"
                min={0}
                placeholder="Min"
                aria-label={`Minimum hourly revenue in ${displayCurrency}`}
                data-testid="filter-min-revenue"
                value={minRevenue}
                onChange={(e) => {
                  setSavedView("all");
                  setMinRevenue(e.target.value);
                }}
                className="w-24 px-1.5 py-0.5 rounded bg-surface border border-border text-xs font-mono text-text-default focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <span className="text-text-muted">–</span>
              <input
                type="number"
                min={0}
                placeholder="Max"
                aria-label={`Maximum hourly revenue in ${displayCurrency}`}
                data-testid="filter-max-revenue"
                value={maxRevenue}
                onChange={(e) => {
                  setSavedView("all");
                  setMaxRevenue(e.target.value);
                }}
                className="w-24 px-1.5 py-0.5 rounded bg-surface border border-border text-xs font-mono text-text-default focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <input
                type="range"
                aria-label={`Maximum hourly revenue slider in ${displayCurrency}`}
                data-testid="filter-max-revenue-slider"
                min={0}
                max={maxCatalogRevenueInDisplay}
                step={Math.max(100, Math.round(maxCatalogRevenueInDisplay / 100))}
                value={
                  maxRevenue.trim() !== "" && Number.isFinite(Number(maxRevenue))
                    ? Math.min(maxCatalogRevenueInDisplay, Math.max(0, Number(maxRevenue)))
                    : maxCatalogRevenueInDisplay
                }
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSavedView("all");
                  if (val >= maxCatalogRevenueInDisplay) {
                    setMaxRevenue("");
                  } else {
                    setMaxRevenue(String(val));
                  }
                }}
                className="w-24 accent-primary cursor-pointer"
                title={`Slide to cap max hourly revenue (up to ${formatMoney(
                  maxCatalogRevenueInDisplay,
                  displayCurrency,
                  { compact: true, unit: "hr" }
                )})`}
              />
            </div>
          </div>

          {/* Group By Selector */}
          {viewMode === "table" && (
            <select
              aria-label="Group table rows by"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as any)}
              className="bg-sunken border border-border rounded-md px-2 py-1.5 text-xs text-text-default focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="none">Group: None</option>
              <option value="tier">Group: Tier</option>
              <option value="businessUnit">Group: Business unit</option>
              <option value="owner">Group: Owner</option>
              <option value="band">Group: Band</option>
            </select>
          )}

          {/* Density & Column Chooser (Table mode) */}
          {viewMode === "table" && (
            <>
              <button
                type="button"
                onClick={() => setDensity(density === "comfortable" ? "compact" : "comfortable")}
                className="px-2.5 py-1.5 rounded-md border border-border bg-sunken hover:bg-border/40 text-xs font-medium text-text-secondary"
                title="Toggle table row density"
              >
                {density === "compact" ? "Dense" : "Comfy"}
              </button>

              <Popover.Root>
                <Popover.Trigger asChild>
                  <button
                    type="button"
                    aria-label="Choose table columns"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-border bg-sunken hover:bg-border/40 text-xs font-medium text-text-secondary"
                  >
                    <Columns3 className="w-3.5 h-3.5" />
                    <span>Columns</span>
                  </button>
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Content
                    align="end"
                    sideOffset={6}
                    className="z-50 w-52 rounded-card border border-border bg-surface text-default shadow-dropdown p-2.5 text-xs space-y-1.5"
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted pb-1 border-b border-border/60">
                      Visible Columns
                    </p>
                    {[
                      { id: "tier", label: "Tier" },
                      { id: "businessUnit", label: "Business Unit" },
                      { id: "environment", label: "Environment" },
                      { id: "trustScore", label: "Trust Score & Trend" },
                      { id: "targetStatus", label: "Target Status" },
                      { id: "dependentCIs", label: "Dependent CIs" },
                      { id: "revenueRisk", label: "Revenue Risk" },
                      { id: "rtoRpo", label: "RTO / RPO" },
                      { id: "owners", label: "Owners (Biz / Tech)" },
                      { id: "lifecycle", label: "Lifecycle & Support" },
                    ].map((col) => (
                      <label
                        key={col.id}
                        className="flex items-center gap-2 cursor-pointer py-0.5 text-text-default hover:text-primary"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(visibleColumns[col.id])}
                          onChange={(e) =>
                            setVisibleColumns((prev) => ({
                              ...prev,
                              [col.id]: e.target.checked,
                            }))
                          }
                          className="rounded border-border text-primary"
                        />
                        <span>{col.label}</span>
                      </label>
                    ))}
                  </Popover.Content>
                </Popover.Portal>
              </Popover.Root>
            </>
          )}

          {/* View Mode Toggle: Cards vs Table */}
          <div className="inline-flex rounded-md border border-border bg-sunken p-0.5 select-none ml-auto">
            <button
              type="button"
              onClick={() => handleSetViewMode("cards")}
              aria-label="Cards view"
              className={cn(
                "p-1.5 rounded flex items-center gap-1 font-medium transition-all",
                viewMode === "cards"
                  ? "bg-surface text-primary shadow-xs font-semibold"
                  : "text-text-muted hover:text-text-default"
              )}
              title="Cards view"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleSetViewMode("table")}
              aria-label="Table view"
              className={cn(
                "p-1.5 rounded flex items-center gap-1 font-medium transition-all",
                viewMode === "table"
                  ? "bg-surface text-primary shadow-xs font-semibold"
                  : "text-text-muted hover:text-text-default"
              )}
              title="Enterprise table view"
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>

          <Button
            size="xs"
            variant="outline"
            onClick={() => handleExportCSV()}
            leftIcon={<Download className="w-3.5 h-3.5" />}
            aria-label="Export visible services CSV"
          >
            Export
          </Button>
        </div>

        {/* Active Filter Chips */}
        {activeFilterChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/50 text-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted mr-1">
              Active filters:
            </span>
            {activeFilterChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.clear}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 text-[11px] font-medium hover:bg-primary/15"
              >
                <span>{chip.label}</span>
                <X className="w-3 h-3" />
              </button>
            ))}
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-[11px] font-semibold text-text-muted hover:text-text-default ml-1 underline"
            >
              Clear all
            </button>
          </div>
        )}

        {/* Multi-Select Bulk Actions Bar */}
        {selectedServiceIds.length > 0 && (
          <div className="p-2.5 rounded-md bg-sunken/80 border border-border flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <Lozenge appearance="bold" variant="info" size="xs">
                {selectedServiceIds.length} Selected
              </Lozenge>
              <span className="text-text-secondary">
                Bulk governance &amp; spreadsheet export actions
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="xs"
                variant="primary"
                leftIcon={<ShieldCheck className="w-3.5 h-3.5" />}
                onClick={() => router.push("/attestation-campaigns")}
              >
                Request attestation
              </Button>
              <Button
                size="xs"
                variant="secondary"
                leftIcon={<Download className="w-3.5 h-3.5" />}
                onClick={() =>
                  handleExportCSV(
                    filteredServices.filter((s) => selectedServiceIds.includes(s.id))
                  )
                }
              >
                Export selected
              </Button>
              <Button size="xs" variant="outline" onClick={() => setSelectedServiceIds([])}>
                Clear
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* ------------------------------------------------------------------- */}
      {/* LOADING / EMPTY / CARDS OR TABLE VIEW                               */}
      {/* ------------------------------------------------------------------- */}
      {!isLoaded ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-busy="true">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="p-5 bg-surface border-border animate-pulse space-y-3">
              <div className="h-4 w-2/3 bg-sunken rounded" />
              <div className="h-3 w-full bg-sunken rounded" />
              <div className="h-16 w-full bg-sunken rounded" />
            </Card>
          ))}
        </div>
      ) : filteredServices.length === 0 ? (
        <Card className="p-10 bg-surface border-border text-center space-y-3">
          <Boxes className="w-9 h-9 text-text-muted mx-auto" />
          <p className="text-sm font-semibold text-text-default">
            No business services match the current filters or location scope.
          </p>
          <p className="text-xs text-text-muted max-w-md mx-auto">
            Try clearing active search/tier/band filters or resetting the global location scope.
          </p>
          <Button size="xs" variant="outline" onClick={clearAllFilters}>
            Clear filters
          </Button>
        </Card>
      ) : viewMode === "cards" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {filteredServices.map((svc) => {
            const belowTarget = isBelowTarget(svc.trustScore);
            const bizCount = ownerCounts.get(svc.businessOwner.name) || 0;
            const techCount = ownerCounts.get(svc.technicalOwner.name) || 0;
            const revDisplay = svc.revenueRisk.isKnown
              ? formatDisplayMoney(svc.revenueRisk.sourceAmount, svc.revenueRisk.sourceCurrency, {
                  unit: "hr",
                })
              : null;
            const rtoDisplay =
              svc.revenueRisk.isKnown && svc.rtoExposure !== null
                ? formatDisplayMoney(svc.rtoExposure, svc.revenueRisk.sourceCurrency)
                : null;

            return (
              <Card
                key={svc.id}
                className={cn(
                  "bg-surface border-border transition-all flex flex-col justify-between shadow-card hover:shadow-raised duration-200 min-w-0 overflow-hidden",
                  belowTarget && "border-warning/50 dark:border-warning/40"
                )}
              >
                <div className="space-y-3.5 min-w-0">
                  {/* Top Card Header */}
                  <CardHeader className="flex-col items-stretch justify-start gap-2.5 p-4 sm:p-5 pb-3 border-b border-border/50 bg-sunken/20">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[11px] text-text-muted">{svc.id}</span>
                          <Lozenge
                            appearance="bold"
                            variant={
                              svc.tier === 0
                                ? "danger"
                                : svc.tier === 1
                                ? "warning"
                                : "info"
                            }
                            size="sm"
                          >
                            {svc.tierLabel}
                          </Lozenge>
                          <span className="text-[10px] font-semibold text-text-muted bg-sunken px-1.5 py-0.5 rounded border border-border/60 whitespace-nowrap">
                            {svc.environment}
                          </span>
                          <Lozenge
                            appearance="subtle"
                            variant={svc.operationalStatus === "Operational" ? "success" : "warning"}
                            size="xs"
                          >
                            {svc.operationalStatus}
                          </Lozenge>
                        </div>

                        {/* Canonical Service Name (Priority 1, Item 2) */}
                        <CardTitle className="text-base font-bold text-text-default truncate">
                          {svc.canonicalName}
                        </CardTitle>
                        <CardDescription className="text-xs line-clamp-2">
                          {svc.description}
                        </CardDescription>
                      </div>

                      {/* Score Ring + Health Band */}
                      <div className="flex flex-col items-center flex-shrink-0 select-none">
                        <TrustScoreRing score={svc.trustScore} size="md" showLabel={false} />
                        <div className="text-center mt-1 space-y-0.5">
                          <span className="font-mono text-xs font-bold text-text-default block tabular-nums">
                            {svc.trustScore}%
                          </span>
                          <Lozenge
                            appearance="bold"
                            variant={svc.band.lozengeVariant}
                            size="xs"
                          >
                            {svc.band.label}
                          </Lozenge>
                        </div>
                      </div>
                    </div>

                    {/* Score as of timestamp & Target Status + Inspect */}
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted border-t border-border/40">
                      <span className="whitespace-nowrap font-mono">
                        Score as of: {formatDateTime(svc.scoreAsOf, { style: "date" })}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <Lozenge
                          appearance={belowTarget ? "bold" : "subtle"}
                          variant={svc.targetStatus.variant}
                          size="xs"
                        >
                          {svc.targetStatus.label}
                        </Lozenge>
                        <button
                          type="button"
                          onClick={() => setDrawerServiceId(svc.id)}
                          className="text-primary font-semibold hover:underline whitespace-nowrap"
                        >
                          Inspect
                        </button>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3 text-xs px-4 sm:px-5 pt-0">
                    {/* Owner Warning for Tier 0-1 services if missing */}
                    {svc.hasOwnerWarning && (
                      <div className="p-2 rounded bg-warning/10 border border-warning/30 flex items-center gap-2 text-warning font-semibold text-[11px]">
                        <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>{svc.ownerWarningMessage}</span>
                      </div>
                    )}

                    {/* Business Unit & Capability */}
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-text-secondary">
                      <span className="truncate">
                        BU: <strong className="text-text-default">{svc.businessUnit}</strong>
                      </span>
                      <span className="truncate text-text-muted">{svc.businessCapability}</span>
                    </div>

                    {/* Operational & Risk Matrix */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-md bg-sunken border border-border/60 text-xs">
                      {/* RTO & RPO */}
                      <div className="space-y-0.5 min-w-0">
                        <span className="text-text-muted text-[11px] block">Recovery Targets</span>
                        <div className="font-semibold font-mono text-text-default text-[11px] whitespace-nowrap">
                          <span className="text-text-muted font-sans">RTO: </span>
                          {svc.rtoFormatted}
                        </div>
                        <div className="font-semibold font-mono text-text-default text-[11px] whitespace-nowrap">
                          <span className="text-text-muted font-sans">RPO: </span>
                          {svc.rpoFormatted}
                        </div>
                      </div>

                      {/* Revenue Risk & Exposure */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-text-muted text-[11px] whitespace-nowrap">Revenue Risk</span>
                          {canViewRevenue && <RevenueFormulaPopover service={svc} />}
                        </div>
                        {!canViewRevenue ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-text-muted mt-0.5">
                            <Lock className="w-3 h-3" /> Restricted
                          </span>
                        ) : revDisplay ? (
                          <>
                            <span
                              data-testid={`card-revenue-${svc.id}`}
                              className="font-bold font-mono tabular-nums text-warning block whitespace-nowrap truncate"
                            >
                              {revDisplay.formatted}
                            </span>
                            {!revDisplay.rateAvailable && (
                              <Lozenge appearance="subtle" variant="warning" size="xs" className="my-0.5">
                                Rate unavailable
                              </Lozenge>
                            )}
                            <span className="text-[10px] text-text-muted block tabular-nums truncate">
                              {rtoDisplay
                                ? `${rtoDisplay.formatted} exposure over RTO`
                                : svc.rtoMinutes === null
                                ? "RTO not set"
                                : "Exposure not computed"}
                            </span>
                            {revDisplay.caption && (
                              <span
                                className="text-[10px] text-text-muted block truncate tabular-nums"
                                title={revDisplay.caption}
                              >
                                {revDisplay.caption}
                              </span>
                            )}
                          </>
                        ) : (
                          <div className="space-y-1">
                            <span className="font-semibold text-text-muted block">Not declared</span>
                            <button
                              type="button"
                              onClick={() => handleRequestRevenueFromOwner(svc)}
                              className="text-[10px] font-semibold text-primary hover:underline"
                            >
                              Request value from owner
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Business Owner */}
                      <div className="min-w-0">
                        <span className="text-text-muted text-[11px] block">Business Owner</span>
                        <div className="font-medium text-text-default truncate">
                          <span>{svc.businessOwner.name}</span>
                          {bizCount > 3 ? (
                            <span className="text-[10px] text-warning font-bold ml-1">
                              (concentration: {bizCount})
                            </span>
                          ) : bizCount >= 2 ? (
                            <span className="text-[10px] text-primary font-bold ml-1">
                              (owns {bizCount})
                            </span>
                          ) : null}
                        </div>
                        <span className="text-[10px] text-text-muted truncate block">
                          {svc.businessOwner.team}
                        </span>
                      </div>

                      {/* Service / Technical Owner */}
                      <div className="min-w-0">
                        <span className="text-text-muted text-[11px] block">Service Owner</span>
                        <div className="font-medium text-text-default truncate">
                          <span>{svc.technicalOwner.name}</span>
                          {techCount > 3 ? (
                            <span className="text-[10px] text-warning font-bold ml-1">
                              (concentration: {techCount})
                            </span>
                          ) : techCount >= 2 ? (
                            <span className="text-[10px] text-primary font-bold ml-1">
                              (owns {techCount})
                            </span>
                          ) : null}
                        </div>
                        <span className="text-[10px] text-text-muted truncate block">
                          {svc.technicalOwner.team}
                        </span>
                      </div>
                    </div>

                    {/* Dependent CIs (Hover shows blast radius preview; click opens breakdown modal) */}
                    <div className="p-2.5 rounded-md bg-surface border border-border flex items-center justify-between gap-2">
                      <CICountHoverPreview service={svc} canViewRevenue={canViewRevenue}>
                        <div className="cursor-help min-w-0">
                          <span className="text-[11px] text-text-muted block">Dependent CIs</span>
                          <span className="font-mono font-bold text-sm text-text-default whitespace-nowrap">
                            {svc.ciCount} Mapped Nodes
                          </span>
                        </div>
                      </CICountHoverPreview>
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => setSelectedServiceForModal(svc)}
                        rightIcon={<ArrowRight className="w-3 h-3" />}
                        className="text-[11px] shrink-0"
                      >
                        Breakdown
                      </Button>
                    </div>

                    {/* Score Explanation & Top Drivers (Priority 2, Item 7) */}
                    <div className="p-2.5 rounded-md bg-sunken/60 border border-border/50 text-[11px] space-y-1">
                      <div className="flex items-center justify-between text-text-muted">
                        <span className="font-semibold uppercase tracking-wider text-[10px]">
                          Score Drivers
                        </span>
                        <Link
                          href={`/data-quality?ci=${encodeURIComponent(svc.id)}&cis=${encodeURIComponent([svc.id, ...svc.dependentCiIds].join(","))}&service=${encodeURIComponent(svc.canonicalName)}`}
                          className="text-primary font-semibold hover:underline"
                        >
                          Data Quality tasks &rarr;
                        </Link>
                      </div>
                      <ul className="space-y-0.5 text-text-secondary">
                        {svc.topDrivers.map((driver, idx) => (
                          <li key={idx} className="flex items-center gap-1.5">
                            <span className="w-1 h-1 rounded-full bg-primary flex-shrink-0" />
                            <span className="truncate">{driver}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Mapped infrastructure nodes by class (Priority 2, Item 8: Hides when empty, no empty pill) */}
                    {Object.keys(svc.ciCountByClass).length > 0 && (
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block">
                          Infrastructure Classes
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(svc.ciCountByClass).map(([className, count]) => (
                            <span
                              key={className}
                              className="text-[10px] px-2 py-0.5 rounded bg-sunken border border-border font-medium text-text-secondary"
                            >
                              {className} ({count})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Live Context Strip: Incidents, Changes, Attestation, Sparkline (Priority 4, Item 16) */}
                    <div className="pt-2 border-t border-border/50 flex items-center justify-between text-[10px] text-text-muted flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <span>Incidents: <strong className="text-text-default font-mono">{svc.liveContext.openIncidents}</strong></span>
                        <span>&bull;</span>
                        <span>Changes: <strong className="text-text-default font-mono">{svc.liveContext.upcomingChanges}</strong></span>
                        <span>&bull;</span>
                        <span>Attested: <strong className="text-text-default font-mono">{formatDateTime(svc.liveContext.lastAttestationDate, { style: "date" })}</strong></span>
                      </div>

                      {/* 8-Point Score Trendline SVG Sparkline */}
                      <div className="flex items-center gap-1">
                        <span className="text-[9px]">Trend:</span>
                        <svg width="56" height="14" className="overflow-visible" aria-label="Score trend">
                          <polyline
                            fill="none"
                            stroke={svc.band.color}
                            strokeWidth="1.5"
                            points={svc.liveContext.scoreTrend
                              .map((val, i) => `${i * 7},${14 - ((val - 40) / 60) * 12}`)
                              .join(" ")}
                          />
                        </svg>
                      </div>
                    </div>
                  </CardContent>
                </div>

                {/* Card Footer Actions (RBAC Readiness: Grouped actions) */}
                <div className="p-4 pt-3 border-t border-border bg-sunken/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Link
                      href={`/relationships?ci=${svc.id}`}
                      title={`Open dependency impact graph for ${svc.canonicalName}`}
                    >
                      <Button
                        variant="secondary"
                        size="xs"
                        rightIcon={<Network className="w-3.5 h-3.5 text-primary" />}
                        className="border border-border/80 hover:border-primary/60 font-semibold"
                      >
                        Open impact map
                      </Button>
                    </Link>
                    <Button
                      size="xs"
                      variant="outline"
                      leftIcon={<Sparkles className="w-3 h-3 text-primary" />}
                      onClick={() => handleAskCopilot(svc)}
                      title={`Ask ZenOps Copilot why ${svc.canonicalName} has score ${svc.trustScore}`}
                    >
                      Ask Copilot
                    </Button>
                  </div>

                  {/* Remediation Actions for Below-Target Services (Priority 4, Item 19) */}
                  {belowTarget && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Link href={`/data-quality?ci=${encodeURIComponent(svc.id)}&cis=${encodeURIComponent([svc.id, ...svc.dependentCiIds].join(","))}&service=${encodeURIComponent(svc.canonicalName)}`}>
                        <Button size="xs" variant="subtle" className="text-[11px] h-7 px-2">
                          Fix DQ tasks
                        </Button>
                      </Link>
                      <Link href="/attestation-campaigns">
                        <Button size="xs" variant="primary" className="text-[11px] h-7 px-2">
                          Request attestation
                        </Button>
                      </Link>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        /* ------------------------------------------------------------------- */
        /* ENTERPRISE TABLE VIEW (Sticky Header, Group By, Density, Pagination) */
        /* ------------------------------------------------------------------- */
        <div className="space-y-3">
          {/* Responsive mobile list under md */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {paginatedServices.map((svc) => {
              const belowTarget = isBelowTarget(svc.trustScore);
              const revDisplay = svc.revenueRisk.isKnown
                ? formatDisplayMoney(svc.revenueRisk.sourceAmount, svc.revenueRisk.sourceCurrency, {
                    unit: "hr",
                  })
                : null;
              const rtoDisplay =
                svc.revenueRisk.isKnown && svc.rtoExposure !== null
                  ? formatDisplayMoney(svc.rtoExposure, svc.revenueRisk.sourceCurrency)
                  : null;
              return (
                <Card
                  key={svc.id}
                  onClick={() => setDrawerServiceId(svc.id)}
                  className={cn(
                    "p-3.5 bg-surface border-border space-y-2.5 cursor-pointer overflow-hidden",
                    belowTarget && "border-warning/50"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                        <span className="text-[11px] text-text-muted font-mono">{svc.id}</span>
                        <Lozenge
                          appearance="bold"
                          variant={svc.tier === 0 ? "danger" : svc.tier === 1 ? "warning" : "info"}
                          size="xs"
                        >
                          {svc.tierLabel}
                        </Lozenge>
                        <span className="text-[10px] text-text-muted">{svc.environment}</span>
                      </div>
                      <p className="font-bold text-sm text-text-default truncate">{svc.canonicalName}</p>
                      <span className="text-[11px] text-text-muted truncate block">
                        {svc.businessUnit} &middot; {svc.businessOwner.name}
                      </span>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <Lozenge appearance="bold" variant={svc.band.lozengeVariant} size="xs">
                        {svc.trustScore}% {svc.band.label}
                      </Lozenge>
                      <Lozenge
                        appearance={belowTarget ? "bold" : "subtle"}
                        variant={svc.targetStatus.variant}
                        size="xs"
                      >
                        {svc.targetStatus.label}
                      </Lozenge>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-md bg-sunken border border-border/60 text-xs">
                    <div className="min-w-0">
                      <span className="text-[10px] text-text-muted block">Revenue Risk</span>
                      <span className="font-mono font-semibold text-warning tabular-nums block truncate">
                        {!canViewRevenue
                          ? "Restricted"
                          : revDisplay
                          ? revDisplay.formatted
                          : "Not declared"}
                      </span>
                      {canViewRevenue && rtoDisplay && (
                        <span className="text-[10px] text-text-muted block truncate tabular-nums">
                          {rtoDisplay.formatted} over RTO
                        </span>
                      )}
                      {canViewRevenue && revDisplay?.caption && (
                        <span className="text-[10px] text-text-muted block truncate tabular-nums">
                          {revDisplay.caption}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] text-text-muted block">RTO / RPO</span>
                      <span className="font-mono text-[11px] text-text-default block whitespace-nowrap">
                        RTO: {svc.rtoFormatted}
                      </span>
                      <span className="font-mono text-[11px] text-text-default block whitespace-nowrap">
                        RPO: {svc.rpoFormatted}
                      </span>
                    </div>
                  </div>

                  <div
                    className="flex items-center justify-between gap-2 pt-1 text-xs"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedServiceForModal(svc)}
                      className="font-mono font-semibold text-primary hover:underline whitespace-nowrap"
                    >
                      {svc.ciCount} CIs &middot; Breakdown
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Link href={`/relationships?ci=${svc.id}`}>
                        <Button size="xs" variant="secondary" className="border border-border">
                          Map
                        </Button>
                      </Link>
                      <Button size="xs" variant="outline" onClick={() => setDrawerServiceId(svc.id)}>
                        Inspect
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Desktop Enterprise Table */}
          <Card className="hidden md:block bg-surface border-border shadow-card overflow-hidden">
            <div className="overflow-x-auto max-h-[680px]">
              <table className="w-full text-xs text-left divide-y divide-border/60">
                <thead className="sticky top-0 z-10 bg-sunken text-text-muted uppercase text-[10px] font-semibold tracking-wider shadow-2xs whitespace-nowrap">
                  <tr>
                    <th className="pl-3 pr-1 py-2.5 w-7">
                      <input
                        type="checkbox"
                        aria-label="Select all visible services"
                        checked={
                          paginatedServices.length > 0 &&
                          paginatedServices.every((s) => selectedServiceIds.includes(s.id))
                        }
                        onChange={(e) => {
                          const ids = paginatedServices.map((s) => s.id);
                          if (e.target.checked) {
                            setSelectedServiceIds((prev) => Array.from(new Set([...prev, ...ids])));
                          } else {
                            setSelectedServiceIds((prev) => prev.filter((id) => !ids.includes(id)));
                          }
                        }}
                        className="rounded border-border text-primary cursor-pointer"
                      />
                    </th>
                    <th className="px-2 py-2.5">Service</th>
                    {visibleColumns.tier && <th className="px-2 py-2.5">Tier</th>}
                    {visibleColumns.businessUnit && <th className="px-2 py-2.5">Business Unit</th>}
                    {visibleColumns.environment && <th className="px-2 py-2.5">Environment</th>}
                    {visibleColumns.trustScore && <th className="px-2 py-2.5">Trust Score</th>}
                    {visibleColumns.targetStatus && <th className="px-2 py-2.5">Target</th>}
                    {visibleColumns.dependentCIs && <th className="px-2 py-2.5">CIs</th>}
                    {visibleColumns.revenueRisk && <th className="px-2 py-2.5">Revenue Risk</th>}
                    {visibleColumns.rtoRpo && <th className="px-2 py-2.5">RTO / RPO</th>}
                    {visibleColumns.owners && <th className="px-2 py-2.5">Owners</th>}
                    {visibleColumns.lifecycle && <th className="px-2 py-2.5">Lifecycle</th>}
                    <th className="px-2 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {groupedServices.map((group) => (
                    <React.Fragment key={group.groupLabel || "__all"}>
                      {group.groupLabel && (
                        <tr className="bg-sunken/80">
                          <td
                            colSpan={13}
                            className="px-4 py-1.5 text-[11px] font-bold text-text-default uppercase tracking-wider"
                          >
                            {group.groupLabel} ({group.items.length})
                          </td>
                        </tr>
                      )}
                      {group.items.map((svc) => {
                        const belowTarget = isBelowTarget(svc.trustScore);
                        const bizCount = ownerCounts.get(svc.businessOwner.name) || 0;
                        const techCount = ownerCounts.get(svc.technicalOwner.name) || 0;
                        const isSelected = selectedServiceIds.includes(svc.id);
                        const padY = density === "compact" ? "py-2" : "py-3";
                        const revDisplay = svc.revenueRisk.isKnown
                          ? formatDisplayMoney(
                              svc.revenueRisk.sourceAmount,
                              svc.revenueRisk.sourceCurrency,
                              { unit: "hr" }
                            )
                          : null;
                        const rtoDisplay =
                          svc.revenueRisk.isKnown && svc.rtoExposure !== null
                            ? formatDisplayMoney(svc.rtoExposure, svc.revenueRisk.sourceCurrency)
                            : null;

                        return (
                          <tr
                            key={svc.id}
                            onClick={() => setDrawerServiceId(svc.id)}
                            className={cn(
                              "hover:bg-sunken/60 transition-colors cursor-pointer align-middle",
                              belowTarget && "bg-warning/[0.02]",
                              isSelected && "bg-primary/5"
                            )}
                          >
                            <td className={cn("pl-3 pr-1", padY)} onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                aria-label={`Select ${svc.canonicalName}`}
                                checked={isSelected}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedServiceIds((prev) => [...prev, svc.id]);
                                  } else {
                                    setSelectedServiceIds((prev) =>
                                      prev.filter((id) => id !== svc.id)
                                    );
                                  }
                                }}
                                className="rounded border-border text-primary cursor-pointer"
                              />
                            </td>

                            {/* Name & ID */}
                            <td className={cn("px-2 font-medium text-text-default max-w-[155px]", padY)}>
                              <div className="space-y-0.5">
                                <p className="font-semibold text-text-default truncate" title={svc.canonicalName}>
                                  {svc.canonicalName}
                                </p>
                                <span className="font-mono text-[10px] text-text-muted whitespace-nowrap block">
                                  {svc.id} &middot; {svc.environment}
                                </span>
                              </div>
                            </td>

                            {visibleColumns.tier && (
                              <td className={cn("px-2 whitespace-nowrap", padY)}>
                                <Lozenge
                                  appearance="bold"
                                  variant={
                                    svc.tier === 0 ? "danger" : svc.tier === 1 ? "warning" : "info"
                                  }
                                  size="xs"
                                >
                                  {svc.tierLabel}
                                </Lozenge>
                              </td>
                            )}

                            {visibleColumns.businessUnit && (
                              <td className={cn("px-2 max-w-[120px]", padY)}>
                                <span className="font-medium text-text-default block truncate" title={svc.businessUnit}>
                                  {svc.businessUnit}
                                </span>
                                <span className="text-[10px] text-text-muted block truncate" title={svc.businessCapability}>
                                  {svc.businessCapability}
                                </span>
                              </td>
                            )}

                            {visibleColumns.environment && (
                              <td className={cn("px-2.5 whitespace-nowrap", padY)}>
                                <span className="text-[11px] font-medium text-text-secondary bg-sunken px-2 py-0.5 rounded border border-border/60">
                                  {svc.environment}
                                </span>
                              </td>
                            )}

                            {visibleColumns.trustScore && (
                              <td className={cn("px-2 whitespace-nowrap", padY)}>
                                <div className="flex items-center gap-2">
                                  <TrustScoreRing
                                    score={svc.trustScore}
                                    size="sm"
                                    showLabel={false}
                                  />
                                  <div className="space-y-0.5">
                                    <div className="flex items-center gap-1">
                                      <span className="font-mono font-bold text-text-default tabular-nums">
                                        {svc.trustScore}%
                                      </span>
                                      <Lozenge
                                        appearance="bold"
                                        variant={svc.band.lozengeVariant}
                                        size="xs"
                                      >
                                        {svc.band.label}
                                      </Lozenge>
                                    </div>
                                    <div className="flex items-center gap-1.5 text-[10px] text-text-muted">
                                      <span className="font-mono">{formatDateTime(svc.scoreAsOf, { style: "date" })}</span>
                                      {!visibleColumns.targetStatus && (
                                        <span
                                          className={cn(
                                            "font-semibold",
                                            belowTarget ? "text-danger" : "text-success"
                                          )}
                                        >
                                          &bull; {belowTarget ? "Below" : "Target met"}
                                        </span>
                                      )}
                                      <svg width="28" height="10" className="overflow-visible shrink-0 hidden xl:block">
                                        <polyline
                                          fill="none"
                                          stroke={svc.band.color}
                                          strokeWidth="1.5"
                                          points={svc.liveContext.scoreTrend
                                            .map((val, i) => `${i * 4},${10 - ((val - 40) / 60) * 8}`)
                                            .join(" ")}
                                        />
                                      </svg>
                                    </div>
                                  </div>
                                </div>
                              </td>
                            )}

                            {visibleColumns.targetStatus && (
                              <td className={cn("px-2.5 whitespace-nowrap", padY)}>
                                <Lozenge
                                  appearance={belowTarget ? "bold" : "subtle"}
                                  variant={svc.targetStatus.variant}
                                  size="xs"
                                >
                                  {svc.targetStatus.label}
                                </Lozenge>
                              </td>
                            )}

                            {visibleColumns.dependentCIs && (
                              <td className={cn("px-2 whitespace-nowrap", padY)} onClick={(e) => e.stopPropagation()}>
                                <CICountHoverPreview service={svc} canViewRevenue={canViewRevenue}>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedServiceForModal(svc)}
                                    className="font-mono font-semibold text-primary hover:underline"
                                  >
                                    {svc.ciCount} CIs
                                  </button>
                                </CICountHoverPreview>
                              </td>
                            )}

                            {visibleColumns.revenueRisk && (
                              <td className={cn("px-2 max-w-[155px]", padY)} onClick={(e) => e.stopPropagation()}>
                                {!canViewRevenue ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-text-muted whitespace-nowrap">
                                    <Lock className="w-3 h-3" /> Restricted
                                  </span>
                                ) : revDisplay ? (
                                  <div>
                                    <div className="flex items-center gap-1">
                                      <span
                                        data-testid={`table-revenue-${svc.id}`}
                                        className="font-mono font-semibold text-warning tabular-nums whitespace-nowrap"
                                      >
                                        {revDisplay.formatted}
                                      </span>
                                      <RevenueFormulaPopover service={svc} />
                                    </div>
                                    {!revDisplay.rateAvailable && (
                                      <Lozenge
                                        appearance="subtle"
                                        variant="warning"
                                        size="xs"
                                        className="my-0.5"
                                      >
                                        Rate unavailable
                                      </Lozenge>
                                    )}
                                    <span className="text-[10px] text-text-muted block tabular-nums whitespace-nowrap truncate">
                                      {rtoDisplay
                                        ? `${rtoDisplay.formatted} over RTO`
                                        : svc.rtoMinutes === null
                                        ? "RTO not set"
                                        : "Exposure unavailable"}
                                    </span>
                                    {revDisplay.caption && (
                                      <span
                                        className="text-[10px] text-text-muted block truncate tabular-nums"
                                        title={revDisplay.caption}
                                      >
                                        {revDisplay.caption}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <div>
                                    <span className="font-semibold text-text-muted block whitespace-nowrap">
                                      Not declared
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleRequestRevenueFromOwner(svc)}
                                      className="text-[10px] font-semibold text-primary hover:underline whitespace-nowrap"
                                    >
                                      Request value
                                    </button>
                                  </div>
                                )}
                              </td>
                            )}

                            {visibleColumns.rtoRpo && (
                              <td className={cn("px-2 font-mono text-[11px] whitespace-nowrap", padY)}>
                                <div>
                                  <span className="text-text-muted font-sans">RTO: </span>
                                  {svc.rtoFormatted}
                                </div>
                                <div>
                                  <span className="text-text-muted font-sans">RPO: </span>
                                  {svc.rpoFormatted}
                                </div>
                              </td>
                            )}

                            {visibleColumns.owners && (
                              <td className={cn("px-2 max-w-[125px]", padY)}>
                                <div className="space-y-0.5 text-[11px]">
                                  <div className="truncate" title={svc.businessOwner.name}>
                                    <span className="text-text-muted">Biz: </span>
                                    <span className="font-medium text-text-default">
                                      {svc.businessOwner.name}
                                    </span>
                                    {bizCount > 3 && (
                                      <span className="text-[10px] text-warning font-bold ml-1">
                                        ({bizCount}!)
                                      </span>
                                    )}
                                  </div>
                                  <div className="truncate" title={svc.technicalOwner.name}>
                                    <span className="text-text-muted">Svc: </span>
                                    <span className="font-medium text-text-default">
                                      {svc.technicalOwner.name}
                                    </span>
                                    {techCount > 3 && (
                                      <span className="text-[10px] text-warning font-bold ml-1">
                                        ({techCount}!)
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>
                            )}

                            {visibleColumns.lifecycle && (
                              <td className={cn("px-2.5 text-[11px] whitespace-nowrap", padY)}>
                                <span className="font-medium text-text-default block">
                                  {svc.lifecycleStage}
                                </span>
                                <span className="text-[10px] text-text-muted block truncate max-w-[130px]">
                                  {svc.supportGroup}
                                </span>
                              </td>
                            )}

                            {/* Actions */}
                            <td className={cn("px-2 text-right whitespace-nowrap", padY)} onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center justify-end gap-1">
                                <Button
                                  size="xs"
                                  variant="outline"
                                  onClick={() => handleAskCopilot(svc)}
                                  title={`Ask Copilot about ${svc.canonicalName}`}
                                >
                                  <Sparkles className="w-3 h-3 text-primary" />
                                </Button>
                                <Link href={`/relationships?ci=${svc.id}`} title="Open impact map">
                                  <Button
                                    size="xs"
                                    variant="secondary"
                                    className="border border-border"
                                  >
                                    Map
                                  </Button>
                                </Link>
                                {belowTarget && (
                                  <Link
                                    href={`/data-quality?ci=${encodeURIComponent(svc.id)}&cis=${encodeURIComponent([svc.id, ...svc.dependentCiIds].join(","))}&service=${encodeURIComponent(svc.canonicalName)}`}
                                    title="Review data quality tasks"
                                  >
                                    <Button size="xs" variant="primary">
                                      Fix
                                    </Button>
                                  </Link>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            {groupBy === "none" && filteredServices.length > 0 && (
              <div className="px-4 py-2.5 border-t border-border bg-sunken/40 flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
                <div className="flex items-center gap-2">
                  <span>Rows per page:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="bg-surface border border-border rounded px-2 py-0.5 text-xs text-text-default"
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                  </select>
                </div>
                <div className="flex items-center gap-2 font-mono">
                  <span>
                    Page {safePage} of {totalPages} ({filteredServices.length} services)
                  </span>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Next page"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* DEPENDENT CIS BREAKDOWN MODAL (Priority 4, Item 18) */}
      {/* ------------------------------------------------------------------- */}
      {selectedServiceForModal && (
        <Modal
          isOpen={Boolean(selectedServiceForModal)}
          onClose={() => setSelectedServiceForModal(null)}
          size="2xl"
          header={
            <ModalHeader
              title={`Mapped Infrastructure: ${selectedServiceForModal.canonicalName}`}
              description={`${selectedServiceForModal.ciCount} configuration items connected through the CMDB dependency graph.`}
              onClose={() => setSelectedServiceForModal(null)}
            />
          }
          footer={
            <ModalFooter
              link={
                <Link
                  href={`/relationships?ci=${selectedServiceForModal.id}`}
                  className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                >
                  View Full Topology Graph <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              }
            >
              <Button size="sm" variant="secondary" onClick={() => setSelectedServiceForModal(null)}>
                Close
              </Button>
            </ModalFooter>
          }
        >
          {/* Revenue Exposure Breakdown & Provenance */}
          <div className="p-3.5 rounded-lg bg-sunken border border-border space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-warning" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  Revenue Exposure Breakdown
                </span>
                {canViewRevenue && <RevenueFormulaPopover service={selectedServiceForModal} />}
              </div>
              {canViewRevenue && canEdit && !editingValuation && (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => setEditingValuation(true)}
                >
                  Edit Valuation &amp; SLA
                </Button>
              )}
            </div>

            {!canViewRevenue ? (
              <div className="flex items-center gap-2 text-text-muted py-1">
                <Lock className="w-3.5 h-3.5" />
                <span>Restricted (requires permission: service.revenue.view)</span>
              </div>
            ) : editingValuation ? (
              <div className="p-3 rounded bg-surface border border-border space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <Input
                    label="Revenue per hour"
                    type="number"
                    min={1}
                    value={valAmount}
                    onChange={(e) => setValAmount(e.target.value)}
                  />
                  <div>
                    <label className="block text-[11px] font-semibold text-text-default mb-1">
                      Currency *
                    </label>
                    <select
                      value={valCurrency}
                      onChange={(e) => setValCurrency(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-sunken border border-border text-xs text-text-default"
                    >
                      {SUPPORTED_CURRENCIES.map((code) => (
                        <option key={code} value={code}>
                          {code} ({CURRENCY_METADATA[code].symbol})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-text-default mb-1">
                      Source of figure
                    </label>
                    <select
                      value={valSource}
                      onChange={(e) => setValSource(e.target.value as RevenueFigureSource)}
                      className="w-full px-2.5 py-1.5 rounded bg-sunken border border-border text-xs text-text-default"
                    >
                      <option value="Declared by owner">Declared by owner</option>
                      <option value="Finance validated">Finance validated</option>
                      <option value="Estimated">Estimated</option>
                    </select>
                  </div>
                  <Input
                    label="Valid from"
                    type="date"
                    value={valValidFrom}
                    onChange={(e) => setValValidFrom(e.target.value)}
                  />
                  <Input
                    label="RTO (minutes)"
                    type="number"
                    min={0}
                    value={valRto}
                    onChange={(e) => setValRto(e.target.value)}
                  />
                  <Input
                    label="RPO (minutes)"
                    type="number"
                    min={0}
                    value={valRpo}
                    onChange={(e) => setValRpo(e.target.value)}
                  />
                </div>
                {valError && <p className="text-[11px] text-danger font-medium">{valError}</p>}
                <div className="flex items-center justify-end gap-2">
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => {
                      setEditingValuation(false);
                      setValError(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="xs"
                    variant="primary"
                    onClick={() => handleSaveValuation(selectedServiceForModal)}
                  >
                    Save &amp; Log Audit
                  </Button>
                </div>
              </div>
            ) : (
              (() => {
                const modalRev = selectedServiceForModal.revenueRisk.isKnown
                  ? formatDisplayMoney(
                      selectedServiceForModal.revenueRisk.sourceAmount,
                      selectedServiceForModal.revenueRisk.sourceCurrency,
                      { unit: "hr" }
                    )
                  : null;
                const modalRto =
                  selectedServiceForModal.revenueRisk.isKnown &&
                  selectedServiceForModal.rtoExposure !== null
                    ? formatDisplayMoney(
                        selectedServiceForModal.rtoExposure,
                        selectedServiceForModal.revenueRisk.sourceCurrency
                      )
                    : null;
                const conf = getRevenueConfidenceMeta(selectedServiceForModal.revenueRisk.source);
                return (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="p-2.5 rounded bg-surface border border-border">
                        <span className="text-[11px] text-text-muted block">Per hour</span>
                        <span
                          data-testid="modal-revenue-per-hour"
                          className="font-mono font-bold text-warning text-sm tabular-nums"
                        >
                          {modalRev ? modalRev.formatted : "Not declared"}
                        </span>
                      </div>
                      <div className="p-2.5 rounded bg-surface border border-border">
                        <span className="text-[11px] text-text-muted block">RTO window</span>
                        <span className="font-mono font-bold text-text-default text-sm tabular-nums">
                          {selectedServiceForModal.rtoFormatted}
                        </span>
                      </div>
                      <div className="p-2.5 rounded bg-surface border border-border">
                        <span className="text-[11px] text-text-muted block">Exposure over RTO</span>
                        <span className="font-mono font-bold text-danger text-sm tabular-nums">
                          {modalRto
                            ? modalRto.formatted
                            : selectedServiceForModal.rtoMinutes === null
                            ? "Not set"
                            : "Not declared"}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted">
                      <span>
                        Declared by{" "}
                        <strong className="text-text-default">
                          {selectedServiceForModal.revenueRisk.declaredBy}
                        </strong>{" "}
                        on <span className="font-mono">{formatDateTime(selectedServiceForModal.revenueRisk.declaredAt, { style: "date" })}</span>
                      </span>
                      <Lozenge appearance="subtle" variant={conf.variant} size="xs">
                        {conf.label}
                      </Lozenge>
                    </div>
                    {modalRev?.caption && (
                      <p className="text-[10px] font-mono text-text-muted">{modalRev.caption}</p>
                    )}
                    {!modalRev && (
                      <button
                        type="button"
                        onClick={() => handleRequestRevenueFromOwner(selectedServiceForModal)}
                        className="text-[11px] font-semibold text-primary hover:underline"
                      >
                        Request value from owner
                      </button>
                    )}
                  </div>
                );
              })()
            )}
          </div>

          {/* Breakdown summary by class (hidden when empty) */}
          {Object.keys(selectedServiceForModal.ciCountByClass).length > 0 && (
            <div className="p-3.5 rounded-lg bg-sunken border border-border">
              <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted block mb-2">
                Class Distribution Summary
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {Object.entries(selectedServiceForModal.ciCountByClass).map(([cls, count]) => (
                  <div key={cls} className="p-2.5 rounded bg-surface border border-border">
                    <span className="text-text-muted text-[11px] block truncate">{cls}</span>
                    <span className="font-mono font-bold text-text-default text-sm">
                      {count} node{count > 1 ? "s" : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* List of Connected CIs (hidden when empty) */}
          {selectedServiceForModal.dependentCIs.length === 0 ? (
            <div className="p-4 rounded-md bg-sunken border border-border text-xs text-text-muted text-center">
              No dependent CIs are currently linked to this business service.
            </div>
          ) : (
            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted block">
                Connected CI Nodes
              </span>
              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {selectedServiceForModal.dependentCIs.map((ci) => (
                  <div
                    key={ci.id}
                    className="p-2.5 rounded-md border border-border bg-surface hover:bg-sunken flex items-center justify-between gap-3 text-xs transition-colors"
                  >
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-text-default shrink-0">
                          {ci.id}
                        </span>
                        <span className="text-text-secondary truncate">{ci.name}</span>
                        <Lozenge appearance="subtle" variant="neutral" size="xs">
                          {ci.ciClass}
                        </Lozenge>
                      </div>
                      <p className="text-[11px] text-text-muted truncate">
                        Owner: {ci.owner || "Unassigned"} &bull; {ci.supportGroup || "No group"}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="font-mono font-bold text-text-default">
                        {ci.trustScore || 80}%
                      </span>
                      <Link href={`/cis/${ci.id}`}>
                        <Button size="xs" variant="secondary" className="h-6 text-[10px] px-2">
                          Inspect
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Modal>
      )}

      <ServiceDetailDrawer
        service={drawerService}
        onClose={() => setDrawerServiceId(null)}
        canViewRevenue={canViewRevenue}
        ownerCounts={ownerCounts}
        onRequestRevenue={handleRequestRevenueFromOwner}
        onOpenBreakdownModal={(svc) => setSelectedServiceForModal(svc)}
        onAskCopilot={handleAskCopilot}
      />
    </div>
  );
}
