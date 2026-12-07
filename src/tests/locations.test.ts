/**
 * Tenant-Scoped Location Hierarchy & Filter Verification Suite
 */

import chooseCyData from "../data/tenants/CMP_1009_CHOOSECY.json";
import spaceZenData from "../data/tenants/CMP_1015_SPACEZEN.json";
import zendevData from "../data/tenants/CMP_1001_ZENDEV.json";
import {
  backfillTenantLocations,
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
  resolveMasterLocationFromInput,
  validateLocationIdsForTenant,
  validateLocationInput,
  ZENDEV_LOCATIONS,
} from "../lib/cmdb/locations";
import { INITIAL_CIS } from "../services/mock-data";
import { getDashboardMetrics } from "../lib/dashboard/metrics";
import { enrichAndReconcileTasks } from "../lib/governance/dataQuality";
import { matchScopeCIs, formatScopeSummary } from "../lib/attestation/selectors";
import { reconcileRecords } from "../lib/cmdb/reconcileEngine";
import { INITIAL_RECONCILIATION_RULES, INITIAL_DISCOVERY_SOURCES } from "../services/mock-data";
import { can } from "../lib/rbac/policy";
import { PERMISSIONS } from "../lib/rbac/permissions";
import {
  buildLocationPickerGroups,
  canShowManageLocationLinks,
  flattenPickerRows,
  formatLocationPickerTrigger,
  getInitialTabForSelection,
} from "../lib/locations/pickerModel";
import { CIItem, CILocation } from "../types/cmdb";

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

// ---------------------------------------------------------------------------
// 13. Gap Check Extensions: Indian Zones, Re-parent Migration & Cloud Regions
// ---------------------------------------------------------------------------
const legacySpacePreZone: CILocation[] = [
  { id: "loc-spz-reg-apac", name: "Asia Pacific", code: "SPZ-REG-APAC", type: "Region", parentId: null },
  { id: "loc-spz-ctry-in", name: "India", code: "SPZ-IN", type: "Country", parentId: "loc-spz-reg-apac", country: "India" },
  { id: "loc-spz-city-pnq", name: "Pune", code: "SPZ-CITY-PNQ", type: "City", parentId: "loc-spz-ctry-in", city: "Pune" },
  { id: "loc-spz-azure-central-india", name: "Azure Central India", code: "SPZ-AZ-CIN", type: "Cloud Region", parentId: "loc-spz-city-pnq" },
];
const reparentedSpace = migrateTenantLocationsAndCIs("SpaceZen LLC", legacySpacePreZone, spaceZenCIs);
const reparentedPune = reparentedSpace.locations.find((l) => l.id === "loc-spz-city-pnq");
const reparentedAzure = reparentedSpace.locations.find((l) => l.id === "loc-spz-azure-central-india");

const hasAllFourIndiaZones = (locs: CILocation[]) => {
  const names = new Set(locs.filter((l) => l.type === "Zone").map((l) => l.name));
  return (
    names.has("South India") &&
    names.has("West India") &&
    names.has("North India") &&
    names.has("East India")
  );
};

assert(
  hasAllFourIndiaZones(zenMaster) &&
    hasAllFourIndiaZones(chooseMaster) &&
    hasAllFourIndiaZones(reparentedSpace.locations) &&
    reparentedPune?.parentId === "loc-spz-zone-in-w" &&
    reparentedAzure?.parentId === "loc-spz-reg-cloud" &&
    zenMaster.some((l) => l.name === "Cloud Regions" && l.type === "Region") &&
    zenMaster.some((l) => l.name === "Kochi" && l.parentId === "loc-zone-in-south") &&
    zenMaster.some((l) => l.name === "Delhi NCR" && l.parentId === "loc-zone-in-north") &&
    zenMaster.some((l) => l.name === "Kolkata" && l.parentId === "loc-zone-in-east"),
  "3.1 Indian Zones seeded across all tenants, cities re-parented via migration, and Cloud Regions grouped",
  {
    reparentedPuneParent: reparentedPune?.parentId,
    reparentedAzureParent: reparentedAzure?.parentId,
  }
);

// ---------------------------------------------------------------------------
// 14. CSV Location Resolution by Code/Path + Unmatched -> Null
// ---------------------------------------------------------------------------
const byCodeRes = resolveMasterLocationFromInput("IN-BOM-DC1", zenMaster);
const byPathRes = resolveMasterLocationFromInput(
  "Asia Pacific / India / South India / Chennai / Chennai Office",
  zenMaster
);
const unmatchedRes = resolveMasterLocationFromInput("NonExistent Lunar DC", zenMaster);

assert(
  byCodeRes.location?.id === "loc-in-bom-dc1" &&
    byCodeRes.matchedBy === "code" &&
    byPathRes.location?.id === "loc-in-maa-office" &&
    byPathRes.matchedBy === "path" &&
    unmatchedRes.location === null,
  "3.2 CSV/discovery location resolver maps by code and full path and returns null on unmatched",
  {
    byCodeId: byCodeRes.location?.id,
    byPathId: byPathRes.location?.id,
  }
);

// ---------------------------------------------------------------------------
// 15. Data Quality Missing Location, Attestation by Location & Reconcile Mapping
// ---------------------------------------------------------------------------
const unlocatedCI: CIItem = {
  ...INITIAL_CIS[0],
  id: "CI-NO-LOC-99",
  name: "unlocated-worker-99",
  locationId: null,
  location: undefined,
};
const dqTasksWithMissingLoc = enrichAndReconcileTasks([], [unlocatedCI]);
const missingLocTask = dqTasksWithMissingLoc.find((t) => t.issueType === "Missing Location");
const resolvedTasksAfterFix = enrichAndReconcileTasks(dqTasksWithMissingLoc, [
  { ...unlocatedCI, locationId: "loc-in-maa-office" },
]);
const resolvedLocTask = resolvedTasksAfterFix.find((t) => t.issueType === "Missing Location");

const southIndiaAttestScope = {
  tenantId: "CMP_1001_ZENDEV",
  ciClasses: [],
  environments: [],
  excludeLifecycle: ["Retired"],
  locationIds: ["loc-zone-in-south"],
};
const southIndiaMatchedCIs = matchScopeCIs(southIndiaAttestScope, migrationResult.cis, zenMaster);
const scopeText = formatScopeSummary(southIndiaAttestScope, zenMaster);

const recLocTest = reconcileRecords(
  [
    {
      name: "rec-matched-bom",
      ciClass: "Server/VM",
      location: "IN-BOM-DC1",
      serialNumber: "REC-LOC-001",
    },
    {
      name: "rec-unmatched-mars",
      ciClass: "Server/VM",
      location: "Mars Habitat 4",
      serialNumber: "REC-LOC-002",
    },
  ],
  INITIAL_RECONCILIATION_RULES,
  migrationResult.cis,
  {
    discoverySources: INITIAL_DISCOVERY_SOURCES,
    locations: zenMaster,
  }
);

assert(
  missingLocTask !== undefined &&
    missingLocTask.status === "Pending" &&
    resolvedLocTask?.status === "Auto-resolved" &&
    southIndiaMatchedCIs.every((c) => c.locationId === "loc-in-maa-office" || c.locationId === "loc-in-blr-dc1") &&
    scopeText.includes("South India") &&
    recLocTest.toCreate.find((c) => c.proposedCI.name === "rec-matched-bom")?.proposedCI.locationId === "loc-in-bom-dc1" &&
    recLocTest.conflicts.some((c) => c.issueType === "Missing Location" && c.incomingValue === "Mars Habitat 4"),
  "3.3 Data Quality missing-location detection, Attestation by-location scope, and Discovery location mapping work end-to-end",
  {
    dqPending: missingLocTask?.id,
    dqResolvedStatus: resolvedLocTask?.status,
    southIndiaMatchedCount: southIndiaMatchedCIs.length,
    recConflicts: recLocTest.conflicts.length,
  }
);

// ---------------------------------------------------------------------------
// 16. Performance Benchmark with 3,250 CIs
// ---------------------------------------------------------------------------
const largeDataset: CIItem[] = Array.from({ length: 3250 }, (_, idx) => {
  const base = migrationResult.cis[idx % migrationResult.cis.length];
  return {
    ...base,
    id: `CI-PERF-${idx}`,
    name: `perf-node-${idx}`,
  };
});
const tStart = Date.now();
const perfTree = buildMasterLocationTree(zenMaster, largeDataset);
const perfFiltered = largeDataset.filter((c) =>
  matchesLocationFilter(c, ["loc-ctry-in"], perfTree.byId, perfTree.descendantsById)
);
const elapsedMs = Date.now() - tStart;

assert(
  perfFiltered.length > 0 && elapsedMs < 250,
  "3.4 Filtering & tree rollup for 3,250 CIs executes cleanly under budget",
  { datasetSize: largeDataset.length, matched: perfFiltered.length, elapsedMs }
);

// ---------------------------------------------------------------------------
// 17. AWS-Style LocationPicker Model: Grouping, Sort, Search, Tabs, Optional, RBAC, Labels
// ---------------------------------------------------------------------------
const zenPickerTree = buildMasterLocationTree(zenMaster, migrationResult.cis);
const choosePickerTree = buildMasterLocationTree(chooseMaster, chooseCyCIs);

const zenSitesGroups = buildLocationPickerGroups(zenPickerTree, { tab: "sites" });
const zenCloudGroups = buildLocationPickerGroups(zenPickerTree, { tab: "cloud" });
const chooseSitesGroups = buildLocationPickerGroups(choosePickerTree, { tab: "sites" });
const chooseCloudGroups = buildLocationPickerGroups(choosePickerTree, { tab: "cloud" });

const zenFlatSites = flattenPickerRows(zenSitesGroups);
const zenFlatCloud = flattenPickerRows(zenCloudGroups);

const expectedSiteCodes = [
  "CHN-HQ", "CHN-DC1", "BLR-OFC", "BLR-DC1", "HYD-OFC",
  "MUM-DC1", "MUM-DC2", "MUM-OFC", "PUN-OFC", "GGN-OFC",
  "NDA-DC1", "KOL-OFC", "SIN-DC1", "TYO-OFC", "SYD-OFC",
  "DXB-OFC", "LON-OFC", "NYC-OFC", "USE-DC", "TOR-OFC",
  "REMOTE", "UNASSIGNED",
];
const presentSiteCodes = new Set(zenFlatSites.map((r) => r.code));
const allSiteCodesPresent = expectedSiteCodes.every((c) => presentSiteCodes.has(c));

const expectedCloudCodes = [
  "ap-south-1", "ap-south-2", "ap-southeast-1", "us-east-1",
  "centralindia", "southindia", "asia-south1", "asia-south2",
];
const presentCloudCodes = new Set(zenFlatCloud.map((r) => r.code));
const allCloudCodesPresent = expectedCloudCodes.every((c) => presentCloudCodes.has(c));

assert(
  zenSitesGroups.map((g) => g.label).join("|") ===
    "Asia Pacific (APAC)|Middle East & Europe (EMEA)|Americas|Other" &&
    !chooseSitesGroups.some((g) => g.label === "Americas") &&
    zenCloudGroups.map((g) => g.label).join("|") === "AWS|Azure|GCP" &&
    chooseCloudGroups.length === 1 &&
    chooseCloudGroups[0].label === "AWS" &&
    allSiteCodesPresent &&
    allCloudCodesPresent,
  "4.1 LocationPicker groups APAC/EMEA/Americas/Other + AWS/Azure/GCP, hides empty tenant groups, and seeds all codes",
  {
    zenSiteGroups: zenSitesGroups.map((g) => g.label),
    chooseSiteGroups: chooseSitesGroups.map((g) => g.label),
    chooseCloudGroups: chooseCloudGroups.map((g) => g.label),
  }
);

// 4.2 Alphabetical sorting inside groups/cities/providers
const apacGroup = zenSitesGroups.find((g) => g.id === "apac")!;
const southIndiaSection = apacGroup.subSections.find((s) => s.subLabel === "India · South India")!;
const southCityNames = southIndiaSection.rows.filter((r) => r.isCity).map((r) => r.name);
const chennaiSiteNames = southIndiaSection.rows
  .filter((r) => r.indentLevel === 1 && (r.code === "CHN-HQ" || r.code === "CHN-DC1"))
  .map((r) => r.name);
const awsNames = zenCloudGroups.find((g) => g.id === "aws")!.subSections[0].rows.map((r) => r.name);

assert(
  southCityNames.join(",") === "Bangalore,Chennai,Coimbatore,Hyderabad,Kochi" &&
    chennaiSiteNames.join(",") === "Chennai DC1 (Siruseri),Chennai Office (HQ)" &&
    awsNames.join(",") === "Hyderabad,Mumbai,N. Virginia,Singapore",
  "4.2 Rows inside sub-sections, cities, and cloud providers are sorted alphabetically",
  { southCityNames, chennaiSiteNames, awsNames }
);

// 4.3 Search filtering & empty state
const searchChennai = flattenPickerRows(
  buildLocationPickerGroups(zenPickerTree, { tab: "sites", searchQuery: "CHN-DC1" })
);
const searchCloud = flattenPickerRows(
  buildLocationPickerGroups(zenPickerTree, { tab: "cloud", searchQuery: "ap-south-1" })
);
const searchEmpty = buildLocationPickerGroups(zenPickerTree, { tab: "sites", searchQuery: "zzznomatch" });

assert(
  searchChennai.some((r) => r.code === "CHN-DC1") &&
    searchCloud.length === 1 &&
    searchCloud[0].code === "ap-south-1" &&
    searchEmpty.length === 0,
  "4.3 Search filters by name/code/regionCode across Sites & Cloud Regions and produces empty state on miss",
  {
    searchChennaiCodes: searchChennai.map((r) => r.code),
    searchCloudCodes: searchCloud.map((r) => r.code),
  }
);

// 4.4 Parent -> descendants selection + tab switching + optional entries + Hide empty
const chennaiCityCIs = [
  { ...INITIAL_CIS[0], id: "CI-MAA-HQ", locationId: "loc-in-maa-office" },
  { ...INITIAL_CIS[0], id: "CI-MAA-DC1", locationId: "loc-in-maa-dc1" },
  { ...INITIAL_CIS[0], id: "CI-COK-1", locationId: "loc-in-cok" },
];
const chennaiMatched = chennaiCityCIs.filter((ci) =>
  matchesLocationFilter(ci, ["loc-in-maa"], zenPickerTree.byId, zenPickerTree.descendantsById)
);

const treeWithKochiCI = buildMasterLocationTree(zenMaster, [chennaiCityCIs[2]]);
const sitesShownNormally = flattenPickerRows(
  buildLocationPickerGroups(zenPickerTree, { tab: "sites", hideEmpty: false })
);
const sitesHideEmptyZero = flattenPickerRows(
  buildLocationPickerGroups(zenPickerTree, { tab: "sites", hideEmpty: true })
);
const sitesHideEmptyWithKochi = flattenPickerRows(
  buildLocationPickerGroups(treeWithKochiCI, { tab: "sites", hideEmpty: true })
);

assert(
  chennaiMatched.length === 2 &&
    getInitialTabForSelection(["loc-aws-ap-south-1"], zenPickerTree) === "cloud" &&
    getInitialTabForSelection(["loc-in-maa"], zenPickerTree) === "sites" &&
    sitesShownNormally.some((r) => r.id === "loc-in-cok") &&
    sitesShownNormally.some((r) => r.id === "loc-in-cjb") &&
    sitesShownNormally.some((r) => r.id === "loc-in-ixc") &&
    !sitesHideEmptyZero.some((r) => r.id === "loc-in-cok") &&
    !sitesHideEmptyZero.some((r) => r.id === "loc-in-cjb") &&
    !sitesHideEmptyZero.some((r) => r.id === "loc-in-ixc") &&
    sitesHideEmptyWithKochi.some((r) => r.id === "loc-in-cok") &&
    !sitesHideEmptyWithKochi.some((r) => r.id === "loc-in-cjb"),
  "4.4 Selecting city matches all descendant sites, tab switching detects cloud/site, and Hide empty hides only 0-CI optional entries",
  {
    chennaiMatchedIds: chennaiMatched.map((c) => c.id),
  }
);

// 4.5 Trigger label formatting & RBAC Manage Links check
const labelAll = formatLocationPickerTrigger([], zenPickerTree).label;
const labelChennai = formatLocationPickerTrigger(["loc-in-maa"], zenPickerTree).label;
const labelAws = formatLocationPickerTrigger(["loc-aws-ap-south-1"], zenPickerTree).label;
const labelAzure = formatLocationPickerTrigger(["loc-azure-central-india"], zenPickerTree).label;
const labelUnassigned = formatLocationPickerTrigger(["unassigned"], zenPickerTree).label;

assert(
  labelAll === "All locations" &&
    labelChennai === "South India (Chennai)" &&
    labelAws === "Cloud Regions (ap-south-1)" &&
    labelAzure === "Cloud Regions (centralindia)" &&
    labelUnassigned === "Other (Unassigned)" &&
    canShowManageLocationLinks("CMDB Administrator") === true &&
    canShowManageLocationLinks("Data Steward") === false &&
    canShowManageLocationLinks("Auditor") === false,
  "4.5 Trigger label formatting (<Parent> (<Selected>) / All locations) and RBAC hide of Manage links work accurately",
  { labelAll, labelChennai, labelAws, labelAzure, labelUnassigned }
);

// ---------------------------------------------------------------------------
// 18. Non-ZenDev Backfill Isolation (CMP_1009_CHOOSECY & CMP_1015_SPACEZEN)
// ---------------------------------------------------------------------------
const zenDevLocIdSet = new Set(getSeedLocationsForTenant("CMP_1001_ZENDEV").map((l) => l.id));
const chooseSeedIdSet = new Set(getSeedLocationsForTenant("CMP_1009_CHOOSECY").map((l) => l.id));
const spaceSeedIdSet = new Set(getSeedLocationsForTenant("CMP_1015_SPACEZEN").map((l) => l.id));

const chooseSyntheticUnlocated: CIItem[] = [
  ...(chooseCyData as unknown as CIItem[]),
  {
    ...(chooseCyData[0] as unknown as CIItem),
    id: "CI-CCY-SYNTH-01",
    name: "ccy-unlocated-test-01",
    locationId: null,
    location: undefined,
  },
  {
    ...(chooseCyData[0] as unknown as CIItem),
    id: "CI-CCY-SYNTH-02",
    name: "ccy-legacy-test-02",
    locationId: undefined,
    location: "Unknown Legacy DC",
  },
];

const spaceSyntheticUnlocated: CIItem[] = [
  ...(spaceZenData as unknown as CIItem[]),
  {
    ...(spaceZenData[0] as unknown as CIItem),
    id: "CI-SPZ-SYNTH-01",
    name: "spz-unlocated-test-01",
    locationId: null,
    location: undefined,
  },
  {
    ...(spaceZenData[0] as unknown as CIItem),
    id: "CI-SPZ-SYNTH-02",
    name: "spz-legacy-test-02",
    locationId: undefined,
    location: "Unknown Legacy DC",
  },
];

const backfilledChoose = backfillTenantLocations(chooseSyntheticUnlocated, "CMP_1009_CHOOSECY");
const backfilledSpace = backfillTenantLocations(spaceSyntheticUnlocated, "CMP_1015_SPACEZEN");

const chooseHasZenLocation = backfilledChoose.some(
  (ci) =>
    Boolean(ci.locationId && zenDevLocIdSet.has(ci.locationId)) ||
    (ci.location && typeof ci.location !== "string" && zenDevLocIdSet.has(ci.location.id))
);
const spaceHasZenLocation = backfilledSpace.some(
  (ci) =>
    Boolean(ci.locationId && zenDevLocIdSet.has(ci.locationId)) ||
    (ci.location && typeof ci.location !== "string" && zenDevLocIdSet.has(ci.location.id))
);
const chooseAllBelongToTenant = backfilledChoose.every(
  (ci) => Boolean(ci.locationId && chooseSeedIdSet.has(ci.locationId))
);
const spaceAllBelongToTenant = backfilledSpace.every(
  (ci) => Boolean(ci.locationId && spaceSeedIdSet.has(ci.locationId))
);

assert(
  !chooseHasZenLocation &&
    !spaceHasZenLocation &&
    chooseAllBelongToTenant &&
    spaceAllBelongToTenant,
  "4.6 Generic location backfill for CMP_1009_CHOOSECY & CMP_1015_SPACEZEN never assigns ZenDev locations",
  {
    chooseCount: backfilledChoose.length,
    spaceCount: backfilledSpace.length,
    chooseHasZenLocation,
    spaceHasZenLocation,
  }
);

console.log("================================================================================");
console.log(`Location Test Results: ${passed} Passed, ${failed} Failed`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
