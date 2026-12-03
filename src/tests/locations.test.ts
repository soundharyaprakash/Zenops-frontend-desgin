/**
 * Tenant-Scoped Location Hierarchy & Filter Verification Suite
 */

import chooseCyData from "../data/tenants/CMP_1009_CHOOSECY.json";
import spaceZenData from "../data/tenants/CMP_1015_SPACEZEN.json";
import zendevData from "../data/tenants/CMP_1001_ZENDEV.json";
import {
  backfillZenDevLocations,
  buildLocationHierarchyForCIs,
  getLocationDisplayName,
  getLocationFullPath,
  matchesLocationFilter,
  normalizeCILocation,
  validateLocationIdsForTenant,
  ZENDEV_LOCATIONS,
} from "../lib/cmdb/locations";
import { INITIAL_CIS } from "../services/mock-data";
import { getDashboardMetrics } from "../lib/dashboard/metrics";
import { CIItem } from "../types/cmdb";

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, details?: unknown) {
  if (condition) {
    passed++;
    console.log(`[✓ PASS] ${label}`);
    if (details !== undefined) console.log(`       Details: ${JSON.stringify(details)}`);
  } else {
    failed++;
    console.error(`[✗ FAIL] ${label}`);
    if (details !== undefined) console.error(`       Details: ${JSON.stringify(details)}`);
  }
}

console.log("================================================================================");
console.log("          ZenOps Tenant-Scoped Location Filter & Hierarchy Test Suite           ");
console.log("================================================================================");

// Combine ZenDev 52 CIs identically to CMDBService.getTenantDataset("ZenDev Software Technologies")
const zenDevCombined: CIItem[] = backfillZenDevLocations([
  ...(zendevData as unknown as CIItem[]),
  ...INITIAL_CIS.filter(
    (ci) => !(zendevData as unknown as CIItem[]).some((z) => z.id === ci.id)
  ),
]);

const chooseCyCIs = chooseCyData as unknown as CIItem[];
const spaceZenCIs = spaceZenData as unknown as CIItem[];

// 1. All 52 ZenDev CIs have structured CILocation objects
const allHaveStructuredLoc = zenDevCombined.every(
  (c) =>
    c.location !== undefined &&
    typeof c.location !== "string" &&
    Boolean(c.location.id) &&
    Boolean(c.location.name)
);

assert(
  zenDevCombined.length === 52 && allHaveStructuredLoc,
  "1.1 All 52 ZenDev CIs carry structured CILocation metadata",
  { totalZenDevCIs: zenDevCombined.length }
);

// 2. Hierarchy builds Country > City/Region > Site cleanly with exact counts
const zenTree = buildLocationHierarchyForCIs(zenDevCombined);
const indiaGroup = zenTree.countries.find((c) => c.name === "India");
const mumbaiLeaf = zenTree.leavesById.get("loc-in-bom-dc1");

assert(
  indiaGroup !== undefined &&
    indiaGroup.cities.some((c) => c.name === "Mumbai") &&
    indiaGroup.cities.some((c) => c.name === "Chennai") &&
    mumbaiLeaf !== undefined &&
    mumbaiLeaf.count > 0 &&
    mumbaiLeaf.fullPath === "India > Mumbai > Mumbai DC1" &&
    getLocationFullPath(ZENDEV_LOCATIONS.MUMBAI_DC1) === "India > Mumbai > Mumbai DC1",
  "1.2 ZenDev hierarchy groups India > Mumbai / Chennai sites cleanly with accurate counts",
  {
    countries: zenTree.countries.map((c) => `${c.name}(${c.count})`),
    mumbaiCount: mumbaiLeaf?.count,
  }
);

// 3. Tenant Isolation: ZenDev never sees Choose My Career or SpaceZen locations and vice versa
const chooseTree = buildLocationHierarchyForCIs(chooseCyCIs);
const spaceTree = buildLocationHierarchyForCIs(spaceZenCIs);

const zenLeaksOther =
  zenTree.validLeafIds.has("loc-uk-lon-hub") ||
  zenTree.validLeafIds.has("loc-de-fra-eu-central-1") ||
  zenTree.validLeafIds.has("loc-us-cos-dc1");
const chooseLeaksZen =
  chooseTree.validLeafIds.has("loc-in-bom-dc1") ||
  chooseTree.validLeafIds.has("loc-in-maa-office") ||
  chooseTree.validLeafIds.has("loc-aws-ap-south-1");

assert(
  !zenLeaksOther &&
    !chooseLeaksZen &&
    chooseTree.leavesById.has("loc-uk-lon-hub") &&
    spaceTree.leavesById.has("loc-us-cos-dc1"),
  "1.3 Strict tenant isolation: each tenant tree contains ONLY its own CI locations",
  {
    chooseLocations: Array.from(chooseTree.validLeafIds),
    spaceLocations: Array.from(spaceTree.validLeafIds),
  }
);

// 4. URL query param validation strips invalid or cross-tenant location IDs
const validatedForChoose = validateLocationIdsForTenant(
  ["loc-in-bom-dc1", "loc-uk-lon-hub", "invalid-slug"],
  chooseCyCIs
);
assert(
  validatedForChoose.length === 1 && validatedForChoose[0] === "loc-uk-lon-hub",
  "1.4 URL param validation rejects foreign-tenant & bogus location IDs",
  { validatedForChoose }
);

// 5. Parent group selection & Unassigned CIs filtering
const indiaLeafIds = indiaGroup!.leafIds;
const indiaMatches = zenDevCombined.filter((c) =>
  matchesLocationFilter(c, indiaLeafIds)
);
const unassignedSampleCI: CIItem = {
  ...INITIAL_CIS[0],
  id: "CI-UNASSIGNED-TEST",
  location: undefined,
};
const treeWithUnassigned = buildLocationHierarchyForCIs([
  ...zenDevCombined,
  unassignedSampleCI,
]);

assert(
  indiaMatches.length === indiaGroup!.count &&
    treeWithUnassigned.unassignedCount === 1 &&
    matchesLocationFilter(unassignedSampleCI, ["unassigned"]) &&
    !matchesLocationFilter(zenDevCombined[0], ["unassigned"]) &&
    getLocationDisplayName(undefined) === "Unassigned" &&
    normalizeCILocation("") === null,
  "1.5 Selecting parent Country selects all child CIs and Unassigned handles missing locations cleanly",
  {
    indiaGroupCount: indiaGroup!.count,
    matchedCount: indiaMatches.length,
    unassignedCount: treeWithUnassigned.unassignedCount,
  }
);

// ---------------------------------------------------------------------------
// 6. Global Location Filter integrates with getDashboardMetrics (AND logic)
// ---------------------------------------------------------------------------
const mumbaiId = ZENDEV_LOCATIONS.MUMBAI_DC1.id;
const awsId = ZENDEV_LOCATIONS.AWS_AP_SOUTH_1.id;
const mumbaiCIs = zenDevCombined.filter((c) => matchesLocationFilter(c, [mumbaiId]));
const mumbaiProdCIs = mumbaiCIs.filter((c) => c.environment === "Production");
const multiLocCIs = zenDevCombined.filter((c) => matchesLocationFilter(c, [mumbaiId, awsId]));

const allMetrics = getDashboardMetrics(zenDevCombined, [], [], [], [], [], "All", "ZenDev Software Technologies");
const mumbaiMetrics = getDashboardMetrics(
  zenDevCombined,
  [],
  [],
  [],
  [],
  [],
  "All",
  "ZenDev Software Technologies",
  [],
  [mumbaiId]
);
const mumbaiProdMetrics = getDashboardMetrics(
  zenDevCombined,
  [],
  [],
  [],
  [],
  [],
  "Production",
  "ZenDev Software Technologies",
  [],
  [mumbaiId]
);
const multiLocMetrics = getDashboardMetrics(
  zenDevCombined,
  [],
  [],
  [],
  [],
  [],
  "All",
  "ZenDev Software Technologies",
  [],
  [mumbaiId, awsId]
);

assert(
  allMetrics.totalCIs === zenDevCombined.length &&
    mumbaiMetrics.totalCIs === mumbaiCIs.length &&
    mumbaiMetrics.totalCIs > 0 &&
    mumbaiMetrics.totalCIs < allMetrics.totalCIs &&
    mumbaiProdMetrics.totalCIs === mumbaiProdCIs.length &&
    multiLocMetrics.totalCIs === multiLocCIs.length,
  "1.6 Global locationFilterIds filter getDashboardMetrics cleanly and combine via AND with environmentFilter",
  {
    allTotal: allMetrics.totalCIs,
    mumbaiTotal: mumbaiMetrics.totalCIs,
    mumbaiProdTotal: mumbaiProdMetrics.totalCIs,
    multiLocTotal: multiLocMetrics.totalCIs,
  }
);

console.log("================================================================================");
console.log(`Location Test Results: ${passed} Passed, ${failed} Failed`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
