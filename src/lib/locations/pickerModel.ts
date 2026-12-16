import { CILocation, CILocationType, UserRole } from "../../types/cmdb";
import { MasterLocationNode, MasterLocationTree } from "../cmdb/locations";
import { can, UserContext } from "../rbac";
import { PERMISSIONS } from "../rbac/permissions";

export type LocationPickerTab = "sites" | "cloud";

export interface PickerRow {
  id: string;
  name: string;
  code: string;
  triggerDisplayName: string;
  parentLabel: string;
  type: CILocationType | "Unassigned";
  indentLevel: 0 | 1 | 2;
  ciCount: number;
  isOptional: boolean;
  isCity: boolean;
  subGroupLabel?: string;
  searchText: string;
}

export interface PickerSubSection {
  id: string;
  subLabel?: string;
  rows: PickerRow[];
}

export interface PickerGroup {
  id: string;
  label: string;
  subSections: PickerSubSection[];
}

export interface BuildPickerDataOptions {
  tab: LocationPickerTab;
  searchQuery?: string;
  hideEmpty?: boolean;
}

const DISPLAY_NAME_OVERRIDES: Record<string, string> = {
  "loc-in-maa-office": "Chennai Office (HQ)",
  "loc-remote-cloud": "Remote / Work From Home",
};

const DISPLAY_CODE_OVERRIDES: Record<string, string> = {
  "loc-in-bom-dc1": "MUM-DC1",
  "loc-in-maa-office": "CHN-HQ",
  "loc-remote-cloud": "REMOTE",
  "loc-cyc-remote": "REMOTE",
  "loc-spz-remote": "REMOTE",
};

const DISPLAY_COUNTRY_OVERRIDES: Record<string, string> = {
  "United States": "USA",
  "United Kingdom": "UK",
};

const SUB_SITE_TYPES = new Set<CILocationType>([
  "Building",
  "Floor",
  "Room",
  "Rack",
]);

function normalizeCountryDisplay(country?: string): string {
  if (!country) return "";
  return DISPLAY_COUNTRY_OVERRIDES[country] || country;
}

export function getPickerDisplayName(loc: CILocation): string {
  if (DISPLAY_NAME_OVERRIDES[loc.id]) {
    return DISPLAY_NAME_OVERRIDES[loc.id];
  }
  if (loc.type === "Cloud Region") {
    if (loc.cloudProvider === "Azure") {
      return loc.name.replace(/^Azure\s+/i, "").trim();
    }
    if (loc.city) {
      return loc.city;
    }
    return loc.name.replace(/^(AWS|GCP|Azure)\s+/i, "").trim();
  }
  return loc.name;
}

export function getPickerDisplayCode(loc: CILocation): string {
  if (DISPLAY_CODE_OVERRIDES[loc.id]) {
    return DISPLAY_CODE_OVERRIDES[loc.id];
  }
  if (loc.type === "Cloud Region") {
    return (loc.regionCode || loc.code || loc.name).trim();
  }
  return (loc.code || "").trim();
}

function buildRowSearchText(loc: CILocation, displayName: string, displayCode: string, subLabel?: string): string {
  return [
    displayName,
    loc.name,
    displayCode,
    loc.code,
    loc.city,
    loc.country,
    normalizeCountryDisplay(loc.country),
    loc.region,
    loc.regionCode,
    loc.cloudProvider,
    loc.path,
    subLabel,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function resolveRegionBucket(node: MasterLocationNode, byId: Map<string, CILocation>): "apac" | "emea" | "americas" | "other" {
  let curr: CILocation | undefined = node.location;
  const visited = new Set<string>();
  const chainNames: string[] = [];

  while (curr && !visited.has(curr.id)) {
    visited.add(curr.id);
    chainNames.push(curr.name.toLowerCase());
    if (curr.region) chainNames.push(curr.region.toLowerCase());
    if (curr.country) chainNames.push(curr.country.toLowerCase());
    curr = curr.parentId ? byId.get(curr.parentId) : undefined;
  }

  const joined = chainNames.join(" ");
  if (joined.includes("asia pacific") || joined.includes("apac") || joined.includes("india") || joined.includes("singapore") || joined.includes("japan") || joined.includes("australia")) {
    return "apac";
  }
  if (joined.includes("middle east") || joined.includes("europe") || joined.includes("emea") || joined.includes("uae") || joined.includes("united kingdom") || /\buk\b/.test(joined) || joined.includes("germany")) {
    return "emea";
  }
  if (joined.includes("north america") || joined.includes("americas") || joined.includes("united states") || /\busa\b/.test(joined) || joined.includes("canada")) {
    return "americas";
  }
  return "other";
}

function getZoneOrCountryLabel(loc: CILocation, byId: Map<string, CILocation>): string | undefined {
  const chain: CILocation[] = [];
  const visited = new Set<string>();
  let curr: CILocation | undefined = loc;
  while (curr && !visited.has(curr.id)) {
    visited.add(curr.id);
    chain.unshift(curr);
    curr = curr.parentId ? byId.get(curr.parentId) : undefined;
  }

  const countryNode = chain.find((n) => n.type === "Country");
  const zoneNode = chain.find((n) => n.type === "Zone");
  const countryLabel = normalizeCountryDisplay(countryNode?.name || loc.country);

  if (zoneNode && countryNode) {
    if (countryLabel === "USA") {
      return "USA";
    }
    return `${countryLabel} · ${zoneNode.name}`;
  }
  return countryLabel || undefined;
}

function makeSiteRow(
  node: MasterLocationNode,
  byId: Map<string, CILocation>,
  indentLevel: 0 | 1 | 2,
  subLabel?: string
): PickerRow {
  const loc = node.location;
  const name = getPickerDisplayName(loc);
  const code = getPickerDisplayCode(loc);
  const parentLoc = loc.parentId ? byId.get(loc.parentId) : undefined;
  const parentLabel =
    loc.type === "Remote"
      ? "Other"
      : parentLoc
      ? normalizeCountryDisplay(parentLoc.name)
      : subLabel || "Locations";

  return {
    id: loc.id,
    name,
    code,
    triggerDisplayName: name,
    parentLabel,
    type: loc.type,
    indentLevel,
    ciCount: node.totalCount,
    isOptional: Boolean(loc.isOptional),
    isCity: loc.type === "City",
    subGroupLabel: subLabel,
    searchText: buildRowSearchText(loc, name, code, subLabel),
  };
}

function makeCloudRow(node: MasterLocationNode): PickerRow {
  const loc = node.location;
  const name = getPickerDisplayName(loc);
  const code = getPickerDisplayCode(loc);
  return {
    id: loc.id,
    name,
    code,
    triggerDisplayName: code,
    parentLabel: "Cloud Regions",
    type: loc.type,
    indentLevel: 0,
    ciCount: node.totalCount,
    isOptional: Boolean(loc.isOptional),
    isCity: false,
    subGroupLabel: loc.cloudProvider || "Cloud",
    searchText: buildRowSearchText(loc, name, code, loc.cloudProvider),
  };
}

function sortByName<T extends { name: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.name.localeCompare(b.name));
}

function shouldKeepRow(row: PickerRow, hideEmpty: boolean): boolean {
  if (hideEmpty && row.isOptional && row.ciCount === 0) {
    return false;
  }
  return true;
}

/**
 * Collects site-level & city-level rows cleanly grouped for the Sites tab.
 * Deeper sub-site nodes (Building/Floor/Room/Rack) only surface when actively searched.
 */
function buildSitesGroups(
  tree: MasterLocationTree,
  query: string,
  hideEmpty: boolean
): PickerGroup[] {
  const buckets: Record<"apac" | "emea" | "americas", Map<string, PickerRow[]>> = {
    apac: new Map(),
    emea: new Map(),
    americas: new Map(),
  };
  const otherRows: PickerRow[] = [];

  const pushToSubSection = (
    bucketKey: "apac" | "emea" | "americas",
    subLabel: string,
    rows: PickerRow[]
  ) => {
    const existing = buckets[bucketKey].get(subLabel) || [];
    buckets[bucketKey].set(subLabel, [...existing, ...rows]);
  };

  const collectSiteDescendants = (
    node: MasterLocationNode,
    subLabel: string | undefined,
    indent: 1 | 2
  ): PickerRow[] => {
    const rows: PickerRow[] = [];
    const sortedChildren = [...node.children].sort((a, b) =>
      getPickerDisplayName(a.location).localeCompare(getPickerDisplayName(b.location))
    );

    for (const child of sortedChildren) {
      if (child.location.type === "Cloud Region") continue;
      if (SUB_SITE_TYPES.has(child.location.type)) {
        if (query) {
          const row = makeSiteRow(child, tree.byId, 2, subLabel);
          if (row.searchText.includes(query) && shouldKeepRow(row, hideEmpty)) {
            rows.push(row);
          }
          rows.push(...collectSiteDescendants(child, subLabel, 2));
        }
        continue;
      }

      const row = makeSiteRow(child, tree.byId, indent, subLabel);
      const deeper = collectSiteDescendants(child, subLabel, 2);
      if (query) {
        const selfMatch = row.searchText.includes(query);
        if ((selfMatch || deeper.length > 0) && shouldKeepRow(row, hideEmpty)) {
          rows.push(row);
          if (selfMatch) {
            // When searching for e.g. a site, show matching sub-sites if any; otherwise just the site
            rows.push(...deeper);
          } else {
            rows.push(...deeper);
          }
        }
      } else if (shouldKeepRow(row, hideEmpty)) {
        rows.push(row);
      }
    }
    return rows;
  };

  const processNodeInRegion = (
    node: MasterLocationNode,
    bucketKey: "apac" | "emea" | "americas"
  ) => {
    const loc = node.location;
    if (loc.type === "Cloud Region") return;
    if (loc.type === "Remote") {
      const remoteRow = makeSiteRow(node, tree.byId, 0, "Other");
      if ((!query || remoteRow.searchText.includes(query)) && shouldKeepRow(remoteRow, hideEmpty)) {
        otherRows.push(remoteRow);
      }
      return;
    }

    if (loc.type === "Region" || loc.type === "Country" || loc.type === "Zone") {
      const sortedChildren = [...node.children].sort((a, b) =>
        getPickerDisplayName(a.location).localeCompare(getPickerDisplayName(b.location))
      );
      for (const child of sortedChildren) {
        processNodeInRegion(child, bucketKey);
      }
      return;
    }

    const subLabel = getZoneOrCountryLabel(loc, tree.byId) || "Locations";

    if (loc.type === "City") {
      const cityRow = makeSiteRow(node, tree.byId, 0, subLabel);
      if (!shouldKeepRow(cityRow, hideEmpty)) return;

      if (query) {
        const cityMatches = cityRow.searchText.includes(query);
        const childRows = collectSiteDescendants(node, subLabel, 1);
        const matchingChildren = cityMatches
          ? node.children
              .filter((c) => c.location.type !== "Cloud Region" && !SUB_SITE_TYPES.has(c.location.type))
              .sort((a, b) =>
                getPickerDisplayName(a.location).localeCompare(getPickerDisplayName(b.location))
              )
              .map((c) => makeSiteRow(c, tree.byId, 1, subLabel))
              .filter((r) => shouldKeepRow(r, hideEmpty))
          : childRows;

        if (cityMatches || matchingChildren.length > 0) {
          pushToSubSection(bucketKey, subLabel, [cityRow, ...matchingChildren]);
        }
      } else {
        const directSites = node.children
          .filter((c) => c.location.type !== "Cloud Region" && !SUB_SITE_TYPES.has(c.location.type))
          .sort((a, b) =>
            getPickerDisplayName(a.location).localeCompare(getPickerDisplayName(b.location))
          )
          .map((c) => makeSiteRow(c, tree.byId, 1, subLabel))
          .filter((r) => shouldKeepRow(r, hideEmpty));

        pushToSubSection(bucketKey, subLabel, [cityRow, ...directSites]);
      }
      return;
    }

    // Direct site under Country or Zone (e.g. Singapore DC1, Tokyo Office, New York Office)
    const siteRow = makeSiteRow(node, tree.byId, 0, subLabel);
    if (!shouldKeepRow(siteRow, hideEmpty)) return;

    if (query) {
      const selfMatches = siteRow.searchText.includes(query);
      const deeper = collectSiteDescendants(node, subLabel, 2);
      if (selfMatches || deeper.length > 0) {
        pushToSubSection(bucketKey, subLabel, [siteRow, ...deeper]);
      }
    } else {
      pushToSubSection(bucketKey, subLabel, [siteRow]);
    }
  };

  for (const root of tree.roots) {
    if (root.location.type === "Remote") {
      const remoteRow = makeSiteRow(root, tree.byId, 0, "Other");
      if ((!query || remoteRow.searchText.includes(query)) && shouldKeepRow(remoteRow, hideEmpty)) {
        otherRows.push(remoteRow);
      }
      continue;
    }
    if (root.location.type === "Cloud Region") continue;

    const bucket = resolveRegionBucket(root, tree.byId);
    if (bucket === "other") {
      const row = makeSiteRow(root, tree.byId, 0, "Other");
      if ((!query || row.searchText.includes(query)) && shouldKeepRow(row, hideEmpty)) {
        otherRows.push(row);
      }
    } else {
      processNodeInRegion(root, bucket);
    }
  }

  // Always offer Unassigned in "Other" group
  const unassignedRow: PickerRow = {
    id: "unassigned",
    name: "Unassigned",
    code: "UNASSIGNED",
    triggerDisplayName: "Unassigned",
    parentLabel: "Other",
    type: "Unassigned",
    indentLevel: 0,
    ciCount: tree.unassignedCount,
    isOptional: false,
    isCity: false,
    subGroupLabel: "Other",
    searchText: "unassigned no location none",
  };
  if (!query || unassignedRow.searchText.includes(query)) {
    otherRows.push(unassignedRow);
  }

  const orderRegionMap = (
    bucket: Map<string, PickerRow[]>,
    preferredOrder: string[]
  ): PickerSubSection[] => {
    const keys = Array.from(bucket.keys()).sort((a, b) => {
      const ia = preferredOrder.indexOf(a);
      const ib = preferredOrder.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

    return keys
      .map((k) => {
        const rows = bucket.get(k) || [];
        // Keep city + its indented sites grouped together, while sorting top-level rows alphabetically
        const clustered: PickerRow[][] = [];
        let currentCluster: PickerRow[] | null = null;
        for (const r of rows) {
          if (r.indentLevel === 0) {
            currentCluster = [r];
            clustered.push(currentCluster);
          } else if (currentCluster) {
            currentCluster.push(r);
          } else {
            clustered.push([r]);
          }
        }
        clustered.sort((ca, cb) => ca[0].name.localeCompare(cb[0].name));
        return {
          id: k.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          subLabel: k,
          rows: clustered.flat(),
        };
      })
      .filter((sec) => sec.rows.length > 0);
  };

  const groups: PickerGroup[] = [
    {
      id: "apac",
      label: "Asia Pacific (APAC)",
      subSections: orderRegionMap(buckets.apac, [
        "India · South India",
        "India · West India",
        "India · North India",
        "India · East India",
        "Singapore",
        "Japan",
        "Australia",
      ]),
    },
    {
      id: "emea",
      label: "Middle East & Europe (EMEA)",
      subSections: orderRegionMap(buckets.emea, ["UAE", "UK", "Germany"]),
    },
    {
      id: "americas",
      label: "Americas",
      subSections: orderRegionMap(buckets.americas, ["USA", "Canada"]),
    },
    {
      id: "other",
      label: "Other",
      subSections:
        otherRows.length > 0
          ? [{ id: "other-rows", rows: sortByName(otherRows) }]
          : [],
    },
  ];

  return groups.filter((g) => g.subSections.length > 0);
}

function buildCloudGroups(tree: MasterLocationTree, query: string): PickerGroup[] {
  const providerOrder = ["AWS", "Azure", "GCP", "Other"];
  const byProvider = new Map<string, PickerRow[]>();

  tree.nodesById.forEach((node) => {
    if (node.location.type !== "Cloud Region") return;
    const row = makeCloudRow(node);
    if (query && !row.searchText.includes(query)) return;
    const provider = node.location.cloudProvider || "Other";
    const list = byProvider.get(provider) || [];
    list.push(row);
    byProvider.set(provider, list);
  });

  return providerOrder
    .filter((p) => (byProvider.get(p)?.length || 0) > 0)
    .map((provider) => ({
      id: provider.toLowerCase(),
      label: provider === "Other" ? "Other Cloud" : provider,
      subSections: [
        {
          id: `${provider.toLowerCase()}-regions`,
          rows: sortByName(byProvider.get(provider) || []),
        },
      ],
    }));
}

export function buildLocationPickerGroups(
  tree: MasterLocationTree,
  options: BuildPickerDataOptions
): PickerGroup[] {
  const query = (options.searchQuery || "").trim().toLowerCase();
  if (options.tab === "cloud") {
    return buildCloudGroups(tree, query);
  }
  return buildSitesGroups(tree, query, Boolean(options.hideEmpty));
}

export function flattenPickerRows(groups: PickerGroup[]): PickerRow[] {
  const rows: PickerRow[] = [];
  for (const g of groups) {
    for (const s of g.subSections) {
      rows.push(...s.rows);
    }
  }
  return rows;
}

export function getInitialTabForSelection(
  selectedIds: string[],
  tree: MasterLocationTree
): LocationPickerTab {
  if (selectedIds.length === 0) return "sites";
  const first = tree.byId.get(selectedIds[0]);
  return first?.type === "Cloud Region" ? "cloud" : "sites";
}

export function formatLocationPickerTrigger(
  selectedIds: string[],
  tree: MasterLocationTree
): { label: string; tooltip: string } {
  if (!selectedIds || selectedIds.length === 0) {
    return {
      label: "All locations",
      tooltip: "Filter workspace by Location",
    };
  }

  if (selectedIds.length === 1) {
    const onlyId = selectedIds[0];
    if (onlyId === "unassigned") {
      return {
        label: "Other (Unassigned)",
        tooltip: "Other > Unassigned",
      };
    }

    const loc = tree.byId.get(onlyId);
    if (!loc) {
      return { label: onlyId, tooltip: onlyId };
    }

    if (loc.type === "Cloud Region") {
      const code = getPickerDisplayCode(loc);
      return {
        label: `Cloud Regions (${code})`,
        tooltip: `${loc.cloudProvider || "Cloud"} · ${getPickerDisplayName(loc)} (${code})`,
      };
    }

    if (loc.type === "Remote") {
      const displayName = getPickerDisplayName(loc);
      return {
        label: `Other (${displayName})`,
        tooltip: `Other > ${displayName}`,
      };
    }

    const displayName = getPickerDisplayName(loc);
    const parentLoc = loc.parentId ? tree.byId.get(loc.parentId) : undefined;
    const parentLabel = parentLoc ? normalizeCountryDisplay(parentLoc.name) : "";

    return {
      label: parentLabel ? `${parentLabel} (${displayName})` : displayName,
      tooltip: loc.path || displayName,
    };
  }

  const firstLoc = tree.byId.get(selectedIds[0]);
  const firstName =
    selectedIds[0] === "unassigned"
      ? "Unassigned"
      : firstLoc
      ? getPickerDisplayName(firstLoc)
      : selectedIds[0];

  return {
    label: `${selectedIds.length} locations`,
    tooltip: `${firstName} (+${selectedIds.length - 1} more)`,
  };
}

export function canShowManageLocationLinks(
  userOrRole: UserContext | UserRole | string
): boolean {
  const user: UserContext =
    typeof userOrRole === "string"
      ? {
          id: "U-LOC-CHECK",
          name: "RBAC Check",
          email: "rbac@zenops.local",
          role: userOrRole as UserRole,
          tenantId: "CMP_1001_ZENDEV",
          tenantName: "ZenDev Software Technologies",
          groups: [],
          services: [],
        }
      : userOrRole;
  return can(user, PERMISSIONS.LOCATION_MANAGE).allowed;
}

export interface MapLocationPoint {
  id: string;
  name: string;
  code: string;
  lat: number;
  lng: number;
  ciCount: number;
  parentChain: string[];
  type: CILocationType | "Unassigned";
  cloudProvider?: string;
  matchesSearch: boolean;
}

export interface UnmappedLocationChip {
  id: string;
  name: string;
  code: string;
  ciCount: number;
  matchesSearch: boolean;
}

export interface LocationMapData {
  markers: MapLocationPoint[];
  unmappedChips: UnmappedLocationChip[];
}

function getParentChain(
  locId: string,
  byId: Map<string, CILocation>
): string[] {
  const chain: string[] = [];
  const seen = new Set<string>([locId]);
  let curr = byId.get(locId);
  while (curr && curr.parentId) {
    if (seen.has(curr.parentId)) break;
    seen.add(curr.parentId);
    chain.push(curr.parentId);
    curr = byId.get(curr.parentId);
  }
  return chain;
}

function isValidCoordinatePair(
  lat: number | null | undefined,
  lng: number | null | undefined
): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Exposes map-ready markers and unmapped chips directly from the same
 * picker groups that feed the list, ensuring list and map never disagree.
 */
export function buildLocationMapData(
  tree: MasterLocationTree,
  options: BuildPickerDataOptions
): LocationMapData {
  const { tab, searchQuery = "", hideEmpty = false } = options;
  const trimmedQuery = searchQuery.trim();

  const baseGroups = buildLocationPickerGroups(tree, {
    tab,
    searchQuery: "",
    hideEmpty,
  });
  const baseRows = flattenPickerRows(baseGroups);

  const matchedIds = trimmedQuery
    ? new Set(
        flattenPickerRows(
          buildLocationPickerGroups(tree, {
            tab,
            searchQuery: trimmedQuery,
            hideEmpty,
          })
        ).map((r) => r.id)
      )
    : null;

  const markers: MapLocationPoint[] = [];
  const unmappedChips: UnmappedLocationChip[] = [];
  const seenIds = new Set<string>();

  for (const row of baseRows) {
    if (seenIds.has(row.id)) continue;
    seenIds.add(row.id);

    const loc = tree.byId.get(row.id);
    const matchesSearch = matchedIds ? matchedIds.has(row.id) : true;

    if (
      loc &&
      isValidCoordinatePair(loc.latitude, loc.longitude) &&
      typeof loc.longitude === "number"
    ) {
      markers.push({
        id: row.id,
        name: row.name,
        code: row.code,
        lat: loc.latitude,
        lng: loc.longitude,
        ciCount: row.ciCount,
        parentChain: getParentChain(row.id, tree.byId),
        type: row.type,
        cloudProvider: loc.cloudProvider,
        matchesSearch,
      });
    } else if (row.type === "Remote" || row.type === "Unassigned") {
      unmappedChips.push({
        id: row.id,
        name: row.name === "Remote / Work From Home" ? "Remote" : row.name,
        code: row.code,
        ciCount: row.ciCount,
        matchesSearch,
      });
    }
  }

  return { markers, unmappedChips };
}

