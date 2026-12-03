import { getBand, isBelowTarget, getRevenueExposureBand } from "./bands";
import { getServiceDisplayRevenue, type ServiceRecord } from "./serviceRecord";
import { TRUST_TARGET } from "./bands";

export type ServicesSavedView = "all" | "my-tier0" | "below-target";
export type ServicesSortKey = "risk" | "score" | "revenue" | "tier" | "name";

export interface ServicesFilterState {
  searchQuery: string;
  tierFilter: string;
  bandFilter: string;
  statusFilter: string;
  ownerFilter: string;
  businessUnitFilter: string;
  envFilter: string;
  sourceCurrencies: string[];
  minRevenue: string;
  maxRevenue: string;
  revenueSourceFilter: string;
  exposureBandFilter: string;
  savedView: ServicesSavedView;
  sortBy: ServicesSortKey;
}

export const DEFAULT_SERVICES_FILTERS: ServicesFilterState = {
  searchQuery: "",
  tierFilter: "All",
  bandFilter: "All",
  statusFilter: "All",
  ownerFilter: "All",
  businessUnitFilter: "All",
  envFilter: "All",
  sourceCurrencies: [],
  minRevenue: "",
  maxRevenue: "",
  revenueSourceFilter: "All",
  exposureBandFilter: "All",
  savedView: "all",
  sortBy: "risk",
};

/**
 * Parse /services query string into normalized filter state.
 */
export function parseServicesQueryParams(search: string): Partial<ServicesFilterState> {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const out: Partial<ServicesFilterState> = {};

  const q = params.get("q");
  if (q !== null) out.searchQuery = q;

  const tier = params.get("tier");
  if (tier !== null) out.tierFilter = tier;

  const band = params.get("band");
  if (band !== null) out.bandFilter = band;

  const status = params.get("status");
  if (status !== null) out.statusFilter = status;

  const owner = params.get("owner");
  if (owner !== null) out.ownerFilter = owner;

  const bu = params.get("bu");
  if (bu !== null) out.businessUnitFilter = bu;

  const env = params.get("env");
  if (env !== null) out.envFilter = env;

  const srcCur = params.get("srcCurrency");
  if (srcCur !== null && srcCur.trim() !== "") {
    out.sourceCurrencies = srcCur
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
  }

  const minRev = params.get("minRev");
  if (minRev !== null) out.minRevenue = minRev;

  const maxRev = params.get("maxRev");
  if (maxRev !== null) out.maxRevenue = maxRev;

  const revSource = params.get("revSource");
  if (revSource !== null) out.revenueSourceFilter = revSource;

  const expBand = params.get("expBand");
  if (expBand !== null) out.exposureBandFilter = expBand;

  const view = params.get("view");
  if (view === "all" || view === "my-tier0" || view === "below-target") {
    out.savedView = view;
  }

  const sort = params.get("sort");
  if (sort === "risk" || sort === "score" || sort === "revenue" || sort === "tier" || sort === "name") {
    out.sortBy = sort;
  }

  return out;
}

/**
 * Serialize active filters into URLSearchParams (preserving unrelated params like `location`).
 */
export function serializeServicesQueryParams(
  filters: ServicesFilterState,
  existingSearch: string = ""
): URLSearchParams {
  const params = new URLSearchParams(
    existingSearch.startsWith("?") ? existingSearch.slice(1) : existingSearch
  );

  const setOrDelete = (key: string, val: string, defaultVal: string) => {
    if (val && val !== defaultVal) params.set(key, val);
    else params.delete(key);
  };

  setOrDelete("q", filters.searchQuery.trim(), "");
  setOrDelete("tier", filters.tierFilter, "All");
  setOrDelete("band", filters.bandFilter, "All");
  setOrDelete("status", filters.statusFilter, "All");
  setOrDelete("owner", filters.ownerFilter, "All");
  setOrDelete("bu", filters.businessUnitFilter, "All");
  setOrDelete("env", filters.envFilter, "All");
  if (filters.sourceCurrencies.length > 0) {
    params.set("srcCurrency", filters.sourceCurrencies.join(","));
  } else {
    params.delete("srcCurrency");
  }
  setOrDelete("minRev", filters.minRevenue.trim(), "");
  setOrDelete("maxRev", filters.maxRevenue.trim(), "");
  setOrDelete("revSource", filters.revenueSourceFilter, "All");
  setOrDelete("expBand", filters.exposureBandFilter, "All");
  setOrDelete("view", filters.savedView, "all");
  setOrDelete("sort", filters.sortBy, "risk");

  return params;
}

/**
 * Canonical filter + sort pipeline for Business Services.
 * Revenue min/max range is interpreted in `displayCurrency`.
 */
export function filterAndSortServices(
  services: ServiceRecord[],
  filters: ServicesFilterState,
  displayCurrency: string
): ServiceRecord[] {
  const minVal = filters.minRevenue.trim() !== "" ? Number(filters.minRevenue) : null;
  const maxVal = filters.maxRevenue.trim() !== "" ? Number(filters.maxRevenue) : null;
  const hasMin = minVal !== null && Number.isFinite(minVal);
  const hasMax = maxVal !== null && Number.isFinite(maxVal);

  return services
    .filter((s) => {
      if (filters.searchQuery.trim()) {
        const q = filters.searchQuery.toLowerCase();
        const matchName = s.canonicalName.toLowerCase().includes(q);
        const matchId = s.id.toLowerCase().includes(q);
        const matchDesc = s.description.toLowerCase().includes(q);
        const matchBizOwner = s.businessOwner?.name.toLowerCase().includes(q);
        const matchTechOwner = s.technicalOwner?.name.toLowerCase().includes(q);
        const matchBu = s.businessUnit.toLowerCase().includes(q);
        const matchCap = s.businessCapability.toLowerCase().includes(q);
        if (
          !matchName &&
          !matchId &&
          !matchDesc &&
          !matchBizOwner &&
          !matchTechOwner &&
          !matchBu &&
          !matchCap
        ) {
          return false;
        }
      }

      if (filters.tierFilter !== "All" && String(s.tier) !== filters.tierFilter) {
        return false;
      }

      if (filters.bandFilter === "__BELOW_TARGET__") {
        if (!isBelowTarget(s.trustScore)) return false;
      } else if (filters.bandFilter !== "All" && getBand(s.trustScore).label !== filters.bandFilter) {
        return false;
      }

      if (filters.statusFilter !== "All" && s.operationalStatus !== filters.statusFilter) {
        return false;
      }

      if (filters.businessUnitFilter !== "All" && s.businessUnit !== filters.businessUnitFilter) {
        return false;
      }

      if (filters.envFilter !== "All" && s.environment !== filters.envFilter) {
        return false;
      }

      if (filters.ownerFilter !== "All") {
        const isBiz = s.businessOwner?.name === filters.ownerFilter;
        const isTech = s.technicalOwner?.name === filters.ownerFilter;
        if (!isBiz && !isTech) return false;
      }

      // Source currency multi-select filter
      if (filters.sourceCurrencies.length > 0) {
        if (!s.revenueRisk.isKnown) return false;
        if (!filters.sourceCurrencies.includes(s.revenueRisk.sourceCurrency.toUpperCase())) {
          return false;
        }
      }

      // Revenue source provenance filter
      if (filters.revenueSourceFilter !== "All") {
        if (filters.revenueSourceFilter === "Not declared") {
          if (s.revenueRisk.isKnown) return false;
        } else {
          if (!s.revenueRisk.isKnown || s.revenueRisk.source !== filters.revenueSourceFilter) {
            return false;
          }
        }
      }

      // Revenue exposure band filter (High / Medium / Low)
      if (filters.exposureBandFilter !== "All") {
        const expBand = getRevenueExposureBand(
          s.revenueRisk.sourceAmount,
          s.revenueRisk.sourceCurrency,
          s.revenueRisk.isKnown
        );
        if (!expBand || expBand.label !== filters.exposureBandFilter) {
          return false;
        }
      }

      // Revenue per hour range in displayCurrency
      if (hasMin || hasMax) {
        const dispRev = getServiceDisplayRevenue(s, displayCurrency);
        if (dispRev === null) return false;
        if (hasMin && dispRev < minVal!) return false;
        if (hasMax && dispRev > maxVal!) return false;
      }

      return true;
    })
    .sort((a, b) => {
      if (filters.sortBy === "risk") {
        if (a.trustScore !== b.trustScore) {
          return a.trustScore - b.trustScore;
        }
        const revA = getServiceDisplayRevenue(a, displayCurrency) ?? 0;
        const revB = getServiceDisplayRevenue(b, displayCurrency) ?? 0;
        const riskImpactA = revA * (TRUST_TARGET - a.trustScore);
        const riskImpactB = revB * (TRUST_TARGET - b.trustScore);
        return riskImpactB - riskImpactA;
      }
      if (filters.sortBy === "score") {
        return a.trustScore - b.trustScore;
      }
      if (filters.sortBy === "revenue") {
        const revA = getServiceDisplayRevenue(a, displayCurrency) ?? -1;
        const revB = getServiceDisplayRevenue(b, displayCurrency) ?? -1;
        return revB - revA;
      }
      if (filters.sortBy === "tier") {
        return a.tier - b.tier;
      }
      if (filters.sortBy === "name") {
        return a.canonicalName.localeCompare(b.canonicalName);
      }
      return 0;
    });
}
