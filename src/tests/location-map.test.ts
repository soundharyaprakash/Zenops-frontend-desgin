/**
 * ZenOps Location Mini-Map Projection, Clustering & Picker Model Verification Suite
 */

import {
  clusterMarkers,
  computeBoundsViewBox,
  projectLatLng,
  WORLD_VIEWBOX_HEIGHT,
  WORLD_VIEWBOX_WIDTH,
} from "../lib/location/mapProjection";
import {
  buildMasterLocationTree,
  getSeedLocationsForTenant,
} from "../lib/cmdb/locations";
import {
  buildLocationMapData,
  buildLocationPickerGroups,
  flattenPickerRows,
} from "../lib/locations/pickerModel";
import { INITIAL_CIS } from "../services/mock-data";

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, details?: unknown) {
  if (cond) {
    passed++;
    console.log(`[✓ PASS] ${name}`);
    if (details) console.log(`       Details: ${JSON.stringify(details)}`);
  } else {
    failed++;
    console.error(`[✗ FAIL] ${name}`);
    if (details) console.error(`       Details: ${JSON.stringify(details)}`);
  }
}

console.log("================================================================================");
console.log("        ZenOps Location Mini-Map Projection & Picker Sync Test Suite");
console.log("================================================================================");

// 1. Equirectangular projection (lat/lng -> x/y) & bounds fit
const origin = projectLatLng(0, 0);
const chennai = projectLatLng(13.0827, 80.2707);
const bounds = computeBoundsViewBox([
  { lat: 13.0827, lng: 80.2707 },
  { lat: 12.9716, lng: 77.5946 },
]);
assert(
  origin.x === WORLD_VIEWBOX_WIDTH / 2 &&
    origin.y === WORLD_VIEWBOX_HEIGHT / 2 &&
    chennai.x > origin.x &&
    chennai.y < origin.y &&
    bounds.width < WORLD_VIEWBOX_WIDTH &&
    bounds.x >= 0 &&
    bounds.y >= 0,
  "1. mapProjection maps (0,0) to center, Chennai to NE quadrant, and computes bounded viewBox",
  { origin, chennai, bounds }
);

// 2. Clustering overlapping markers
const sampleMarkers = [
  { id: "maa", lat: 13.0827, lng: 80.2707, ciCount: 4 },
  { id: "blr", lat: 12.9716, lng: 77.5946, ciCount: 3 },
  { id: "nyc", lat: 40.7128, lng: -74.006, ciCount: 5 },
];
const worldClusters = clusterMarkers(sampleMarkers, { zoom: 1, thresholdPx: 14 });
const zoomedClusters = clusterMarkers(sampleMarkers, { zoom: 5, thresholdPx: 14 });
const southIndiaCluster = worldClusters.find((c) => c.isCluster);
assert(
  worldClusters.length === 2 &&
    Boolean(southIndiaCluster) &&
    southIndiaCluster?.count === 2 &&
    southIndiaCluster?.totalCiCount === 7 &&
    zoomedClusters.length === 3 &&
    zoomedClusters.every((c) => !c.isCluster),
  "2. clusterMarkers merges nearby points at world zoom and separates them when zoomed in",
  { worldCount: worldClusters.length, zoomedCount: zoomedClusters.length }
);

// 3. pickerModel exposes same IDs and CI counts as the list
const seedLocs = getSeedLocationsForTenant("ZenDev Software Technologies");
const tree = buildMasterLocationTree(seedLocs, INITIAL_CIS);
const listRows = flattenPickerRows(
  buildLocationPickerGroups(tree, { tab: "sites", searchQuery: "", hideEmpty: false })
);
const mapData = buildLocationMapData(tree, { tab: "sites", searchQuery: "", hideEmpty: false });
const listCountById = new Map(listRows.map((r) => [r.id, r.ciCount]));
const allMarkersMatchList = mapData.markers.every(
  (m) => listCountById.has(m.id) && listCountById.get(m.id) === m.ciCount
);
assert(
  mapData.markers.length > 0 && allMarkersMatchList,
  "3. buildLocationMapData exposes identical IDs and ciCounts as the picker list",
  { markerCount: mapData.markers.length, listCount: listRows.length }
);

// 4. Hide empty and search filtering affect markers
const withOptionalEmpty = buildLocationMapData(tree, {
  tab: "sites",
  searchQuery: "",
  hideEmpty: false,
});
const withoutOptionalEmpty = buildLocationMapData(tree, {
  tab: "sites",
  searchQuery: "",
  hideEmpty: true,
});
const searchChennai = buildLocationMapData(tree, {
  tab: "sites",
  searchQuery: "Chennai",
  hideEmpty: false,
});
const matchingChennai = searchChennai.markers.filter((m) => m.matchesSearch);
const nonMatchingChennai = searchChennai.markers.filter((m) => !m.matchesSearch);
assert(
  withoutOptionalEmpty.markers.length <= withOptionalEmpty.markers.length &&
    matchingChennai.some((m) => m.name.toLowerCase().includes("chennai")) &&
    nonMatchingChennai.length > 0,
  "4. Hide empty and searchQuery filter markers accurately",
  {
    allMarkers: withOptionalEmpty.markers.length,
    hideEmptyMarkers: withoutOptionalEmpty.markers.length,
    chennaiMatches: matchingChennai.length,
  }
);

// 5. Locations without coordinates are excluded from map markers but kept in list/unmappedChips
const hasRemoteInMarkers = mapData.markers.some(
  (m) => m.id === "loc-remote-cloud" || m.id === "unassigned"
);
const hasRemoteInList = listRows.some(
  (r) => r.id === "loc-remote-cloud" || r.id === "unassigned"
);
const hasUnmappedChips = mapData.unmappedChips.some(
  (c) => c.id === "loc-remote-cloud" || c.id === "unassigned"
);
assert(
  !hasRemoteInMarkers && hasRemoteInList && hasUnmappedChips,
  "5. Locations without coordinates (Remote, Unassigned) are excluded from map markers but remain in list & chips",
  {
    hasRemoteInMarkers,
    hasRemoteInList,
    chipIds: mapData.unmappedChips.map((c) => c.id),
  }
);

console.log("================================================================================");
console.log(`Location Map Test Results: ${passed} Passed, ${failed} Failed`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
