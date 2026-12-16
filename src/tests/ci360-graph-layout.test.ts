/**
 * ZenOps CI 360 Layered Graph Layout & Impact Simulation Verification Suite
 */

import {
  buildCI360GraphLayout,
  buildSmoothStepPath,
  computeSimulatedImpact,
  FOCUS_W,
  NODE_W,
  COL_GAP,
} from "../lib/cmdb/graphLayout";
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
  revenuePerHour?: number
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
    revenuePerHour,
    company: "ZenDev Software Technologies",
    company_id: "CMP_1001_ZENDEV",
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
console.log("      ZenOps CI 360 Layered Graph Layout & Impact Simulation Test Suite");
console.log("================================================================================");

const focus = makeCi("CI-1004", "core-auth-service", "Application");
const up1 = makeCi("CI-1001", "prod-payment-api-srv", "Application");
const up2 = makeCi("CI-1002", "aurora-pg-payments-cluster", "Database");
const down1 = makeCi("CI-1006", "aws-s3-customer-archive-vault", "Cloud Resource");
const down2 = makeCi("CI-SVC", "Checkout Service", "Business Service", 25000);
const hop2Up = makeCi("CI-HOST", "prod-vm-01", "Server/VM");
const isolated = makeCi("CI-ISO", "isolated-ci", "Server/VM");

const cis = [focus, up1, up2, down1, down2, hop2Up, isolated];
const rels = [
  makeRel("R0", hop2Up, up1, "Hosted on"),
  makeRel("R1", up1, focus, "Depends on"),
  makeRel("R2", up2, focus, "Depends on"),
  makeRel("R3", focus, down1, "Connects to"),
  makeRel("R4", focus, down2, "Depends on"),
];

// 1. 1 hop both (5 nodes, 4 edges)
const hop1Both = buildCI360GraphLayout("CI-1004", {
  cis,
  relationships: rels,
  depth: 1,
  direction: "both",
});
const focusNode = hop1Both.nodes.find((n) => n.isFocus);
const allFinite = hop1Both.nodes.every(
  (n) => Number.isFinite(n.x) && Number.isFinite(n.y) && n.width > 0 && n.height > 0
);
const allEdgesHaveEndpoints = hop1Both.edges.every(
  (e) =>
    hop1Both.nodes.some((n) => n.id === e.source) &&
    hop1Both.nodes.some((n) => n.id === e.target)
);
assert(
  hop1Both.nodes.length === 5 &&
    hop1Both.edges.length === 4 &&
    focusNode?.column === 0 &&
    focusNode?.x === -FOCUS_W / 2 &&
    hop1Both.bounds.minX === -hop1Both.bounds.maxX &&
    allFinite &&
    allEdgesHaveEndpoints,
  "1. 1 hop both: 5 nodes, 4 edges, focus centered, all coordinates finite",
  {
    nodes: hop1Both.nodes.map((n) => `${n.id}@(${n.x},${n.y})`),
    edges: hop1Both.edges.length,
    bounds: hop1Both.bounds,
  }
);

// 2. 2 hops includes hop2Up at level -2
const hop2Both = buildCI360GraphLayout("CI-1004", {
  cis,
  relationships: rels,
  depth: 2,
  direction: "both",
});
const hop2Node = hop2Both.nodes.find((n) => n.id === "CI-HOST");
assert(
  hop2Both.nodes.length === 6 &&
    hop2Node?.column === -2 &&
    hop2Node?.x === -2 * (NODE_W + COL_GAP) - NODE_W / 2,
  "2. 2 hops places second-degree upstream at column -2",
  { hop2Col: hop2Node?.column, hop2X: hop2Node?.x }
);

// 3. Upstream only & Downstream only
const upOnly = buildCI360GraphLayout("CI-1004", {
  cis,
  relationships: rels,
  depth: 1,
  direction: "upstream",
});
const downOnly = buildCI360GraphLayout("CI-1004", {
  cis,
  relationships: rels,
  depth: 1,
  direction: "downstream",
});
assert(
  upOnly.nodes.length === 3 &&
    upOnly.edges.length === 2 &&
    upOnly.hasUpstream &&
    !upOnly.hasDownstream &&
    downOnly.nodes.length === 3 &&
    downOnly.edges.length === 2 &&
    !downOnly.hasUpstream &&
    downOnly.hasDownstream,
  "3. Upstream-only and Downstream-only filter both nodes and edges consistently",
  { upNodes: upOnly.nodes.length, downNodes: downOnly.nodes.length }
);

// 4. Cycle (A depends on B, B depends on A)
const a = makeCi("CI-A", "node-a");
const b = makeCi("CI-B", "node-b");
const cycleRels = [makeRel("C1", a, b, "Depends on"), makeRel("C2", b, a, "Depends on")];
const cycleLayout = buildCI360GraphLayout("CI-A", {
  cis: [a, b],
  relationships: cycleRels,
  depth: 2,
  direction: "both",
});
const stepPath = buildSmoothStepPath(0, 0, 200, 80, 6, 8);
assert(
  cycleLayout.nodes.length === 2 &&
    cycleLayout.edges.length === 1 &&
    cycleLayout.edges[0].count === 2 &&
    cycleLayout.edges[0].isBidirectional &&
    stepPath.path.includes("Q "),
  "4. Cycle (A<->B) terminates cleanly and collapses bi-directional edge with count=2",
  { nodes: cycleLayout.nodes.length, edges: cycleLayout.edges.length }
);

// 5. Graph with 1 node and 0 edges
const singleLayout = buildCI360GraphLayout("CI-ISO", {
  cis,
  relationships: rels,
  depth: 1,
  direction: "both",
});
assert(
  singleLayout.nodes.length === 1 &&
    singleLayout.edges.length === 0 &&
    Number.isFinite(singleLayout.bounds.width) &&
    singleLayout.bounds.width > FOCUS_W,
  "5. Graph with 1 node and 0 edges renders centered focus node with valid bounds",
  singleLayout.bounds
);

// 6. Impact simulation
const sim = computeSimulatedImpact("CI-1004", hop1Both.nodes, hop1Both.edges);
assert(
  sim.impactedCount === 2 &&
    sim.businessServicesCount === 1 &&
    sim.estimatedRevenueExposure === 25000,
  "6. Impact simulation computes downstream impacted CIs, Business Services, and revenue exposure",
  sim
);

console.log("================================================================================");
console.log(`CI 360 Graph Layout Test Results: ${passed} Passed, ${failed} Failed`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
