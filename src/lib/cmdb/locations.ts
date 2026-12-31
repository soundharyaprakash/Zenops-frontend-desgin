/**
 * Tenant-Scoped Master Location Model, Hierarchy Rules, Migration & Selectors
 *
 * Single source of truth for master location records (`CILocation`) per tenant.
 * Strictly tenant-scoped: Tenant A can never read, edit, or reference Tenant B's locations.
 */

import {
  CIItem,
  CILocation,
  CILocationType,
  CloudProviderType,
  LocationStatus,
} from "../../types/cmdb";

export const MAX_LOCATION_DEPTH = 9;

export const SITE_LEVEL_TYPES: CILocationType[] = [
  "Site",
  "Office",
  "Data Center",
  "Colo",
  "Cloud Region",
  "Remote",
];

export const ALL_LOCATION_TYPES: CILocationType[] = [
  "Region",
  "Country",
  "Zone",
  "City",
  "Site",
  "Office",
  "Data Center",
  "Colo",
  "Cloud Region",
  "Remote",
  "Building",
  "Floor",
  "Room",
  "Rack",
];

export const EXACT_DETAIL_LOCATION_TYPES: CILocationType[] = [
  "Site",
  "Office",
  "Data Center",
  "Colo",
  "Cloud Region",
  "Remote",
  "Building",
  "Floor",
  "Room",
  "Rack",
];

/**
 * Valid parent types for each child location type ("ROOT" means top-level with no parentId).
 */
export const ALLOWED_PARENTS_BY_TYPE: Record<
  CILocationType,
  Array<CILocationType | "ROOT">
> = {
  Region: ["ROOT"],
  Country: ["ROOT", "Region"],
  Zone: ["ROOT", "Region", "Country"],
  City: ["ROOT", "Region", "Country", "Zone"],
  Site: ["ROOT", "Region", "Country", "Zone", "City"],
  Office: ["ROOT", "Region", "Country", "Zone", "City"],
  "Data Center": ["ROOT", "Region", "Country", "Zone", "City"],
  Colo: ["ROOT", "Region", "Country", "Zone", "City"],
  "Cloud Region": ["ROOT", "Region", "Country", "Zone", "City"],
  Remote: ["ROOT", "Region", "Country", "Zone", "City"],
  Building: ["Site", "Office", "Data Center", "Colo"],
  Floor: ["Building", "Site", "Office", "Data Center", "Colo"],
  Room: ["Floor", "Building", "Site", "Office", "Data Center", "Colo"],
  Rack: ["Room", "Floor", "Building", "Data Center", "Colo", "Site"],
};

export interface MasterLocationNode {
  location: CILocation;
  depth: number;
  directCount: number;
  totalCount: number;
  descendantIds: string[];
  children: MasterLocationNode[];
}

export interface MasterLocationTree {
  roots: MasterLocationNode[];
  byId: Map<string, CILocation>;
  nodesById: Map<string, MasterLocationNode>;
  descendantsById: Map<string, Set<string>>;
  validLocationIds: Set<string>;
  unassignedCount: number;
}

// Legacy 3-tier tree types retained for backward-compatible callers/tests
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

export interface LocationMigrationUnmatchedItem {
  ciId: string;
  ciName: string;
  rawLocation: string;
}

export interface LocationMigrationSummary {
  tenantId: string;
  totalCIs: number;
  mappedCount: number;
  createdMasterCount: number;
  unassignedCount: number;
  unmatched: LocationMigrationUnmatchedItem[];
  migratedAt: string;
}

export interface LocationValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

function slugifyLocation(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function normalizeTenantIdForLocations(tenantNameOrId = ""): string {
  const lower = tenantNameOrId.toLowerCase();
  if (lower.includes("choose") || lower.includes("career") || lower.includes("cmp_1009")) {
    return "CMP_1009_CHOOSECY";
  }
  if (lower.includes("space") || lower.includes("cmp_1015")) {
    return "CMP_1015_SPACEZEN";
  }
  return "CMP_1001_ZENDEV";
}

export function isSiteOrLowerLocationType(type: CILocationType): boolean {
  return EXACT_DETAIL_LOCATION_TYPES.includes(type);
}

// ---------------------------------------------------------------------------
// PRESERVED ZENDEV LEAF REFERENCES (Used by legacy tests & alias resolution)
// ---------------------------------------------------------------------------
export const ZENDEV_LOCATIONS: Record<string, CILocation> = {
  MUMBAI_DC1: {
    id: "loc-in-bom-dc1",
    tenantId: "CMP_1001_ZENDEV",
    name: "Mumbai DC1",
    code: "IN-BOM-DC1",
    type: "Data Center",
    parentId: "loc-in-bom",
    city: "Mumbai",
    state: "Maharashtra",
    country: "India",
    region: "Asia Pacific",
    postalCode: "400072",
    addressLine1: "Plot C-14, Chandivali Industrial Estate, Andheri East",
    latitude: 19.1136,
    longitude: 72.8997,
    timezone: "Asia/Kolkata",
    contactName: "Rohan Deshmukh",
    contactEmail: "mumbai-dc-ops@zendev.io",
    contactPhone: "+91-22-4901-2200",
    status: "Active",
  },
  CHENNAI_OFFICE: {
    id: "loc-in-maa-office",
    tenantId: "CMP_1001_ZENDEV",
    name: "Chennai Office",
    code: "IN-MAA-OFF1",
    type: "Office",
    parentId: "loc-in-maa",
    city: "Chennai",
    state: "Tamil Nadu",
    country: "India",
    region: "Asia Pacific",
    postalCode: "600113",
    addressLine1: "Tidel Park IT Corridor, Taramani",
    latitude: 12.9896,
    longitude: 80.2485,
    timezone: "Asia/Kolkata",
    contactName: "Karthik Subramanian",
    contactEmail: "chennai-facilities@zendev.io",
    contactPhone: "+91-44-6120-8800",
    status: "Active",
  },
  AWS_AP_SOUTH_1: {
    id: "loc-aws-ap-south-1",
    tenantId: "CMP_1001_ZENDEV",
    name: "AWS ap-south-1",
    code: "AWS-AP-SOUTH-1",
    type: "Cloud Region",
    parentId: "loc-in-bom",
    city: "Mumbai",
    country: "India",
    region: "Asia Pacific",
    timezone: "Asia/Kolkata",
    latitude: 19.076,
    longitude: 72.8777,
    cloudProvider: "AWS",
    regionCode: "ap-south-1",
    contactName: "Devon Brooks",
    contactEmail: "cloud-ops@zendev.io",
    status: "Active",
  },
  AZURE_CENTRAL_INDIA: {
    id: "loc-azure-central-india",
    tenantId: "CMP_1001_ZENDEV",
    name: "Azure Central India",
    code: "AZ-CENTRAL-IN",
    type: "Cloud Region",
    parentId: "loc-in-pnq",
    city: "Pune",
    country: "India",
    region: "Asia Pacific",
    timezone: "Asia/Kolkata",
    latitude: 18.5204,
    longitude: 73.8567,
    cloudProvider: "Azure",
    regionCode: "centralindia",
    contactName: "Devon Brooks",
    contactEmail: "cloud-ops@zendev.io",
    status: "Active",
  },
  AWS_US_EAST_1: {
    id: "loc-aws-us-east-1",
    tenantId: "CMP_1001_ZENDEV",
    name: "AWS us-east-1",
    code: "AWS-US-EAST-1",
    type: "Cloud Region",
    parentId: "loc-us-iad",
    city: "Ashburn",
    country: "United States",
    region: "North America",
    timezone: "America/New_York",
    latitude: 39.0438,
    longitude: -77.4874,
    cloudProvider: "AWS",
    regionCode: "us-east-1",
    contactName: "Sarah Jenkins",
    contactEmail: "us-cloud-ops@zendev.io",
    status: "Active",
  },
  EQUINIX_DC1: {
    id: "loc-us-iad-dc1",
    tenantId: "CMP_1001_ZENDEV",
    name: "Equinix DC1 (Ashburn)",
    code: "US-IAD-DC1",
    type: "Data Center",
    parentId: "loc-us-iad",
    city: "Ashburn",
    state: "VA",
    country: "United States",
    region: "North America",
    postalCode: "20147",
    addressLine1: "21715 Filigree Court",
    latitude: 39.016,
    longitude: -77.459,
    timezone: "America/New_York",
    contactName: "Marcus Vance",
    contactEmail: "ashburn-noc@zendev.io",
    contactPhone: "+1-703-555-0140",
    status: "Active",
  },
  EQUINIX_DC2: {
    id: "loc-us-dfw-dc2",
    tenantId: "CMP_1001_ZENDEV",
    name: "Equinix DC2 (Dallas)",
    code: "US-DFW-DC2",
    type: "Data Center",
    parentId: "loc-us-dfw",
    city: "Dallas",
    state: "TX",
    country: "United States",
    region: "North America",
    postalCode: "75207",
    addressLine1: "1950 N Stemmons Fwy",
    latitude: 32.8012,
    longitude: -96.8194,
    timezone: "America/Chicago",
    contactName: "Marcus Vance",
    contactEmail: "dallas-noc@zendev.io",
    status: "Active",
  },
  AUSTIN_DC: {
    id: "loc-us-aus-dc1",
    tenantId: "CMP_1001_ZENDEV",
    name: "Austin Datacenter",
    code: "US-AUS-DC1",
    type: "Data Center",
    parentId: "loc-us-aus",
    city: "Austin",
    state: "TX",
    country: "United States",
    region: "North America",
    postalCode: "78758",
    addressLine1: "11900 Burnet Rd",
    latitude: 30.4021,
    longitude: -97.7253,
    timezone: "America/Chicago",
    status: "Active",
  },
  GCP_US_CENTRAL1: {
    id: "loc-gcp-us-central1",
    tenantId: "CMP_1001_ZENDEV",
    name: "GCP us-central1",
    code: "GCP-US-C1",
    type: "Cloud Region",
    parentId: "loc-us-c1",
    city: "Council Bluffs",
    country: "United States",
    region: "North America",
    timezone: "America/Chicago",
    latitude: 41.2619,
    longitude: -95.8608,
    cloudProvider: "GCP",
    regionCode: "us-central1",
    status: "Active",
  },
  REMOTE_CLOUD: {
    id: "loc-remote-cloud",
    tenantId: "CMP_1001_ZENDEV",
    name: "Remote / Work From Home",
    code: "REMOTE",
    type: "Remote",
    parentId: null,
    city: "Multi-Region",
    country: "Remote & Global Cloud",
    region: "Other",
    timezone: "UTC",
    cloudProvider: "Other",
    regionCode: "remote",
    status: "Active",
  },
};

const SEED_TIMESTAMP = "2026-01-15T09:00:00Z";

function finalizeSeedList(tenantId: string, rawList: CILocation[]): CILocation[] {
  const stamped = rawList.map((loc) => ({
    ...loc,
    tenantId,
    status: (loc.status || "Active") as LocationStatus,
    createdAt: loc.createdAt || SEED_TIMESTAMP,
    createdBy: loc.createdBy || "System Seed",
    updatedAt: loc.updatedAt || SEED_TIMESTAMP,
    updatedBy: loc.updatedBy || "System Seed",
  }));
  return recomputeLocationPaths(stamped);
}

/**
 * Full Region-to-Rack seeded master location hierarchies per tenant.
 * Strictly isolated per tenantId.
 */
export function getSeedLocationsForTenant(tenantNameOrId: string): CILocation[] {
  const tenantId = normalizeTenantIdForLocations(tenantNameOrId);

  if (tenantId === "CMP_1009_CHOOSECY") {
    return finalizeSeedList(tenantId, [
      { id: "loc-cyc-reg-apac", name: "Asia Pacific", code: "CYC-REG-APAC", type: "Region", parentId: null },
      { id: "loc-cyc-reg-emea", name: "Europe", code: "CYC-REG-EMEA", type: "Region", parentId: null },
      { id: "loc-cyc-reg-cloud", name: "Cloud Regions", code: "CYC-REG-CLOUD", type: "Region", parentId: null },

      { id: "loc-cyc-ctry-in", name: "India", code: "CYC-IN", type: "Country", parentId: "loc-cyc-reg-apac", country: "India" },
      { id: "loc-cyc-ctry-uk", name: "United Kingdom", code: "CYC-UK", type: "Country", parentId: "loc-cyc-reg-emea", country: "United Kingdom" },
      { id: "loc-cyc-ctry-de", name: "Germany", code: "CYC-DE", type: "Country", parentId: "loc-cyc-reg-emea", country: "Germany" },

      { id: "loc-cyc-zone-in-s", name: "South India", code: "CYC-ZONE-IN-S", type: "Zone", parentId: "loc-cyc-ctry-in" },
      { id: "loc-cyc-zone-in-w", name: "West India", code: "CYC-ZONE-IN-W", type: "Zone", parentId: "loc-cyc-ctry-in" },
      { id: "loc-cyc-zone-in-n", name: "North India", code: "CYC-ZONE-IN-N", type: "Zone", parentId: "loc-cyc-ctry-in" },
      { id: "loc-cyc-zone-in-e", name: "East India", code: "CYC-ZONE-IN-E", type: "Zone", parentId: "loc-cyc-ctry-in" },

      { id: "loc-cyc-city-maa", name: "Chennai", code: "CYC-CITY-MAA", type: "City", parentId: "loc-cyc-zone-in-s", city: "Chennai", country: "India", latitude: 13.0827, longitude: 80.2707 },
      { id: "loc-cyc-city-blr", name: "Bangalore", code: "CYC-CITY-BLR", type: "City", parentId: "loc-cyc-zone-in-s", city: "Bangalore", country: "India", latitude: 12.9716, longitude: 77.5946 },
      { id: "loc-cyc-city-hyd", name: "Hyderabad", code: "CYC-CITY-HYD", type: "City", parentId: "loc-cyc-zone-in-s", city: "Hyderabad", country: "India", latitude: 17.385, longitude: 78.4867 },
      { id: "loc-cyc-city-cok", name: "Kochi", code: "CYC-CITY-COK", type: "City", parentId: "loc-cyc-zone-in-s", city: "Kochi", country: "India", latitude: 9.9312, longitude: 76.2673, isOptional: true },
      { id: "loc-cyc-city-cjb", name: "Coimbatore", code: "CYC-CITY-CJB", type: "City", parentId: "loc-cyc-zone-in-s", city: "Coimbatore", country: "India", latitude: 11.0168, longitude: 76.9558, isOptional: true },
      { id: "loc-cyc-city-bom", name: "Mumbai", code: "CYC-CITY-BOM", type: "City", parentId: "loc-cyc-zone-in-w", city: "Mumbai", country: "India", latitude: 19.076, longitude: 72.8777 },
      { id: "loc-cyc-city-pnq", name: "Pune", code: "CYC-CITY-PNQ", type: "City", parentId: "loc-cyc-zone-in-w", city: "Pune", country: "India", latitude: 18.5204, longitude: 73.8567 },
      { id: "loc-cyc-city-del", name: "Delhi NCR", code: "CYC-CITY-DEL", type: "City", parentId: "loc-cyc-zone-in-n", city: "Delhi NCR", country: "India", latitude: 28.6139, longitude: 77.209 },
      { id: "loc-cyc-city-ixc", name: "Chandigarh", code: "CYC-CITY-IXC", type: "City", parentId: "loc-cyc-zone-in-n", city: "Chandigarh", country: "India", latitude: 30.7333, longitude: 76.7794, isOptional: true },
      { id: "loc-cyc-city-ccu", name: "Kolkata", code: "CYC-CITY-CCU", type: "City", parentId: "loc-cyc-zone-in-e", city: "Kolkata", country: "India", latitude: 22.5726, longitude: 88.3639 },
      { id: "loc-cyc-city-lon", name: "London", code: "CYC-CITY-LON", type: "City", parentId: "loc-cyc-ctry-uk", city: "London", country: "United Kingdom", latitude: 51.5072, longitude: -0.1276 },
      { id: "loc-cyc-city-fra", name: "Frankfurt", code: "CYC-CITY-FRA", type: "City", parentId: "loc-cyc-ctry-de", city: "Frankfurt", country: "Germany", latitude: 50.1109, longitude: 8.6821 },
      { id: "loc-cyc-remote", name: "Remote / Work From Home", code: "REMOTE", type: "Remote", parentId: null, timezone: "UTC" },

      // Preserved existing Choose My Career CI locations
      {
        id: "loc-uk-lon-hub",
        name: "London FinOps Hub",
        code: "CYC-LON-HUB",
        type: "Data Center",
        parentId: "loc-cyc-city-lon",
        addressLine1: "40 Bank Street, Canary Wharf",
        postalCode: "E14 5NR",
        latitude: 51.5033,
        longitude: -0.0195,
        timezone: "Europe/London",
        contactName: "Claire Bennett",
        contactEmail: "lon-hub@choosemycareer.io",
      },
      {
        id: "loc-de-fra-eu-central-1",
        name: "AWS eu-central-1",
        code: "CYC-AWS-EUC1",
        type: "Cloud Region",
        parentId: "loc-cyc-reg-cloud",
        city: "Frankfurt",
        country: "Germany",
        cloudProvider: "AWS",
        regionCode: "eu-central-1",
        latitude: 50.1109,
        longitude: 8.6821,
        timezone: "Europe/Berlin",
      },
      // Requested Choose My Career sites (Chennai, Hyderabad, Pune, AWS ap-south-1)
      {
        id: "loc-cyc-maa-office",
        name: "Chennai Career Center",
        code: "CYC-MAA-OFF1",
        type: "Office",
        parentId: "loc-cyc-city-maa",
        addressLine1: "28 Anna Salai, Guindy",
        postalCode: "600032",
        latitude: 13.0067,
        longitude: 80.2206,
        timezone: "Asia/Kolkata",
        contactName: "Arun Natarajan",
        contactEmail: "chennai@choosemycareer.io",
      },
      {
        id: "loc-cyc-hyd-dc1",
        name: "Hyderabad Data Center",
        code: "CYC-HYD-DC1",
        type: "Data Center",
        parentId: "loc-cyc-city-hyd",
        addressLine1: "HITEC City Cyber Towers Wing B",
        postalCode: "500081",
        latitude: 17.4504,
        longitude: 78.3808,
        timezone: "Asia/Kolkata",
      },
      {
        id: "loc-cyc-pnq-office",
        name: "Pune Engineering Office",
        code: "CYC-PNQ-OFF1",
        type: "Office",
        parentId: "loc-cyc-city-pnq",
        addressLine1: "Hinjewadi Phase 2, Rajiv Gandhi Infotech Park",
        postalCode: "411057",
        latitude: 18.5913,
        longitude: 73.7389,
        timezone: "Asia/Kolkata",
      },
      {
        id: "loc-cyc-aws-ap-south-1",
        name: "AWS ap-south-1",
        code: "CYC-AWS-APS1",
        type: "Cloud Region",
        parentId: "loc-cyc-reg-cloud",
        city: "Mumbai",
        country: "India",
        cloudProvider: "AWS",
        regionCode: "ap-south-1",
        latitude: 19.076,
        longitude: 72.8777,
        timezone: "Asia/Kolkata",
      },
    ]);
  }

  if (tenantId === "CMP_1015_SPACEZEN") {
    return finalizeSeedList(tenantId, [
      { id: "loc-spz-reg-na", name: "North America", code: "SPZ-REG-NA", type: "Region", parentId: null },
      { id: "loc-spz-reg-apac", name: "Asia Pacific", code: "SPZ-REG-APAC", type: "Region", parentId: null },
      { id: "loc-spz-reg-emea", name: "Europe", code: "SPZ-REG-EMEA", type: "Region", parentId: null },
      { id: "loc-spz-reg-cloud", name: "Cloud Regions", code: "SPZ-REG-CLOUD", type: "Region", parentId: null },

      { id: "loc-spz-ctry-us", name: "United States", code: "SPZ-US", type: "Country", parentId: "loc-spz-reg-na", country: "United States" },
      { id: "loc-spz-ctry-sg", name: "Singapore", code: "SPZ-SG", type: "Country", parentId: "loc-spz-reg-apac", country: "Singapore" },
      { id: "loc-spz-ctry-in", name: "India", code: "SPZ-IN", type: "Country", parentId: "loc-spz-reg-apac", country: "India" },
      { id: "loc-spz-ctry-uk", name: "United Kingdom", code: "SPZ-UK", type: "Country", parentId: "loc-spz-reg-emea", country: "United Kingdom" },

      { id: "loc-spz-zone-in-s", name: "South India", code: "SPZ-ZONE-IN-S", type: "Zone", parentId: "loc-spz-ctry-in" },
      { id: "loc-spz-zone-in-w", name: "West India", code: "SPZ-ZONE-IN-W", type: "Zone", parentId: "loc-spz-ctry-in" },
      { id: "loc-spz-zone-in-n", name: "North India", code: "SPZ-ZONE-IN-N", type: "Zone", parentId: "loc-spz-ctry-in" },
      { id: "loc-spz-zone-in-e", name: "East India", code: "SPZ-ZONE-IN-E", type: "Zone", parentId: "loc-spz-ctry-in" },

      { id: "loc-spz-city-cos", name: "Colorado Springs", code: "SPZ-CITY-COS", type: "City", parentId: "loc-spz-ctry-us", city: "Colorado Springs", latitude: 38.8339, longitude: -104.8214 },
      { id: "loc-spz-city-iad", name: "US-East (Ashburn)", code: "SPZ-CITY-IAD", type: "City", parentId: "loc-spz-ctry-us", city: "Ashburn", latitude: 39.0438, longitude: -77.4874 },
      { id: "loc-spz-city-sin", name: "Singapore", code: "SPZ-CITY-SIN", type: "City", parentId: "loc-spz-ctry-sg", city: "Singapore", latitude: 1.3521, longitude: 103.8198 },
      { id: "loc-spz-city-lon", name: "London", code: "SPZ-CITY-LON", type: "City", parentId: "loc-spz-ctry-uk", city: "London", latitude: 51.5072, longitude: -0.1276 },
      { id: "loc-spz-city-maa", name: "Chennai", code: "SPZ-CITY-MAA", type: "City", parentId: "loc-spz-zone-in-s", city: "Chennai", country: "India", latitude: 13.0827, longitude: 80.2707 },
      { id: "loc-spz-city-blr", name: "Bangalore", code: "SPZ-CITY-BLR", type: "City", parentId: "loc-spz-zone-in-s", city: "Bangalore", country: "India", latitude: 12.9716, longitude: 77.5946 },
      { id: "loc-spz-city-hyd", name: "Hyderabad", code: "SPZ-CITY-HYD", type: "City", parentId: "loc-spz-zone-in-s", city: "Hyderabad", country: "India", latitude: 17.385, longitude: 78.4867 },
      { id: "loc-spz-city-cok", name: "Kochi", code: "SPZ-CITY-COK", type: "City", parentId: "loc-spz-zone-in-s", city: "Kochi", country: "India", latitude: 9.9312, longitude: 76.2673, isOptional: true },
      { id: "loc-spz-city-cjb", name: "Coimbatore", code: "SPZ-CITY-CJB", type: "City", parentId: "loc-spz-zone-in-s", city: "Coimbatore", country: "India", latitude: 11.0168, longitude: 76.9558, isOptional: true },
      { id: "loc-spz-city-pnq", name: "Pune", code: "SPZ-CITY-PNQ", type: "City", parentId: "loc-spz-zone-in-w", city: "Pune", country: "India", latitude: 18.5204, longitude: 73.8567 },
      { id: "loc-spz-city-bom", name: "Mumbai", code: "SPZ-CITY-BOM", type: "City", parentId: "loc-spz-zone-in-w", city: "Mumbai", country: "India", latitude: 19.076, longitude: 72.8777 },
      { id: "loc-spz-city-del", name: "Delhi NCR", code: "SPZ-CITY-DEL", type: "City", parentId: "loc-spz-zone-in-n", city: "Delhi NCR", country: "India", latitude: 28.6139, longitude: 77.209 },
      { id: "loc-spz-city-ixc", name: "Chandigarh", code: "SPZ-CITY-IXC", type: "City", parentId: "loc-spz-zone-in-n", city: "Chandigarh", country: "India", latitude: 30.7333, longitude: 76.7794, isOptional: true },
      { id: "loc-spz-city-ccu", name: "Kolkata", code: "SPZ-CITY-CCU", type: "City", parentId: "loc-spz-zone-in-e", city: "Kolkata", country: "India", latitude: 22.5726, longitude: 88.3639 },
      { id: "loc-spz-remote", name: "Remote / Work From Home", code: "REMOTE", type: "Remote", parentId: null, timezone: "UTC" },

      // Preserved existing SpaceZen CI location
      {
        id: "loc-us-cos-dc1",
        name: "Colorado Ground Station DC",
        code: "SPZ-COS-DC1",
        type: "Data Center",
        parentId: "loc-spz-city-cos",
        addressLine1: "4500 Orbital Telemetry Pkwy",
        state: "CO",
        postalCode: "80916",
        latitude: 38.8099,
        longitude: -104.7008,
        timezone: "America/Denver",
        contactName: "Devon Brooks",
        contactEmail: "ground-noc@spacezen.io",
      },
      // Requested SpaceZen sites (US-East, Singapore, London, Azure Central India, GCP asia-south1)
      {
        id: "loc-spz-us-east-dc1",
        name: "US-East Ground Gateway",
        code: "SPZ-USE-DC1",
        type: "Data Center",
        parentId: "loc-spz-city-iad",
        addressLine1: "21740 Beaumeade Circle",
        state: "VA",
        postalCode: "20147",
        latitude: 39.0205,
        longitude: -77.4561,
        timezone: "America/New_York",
      },
      {
        id: "loc-spz-sg-colo",
        name: "Singapore Relay Colo",
        code: "SPZ-SIN-COLO1",
        type: "Colo",
        parentId: "loc-spz-city-sin",
        addressLine1: "15 Tai Seng Drive, Jurong East",
        postalCode: "535220",
        latitude: 1.3358,
        longitude: 103.8879,
        timezone: "Asia/Singapore",
      },
      {
        id: "loc-spz-uk-lon-office",
        name: "London Mission Control",
        code: "SPZ-LON-OFF1",
        type: "Office",
        parentId: "loc-spz-city-lon",
        addressLine1: "18 Finsbury Square",
        postalCode: "EC2A 1AH",
        latitude: 51.5208,
        longitude: -0.0869,
        timezone: "Europe/London",
      },
      {
        id: "loc-spz-azure-central-india",
        name: "Azure Central India",
        code: "SPZ-AZ-CIN",
        type: "Cloud Region",
        parentId: "loc-spz-reg-cloud",
        city: "Pune",
        country: "India",
        cloudProvider: "Azure",
        regionCode: "centralindia",
        latitude: 18.5204,
        longitude: 73.8567,
        timezone: "Asia/Kolkata",
      },
      {
        id: "loc-spz-gcp-asia-south1",
        name: "GCP asia-south1",
        code: "SPZ-GCP-AS1",
        type: "Cloud Region",
        parentId: "loc-spz-reg-cloud",
        city: "Mumbai",
        country: "India",
        cloudProvider: "GCP",
        regionCode: "asia-south1",
        latitude: 19.076,
        longitude: 72.8777,
        timezone: "Asia/Kolkata",
      },
    ]);
  }

  // Default: ZenDev Software Technologies (CMP_1001_ZENDEV)
  return finalizeSeedList("CMP_1001_ZENDEV", [
    { id: "loc-reg-apac", name: "Asia Pacific", code: "REG-APAC", type: "Region", parentId: null },
    { id: "loc-reg-emea", name: "Middle East & Europe", code: "REG-EMEA", type: "Region", parentId: null },
    { id: "loc-reg-na", name: "North America", code: "REG-NA", type: "Region", parentId: null },
    { id: "loc-reg-cloud", name: "Cloud Regions", code: "REG-CLOUD", type: "Region", parentId: null },

    { id: "loc-ctry-in", name: "India", code: "CTRY-IN", type: "Country", parentId: "loc-reg-apac", country: "India" },
    { id: "loc-ctry-sg", name: "Singapore", code: "CTRY-SG", type: "Country", parentId: "loc-reg-apac", country: "Singapore" },
    { id: "loc-ctry-jp", name: "Japan", code: "CTRY-JP", type: "Country", parentId: "loc-reg-apac", country: "Japan" },
    { id: "loc-ctry-au", name: "Australia", code: "CTRY-AU", type: "Country", parentId: "loc-reg-apac", country: "Australia" },
    { id: "loc-ctry-ae", name: "UAE", code: "CTRY-AE", type: "Country", parentId: "loc-reg-emea", country: "UAE" },
    { id: "loc-ctry-uk", name: "UK", code: "CTRY-UK", type: "Country", parentId: "loc-reg-emea", country: "UK" },
    { id: "loc-ctry-us", name: "United States", code: "CTRY-US", type: "Country", parentId: "loc-reg-na", country: "United States" },
    { id: "loc-ctry-ca", name: "Canada", code: "CTRY-CA", type: "Country", parentId: "loc-reg-na", country: "Canada" },

    { id: "loc-zone-in-south", name: "South India", code: "ZONE-IN-SOUTH", type: "Zone", parentId: "loc-ctry-in" },
    { id: "loc-zone-in-west", name: "West India", code: "ZONE-IN-WEST", type: "Zone", parentId: "loc-ctry-in" },
    { id: "loc-zone-in-north", name: "North India", code: "ZONE-IN-NORTH", type: "Zone", parentId: "loc-ctry-in" },
    { id: "loc-zone-in-east", name: "East India", code: "ZONE-IN-EAST", type: "Zone", parentId: "loc-ctry-in" },
    { id: "loc-zone-us-east", name: "US East Coast", code: "ZONE-US-EAST", type: "Zone", parentId: "loc-ctry-us" },

    { id: "loc-in-maa", name: "Chennai", code: "CITY-IN-MAA", type: "City", parentId: "loc-zone-in-south", city: "Chennai", country: "India", latitude: 13.0827, longitude: 80.2707 },
    { id: "loc-in-blr", name: "Bangalore", code: "CITY-IN-BLR", type: "City", parentId: "loc-zone-in-south", city: "Bangalore", country: "India", latitude: 12.9716, longitude: 77.5946 },
    { id: "loc-in-hyd", name: "Hyderabad", code: "CITY-IN-HYD", type: "City", parentId: "loc-zone-in-south", city: "Hyderabad", country: "India", latitude: 17.385, longitude: 78.4867 },
    { id: "loc-in-cok", name: "Kochi", code: "CITY-IN-COK", type: "City", parentId: "loc-zone-in-south", city: "Kochi", country: "India", latitude: 9.9312, longitude: 76.2673, isOptional: true },
    { id: "loc-in-cjb", name: "Coimbatore", code: "CITY-IN-CJB", type: "City", parentId: "loc-zone-in-south", city: "Coimbatore", country: "India", latitude: 11.0168, longitude: 76.9558, isOptional: true },
    { id: "loc-in-bom", name: "Mumbai", code: "CITY-IN-BOM", type: "City", parentId: "loc-zone-in-west", city: "Mumbai", country: "India", latitude: 19.076, longitude: 72.8777 },
    { id: "loc-in-pnq", name: "Pune", code: "CITY-IN-PNQ", type: "City", parentId: "loc-zone-in-west", city: "Pune", country: "India", latitude: 18.5204, longitude: 73.8567 },
    { id: "loc-in-del", name: "Delhi NCR", code: "CITY-IN-DEL", type: "City", parentId: "loc-zone-in-north", city: "Delhi NCR", country: "India", latitude: 28.6139, longitude: 77.209 },
    { id: "loc-in-ixc", name: "Chandigarh", code: "CITY-IN-IXC", type: "City", parentId: "loc-zone-in-north", city: "Chandigarh", country: "India", latitude: 30.7333, longitude: 76.7794, isOptional: true },
    { id: "loc-in-ccu", name: "Kolkata", code: "CITY-IN-CCU", type: "City", parentId: "loc-zone-in-east", city: "Kolkata", country: "India", latitude: 22.5726, longitude: 88.3639 },
    { id: "loc-us-iad", name: "Ashburn", code: "CITY-US-IAD", type: "City", parentId: "loc-zone-us-east", city: "Ashburn", country: "United States", latitude: 39.0438, longitude: -77.4874 },
    { id: "loc-us-dfw", name: "Dallas", code: "CITY-US-DFW", type: "City", parentId: "loc-ctry-us", city: "Dallas", country: "United States", latitude: 32.7767, longitude: -96.797 },
    { id: "loc-us-aus", name: "Austin", code: "CITY-US-AUS", type: "City", parentId: "loc-ctry-us", city: "Austin", country: "United States", latitude: 30.2672, longitude: -97.7431 },

    // Preserved & complete ZenDev physical sites
    ZENDEV_LOCATIONS.CHENNAI_OFFICE,
    {
      id: "loc-in-maa-dc1",
      name: "Chennai DC1 (Siruseri)",
      code: "CHN-DC1",
      type: "Data Center",
      parentId: "loc-in-maa",
      city: "Chennai",
      state: "Tamil Nadu",
      country: "India",
      region: "Asia Pacific",
      addressLine1: "SIPCOT IT Park, Siruseri",
      latitude: 12.8235,
      longitude: 80.22,
      timezone: "Asia/Kolkata",
    },
    {
      id: "loc-in-blr-office",
      name: "Bangalore Office",
      code: "BLR-OFC",
      type: "Office",
      parentId: "loc-in-blr",
      city: "Bangalore",
      state: "Karnataka",
      country: "India",
      region: "Asia Pacific",
      latitude: 12.9716,
      longitude: 77.5946,
      timezone: "Asia/Kolkata",
    },
    {
      id: "loc-in-blr-dc1",
      name: "Bangalore DC1",
      code: "BLR-DC1",
      type: "Data Center",
      parentId: "loc-in-blr",
      city: "Bangalore",
      state: "Karnataka",
      country: "India",
      region: "Asia Pacific",
      postalCode: "560103",
      addressLine1: "Outer Ring Road, Bellandur",
      latitude: 12.9279,
      longitude: 77.6762,
      timezone: "Asia/Kolkata",
      contactName: "Priya Sharma",
      contactEmail: "blr-infra@zendev.io",
    },
    {
      id: "loc-in-hyd-office",
      name: "Hyderabad Office",
      code: "HYD-OFC",
      type: "Office",
      parentId: "loc-in-hyd",
      city: "Hyderabad",
      state: "Telangana",
      country: "India",
      region: "Asia Pacific",
      latitude: 17.385,
      longitude: 78.4867,
      timezone: "Asia/Kolkata",
    },
    {
      id: "loc-in-hyd-dc1",
      name: "Hyderabad DC1",
      code: "HYD-DC1",
      type: "Data Center",
      parentId: "loc-in-hyd",
      city: "Hyderabad",
      state: "Telangana",
      country: "India",
      region: "Asia Pacific",
      latitude: 17.4504,
      longitude: 78.3808,
      timezone: "Asia/Kolkata",
      status: "Active",
    },
    ZENDEV_LOCATIONS.MUMBAI_DC1,
    {
      id: "loc-in-bom-dc2",
      name: "Mumbai DC2 (DR)",
      code: "MUM-DC2",
      type: "Data Center",
      parentId: "loc-in-bom",
      city: "Mumbai",
      state: "Maharashtra",
      country: "India",
      region: "Asia Pacific",
      latitude: 19.12,
      longitude: 72.91,
      timezone: "Asia/Kolkata",
    },
    {
      id: "loc-in-bom-office",
      name: "Mumbai Office",
      code: "MUM-OFC",
      type: "Office",
      parentId: "loc-in-bom",
      city: "Mumbai",
      state: "Maharashtra",
      country: "India",
      region: "Asia Pacific",
      latitude: 19.06,
      longitude: 72.865,
      timezone: "Asia/Kolkata",
    },
    {
      id: "loc-in-pnq-office",
      name: "Pune Office",
      code: "PUN-OFC",
      type: "Office",
      parentId: "loc-in-pnq",
      city: "Pune",
      state: "Maharashtra",
      country: "India",
      region: "Asia Pacific",
      latitude: 18.5204,
      longitude: 73.8567,
      timezone: "Asia/Kolkata",
    },
    {
      id: "loc-in-del-ggn",
      name: "Gurgaon Office",
      code: "GGN-OFC",
      type: "Office",
      parentId: "loc-in-del",
      city: "Gurgaon",
      state: "Haryana",
      country: "India",
      region: "Asia Pacific",
      latitude: 28.4595,
      longitude: 77.0266,
      timezone: "Asia/Kolkata",
    },
    {
      id: "loc-in-del-nda",
      name: "Noida DC1",
      code: "NDA-DC1",
      type: "Data Center",
      parentId: "loc-in-del",
      city: "Noida",
      state: "Uttar Pradesh",
      country: "India",
      region: "Asia Pacific",
      latitude: 28.5355,
      longitude: 77.391,
      timezone: "Asia/Kolkata",
    },
    {
      id: "loc-in-ccu-office",
      name: "Kolkata Office",
      code: "KOL-OFC",
      type: "Office",
      parentId: "loc-in-ccu",
      city: "Kolkata",
      state: "West Bengal",
      country: "India",
      region: "Asia Pacific",
      latitude: 22.5726,
      longitude: 88.3639,
      timezone: "Asia/Kolkata",
    },
    {
      id: "loc-sg-sin-dc1",
      name: "Singapore DC1",
      code: "SIN-DC1",
      type: "Data Center",
      parentId: "loc-ctry-sg",
      city: "Singapore",
      country: "Singapore",
      region: "Asia Pacific",
      latitude: 1.3521,
      longitude: 103.8198,
      timezone: "Asia/Singapore",
    },
    {
      id: "loc-jp-tyo-office",
      name: "Tokyo Office",
      code: "TYO-OFC",
      type: "Office",
      parentId: "loc-ctry-jp",
      city: "Tokyo",
      country: "Japan",
      region: "Asia Pacific",
      latitude: 35.6762,
      longitude: 139.6503,
      timezone: "Asia/Tokyo",
    },
    {
      id: "loc-au-syd-office",
      name: "Sydney Office",
      code: "SYD-OFC",
      type: "Office",
      parentId: "loc-ctry-au",
      city: "Sydney",
      country: "Australia",
      region: "Asia Pacific",
      latitude: -33.8688,
      longitude: 151.2093,
      timezone: "Australia/Sydney",
    },
    {
      id: "loc-ae-dxb-office",
      name: "Dubai Office",
      code: "DXB-OFC",
      type: "Office",
      parentId: "loc-ctry-ae",
      city: "Dubai",
      country: "UAE",
      region: "Middle East & Europe",
      latitude: 25.2048,
      longitude: 55.2708,
      timezone: "Asia/Dubai",
    },
    {
      id: "loc-uk-lon-office",
      name: "London Office",
      code: "LON-OFC",
      type: "Office",
      parentId: "loc-ctry-uk",
      city: "London",
      country: "UK",
      region: "Middle East & Europe",
      latitude: 51.5072,
      longitude: -0.1276,
      timezone: "Europe/London",
    },
    {
      id: "loc-us-nyc-office",
      name: "New York Office",
      code: "NYC-OFC",
      type: "Office",
      parentId: "loc-ctry-us",
      city: "New York",
      state: "NY",
      country: "United States",
      region: "North America",
      latitude: 40.7128,
      longitude: -74.006,
      timezone: "America/New_York",
    },
    {
      id: "loc-us-use-dc",
      name: "US-East DC",
      code: "USE-DC",
      type: "Data Center",
      parentId: "loc-ctry-us",
      city: "Ashburn",
      state: "VA",
      country: "United States",
      region: "North America",
      latitude: 39.0438,
      longitude: -77.4874,
      timezone: "America/New_York",
    },
    {
      id: "loc-ca-tor-office",
      name: "Toronto Office",
      code: "TOR-OFC",
      type: "Office",
      parentId: "loc-ctry-ca",
      city: "Toronto",
      country: "Canada",
      region: "North America",
      latitude: 43.6532,
      longitude: -79.3832,
      timezone: "America/Toronto",
    },
    ZENDEV_LOCATIONS.EQUINIX_DC1,
    ZENDEV_LOCATIONS.EQUINIX_DC2,
    ZENDEV_LOCATIONS.AUSTIN_DC,
    ZENDEV_LOCATIONS.REMOTE_CLOUD,

    // Cloud Regions group
    { ...ZENDEV_LOCATIONS.AWS_AP_SOUTH_1, parentId: "loc-reg-cloud" },
    {
      id: "loc-aws-ap-south-2",
      name: "AWS ap-south-2",
      code: "AWS-AP-SOUTH-2",
      type: "Cloud Region",
      parentId: "loc-reg-cloud",
      city: "Hyderabad",
      country: "India",
      timezone: "Asia/Kolkata",
      cloudProvider: "AWS",
      regionCode: "ap-south-2",
      latitude: 17.385,
      longitude: 78.4867,
    },
    {
      id: "loc-aws-ap-southeast-1",
      name: "AWS ap-southeast-1",
      code: "AWS-AP-SOUTHEAST-1",
      type: "Cloud Region",
      parentId: "loc-reg-cloud",
      city: "Singapore",
      country: "Singapore",
      timezone: "Asia/Singapore",
      cloudProvider: "AWS",
      regionCode: "ap-southeast-1",
      latitude: 1.3521,
      longitude: 103.8198,
    },
    { ...ZENDEV_LOCATIONS.AWS_US_EAST_1, city: "N. Virginia", parentId: "loc-reg-cloud" },
    { ...ZENDEV_LOCATIONS.AZURE_CENTRAL_INDIA, parentId: "loc-reg-cloud" },
    {
      id: "loc-azure-south-india",
      name: "Azure South India",
      code: "AZ-SOUTH-IN",
      type: "Cloud Region",
      parentId: "loc-reg-cloud",
      city: "Chennai",
      country: "India",
      timezone: "Asia/Kolkata",
      cloudProvider: "Azure",
      regionCode: "southindia",
      latitude: 13.0827,
      longitude: 80.2707,
    },
    {
      id: "loc-gcp-asia-south1",
      name: "GCP asia-south1",
      code: "GCP-ASIA-S1",
      type: "Cloud Region",
      parentId: "loc-reg-cloud",
      city: "Mumbai",
      country: "India",
      timezone: "Asia/Kolkata",
      cloudProvider: "GCP",
      regionCode: "asia-south1",
      latitude: 19.076,
      longitude: 72.8777,
    },
    {
      id: "loc-gcp-asia-south2",
      name: "GCP asia-south2",
      code: "GCP-ASIA-S2",
      type: "Cloud Region",
      parentId: "loc-reg-cloud",
      city: "Delhi",
      country: "India",
      timezone: "Asia/Kolkata",
      cloudProvider: "GCP",
      regionCode: "asia-south2",
      latitude: 28.6139,
      longitude: 77.209,
    },
    { ...ZENDEV_LOCATIONS.GCP_US_CENTRAL1, parentId: "loc-reg-cloud" },

    // Granular Building > Floor > Room > Rack hierarchy example under Mumbai DC1
    {
      id: "loc-in-bom-dc1-b1",
      name: "Block A (Core Hall)",
      code: "IN-BOM-DC1-B1",
      type: "Building",
      parentId: "loc-in-bom-dc1",
      addressLine1: "Plot C-14, Chandivali Industrial Estate",
      city: "Mumbai",
      state: "Maharashtra",
      country: "India",
      postalCode: "400072",
      timezone: "Asia/Kolkata",
    },
    {
      id: "loc-in-bom-dc1-f2",
      name: "Floor 2",
      code: "IN-BOM-DC1-F2",
      type: "Floor",
      parentId: "loc-in-bom-dc1-b1",
      timezone: "Asia/Kolkata",
    },
    {
      id: "loc-in-bom-dc1-rm2a",
      name: "Server Room 2A",
      code: "IN-BOM-DC1-RM2A",
      type: "Room",
      parentId: "loc-in-bom-dc1-f2",
      timezone: "Asia/Kolkata",
    },
    {
      id: "loc-in-bom-dc1-rack12",
      name: "Rack R12",
      code: "IN-BOM-DC1-R12",
      type: "Rack",
      parentId: "loc-in-bom-dc1-rm2a",
      timezone: "Asia/Kolkata",
      notes: "High-density 42U primary core compute rack",
    },
  ]);
}

// ---------------------------------------------------------------------------
// PATH & HIERARCHY COMPUTATION & VALIDATION
// ---------------------------------------------------------------------------

/**
 * Recompute computed `path` (e.g., "Asia Pacific / India / South India / Chennai / Chennai Office")
 * and inherited `country` / `region` / `city` for every location in the list.
 */
export function recomputeLocationPaths(locations: CILocation[]): CILocation[] {
  const byId = new Map<string, CILocation>();
  locations.forEach((loc) => byId.set(loc.id, loc));

  const buildChain = (start: CILocation): CILocation[] => {
    const chain: CILocation[] = [];
    const seen = new Set<string>();
    let curr: CILocation | undefined = start;
    while (curr && !seen.has(curr.id)) {
      seen.add(curr.id);
      chain.unshift(curr);
      curr = curr.parentId ? byId.get(curr.parentId) : undefined;
    }
    return chain;
  };

  return locations.map((loc) => {
    const chain = buildChain(loc);
    const path = chain.map((n) => n.name).join(" / ");
    const regionAncestor = chain.find((n) => n.type === "Region");
    const countryAncestor = chain.find((n) => n.type === "Country");
    const cityAncestor = chain.find((n) => n.type === "City");

    return {
      ...loc,
      path,
      status: (loc.status || "Active") as LocationStatus,
      region: regionAncestor?.name || loc.region,
      country: countryAncestor?.name || loc.country,
      city: cityAncestor?.name || loc.city,
    };
  });
}

export function getLocationDepth(
  locations: CILocation[],
  parentId?: string | null
): number {
  if (!parentId) return 1;
  const byId = new Map(locations.map((l) => [l.id, l]));
  let depth = 1;
  const seen = new Set<string>();
  let curr: CILocation | undefined = byId.get(parentId);
  while (curr && !seen.has(curr.id)) {
    seen.add(curr.id);
    depth += 1;
    curr = curr.parentId ? byId.get(curr.parentId) : undefined;
  }
  return depth;
}

export function isDescendantOrSelf(
  locations: CILocation[],
  candidateId: string,
  targetId: string
): boolean {
  if (candidateId === targetId) return true;
  const byId = new Map(locations.map((l) => [l.id, l]));
  const seen = new Set<string>();
  let curr = byId.get(candidateId);
  while (curr && !seen.has(curr.id)) {
    if (curr.id === targetId) return true;
    seen.add(curr.id);
    curr = curr.parentId ? byId.get(curr.parentId) : undefined;
  }
  return false;
}

export function getDescendantLocationIds(
  locations: CILocation[],
  rootId: string
): string[] {
  const childrenByParent = new Map<string, string[]>();
  locations.forEach((loc) => {
    if (loc.parentId) {
      const list = childrenByParent.get(loc.parentId) || [];
      list.push(loc.id);
      childrenByParent.set(loc.parentId, list);
    }
  });

  const result: string[] = [];
  const queue = [...(childrenByParent.get(rootId) || [])];
  const visited = new Set<string>([rootId]);

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    result.push(id);
    const next = childrenByParent.get(id) || [];
    queue.push(...next);
  }
  return result;
}

export function getMaxSubtreeHeight(
  locations: CILocation[],
  rootId: string
): number {
  const childrenByParent = new Map<string, string[]>();
  locations.forEach((loc) => {
    if (loc.parentId) {
      const list = childrenByParent.get(loc.parentId) || [];
      list.push(loc.id);
      childrenByParent.set(loc.parentId, list);
    }
  });

  const walk = (id: string, visited: Set<string>): number => {
    if (visited.has(id)) return 0;
    visited.add(id);
    const children = childrenByParent.get(id) || [];
    if (children.length === 0) return 0;
    let best = 0;
    children.forEach((cid) => {
      best = Math.max(best, 1 + walk(cid, visited));
    });
    return best;
  };

  return walk(rootId, new Set<string>());
}

export function validateLocationInput(
  input: Partial<CILocation>,
  existingLocations: CILocation[],
  editingId?: string
): LocationValidationResult {
  const errors: Record<string, string> = {};
  const name = (input.name || "").trim();
  const code = (input.code || "").trim();
  const type = input.type;
  const parentId = input.parentId || null;

  if (!name) {
    errors.name = "Location name is required.";
  }

  if (!code) {
    errors.code = "Location code is required (unique per tenant).";
  } else {
    const normalizedCode = code.toLowerCase();
    const conflict = existingLocations.find(
      (l) => l.id !== editingId && (l.code || "").trim().toLowerCase() === normalizedCode
    );
    if (conflict) {
      errors.code = `Code '${code}' is already used by '${conflict.name}'.`;
    }
  }

  if (!type || !ALL_LOCATION_TYPES.includes(type)) {
    errors.type = "Valid location type is required.";
  } else {
    const allowedParents = ALLOWED_PARENTS_BY_TYPE[type] || [];
    if (!parentId) {
      if (!allowedParents.includes("ROOT")) {
        errors.parentId = `${type} must have a parent (${allowedParents.join(", ")}).`;
      }
    } else {
      const parentLoc = existingLocations.find((l) => l.id === parentId);
      if (!parentLoc) {
        errors.parentId = "Selected parent location does not exist in this tenant.";
      } else {
        if (editingId && isDescendantOrSelf(existingLocations, parentId, editingId)) {
          errors.parentId = "Cannot move a location inside itself or one of its descendants.";
        } else if (!allowedParents.includes(parentLoc.type)) {
          errors.parentId = `${type} cannot be placed under ${parentLoc.type}. Allowed parents: ${allowedParents.filter((p) => p !== "ROOT").join(", ")}.`;
        } else {
          const newDepth = getLocationDepth(existingLocations, parentId);
          const subtreeExtra = editingId ? getMaxSubtreeHeight(existingLocations, editingId) : 0;
          if (newDepth + subtreeExtra > MAX_LOCATION_DEPTH) {
            errors.parentId = `Nesting exceeds maximum depth of ${MAX_LOCATION_DEPTH} levels.`;
          }
        }
      }
    }
  }

  if (input.latitude !== undefined && input.latitude !== null && String(input.latitude) !== "") {
    const lat = Number(input.latitude);
    if (Number.isNaN(lat) || lat < -90 || lat > 90) {
      errors.latitude = "Latitude must be between -90 and 90.";
    }
  }

  if (input.longitude !== undefined && input.longitude !== null && String(input.longitude) !== "") {
    const lng = Number(input.longitude);
    if (Number.isNaN(lng) || lng < -180 || lng > 180) {
      errors.longitude = "Longitude must be between -180 and 180.";
    }
  }

  if (input.contactEmail && input.contactEmail.trim()) {
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.contactEmail.trim());
    if (!emailOk) {
      errors.contactEmail = "Enter a valid contact email address.";
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

// ---------------------------------------------------------------------------
// CI LEGACY NORMALIZATION & MASTER MIGRATION
// ---------------------------------------------------------------------------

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
  if (lower.includes("bangalore") || lower.includes("bengaluru")) {
    return {
      id: "loc-in-blr-dc1",
      name: "Bangalore Tech Hub",
      type: "Data Center",
      parentId: "loc-in-blr",
      city: "Bangalore",
      country: "India",
      region: "Asia Pacific",
    };
  }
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
    type:
      lower.includes("aws") || lower.includes("azure") || lower.includes("cloud")
        ? "Cloud Region"
        : lower.includes("office")
        ? "Office"
        : lower.includes("dc") || lower.includes("datacenter")
        ? "Data Center"
        : "Site",
    country:
      lower.includes("london") || lower.includes("uk")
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

function extractExactPositionFromLegacyString(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  const cageMatch = trimmed.match(/(Cage\s+\d+(?:\s*-\s*Rack\s+[A-Za-z0-9-]+)?)/i);
  if (cageMatch) return cageMatch[1];
  const rackMatch = trimmed.match(/(Rack\s+[A-Za-z0-9-]+(?:\s*,?\s*U[0-9-]+)?)/i);
  if (rackMatch) return rackMatch[1];
  const zoneMatch = trimmed.match(/Zone\s+([A-Za-z0-9-]+)/i);
  if (zoneMatch) return `Zone ${zoneMatch[1]}`;
  return undefined;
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
 * Deterministically assigns structured `CILocation` / `locationId` per tenant using that tenant's
 * own master seed locations (never leaking ZenDev locations into other tenants).
 */
export function backfillTenantLocations(
  cis: CIItem[],
  tenantNameOrId = "ZenDev Software Technologies"
): CIItem[] {
  const tenantId = normalizeTenantIdForLocations(tenantNameOrId);
  if (tenantId === "CMP_1001_ZENDEV") {
    return cis.map((ci, idx) => {
      if (ci.locationId) return ci;
      if (ci.location && typeof ci.location !== "string") {
        return {
          ...ci,
          locationId: ci.location.id || normalizeCILocation(ci.location)?.id || null,
        };
      }
      const idNumMatch = ci.id.match(/(\d+)/);
      const seedNum = idNumMatch ? parseInt(idNumMatch[1], 10) : idx;
      if (!ci.location || (seedNum >= 1013 && seedNum <= 1039)) {
        const assigned = ZENDEV_DISTRIBUTION_POOL[seedNum % ZENDEV_DISTRIBUTION_POOL.length];
        return { ...ci, locationId: assigned.id, location: assigned };
      }
      const normalized = normalizeCILocation(ci.location);
      if (normalized) {
        return {
          ...ci,
          locationId: normalized.id,
          location: normalized,
          exactPosition:
            ci.exactPosition ||
            (typeof ci.location === "string"
              ? extractExactPositionFromLegacyString(ci.location)
              : undefined),
        };
      }
      const assigned = ZENDEV_DISTRIBUTION_POOL[seedNum % ZENDEV_DISTRIBUTION_POOL.length];
      return { ...ci, locationId: assigned.id, location: assigned };
    });
  }

  // Non-ZenDev tenants: strictly resolve against that tenant's own seed catalog
  const tenantSeeds = getSeedLocationsForTenant(tenantId);
  const assignableLeaves = tenantSeeds.filter(
    (loc) => loc.type !== "Region" && loc.type !== "Country" && loc.type !== "Zone"
  );
  const pool = assignableLeaves.length > 0 ? assignableLeaves : tenantSeeds;
  const byId = new Map(tenantSeeds.map((l) => [l.id, l]));
  const byName = new Map(tenantSeeds.map((l) => [l.name.toLowerCase(), l]));

  return cis.map((ci, idx) => {
    if (ci.locationId && byId.has(ci.locationId)) {
      return ci;
    }
    if (ci.location && typeof ci.location !== "string") {
      const matched =
        (ci.location.id && byId.get(ci.location.id)) ||
        (ci.location.name && byName.get(ci.location.name.toLowerCase()));
      if (matched) {
        return { ...ci, locationId: matched.id, location: matched };
      }
      return {
        ...ci,
        locationId: ci.location.id || null,
      };
    }
    if (typeof ci.location === "string" && ci.location.trim()) {
      const needle = ci.location.trim().toLowerCase();
      const matched =
        byName.get(needle) ||
        pool.find(
          (l) =>
            needle.includes(l.name.toLowerCase()) ||
            (l.city && needle.includes(l.city.toLowerCase())) ||
            (l.regionCode && needle.includes(l.regionCode.toLowerCase()))
        );
      if (matched) {
        return {
          ...ci,
          locationId: matched.id,
          location: matched,
          exactPosition:
            ci.exactPosition || extractExactPositionFromLegacyString(ci.location),
        };
      }
    }
    if (pool.length === 0) return ci;
    const idNumMatch = ci.id.match(/(\d+)/);
    const seedNum = idNumMatch ? parseInt(idNumMatch[1], 10) : idx;
    const assigned = pool[seedNum % pool.length];
    return { ...ci, locationId: assigned.id, location: assigned };
  });
}

/**
 * Legacy ZenDev wrapper preserved for existing callers & seed compatibility.
 */
export function backfillZenDevLocations(cis: CIItem[]): CIItem[] {
  return backfillTenantLocations(cis, "ZenDev Software Technologies");
}

/**
 * Migrate tenant locations and CIs into a single normalized master-reference model:
 * - Preserves existing master records + merges tenant seed records
 * - Maps every CI to `ci.locationId` (canonical reference into master list)
 * - Creates missing master records when structured non-seed locations are encountered
 * - Routes unmatched free-text / invalid references to Unassigned (`locationId: null`)
 *   and lists them in `summary.unmatched`
 */
export function migrateTenantLocationsAndCIs(
  tenantNameOrId: string,
  existingMasterLocations: CILocation[] | null | undefined,
  rawCIs: CIItem[]
): {
  locations: CILocation[];
  cis: CIItem[];
  summary: LocationMigrationSummary;
} {
  const tenantId = normalizeTenantIdForLocations(tenantNameOrId);
  const seedList = getSeedLocationsForTenant(tenantId);
  const masterMap = new Map<string, CILocation>();

  // Seed baseline first, then overlay persisted master locations while migrating legacy parentIds (Zones & Cloud Regions)
  const seedById = new Map(seedList.map((s) => [s.id, s]));
  seedList.forEach((loc) => masterMap.set(loc.id, loc));
  if (Array.isArray(existingMasterLocations)) {
    const legacyReparentTargets = new Set([
      "loc-spz-ctry-in",
      "loc-ctry-in",
      "loc-cyc-ctry-in",
      "loc-in-bom",
      "loc-in-pnq",
      "loc-us-iad",
      "loc-us-c1",
      "loc-cloud-global",
      "loc-cyc-city-fra",
      "loc-cyc-city-bom",
      "loc-spz-city-pnq",
      "loc-spz-city-bom",
    ]);
    existingMasterLocations.forEach((loc) => {
      if (loc && loc.id && (!loc.tenantId || loc.tenantId === tenantId)) {
        const seedMatch = seedById.get(loc.id);
        let nextParentId = loc.parentId;
        if (
          seedMatch &&
          loc.parentId !== seedMatch.parentId &&
          (!loc.parentId || legacyReparentTargets.has(loc.parentId))
        ) {
          // Re-parent legacy city/cloud/remote nodes under the updated hierarchy automatically
          nextParentId = seedMatch.parentId ?? null;
        }
        masterMap.set(loc.id, {
          ...loc,
          tenantId,
          parentId: nextParentId,
          isOptional: loc.isOptional ?? seedMatch?.isOptional,
        });
      }
    });
  }

  let createdMasterCount = 0;
  let mappedCount = 0;
  let unassignedCount = 0;
  const unmatched: LocationMigrationUnmatchedItem[] = [];

  const findMasterMatch = (loc: CILocation | string): CILocation | undefined => {
    if (typeof loc !== "string") {
      if (loc.id && masterMap.has(loc.id)) return masterMap.get(loc.id);
      const normName = loc.name?.trim().toLowerCase();
      if (normName) {
        return Array.from(masterMap.values()).find(
          (m) => m.name.toLowerCase() === normName || m.code?.toLowerCase() === normName
        );
      }
      return undefined;
    }

    const trimmed = loc.trim();
    if (!trimmed || trimmed.toLowerCase() === "unassigned") return undefined;
    const lower = trimmed.toLowerCase();

    // Direct match against current tenant master list (id, code, name, path, regionCode)
    const direct = Array.from(masterMap.values()).find(
      (m) =>
        m.id.toLowerCase() === lower ||
        (m.code && m.code.toLowerCase() === lower) ||
        m.name.toLowerCase() === lower ||
        (m.regionCode && lower.includes(m.regionCode.toLowerCase()))
    );
    if (direct) return direct;

    // Known legacy alias resolution within the active tenant's catalog
    const normalizedLegacy = normalizeCILocation(trimmed);
    if (normalizedLegacy && masterMap.has(normalizedLegacy.id)) {
      return masterMap.get(normalizedLegacy.id);
    }

    return undefined;
  };

  const migratedCIs: CIItem[] = rawCIs.map((ci) => {
    // 1. Existing valid locationId in this tenant's master list
    if (ci.locationId && masterMap.has(ci.locationId)) {
      mappedCount += 1;
      const { location: _legacyLoc, ...rest } = ci;
      return {
        ...rest,
        locationId: ci.locationId,
      };
    }

    // 2. Embedded `location` object or legacy string
    if (ci.location) {
      const matched = findMasterMatch(ci.location);
      if (matched) {
        mappedCount += 1;
        const { location: _legacyLoc, ...rest } = ci;
        return {
          ...rest,
          locationId: matched.id,
          exactPosition:
            ci.exactPosition ||
            (typeof ci.location === "string"
              ? extractExactPositionFromLegacyString(ci.location)
              : undefined),
        };
      }

      // 3. Structured `CILocation` object created previously (preserve into master list)
      if (typeof ci.location !== "string" && ci.location.name?.trim()) {
        const newId = ci.location.id || `loc-migrated-${slugifyLocation(ci.location.name)}`;
        const codeBase = (ci.location.code || slugifyLocation(ci.location.name).toUpperCase().slice(0, 14)) || "LOC";
        const newMaster: CILocation = {
          ...ci.location,
          id: newId,
          tenantId,
          code: codeBase,
          status: ci.location.status || "Active",
          createdAt: ci.location.createdAt || new Date().toISOString(),
          createdBy: ci.location.createdBy || "Location Migration",
          updatedAt: new Date().toISOString(),
          updatedBy: "Location Migration",
        };
        masterMap.set(newId, newMaster);
        createdMasterCount += 1;
        mappedCount += 1;
        const { location: _legacyLoc, ...rest } = ci;
        return {
          ...rest,
          locationId: newId,
        };
      }

      // 4. Unmatched string -> Unassigned + report
      const rawText = typeof ci.location === "string" ? ci.location : ci.location.name || "";
      if (rawText.trim() && rawText.trim().toLowerCase() !== "unassigned") {
        unmatched.push({
          ciId: ci.id,
          ciName: ci.name,
          rawLocation: rawText,
        });
      }
    }

    unassignedCount += 1;
    const { location: _legacyLoc, ...rest } = ci;
    return {
      ...rest,
      locationId: null,
    };
  });

  const finalLocations = recomputeLocationPaths(Array.from(masterMap.values()));

  return {
    locations: finalLocations,
    cis: migratedCIs,
    summary: {
      tenantId,
      totalCIs: rawCIs.length,
      mappedCount,
      createdMasterCount,
      unassignedCount,
      unmatched,
      migratedAt: new Date().toISOString(),
    },
  };
}

// ---------------------------------------------------------------------------
// MASTER-AWARE CI DISPLAY & FILTERING SELECTORS
// ---------------------------------------------------------------------------

export function resolveMasterLocationFromInput(
  rawValue: string | CILocation | null | undefined,
  masterLocations: CILocation[]
): {
  location: CILocation | null;
  exactPosition?: string;
  matchedBy?: "id" | "code" | "path" | "name" | "regionCode" | "alias";
} {
  if (!rawValue) return { location: null };
  const normalizedList = recomputeLocationPaths(masterLocations);
  const byId = new Map(normalizedList.map((l) => [l.id, l]));

  if (typeof rawValue !== "string") {
    if (rawValue.id && byId.has(rawValue.id)) {
      return { location: byId.get(rawValue.id)!, matchedBy: "id" };
    }
    rawValue = rawValue.code || rawValue.path || rawValue.name || "";
  }

  const trimmed = rawValue.trim();
  if (!trimmed || trimmed.toLowerCase() === "unassigned") {
    return { location: null };
  }
  const lower = trimmed.toLowerCase();
  const compactPath = lower.replace(/\s*\/\s*/g, "/").replace(/\s*>\s*/g, "/");

  const byExactId = normalizedList.find((l) => l.id.toLowerCase() === lower);
  if (byExactId) return { location: byExactId, matchedBy: "id" };

  const byCode = normalizedList.find(
    (l) => l.code && l.code.trim().toLowerCase() === lower
  );
  if (byCode) return { location: byCode, matchedBy: "code" };

  const SHORT_CODE_ALIASES: Record<string, string> = {
    "mum-dc1": "loc-in-bom-dc1",
    "chn-hq": "loc-in-maa-office",
    "in-maa-off1": "loc-in-maa-office",
    "in-blr-dc1": "loc-in-blr-dc1",
    "global-remote": "loc-remote-cloud",
    "chennai office (hq)": "loc-in-maa-office",
    "bangalore tech hub": "loc-in-blr-dc1",
    "remote/cloud": "loc-remote-cloud",
  };
  const aliasId = SHORT_CODE_ALIASES[lower];
  if (aliasId && byId.has(aliasId)) {
    return { location: byId.get(aliasId)!, matchedBy: "alias" };
  }

  const byPath = normalizedList.find((l) => {
    if (!l.path) return false;
    const pLower = l.path.toLowerCase();
    const pCompact = pLower.replace(/\s*\/\s*/g, "/");
    return pLower === lower || pCompact === compactPath;
  });
  if (byPath) return { location: byPath, matchedBy: "path" };

  const byName = normalizedList.find((l) => l.name.trim().toLowerCase() === lower);
  if (byName) return { location: byName, matchedBy: "name" };

  const byRegionCode = normalizedList.find(
    (l) => l.regionCode && lower.includes(l.regionCode.toLowerCase())
  );
  if (byRegionCode) return { location: byRegionCode, matchedBy: "regionCode" };

  const legacyNorm = normalizeCILocation(trimmed);
  if (legacyNorm && byId.has(legacyNorm.id)) {
    return {
      location: byId.get(legacyNorm.id)!,
      exactPosition: extractExactPositionFromLegacyString(trimmed),
      matchedBy: "alias",
    };
  }

  return { location: null };
}

/**
 * Resolve the canonical `CILocation` record for a CI (or raw location reference).
 * Always prefers `ci.locationId` against `locationsById` (single source of truth).
 */
export function resolveCILocation(
  ciOrLocation?: Pick<CIItem, "locationId" | "location"> | CILocation | string | null,
  locationsById?: Map<string, CILocation>
): CILocation | null {
  if (!ciOrLocation) return null;

  if (typeof ciOrLocation === "string") {
    if (locationsById && locationsById.has(ciOrLocation)) {
      return locationsById.get(ciOrLocation) || null;
    }
    return normalizeCILocation(ciOrLocation);
  }

  // Detect CIItem shape
  if ("locationId" in ciOrLocation || ("location" in ciOrLocation && !("type" in ciOrLocation))) {
    const ci = ciOrLocation as Pick<CIItem, "locationId" | "location">;
    if (ci.locationId) {
      if (locationsById && locationsById.has(ci.locationId)) {
        return locationsById.get(ci.locationId) || null;
      }
      if (!locationsById) {
        const seedFound = Object.values(ZENDEV_LOCATIONS).find((l) => l.id === ci.locationId);
        if (seedFound) return seedFound;
      }
    }
    return normalizeCILocation(ci.location);
  }

  const loc = ciOrLocation as CILocation;
  if (locationsById && loc.id && locationsById.has(loc.id)) {
    return locationsById.get(loc.id) || null;
  }
  return normalizeCILocation(loc);
}

export function getLocationDisplayName(
  ciOrLocation?: Pick<CIItem, "locationId" | "location"> | CILocation | string | null,
  fallback = "Unassigned",
  locationsById?: Map<string, CILocation>
): string {
  const resolved = resolveCILocation(ciOrLocation, locationsById);
  return resolved ? resolved.name : fallback;
}

export function getLocationFullPath(
  ciOrLocation?: Pick<CIItem, "locationId" | "location"> | CILocation | string | null,
  fallback = "Unassigned",
  locationsById?: Map<string, CILocation>
): string {
  const resolved = resolveCILocation(ciOrLocation, locationsById);
  if (!resolved) return fallback;
  if (resolved.path) return resolved.path;

  const parts: string[] = [];
  if (resolved.country) parts.push(resolved.country);
  const mid = resolved.city || resolved.region;
  if (mid && mid !== resolved.country && mid !== resolved.name) parts.push(mid);
  parts.push(resolved.name);
  return parts.join(" > ");
}

export function getLocationSearchText(
  ciOrLocation?: Pick<CIItem, "locationId" | "location" | "exactPosition"> | CILocation | string | null,
  locationsById?: Map<string, CILocation>
): string {
  const resolved = resolveCILocation(ciOrLocation as CILocation | string | null, locationsById);
  const exactPos =
    ciOrLocation && typeof ciOrLocation === "object" && "exactPosition" in ciOrLocation
      ? ciOrLocation.exactPosition
      : undefined;
  if (!resolved && !exactPos) return "unassigned";
  return [
    resolved?.name,
    resolved?.code,
    resolved?.type,
    resolved?.path,
    resolved?.city,
    resolved?.country,
    resolved?.region,
    resolved?.regionCode,
    exactPos,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/**
 * Matches a CI against selected location IDs.
 * When `descendantsById` (or `masterLocations`) is provided, selecting a parent node
 * matches CIs directly at that node OR at any descendant location.
 */
export function matchesLocationFilter(
  ci: Pick<CIItem, "locationId" | "location">,
  selectedLocationIds: string[],
  locationsById?: Map<string, CILocation>,
  descendantsById?: Map<string, Set<string>>
): boolean {
  if (!selectedLocationIds || selectedLocationIds.length === 0) return true;
  const resolved = resolveCILocation(ci, locationsById);
  const ciLocId = ci.locationId || resolved?.id || null;

  if (!ciLocId) {
    return selectedLocationIds.includes("unassigned");
  }

  for (const selId of selectedLocationIds) {
    if (selId === "unassigned") continue;
    if (ciLocId === selId) return true;
    const descendantSet: Set<string> | undefined = descendantsById?.get(selId);
    if (descendantSet && descendantSet.has(ciLocId)) return true;
  }

  return false;
}

/**
 * Validate incoming location filter IDs strictly against the active tenant's master list & CIs.
 */
export function validateLocationIdsForTenant(
  ids: string[],
  tenantCIs: CIItem[],
  tenantMasterLocations?: CILocation[]
): string[] {
  if (!ids || ids.length === 0) return [];
  const validSet = new Set<string>();
  let hasUnassigned = false;

  if (tenantMasterLocations && tenantMasterLocations.length > 0) {
    tenantMasterLocations.forEach((l) => validSet.add(l.id));
    tenantCIs.forEach((ci) => {
      if (!ci.locationId && !normalizeCILocation(ci.location)) {
        hasUnassigned = true;
      }
    });
  } else {
    tenantCIs.forEach((ci) => {
      const norm = resolveCILocation(ci);
      if (norm) validSet.add(norm.id);
      else hasUnassigned = true;
    });
  }

  const allowUnassigned =
    Boolean(tenantMasterLocations && tenantMasterLocations.length > 0) || hasUnassigned;

  return Array.from(
    new Set(
      ids.filter(
        (id) => (id === "unassigned" && allowUnassigned) || validSet.has(id)
      )
    )
  );
}

/**
 * Build full multi-level `MasterLocationTree` from the tenant's master `CILocation[]` list,
 * rolling up CI counts from `countedCIs` so every parent includes all its descendants.
 */
export function buildMasterLocationTree(
  masterLocations: CILocation[],
  countedCIs: CIItem[] = []
): MasterLocationTree {
  const normalizedMaster = recomputeLocationPaths(masterLocations);
  const byId = new Map<string, CILocation>();
  normalizedMaster.forEach((loc) => byId.set(loc.id, loc));

  const directCountMap = new Map<string, number>();
  let unassignedCount = 0;

  countedCIs.forEach((ci) => {
    const resolved = resolveCILocation(ci, byId);
    if (!resolved || !byId.has(resolved.id)) {
      unassignedCount += 1;
      return;
    }
    directCountMap.set(resolved.id, (directCountMap.get(resolved.id) || 0) + 1);
  });

  const childrenMap = new Map<string, CILocation[]>();
  const rootsRaw: CILocation[] = [];

  normalizedMaster.forEach((loc) => {
    if (loc.parentId && byId.has(loc.parentId) && loc.parentId !== loc.id) {
      const list = childrenMap.get(loc.parentId) || [];
      list.push(loc);
      childrenMap.set(loc.parentId, list);
    } else {
      rootsRaw.push(loc);
    }
  });

  const nodesById = new Map<string, MasterLocationNode>();
  const descendantsById = new Map<string, Set<string>>();

  const buildNode = (loc: CILocation, depth: number, visited: Set<string>): MasterLocationNode => {
    visited.add(loc.id);
    const childLocs = [...(childrenMap.get(loc.id) || [])].sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    const children = childLocs
      .filter((c) => !visited.has(c.id))
      .map((c) => buildNode(c, depth + 1, new Set(visited)));

    const descendantIds: string[] = [];
    const descSet = new Set<string>();
    children.forEach((child) => {
      descendantIds.push(child.location.id, ...child.descendantIds);
      descSet.add(child.location.id);
      child.descendantIds.forEach((did) => descSet.add(did));
    });

    const directCount = directCountMap.get(loc.id) || 0;
    const totalCount =
      directCount + children.reduce((sum, child) => sum + child.totalCount, 0);

    const node: MasterLocationNode = {
      location: loc,
      depth,
      directCount,
      totalCount,
      descendantIds,
      children,
    };

    nodesById.set(loc.id, node);
    descendantsById.set(loc.id, descSet);
    return node;
  };

  const roots = [...rootsRaw]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((r) => buildNode(r, 0, new Set()));

  return {
    roots,
    byId,
    nodesById,
    descendantsById,
    validLocationIds: new Set(byId.keys()),
    unassignedCount,
  };
}

/**
 * Legacy 3-tier Country > City/Region > Site builder retained for backward compatibility.
 */
export function buildLocationHierarchyForCIs(
  tenantCIs: CIItem[],
  countedCIs: CIItem[] = tenantCIs
): TenantLocationTree {
  const leavesById = new Map<string, LocationLeafOption>();
  const countMap = new Map<string, number>();
  let unassignedCount = 0;

  tenantCIs.forEach((ci) => {
    const norm = resolveCILocation(ci);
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

  countedCIs.forEach((ci) => {
    const norm = resolveCILocation(ci);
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

// ---------------------------------------------------------------------------
// PURE MASTER LOCATION MUTATION OPERATIONS (Shared by CMDBContext & Tests)
// ---------------------------------------------------------------------------

export interface LocationDeleteImpact {
  directCIs: number;
  descendantCIs: number;
  totalAffectedCIs: number;
  childLocations: number;
}

export function getLocationDeleteImpact(
  locations: CILocation[],
  cis: CIItem[],
  locationId: string
): LocationDeleteImpact {
  const descendantIds = new Set(getDescendantLocationIds(locations, locationId));
  let directCIs = 0;
  let descendantCIs = 0;

  cis.forEach((ci) => {
    const cid = ci.locationId || resolveCILocation(ci)?.id;
    if (!cid) return;
    if (cid === locationId) directCIs += 1;
    else if (descendantIds.has(cid)) descendantCIs += 1;
  });

  return {
    directCIs,
    descendantCIs,
    totalAffectedCIs: directCIs + descendantCIs,
    childLocations: descendantIds.size,
  };
}

export function deleteLocationWithReassignPure(
  locations: CILocation[],
  cis: CIItem[],
  targetId: string,
  replacementLocationId?: string | null
): {
  success: boolean;
  blocked?: boolean;
  impact?: LocationDeleteImpact;
  error?: string;
  locations: CILocation[];
  cis: CIItem[];
  reassignedCICount: number;
  reparentedChildrenCount: number;
} {
  const target = locations.find((l) => l.id === targetId);
  if (!target) {
    return {
      success: false,
      error: "Location not found.",
      locations,
      cis,
      reassignedCICount: 0,
      reparentedChildrenCount: 0,
    };
  }

  const impact = getLocationDeleteImpact(locations, cis, targetId);
  const directChildren = locations.filter((l) => l.parentId === targetId);
  const needsReplacement = impact.totalAffectedCIs > 0 || directChildren.length > 0;

  if (needsReplacement) {
    if (!replacementLocationId) {
      return {
        success: false,
        blocked: true,
        impact,
        error: `Cannot delete '${target.name}' while it has ${impact.totalAffectedCIs} CIs or ${impact.childLocations} child locations. Choose an active replacement location first.`,
        locations,
        cis,
        reassignedCICount: 0,
        reparentedChildrenCount: 0,
      };
    }

    const replacement = locations.find((l) => l.id === replacementLocationId);
    if (!replacement) {
      return {
        success: false,
        blocked: true,
        impact,
        error: "Replacement location not found in this tenant.",
        locations,
        cis,
        reassignedCICount: 0,
        reparentedChildrenCount: 0,
      };
    }
    if ((replacement.status || "Active") !== "Active") {
      return {
        success: false,
        blocked: true,
        impact,
        error: "Replacement location must be Active.",
        locations,
        cis,
        reassignedCICount: 0,
        reparentedChildrenCount: 0,
      };
    }
    if (isDescendantOrSelf(locations, replacementLocationId, targetId)) {
      return {
        success: false,
        blocked: true,
        impact,
        error: "Replacement location cannot be the deleted location or one of its descendants.",
        locations,
        cis,
        reassignedCICount: 0,
        reparentedChildrenCount: 0,
      };
    }

    // Determine whether direct child locations can be re-parented under replacement, or if descendant CIs should also move to replacement
    const descendantIds = new Set(getDescendantLocationIds(locations, targetId));
    let canReparentAllChildren = true;
    for (const child of directChildren) {
      const allowedParents = ALLOWED_PARENTS_BY_TYPE[child.type] || [];
      if (!allowedParents.includes(replacement.type)) {
        canReparentAllChildren = false;
        break;
      }
      const depth = getLocationDepth(locations, replacement.id);
      const height = getMaxSubtreeHeight(locations, child.id);
      if (depth + height > MAX_LOCATION_DEPTH) {
        canReparentAllChildren = false;
        break;
      }
    }

    let reassignedCICount = 0;
    let reparentedChildrenCount = 0;

    if (canReparentAllChildren && directChildren.length > 0) {
      // Move direct CIs of `targetId` to `replacementLocationId`, and re-parent direct child locations to `replacementLocationId`
      const nextLocations = recomputeLocationPaths(
        locations
          .filter((l) => l.id !== targetId)
          .map((l) => {
            if (l.parentId === targetId) {
              reparentedChildrenCount += 1;
              return { ...l, parentId: replacementLocationId };
            }
            return l;
          })
      );
      const nextCIs = cis.map((ci) => {
        if (ci.locationId === targetId) {
          reassignedCICount += 1;
          const { location: _l, ...rest } = ci;
          return { ...rest, locationId: replacementLocationId };
        }
        return ci;
      });
      return {
        success: true,
        impact,
        locations: nextLocations,
        cis: nextCIs,
        reassignedCICount,
        reparentedChildrenCount,
      };
    } else {
      // Child locations cannot be nested under replacement -> move all CIs under target & descendants to replacement, and remove target + descendants
      const removeSet = new Set<string>([targetId, ...Array.from(descendantIds)]);
      const nextLocations = recomputeLocationPaths(
        locations.filter((l) => !removeSet.has(l.id))
      );
      const nextCIs = cis.map((ci) => {
        if (ci.locationId && removeSet.has(ci.locationId)) {
          reassignedCICount += 1;
          const { location: _l, ...rest } = ci;
          return { ...rest, locationId: replacementLocationId };
        }
        return ci;
      });
      return {
        success: true,
        impact,
        locations: nextLocations,
        cis: nextCIs,
        reassignedCICount,
        reparentedChildrenCount: 0,
      };
    }
  }

  // Empty leaf location -> direct delete
  return {
    success: true,
    impact,
    locations: recomputeLocationPaths(locations.filter((l) => l.id !== targetId)),
    cis,
    reassignedCICount: 0,
    reparentedChildrenCount: 0,
  };
}

// ---------------------------------------------------------------------------
// CSV IMPORT PARSING & EXPORT HELPERS
// ---------------------------------------------------------------------------

export interface LocationCSVPreviewRow {
  rowNumber: number;
  raw: Record<string, string>;
  parsed: Partial<CILocation>;
  parentCode?: string;
  valid: boolean;
  errors: string[];
}

export function exportLocationsToCSV(locations: CILocation[]): string {
  const ordered = recomputeLocationPaths(locations);
  const byId = new Map(ordered.map((l) => [l.id, l]));
  const headers = [
    "code",
    "name",
    "type",
    "parentCode",
    "status",
    "path",
    "addressLine1",
    "addressLine2",
    "city",
    "state",
    "country",
    "postalCode",
    "latitude",
    "longitude",
    "timezone",
    "cloudProvider",
    "regionCode",
    "contactName",
    "contactEmail",
    "contactPhone",
    "notes",
  ];

  const escape = (val?: string | number | null) => {
    if (val === undefined || val === null) return '""';
    return `"${String(val).replace(/"/g, '""')}"`;
  };

  const rows = ordered.map((l) => {
    const parentCode = l.parentId ? byId.get(l.parentId)?.code || "" : "";
    return [
      escape(l.code),
      escape(l.name),
      escape(l.type),
      escape(parentCode),
      escape(l.status || "Active"),
      escape(l.path),
      escape(l.addressLine1),
      escape(l.addressLine2),
      escape(l.city),
      escape(l.state),
      escape(l.country),
      escape(l.postalCode),
      escape(l.latitude ?? ""),
      escape(l.longitude ?? ""),
      escape(l.timezone),
      escape(l.cloudProvider),
      escape(l.regionCode),
      escape(l.contactName),
      escape(l.contactEmail),
      escape(l.contactPhone),
      escape(l.notes),
    ].join(",");
  });

  return "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
}

function parseCSVLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function previewLocationsCSVImport(
  csvText: string,
  existingLocations: CILocation[],
  tenantNameOrId: string
): LocationCSVPreviewRow[] {
  const tenantId = normalizeTenantIdForLocations(tenantNameOrId);
  const lines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const headers = parseCSVLine(lines[0]).map((h) => h.trim());
  const previewRows: LocationCSVPreviewRow[] = [];
  const simulatedLocations: CILocation[] = [...existingLocations];
  const codeToId = new Map<string, string>();
  existingLocations.forEach((l) => {
    if (l.code) codeToId.set(l.code.trim().toLowerCase(), l.id);
  });

  for (let i = 1; i < lines.length; i++) {
    const cells = parseCSVLine(lines[i]);
    const raw: Record<string, string> = {};
    headers.forEach((h, idx) => {
      raw[h] = cells[idx] ?? "";
    });

    const rowErrors: string[] = [];
    const code = (raw.code || "").trim();
    const name = (raw.name || "").trim();
    const typeRaw = (raw.type || "Site").trim() as CILocationType;
    const parentCode = (raw.parentCode || "").trim();
    const statusRaw = (raw.status || "Active").trim();
    const status: LocationStatus =
      statusRaw.toLowerCase() === "inactive" ? "Inactive" : "Active";

    let resolvedParentId: string | null = null;
    if (parentCode) {
      const foundParentId = codeToId.get(parentCode.toLowerCase());
      if (!foundParentId) {
        rowErrors.push(`Parent code '${parentCode}' not found in tenant or earlier CSV rows.`);
      } else {
        resolvedParentId = foundParentId;
      }
    }

    const latVal = raw.latitude ? Number(raw.latitude) : null;
    const lngVal = raw.longitude ? Number(raw.longitude) : null;
    const cloudProvider = (raw.cloudProvider || undefined) as CloudProviderType | undefined;

    const candidate: Partial<CILocation> = {
      id: `loc-imp-${slugifyLocation(code || name)}-${i}`,
      tenantId,
      code,
      name,
      type: typeRaw,
      parentId: resolvedParentId,
      status,
      addressLine1: raw.addressLine1 || undefined,
      addressLine2: raw.addressLine2 || undefined,
      city: raw.city || undefined,
      state: raw.state || undefined,
      country: raw.country || undefined,
      postalCode: raw.postalCode || undefined,
      latitude: latVal !== null && !Number.isNaN(latVal) ? latVal : null,
      longitude: lngVal !== null && !Number.isNaN(lngVal) ? lngVal : null,
      timezone: raw.timezone || undefined,
      cloudProvider,
      regionCode: raw.regionCode || undefined,
      contactName: raw.contactName || undefined,
      contactEmail: raw.contactEmail || undefined,
      contactPhone: raw.contactPhone || undefined,
      notes: raw.notes || undefined,
    };

    if (rowErrors.length === 0) {
      const validation = validateLocationInput(candidate, simulatedLocations);
      if (!validation.valid) {
        rowErrors.push(...Object.values(validation.errors));
      } else {
        const finalized = candidate as CILocation;
        simulatedLocations.push(finalized);
        if (code) codeToId.set(code.toLowerCase(), finalized.id);
      }
    }

    previewRows.push({
      rowNumber: i + 1,
      raw,
      parsed: candidate,
      parentCode: parentCode || undefined,
      valid: rowErrors.length === 0,
      errors: rowErrors,
    });
  }

  return previewRows;
}
