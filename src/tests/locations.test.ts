/**
 * Tenant-Scoped Location Hierarchy & Filter Verification Suite
 */

import chooseCyData from "../data/tenants/CMP_1009_CHOOSECY.json";
import spaceZenData from "../data/tenants/CMP_1015_SPACEZEN.json";
import zendevData from "../data/tenants/CMP_1001_ZENDEV.json";
import {
  backfillZenDevLocations,
  buildLocationHierarchyForCIs,
  buildMasterLocationTree,
  deleteLocationWithReassignPure,
  getLocationDisplayName,
  getLocationFullPath,
  getSeedLocationsForTenant,
  matchesLocationFilter,
  migrateTenantLocationsAndCIs,
  normalizeCILocation,
  previewLocationsCSVImport,
  recomputeLocationPaths,
  validateLocationIdsForTenant,
  validateLocationInput,
  ZENDEV_LOCATIONS,
} from "../lib/cmdb/locations";
import { INITIAL_CIS } from "../services/mock-data";
import { getDashboardMetrics } from "../lib/dashboard/metrics";
import { can } from "../lib/rbac/policy";
import { PERMISSIONS } from "../lib/rbac/permissions";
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
  locationId: undefined,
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

// ---------------------------------------------------------------------------
// 7. Master Location Migration, Rename/Move Propagation & Unmatched Reporting
// ---------------------------------------------------------------------------
const rawWithUnmatched: CIItem[] = [
  ...zenDevCombined.slice(0, 5),
  {
    ...zenDevCombined[0],
    id: "CI-MIG-RACK",
    name: "equinix-rack-test",
    locationId: undefined,
    exactPosition: undefined,
    location: "Equinix DC1 - Cage 14 - Rack 02",
  },
  {
    ...zenDevCombined[0],
    id: "CI-MIG-UNK",
    name: "legacy-mars-orbital-node",
    locationId: undefined,
    exactPosition: undefined,
    location: "Unknown Mars Outpost 9",
  },
];

const migrationResult = migrateTenantLocationsAndCIs(
  "ZenDev Software Technologies",
  undefined,
  rawWithUnmatched
);
const migratedRackCi = migrationResult.cis.find((c) => c.id === "CI-MIG-RACK")!;
const migratedUnkCi = migrationResult.cis.find((c) => c.id === "CI-MIG-UNK")!;

assert(
  migrationResult.summary.totalCIs === rawWithUnmatched.length &&
    migratedRackCi.locationId === ZENDEV_LOCATIONS.EQUINIX_DC1.id &&
    migratedRackCi.exactPosition === "Cage 14 - Rack 02" &&
    migratedUnkCi.locationId === null &&
    migrationResult.summary.unmatched.some((u) => u.ciId === "CI-MIG-UNK"),
  "2.1 Migration links CIs to locationId, extracts exactPosition, and reports unmatched strings as Unassigned",
  {
    rackLocationId: migratedRackCi.locationId,
    exactPosition: migratedRackCi.exactPosition,
    unmatchedCount: migrationResult.summary.unmatched.length,
  }
);

// ---------------------------------------------------------------------------
// 8. Hierarchy Validation (Region-to-Rack 9 levels, Cycles, Duplicate Codes, Lat/Lng)
// ---------------------------------------------------------------------------
const zenMaster = migrationResult.locations;
const invalidParentCheck = validateLocationInput(
  { name: "Bad Rack", code: "BAD-RACK", type: "Rack", parentId: "loc-ctry-in" },
  zenMaster
);
const duplicateCodeCheck = validateLocationInput(
  { name: "Dup Code", code: "in-bom-dc1", type: "Site", parentId: "loc-in-bom" },
  zenMaster
);
const cycleCheck = validateLocationInput(
  {
    name: "Asia Pacific",
    code: "REG-APAC",
    type: "Region",
    parentId: "loc-in-bom-dc1",
  },
  zenMaster,
  "loc-reg-apac"
);
const latLngCheck = validateLocationInput(
  {
    name: "Valid Lat Check",
    code: "IN-BLR-EDGE1",
    type: "Site",
    parentId: "loc-in-blr",
    latitude: 120,
    longitude: -200,
  },
  zenMaster
);
const validRackDepth9 = zenMaster.find((l) => l.id === "loc-in-bom-dc1-rack12");

assert(
  !invalidParentCheck.valid &&
    Boolean(invalidParentCheck.errors.parentId) &&
    !duplicateCodeCheck.valid &&
    Boolean(duplicateCodeCheck.errors.code) &&
    !cycleCheck.valid &&
    Boolean(cycleCheck.errors.parentId) &&
    !latLngCheck.valid &&
    Boolean(latLngCheck.errors.latitude) &&
    Boolean(latLngCheck.errors.longitude) &&
    Boolean(validRackDepth9?.path?.includes("Asia Pacific / India / West India / Mumbai / Mumbai DC1 / Block A (Core Hall) / Floor 2 / Server Room 2A / Rack R12")),
  "2.2 Enforces valid parent nesting, unique codes, cycle prevention, lat/lng bounds, and 9-level Region-to-Rack path",
  {
    rackPath: validRackDepth9?.path,
  }
);

// ---------------------------------------------------------------------------
// 9. Rename & Move Propagation + Parent Filter Matches Descendants
// ---------------------------------------------------------------------------
const renamedAndMoved = recomputeLocationPaths(
  zenMaster.map((l) => {
    if (l.id === "loc-in-bom-dc1") {
      return { ...l, name: "Mumbai Core DC1" };
    }
    if (l.id === "loc-in-bom-dc1-rack12") {
      // Move Rack R12 to Chennai Office directly (still valid Site-level parent for Rack)
      return { ...l, parentId: "loc-in-maa-office" };
    }
    return l;
  })
);
const renamedMap = new Map(renamedAndMoved.map((l) => [l.id, l]));
const mumbaiTestCi = migrationResult.cis.find(
  (c) => c.locationId === "loc-in-bom-dc1"
)!;
const rackTestCi: CIItem = {
  ...mumbaiTestCi,
  id: "CI-RACK-TEST",
  locationId: "loc-in-bom-dc1-rack12",
};
const updatedTree = buildMasterLocationTree(renamedAndMoved, [mumbaiTestCi, rackTestCi]);
const southIndiaNode = updatedTree.nodesById.get("loc-zone-in-south");

assert(
  getLocationDisplayName(mumbaiTestCi, "Unassigned", renamedMap) === "Mumbai Core DC1" &&
    getLocationFullPath(rackTestCi, "Unassigned", renamedMap).includes("Chennai Office / Rack R12") &&
    matchesLocationFilter(rackTestCi, ["loc-zone-in-south"], updatedTree.byId, updatedTree.descendantsById) &&
    southIndiaNode?.totalCount === 1,
  "2.3 Renaming/moving master locations propagates to CIs, descendant paths, and parent rollup counts",
  {
    renamedCiDisplay: getLocationDisplayName(mumbaiTestCi, "Unassigned", renamedMap),
    movedRackPath: getLocationFullPath(rackTestCi, "Unassigned", renamedMap),
    southIndiaRollup: southIndiaNode?.totalCount,
  }
);

// ---------------------------------------------------------------------------
// 10. Delete Blocked Until Reassigned (with Impact + Child/CI Migration)
// ---------------------------------------------------------------------------
const blockedDelete = deleteLocationWithReassignPure(
  zenMaster,
  migrationResult.cis,
  "loc-us-iad-dc1"
);
const executedDelete = deleteLocationWithReassignPure(
  zenMaster,
  migrationResult.cis,
  "loc-us-iad-dc1",
  "loc-in-blr-dc1"
);

assert(
  !blockedDelete.success &&
    blockedDelete.blocked === true &&
    (blockedDelete.impact?.totalAffectedCIs ?? 0) > 0 &&
    executedDelete.success &&
    !executedDelete.locations.some((l) => l.id === "loc-us-iad-dc1") &&
    executedDelete.cis.find((c) => c.id === "CI-MIG-RACK")?.locationId === "loc-in-blr-dc1",
  "2.4 Deleting an in-use location is blocked until replacement is provided, then reassigns CIs cleanly",
  {
    blockedImpact: blockedDelete.impact,
    reassignedCount: executedDelete.reassignedCICount,
    newCiLoc: executedDelete.cis.find((c) => c.id === "CI-MIG-RACK")?.locationId,
  }
);

// ---------------------------------------------------------------------------
// 11. CSV Bulk Import Validation Preview
// ---------------------------------------------------------------------------
const csvSample = [
  "code,name,type,parentCode,status,city,country",
  "IN-MAA-DC2,Chennai DC2,Data Center,CITY-IN-MAA,Active,Chennai,India",
  "IN-BOM-DC1,Duplicate Code Row,Data Center,CITY-IN-BOM,Active,Mumbai,India",
  "ORPHAN-1,Missing Parent Row,Rack,NO-SUCH-PARENT,Active,,India",
].join("\n");
const csvPreview = previewLocationsCSVImport(csvSample, zenMaster, "CMP_1001_ZENDEV");

assert(
  csvPreview.length === 3 &&
    csvPreview[0].valid === true &&
    csvPreview[1].valid === false &&
    csvPreview[2].valid === false,
  "2.5 CSV bulk import preview validates valid rows and flags duplicate codes / missing parents",
  {
    validRows: csvPreview.filter((r) => r.valid).length,
    errorRows: csvPreview.filter((r) => !r.valid).length,
  }
);

// ---------------------------------------------------------------------------
// 12. Tenant Master Seeds & RBAC Location Permissions
// ---------------------------------------------------------------------------
const chooseMaster = getSeedLocationsForTenant("Choose My Career");
const spaceMaster = getSeedLocationsForTenant("SpaceZen LLC");

const adminDecision = can(
  {
    id: "U-ADM",
    name: "Sarah Jenkins",
    email: "sarah@zendev.io",
    role: "CMDB Administrator",
    tenantId: "CMP_1001_ZENDEV",
    tenantName: "ZenDev Software Technologies",
    groups: [],
    services: [],
  },
  PERMISSIONS.LOCATION_MANAGE
);
const stewardViewDecision = can(
  {
    id: "U-STW",
    name: "Elena Rostova",
    email: "elena@zendev.io",
    role: "Data Steward",
    tenantId: "CMP_1001_ZENDEV",
    tenantName: "ZenDev Software Technologies",
    groups: [],
    services: [],
  },
  PERMISSIONS.LOCATION_VIEW
);
const stewardManageDecision = can(
  {
    id: "U-STW",
    name: "Elena Rostova",
    email: "elena@zendev.io",
    role: "Data Steward",
    tenantId: "CMP_1001_ZENDEV",
    tenantName: "ZenDev Software Technologies",
    groups: [],
    services: [],
  },
  PERMISSIONS.LOCATION_MANAGE
);

assert(
  chooseMaster.some((l) => l.name.includes("Hyderabad")) &&
    chooseMaster.some((l) => l.id === "loc-uk-lon-hub") &&
    spaceMaster.some((l) => l.name.includes("Singapore")) &&
    spaceMaster.some((l) => l.id === "loc-us-cos-dc1") &&
    !chooseMaster.some((l) => l.id === "loc-in-bom-dc1") &&
    adminDecision.allowed &&
    stewardViewDecision.allowed &&
    !stewardManageDecision.allowed,
  "2.6 Multi-tenant master seeds stay isolated and RBAC enforces location.view vs location.manage",
  {
    chooseCount: chooseMaster.length,
    spaceCount: spaceMaster.length,
    adminCanManage: adminDecision.allowed,
    stewardCanView: stewardViewDecision.allowed,
    stewardCanManage: stewardManageDecision.allowed,
  }
);

console.log("================================================================================");
console.log(`Location Test Results: ${passed} Passed, ${failed} Failed`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
