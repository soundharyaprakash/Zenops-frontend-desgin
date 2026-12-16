/**
 * ZenOps CI-Scoped Topology (getCiRelationships) Verification Suite
 */

import { getCiRelationships } from "../lib/topology/getCiRelationships";
import type { CIItem, CIRelationship } from "../types/cmdb";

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

function makeCi(
  id: string,
  name: string,
  ciClass: CIItem["ciClass"] = "Application",
  company = "ZenDev Software Technologies",
  companyId = "CMP_1001_ZENDEV"
): CIItem {
  return {
    id,
    name,
    ciClass,
    description: name,
    lifecycleStatus: "Live",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "Sarah Jenkins",
    supportGroup: "Platform Ops",
    vendor: "Internal",
    manufacturer: "ZenOps",
    model: "v1",
    serialNumber: `SN-${id}`,
    assetTag: `AT-${id}`,
    locationId: "LOC-1",
    costCenter: "CC-01",
    installDate: "2025-01-01",
    warrantyEnd: "2028-01-01",
    dataClassification: "Internal",
    complianceFlags: [],
    identificationKeys: {},
    discoverySource: "Manual",
    firstDiscovered: "2025-01-01T00:00:00Z",
    lastDiscovered: "2026-12-01T00:00:00Z",
    lastVerified: "2026-12-01T00:00:00Z",
    sourceRanking: 5,
    trustScore: 90,
    scoreComponents: {
      completeness: 90,
      freshness: 90,
      accuracy: 90,
      reconciliation: 90,
    },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    company,
    company_id: companyId,
    createdAt: "2025-01-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  };
}

function makeRel(
  id: string,
  parent: CIItem,
  child: CIItem,
  relationshipType: CIRelationship["relationshipType"] = "Depends on"
): CIRelationship {
  return {
    id,
    parentCiId: parent.id,
    parentCiName: parent.name,
    parentCiClass: parent.ciClass,
    childCiId: child.id,
    childCiName: child.name,
    childCiClass: child.ciClass,
    relationshipType,
    direction: "Upstream",
    criticalityWeight: "High",
    createdAt: "2026-01-01T00:00:00Z",
    source: "manual",
    status: "active",
  };
}

console.log("================================================================================");
console.log("          ZenOps CI-Scoped Topology (getCiRelationships) Test Suite");
console.log("================================================================================");

const db = makeCi("CI-DB", "core-postgres", "Database");
const api = makeCi("CI-API", "payment-api", "Application");
const svc = makeCi("CI-SVC", "Checkout Service", "Business Service");
const host = makeCi("CI-HOST", "prod-vm-01", "Server/VM");
const isolated = makeCi("CI-ISO", "isolated-node", "Server/VM");
const otherTenantCi = makeCi(
  "CI-OTHER",
  "choosecy-app",
  "Application",
  "Choose My Career",
  "CMP_1009_CHOOSECY"
);

const cis = [db, api, svc, host, isolated, otherTenantCi];
const rels: CIRelationship[] = [
  makeRel("R1", host, db, "Hosted on"),
  makeRel("R2", db, api, "Depends on"),
  makeRel("R3", api, svc, "Used by"),
  // Cross-tenant edge that must never leak into ZenDev
  makeRel("R-LEAK", otherTenantCi, api, "Connects to"),
];

// 1. 1 hop
const hop1 = getCiRelationships("CI-API", {
  cis,
  relationships: rels,
  activeTenant: "ZenDev Software Technologies",
  depth: 1,
});
assert(
  hop1.nodes.length === 3 &&
    hop1.edges.length === 2 &&
    hop1.summary.dependsOnCount === 1 &&
    hop1.summary.impactsCount === 1 &&
    hop1.summary.businessServicesAffected === 1,
  "1. 1-hop returns focus + immediate upstream/downstream + summary",
  hop1.summary
);

// 2. 2 hops
const hop2 = getCiRelationships("CI-API", {
  cis,
  relationships: rels,
  activeTenant: "ZenDev Software Technologies",
  depth: 2,
});
assert(
  hop2.nodes.length === 4 &&
    hop2.nodes.some((n) => n.id === "CI-HOST" && n.hop === -2) &&
    hop2.edges.length === 3,
  "2. 2-hop traverses second-degree upstream (CI-HOST at hop -2)",
  { nodeIds: hop2.nodes.map((n) => `${n.id}:${n.hop}`) }
);

// 3. Direction filter
const upOnly = getCiRelationships("CI-API", {
  cis,
  relationships: rels,
  activeTenant: "ZenDev Software Technologies",
  depth: 2,
  direction: "upstream",
});
const downOnly = getCiRelationships("CI-API", {
  cis,
  relationships: rels,
  activeTenant: "ZenDev Software Technologies",
  depth: 2,
  direction: "downstream",
});
assert(
  upOnly.downstream.length === 0 &&
    upOnly.upstream.length === 2 &&
    downOnly.upstream.length === 0 &&
    downOnly.downstream.length === 1,
  "3. Direction filter isolates upstream vs downstream",
  { up: upOnly.upstream.length, down: downOnly.downstream.length }
);

// 4. Type filter
const typeFiltered = getCiRelationships("CI-API", {
  cis,
  relationships: rels,
  activeTenant: "ZenDev Software Technologies",
  depth: 2,
  types: ["Used by"],
});
assert(
  typeFiltered.edges.length === 1 && typeFiltered.edges[0].id === "R3",
  "4. Relationship type filter returns only matching edges",
  { edgeIds: typeFiltered.edges.map((e) => e.id) }
);

// 5. Cycle protection
const cyclicRels: CIRelationship[] = [
  makeRel("C1", db, api, "Depends on"),
  makeRel("C2", api, svc, "Depends on"),
  makeRel("C3", svc, db, "Depends on"),
];
const cycleRes = getCiRelationships("CI-API", {
  cis,
  relationships: cyclicRels,
  activeTenant: "ZenDev Software Technologies",
  depth: 3,
});
assert(
  cycleRes.nodes.length === 3 && cycleRes.edges.length === 3,
  "5. Cycle protection terminates cleanly without duplicate nodes",
  { nodes: cycleRes.nodes.length, edges: cycleRes.edges.length }
);

// 6. Tenant isolation
assert(
  !hop2.nodes.some((n) => n.id === "CI-OTHER") &&
    !hop2.edges.some((e) => e.id === "R-LEAK"),
  "6. Tenant isolation excludes cross-tenant CIs and edges",
  { nodeIds: hop2.nodes.map((n) => n.id) }
);

// 7. CI with no relationships
const emptyRes = getCiRelationships("CI-ISO", {
  cis,
  relationships: rels,
  activeTenant: "ZenDev Software Technologies",
  depth: 1,
});
assert(
  emptyRes.nodes.length === 1 &&
    emptyRes.edges.length === 0 &&
    emptyRes.upstream.length === 0 &&
    emptyRes.downstream.length === 0,
  "7. Isolated CI returns focus node only and zero edges",
  { nodes: emptyRes.nodes.length, edges: emptyRes.edges.length }
);

console.log("================================================================================");
console.log(`Topology Test Results: ${passed} Passed, ${failed} Failed`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
