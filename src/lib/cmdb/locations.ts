/**
 * Tenant-Scoped Hierarchical CI Location Model & Selectors
 *
 * Strictly derives location trees and counts from the active tenant's CIs
 * so one tenant never sees another tenant's sites, regions, counts, or URL IDs.
 */

import { CIItem, CILocation, CILocationType } from "../../types/cmdb";

export interface LocationLeafOption {
  id: string;
  name: string;
  type: CILocationType;
  country: string;
  cityOrRegion: string;
  fullPath: string;
  count: number;
}

export interface LocationCityGroup {
  id: string;
  name: string;
  country: string;
  count: number;
  leafIds: string[];
  sites: LocationLeafOption[];
}

export interface LocationCountryGroup {
  id: string;
  name: string;
  count: number;
  leafIds: string[];
  cities: LocationCityGroup[];
}

export interface TenantLocationTree {
  countries: LocationCountryGroup[];
  leavesById: Map<string, LocationLeafOption>;
  validLeafIds: Set<string>;
  unassignedCount: number;
}

export const ZENDEV_LOCATIONS: Record<string, CILocation> = {
  MUMBAI_DC1: {
    id: "loc-in-bom-dc1",
    name: "Mumbai DC1",
    type: "Data Center",
    parentId: "loc-in-bom",
    city: "Mumbai",
    country: "India",
    region: "APAC West",
  },
  CHENNAI_OFFICE: {
    id: "loc-in-maa-office",
    name: "Chennai Office",
    type: "Office",
    parentId: "loc-in-maa",
    city: "Chennai",
    country: "India",
    region: "APAC South",
  },
  AWS_AP_SOUTH_1: {
    id: "loc-aws-ap-south-1",
    name: "AWS ap-south-1",
    type: "Cloud Region",
    parentId: "loc-in-bom",
    city: "Mumbai",
    country: "India",
    region: "ap-south-1",
  },
  AZURE_CENTRAL_INDIA: {
    id: "loc-azure-central-india",
    name: "Azure Central India",
    type: "Cloud Region",
    parentId: "loc-in-pnq",
    city: "Pune",
    country: "India",
    region: "centralindia",
  },
  AWS_US_EAST_1: {
    id: "loc-aws-us-east-1",
    name: "AWS us-east-1",
    type: "Cloud Region",
    parentId: "loc-us-iad",
    city: "Ashburn",
    country: "United States",
    region: "us-east-1",
  },
  EQUINIX_DC1: {
    id: "loc-us-iad-dc1",
    name: "Equinix DC1 (Ashburn)",
    type: "Data Center",
    parentId: "loc-us-iad",
    city: "Ashburn",
    country: "United States",
    region: "US East",
  },
  EQUINIX_DC2: {
    id: "loc-us-dfw-dc2",
    name: "Equinix DC2 (Dallas)",
    type: "Data Center",
    parentId: "loc-us-dfw",
    city: "Dallas",
    country: "United States",
    region: "US Central",
  },
  AUSTIN_DC: {
    id: "loc-us-aus-dc1",
    name: "Austin Datacenter",
    type: "Data Center",
    parentId: "loc-us-aus",
    city: "Austin",
    country: "United States",
    region: "US South",
  },
  GCP_US_CENTRAL1: {
    id: "loc-gcp-us-central1",
    name: "GCP us-central1",
    type: "Cloud Region",
    parentId: "loc-us-c1",
    city: "Council Bluffs",
    country: "United States",
    region: "us-central1",
  },
  REMOTE_CLOUD: {
    id: "loc-remote-cloud",
    name: "Remote/Cloud",
    type: "Cloud Region",
    parentId: "loc-cloud-global",
    city: "Multi-Region",
    country: "Remote & Global Cloud",
    region: "Global",
  },
};

function slugifyLocation(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Resolve any `CIItem.location` (`CILocation` or legacy string) into a structured
 * `CILocation`, or `null` if missing / `"Unassigned"`.
 */
export function normalizeCILocation(
  location?: CILocation | string | null
): CILocation | null {
  if (!location) return null;

  if (typeof location !== "string") {
    const name = location.name?.trim();
    if (!name || name.toLowerCase() === "unassigned") return null;
    return {
      ...location,
      id: location.id || `loc-${slugifyLocation(name)}`,
      name,
    };
  }

  const trimmed = location.trim();
  if (!trimmed || trimmed.toLowerCase() === "unassigned") return null;

  const lower = trimmed.toLowerCase();
  if (lower.includes("mumbai")) return ZENDEV_LOCATIONS.MUMBAI_DC1;
  if (lower.includes("chennai")) return ZENDEV_LOCATIONS.CHENNAI_OFFICE;
  if (lower.includes("ap-south-1")) return ZENDEV_LOCATIONS.AWS_AP_SOUTH_1;
  if (lower.includes("central india") || lower.includes("centralindia")) {
    return ZENDEV_LOCATIONS.AZURE_CENTRAL_INDIA;
  }
  if (lower.includes("us-east-1")) return ZENDEV_LOCATIONS.AWS_US_EAST_1;
  if (lower.includes("equinix dc-1") || lower.includes("equinix dc1") || lower.includes("ashburn")) {
    return ZENDEV_LOCATIONS.EQUINIX_DC1;
  }
  if (lower.includes("equinix dc2") || lower.includes("dallas")) {
    return ZENDEV_LOCATIONS.EQUINIX_DC2;
  }
  if (lower.includes("austin")) return ZENDEV_LOCATIONS.AUSTIN_DC;
  if (lower.includes("us-central1") || lower.includes("gcp")) {
    return ZENDEV_LOCATIONS.GCP_US_CENTRAL1;
  }
  if (lower.includes("global") || lower.includes("remote")) {
    return ZENDEV_LOCATIONS.REMOTE_CLOUD;
  }

  return {
    id: `loc-${slugifyLocation(trimmed)}`,
    name: trimmed,
    type: lower.includes("aws") || lower.includes("azure") || lower.includes("cloud")
      ? "Cloud Region"
      : lower.includes("office")
      ? "Office"
      : lower.includes("dc") || lower.includes("datacenter")
      ? "Data Center"
      : "Site",
    country: lower.includes("london") || lower.includes("uk")
      ? "United Kingdom"
      : lower.includes("frankfurt") || lower.includes("eu-")
      ? "Germany"
      : lower.includes("india")
      ? "India"
      : "Other",
    city: lower.includes("london")
      ? "London"
      : lower.includes("frankfurt")
      ? "Frankfurt"
      : lower.includes("colorado")
      ? "Colorado Springs"
      : "General",
  };
}

const ZENDEV_DISTRIBUTION_POOL: CILocation[] = [
  ZENDEV_LOCATIONS.MUMBAI_DC1,
  ZENDEV_LOCATIONS.AWS_AP_SOUTH_1,
  ZENDEV_LOCATIONS.CHENNAI_OFFICE,
  ZENDEV_LOCATIONS.AZURE_CENTRAL_INDIA,
  ZENDEV_LOCATIONS.AWS_US_EAST_1,
  ZENDEV_LOCATIONS.MUMBAI_DC1,
  ZENDEV_LOCATIONS.REMOTE_CLOUD,
  ZENDEV_LOCATIONS.EQUINIX_DC1,
];

/**
 * Deterministically assigns structured `CILocation` objects across ZenDev's 52 seeded CIs
 * so all Indian DCs/offices, cloud regions, and global sites are represented consistently.
 */
export function backfillZenDevLocations(cis: CIItem[]): CIItem[] {
  return cis.map((ci, idx) => {
    if (ci.location && typeof ci.location !== "string") {
      return ci;
    }
    const idNumMatch = ci.id.match(/(\d+)/);
    const seedNum = idNumMatch ? parseInt(idNumMatch[1], 10) : idx;
    // Distribute bulk seeded catalog CIs (CI-1013..CI-1039) across Indian DCs, offices & cloud regions
    if (!ci.location || (seedNum >= 1013 && seedNum <= 1039)) {
      const assigned = ZENDEV_DISTRIBUTION_POOL[seedNum % ZENDEV_DISTRIBUTION_POOL.length];
      return { ...ci, location: assigned };
    }
    const normalized = normalizeCILocation(ci.location);
    if (normalized) {
      return { ...ci, location: normalized };
    }
    const assigned = ZENDEV_DISTRIBUTION_POOL[seedNum % ZENDEV_DISTRIBUTION_POOL.length];
    return { ...ci, location: assigned };
  });
}

export function getLocationDisplayName(
  location?: CILocation | string | null,
  fallback = "Unassigned"
): string {
  const norm = normalizeCILocation(location);
  return norm ? norm.name : fallback;
}

export function getLocationFullPath(
  location?: CILocation | string | null,
  fallback = "Unassigned"
): string {
  const norm = normalizeCILocation(location);
  if (!norm) return fallback;
  const parts: string[] = [];
  if (norm.country) parts.push(norm.country);
  const mid = norm.city || norm.region;
  if (mid && mid !== norm.country && mid !== norm.name) parts.push(mid);
  parts.push(norm.name);
  return parts.join(" > ");
}

export function getLocationSearchText(location?: CILocation | string | null): string {
  const norm = normalizeCILocation(location);
  if (!norm) return "unassigned";
  return [norm.name, norm.type, norm.city, norm.country, norm.region]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export function matchesLocationFilter(
  ci: Pick<CIItem, "location">,
  selectedLocationIds: string[]
): boolean {
  if (!selectedLocationIds || selectedLocationIds.length === 0) return true;
  const norm = normalizeCILocation(ci.location);
  if (!norm) {
    return selectedLocationIds.includes("unassigned");
  }
  return selectedLocationIds.includes(norm.id);
}

/**
 * Validate incoming location filter IDs (e.g., from URL query params or stored prefs)
 * strictly against the active tenant's own CI locations.
 */
export function validateLocationIdsForTenant(
  ids: string[],
  tenantCIs: CIItem[]
): string[] {
  if (!ids || ids.length === 0) return [];
  const validSet = new Set<string>();
  let hasUnassigned = false;
  tenantCIs.forEach((ci) => {
    const norm = normalizeCILocation(ci.location);
    if (norm) validSet.add(norm.id);
    else hasUnassigned = true;
  });

  return Array.from(
    new Set(
      ids.filter(
        (id) =>
          (id === "unassigned" && hasUnassigned) || validSet.has(id)
      )
    )
  );
}

/**
 * Build Country > City/Region > Site hierarchy from ONLY the current tenant's CIs.
 * Counts optionally reflect `countedCIs` (CIs matching all OTHER active filters).
 */
export function buildLocationHierarchyForCIs(
  tenantCIs: CIItem[],
  countedCIs: CIItem[] = tenantCIs
): TenantLocationTree {
  const leavesById = new Map<string, LocationLeafOption>();
  const countMap = new Map<string, number>();
  let unassignedCount = 0;

  // Register every valid location that exists anywhere in this tenant's estate
  tenantCIs.forEach((ci) => {
    const norm = normalizeCILocation(ci.location);
    if (!norm) return;
    if (!leavesById.has(norm.id)) {
      leavesById.set(norm.id, {
        id: norm.id,
        name: norm.name,
        type: norm.type,
        country: norm.country || "Other",
        cityOrRegion: norm.city || norm.region || "General",
        fullPath: getLocationFullPath(norm),
        count: 0,
      });
    }
  });

  // Tally counts from `countedCIs` (tenant CIs passing all non-location filters)
  countedCIs.forEach((ci) => {
    const norm = normalizeCILocation(ci.location);
    if (!norm) {
      unassignedCount += 1;
      return;
    }
    countMap.set(norm.id, (countMap.get(norm.id) || 0) + 1);
  });

  const countryMap = new Map<string, Map<string, LocationLeafOption[]>>();

  leavesById.forEach((leaf) => {
    const updatedLeaf: LocationLeafOption = {
      ...leaf,
      count: countMap.get(leaf.id) || 0,
    };
    leavesById.set(leaf.id, updatedLeaf);

    if (!countryMap.has(updatedLeaf.country)) {
      countryMap.set(updatedLeaf.country, new Map());
    }
    const cityMap = countryMap.get(updatedLeaf.country)!;
    if (!cityMap.has(updatedLeaf.cityOrRegion)) {
      cityMap.set(updatedLeaf.cityOrRegion, []);
    }
    cityMap.get(updatedLeaf.cityOrRegion)!.push(updatedLeaf);
  });

  const countries: LocationCountryGroup[] = Array.from(countryMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([countryName, cityMap]) => {
      const cities: LocationCityGroup[] = Array.from(cityMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([cityName, sites]) => {
          const sortedSites = [...sites].sort((a, b) => a.name.localeCompare(b.name));
          return {
            id: `group-city-${slugifyLocation(`${countryName}-${cityName}`)}`,
            name: cityName,
            country: countryName,
            count: sortedSites.reduce((sum, s) => sum + s.count, 0),
            leafIds: sortedSites.map((s) => s.id),
            sites: sortedSites,
          };
        });

      const countryLeafIds = cities.flatMap((c) => c.leafIds);
      return {
        id: `group-country-${slugifyLocation(countryName)}`,
        name: countryName,
        count: cities.reduce((sum, c) => sum + c.count, 0),
        leafIds: countryLeafIds,
        cities,
      };
    });

  return {
    countries,
    leavesById,
    validLeafIds: new Set(leavesById.keys()),
    unassignedCount,
  };
}
