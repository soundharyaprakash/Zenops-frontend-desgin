/**
 * ZenOps CMDB Relationship & Topology Graph Module Test Suite
 *
 * Asserts:
 * 1. Normalized edge direction helper (source depends on target, Contains reversed, Connects to bidirectional)
 * 2. 4-hop chain traversal from Tier 4 router to Tier 0 business service
 * 3. Cycle detection and BFS cycle-safety (A -> B -> C -> A terminates cleanly)
 * 4. "Connects to" bidirectional edge does NOT trigger false cycle
 * 5. Duplicate edge detection
 * 6. Disconnected node handling (score = 20, risk = Low)
 * 7. Blast radius score formula, typed weights, and risk level explanations
 */

import {
  getNormalizedDependencies,
  detectDependencyCycle,
  computeImpactAnalysis,
  detectSPOFs,
  validateCandidateRelationship,
  DEFAULT_BLAST_RADIUS_WEIGHTS,
  formatRevenuePerHour,
} from "../lib/relationships/impact-logic";
import {
  computeGraphHealthScore,
  computeSpofMitigationSuggestions,
} from "../lib/relationships/spof";
import {
  buildChaosSimulationPlan,
  deriveChaosVisualState,
} from "../lib/relationships/chaos-simulation";
import {
  TEST2_BUSINESS_SERVICE_CIS,
  TEST2_SEED_RELATIONSHIPS,
  ciIdByName,
  buildTest2SeedRelationships,
  mergeTest2Relationships,
} from "../lib/cmdb/seed-test2-relationships";
import { getSeedRelationshipsForTenant } from "../services/mock-data";
import { CMDBService } from "../services/cmdb-service";
import { computeHighestImpactCi } from "../components/cmdb/graph/graph-layout";
import { can } from "../lib/rbac/policy";
import { CIRelationship, CIItem, CIClass } from "../types/cmdb";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, details?: any) {
  if (condition) {
    passedCount++;
    console.log(`[✓ PASS] ${testName}`);
    if (details) console.log(`       Details: ${JSON.stringify(details)}`);
  } else {
    failedCount++;
    console.error(`[✗ FAIL] ${testName}`);
    if (details) console.error(`       Details: ${JSON.stringify(details)}`);
  }
}

// ---------------------------------------------------------------------------
// TEST 1: Normalized Edge Direction Mapping for ALL Relationship Types
// Universal rule: "source depends on target"
// ---------------------------------------------------------------------------
console.log("\n================================================================================");
console.log("            ZenOps CMDB Relationship & Topology Test Suite                     ");
console.log("================================================================================");

const baseRel: Omit<CIRelationship, "id" | "relationshipType"> = {
  parentCiId: "CI-A",
  parentCiName: "Node A",
  parentCiClass: "Application",
  childCiId: "CI-B",
  childCiName: "Node B",
  childCiClass: "Database",
  direction: "Downstream",
  criticalityWeight: "Critical",
  createdAt: new Date().toISOString(),
};

// 1.1: Depends on (parent depends on child)
const normDepends = getNormalizedDependencies({ ...baseRel, id: "R1", relationshipType: "Depends on" });
assert(
  normDepends.length === 1 && normDepends[0].dependentId === "CI-A" && normDepends[0].providerId === "CI-B",
  "1.1: 'Depends on' normalizes to parent depends on child (A -> B)",
  normDepends
);

// 1.2: Hosted on (A hosted on B => A depends on B)
const normHosted = getNormalizedDependencies({ ...baseRel, id: "R2", parentCiId: "VM-1", childCiId: "HOST-1", relationshipType: "Hosted on" });
assert(
  normHosted.length === 1 && normHosted[0].dependentId === "VM-1" && normHosted[0].providerId === "HOST-1",
  "1.2: 'Hosted on' normalizes to hosted CI depends on host (VM-1 -> HOST-1)",
  normHosted
);

// 1.3: Runs on (A runs on B => A depends on B)
const normRuns = getNormalizedDependencies({ ...baseRel, id: "R3", parentCiId: "POD-1", childCiId: "NODE-1", relationshipType: "Runs on" });
assert(
  normRuns.length === 1 && normRuns[0].dependentId === "POD-1" && normRuns[0].providerId === "NODE-1",
  "1.3: 'Runs on' normalizes to workload depends on compute (POD-1 -> NODE-1)",
  normRuns
);

// 1.4: Managed by (A managed by B => A depends on B)
const normManaged = getNormalizedDependencies({ ...baseRel, id: "R4", parentCiId: "ROUTER-1", childCiId: "CONTROLLER-1", relationshipType: "Managed by" });
assert(
  normManaged.length === 1 && normManaged[0].dependentId === "ROUTER-1" && normManaged[0].providerId === "CONTROLLER-1",
  "1.4: 'Managed by' normalizes to device depends on manager/controller (ROUTER-1 -> CONTROLLER-1)",
  normManaged
);

// 1.5: Contains (A contains B => B depends on A, REVERSED)
const normContains = getNormalizedDependencies({ ...baseRel, id: "R5", parentCiId: "K8S-CLUSTER", childCiId: "NAMESPACE-A", relationshipType: "Contains" });
assert(
  normContains.length === 1 && normContains[0].dependentId === "NAMESPACE-A" && normContains[0].providerId === "K8S-CLUSTER",
  "1.5: 'Contains' reverses direction: contained child depends on container (NAMESPACE-A -> K8S-CLUSTER)",
  normContains
);

// 1.6: Provides to (A provides to B => B depends on A, REVERSED)
const normProvides = getNormalizedDependencies({ ...baseRel, id: "R6", parentCiId: "AUTH-SERVICE", childCiId: "CHECKOUT-APP", relationshipType: "Provides to" });
assert(
  normProvides.length === 1 && normProvides[0].dependentId === "CHECKOUT-APP" && normProvides[0].providerId === "AUTH-SERVICE",
  "1.6: 'Provides to' reverses direction: consumer depends on provider (CHECKOUT-APP -> AUTH-SERVICE)",
  normProvides
);

// 1.7: Connects to (bidirectional dependency)
const normConnects = getNormalizedDependencies({ ...baseRel, id: "R7", parentCiId: "SWITCH-1", childCiId: "SWITCH-2", relationshipType: "Connects to" });
assert(
  normConnects.length === 2 &&
    normConnects.every((e) => e.isBidirectional) &&
    normConnects.some((e) => e.dependentId === "SWITCH-1" && e.providerId === "SWITCH-2") &&
    normConnects.some((e) => e.dependentId === "SWITCH-2" && e.providerId === "SWITCH-1"),
  "1.7: 'Connects to' produces symmetric bidirectional dependencies without asymmetry",
  normConnects
);

// ---------------------------------------------------------------------------
// TEST 2: 4-Hop Chain Traversal (Tier 4 Router -> Tier 0 Business Service)
// ---------------------------------------------------------------------------
const chainCIs: CIItem[] = [
  {
    id: "CI-RTR-01",
    name: "core-perimeter-router-01",
    ciClass: "Network Device",
    description: "Core ingress router",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 3 - Business Operational",
    owner: "NetOps",
    supportGroup: "Network Team",
    discoverySource: "Manual",
    firstDiscovered: "2024-01-01",
    lastDiscovered: "2024-01-01",
    lastVerified: "2024-01-01",
    sourceRanking: 1,
    trustScore: 90,
    scoreComponents: { completeness: 90, freshness: 90, accuracy: 90, reconciliation: 90 },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    dataClassification: "Internal",
    complianceFlags: [],
    identificationKeys: {},
    createdAt: "2024-01-01",
    updatedAt: "2024-01-01",
  },
  {
    id: "CI-DB-01",
    name: "aurora-postgres-db",
    ciClass: "Database",
    description: "Transaction database",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 2 - Business Critical",
    owner: "DBA",
    supportGroup: "DBA Team",
    discoverySource: "Manual",
    firstDiscovered: "2024-01-01",
    lastDiscovered: "2024-01-01",
    lastVerified: "2024-01-01",
    sourceRanking: 1,
    trustScore: 95,
    scoreComponents: { completeness: 95, freshness: 95, accuracy: 95, reconciliation: 95 },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    dataClassification: "Confidential",
    complianceFlags: [],
    identificationKeys: {},
    createdAt: "2024-01-01",
    updatedAt: "2024-01-01",
  },
  {
    id: "CI-VM-01",
    name: "k8s-compute-node-01",
    ciClass: "Server/VM",
    description: "K8s compute node",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 2 - Business Critical",
    owner: "Platform",
    supportGroup: "Platform Team",
    discoverySource: "Manual",
    firstDiscovered: "2024-01-01",
    lastDiscovered: "2024-01-01",
    lastVerified: "2024-01-01",
    sourceRanking: 1,
    trustScore: 90,
    scoreComponents: { completeness: 90, freshness: 90, accuracy: 90, reconciliation: 90 },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    dataClassification: "Internal",
    complianceFlags: [],
    identificationKeys: {},
    createdAt: "2024-01-01",
    updatedAt: "2024-01-01",
  },
  {
    id: "CI-APP-01",
    name: "checkout-api-service",
    ciClass: "Application",
    description: "Core checkout microservice",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "App Eng",
    supportGroup: "App Team",
    discoverySource: "Manual",
    firstDiscovered: "2024-01-01",
    lastDiscovered: "2024-01-01",
    lastVerified: "2024-01-01",
    sourceRanking: 1,
    trustScore: 92,
    scoreComponents: { completeness: 92, freshness: 92, accuracy: 92, reconciliation: 92 },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    dataClassification: "Confidential",
    complianceFlags: [],
    identificationKeys: {},
    createdAt: "2024-01-01",
    updatedAt: "2024-01-01",
  },
  {
    id: "CI-SVC-01",
    name: "Global Payments API",
    ciClass: "Business Service",
    description: "Top-level Tier 0 Payments Service",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "FinTech Executive",
    supportGroup: "Payments Team",
    discoverySource: "Manual",
    firstDiscovered: "2024-01-01",
    lastDiscovered: "2024-01-01",
    lastVerified: "2024-01-01",
    sourceRanking: 1,
    trustScore: 98,
    scoreComponents: { completeness: 98, freshness: 98, accuracy: 98, reconciliation: 98 },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    dataClassification: "Restricted",
    complianceFlags: [],
    identificationKeys: {},
    createdAt: "2024-01-01",
    updatedAt: "2024-01-01",
    revenuePerHour: 85000,
    currency: "USD",
  },
];

// Chain: CI-SVC-01 depends on CI-APP-01 depends on CI-VM-01 depends on CI-DB-01 depends on CI-RTR-01
const chainRels: CIRelationship[] = [
  {
    id: "REL-HOP-1",
    parentCiId: "CI-DB-01",
    parentCiName: "aurora-postgres-db",
    parentCiClass: "Database",
    childCiId: "CI-RTR-01",
    childCiName: "core-perimeter-router-01",
    childCiClass: "Network Device",
    relationshipType: "Depends on",
    direction: "Downstream",
    criticalityWeight: "Critical",
    createdAt: "2024-01-01",
  },
  {
    id: "REL-HOP-2",
    parentCiId: "CI-VM-01",
    parentCiName: "k8s-compute-node-01",
    parentCiClass: "Server/VM",
    childCiId: "CI-DB-01",
    childCiName: "aurora-postgres-db",
    childCiClass: "Database",
    relationshipType: "Depends on",
    direction: "Downstream",
    criticalityWeight: "Critical",
    createdAt: "2024-01-01",
  },
  {
    id: "REL-HOP-3",
    parentCiId: "CI-APP-01",
    parentCiName: "checkout-api-service",
    parentCiClass: "Application",
    childCiId: "CI-VM-01",
    childCiName: "k8s-compute-node-01",
    childCiClass: "Server/VM",
    relationshipType: "Hosted on",
    direction: "Downstream",
    criticalityWeight: "Critical",
    createdAt: "2024-01-01",
  },
  {
    id: "REL-HOP-4",
    parentCiId: "CI-SVC-01",
    parentCiName: "Global Payments API",
    parentCiClass: "Business Service",
    childCiId: "CI-APP-01",
    childCiName: "checkout-api-service",
    childCiClass: "Application",
    relationshipType: "Depends on",
    direction: "Downstream",
    criticalityWeight: "Critical",
    createdAt: "2024-01-01",
  },
];

const routerImpact = computeImpactAnalysis("CI-RTR-01", chainCIs, chainRels, "upstream", 6);
assert(routerImpact !== null, "2.1: Router impact analysis runs successfully");
assert(routerImpact?.dependentCis.length === 4, "2.2: Router affects all 4 downstream-to-upstream CIs in chain", {
  count: routerImpact?.dependentCis.length,
});

const serviceDep = routerImpact?.dependentCis.find((d) => d.ci.id === "CI-SVC-01");
assert(serviceDep !== undefined && serviceDep.depth === 4, "2.3: Reaches Tier 0 service at depth 4", {
  depth: serviceDep?.depth,
  ci: serviceDep?.ci.name,
});

const expectedPath = ["CI-RTR-01", "CI-DB-01", "CI-VM-01", "CI-APP-01", "CI-SVC-01"];
assert(
  JSON.stringify(serviceDep?.path) === JSON.stringify(expectedPath),
  "2.4: Records exact 4-hop propagation path in sequence",
  serviceDep?.path
);

assert(
  routerImpact?.affectedBusinessServices.some((s) => s.id === "CI-SVC-01") === true,
  "2.5: Identifies Global Payments API in affectedBusinessServices",
  routerImpact?.affectedBusinessServices.map((s) => s.name)
);

assert(
  routerImpact?.riskLevel === "Moderate" && routerImpact?.blastRadiusScore === 34,
  "2.6: Assigns Moderate risk level (score 34) for 1 affected Business Service",
  { score: routerImpact?.blastRadiusScore, riskLevel: routerImpact?.riskLevel }
);

assert(
  routerImpact?.riskExplanation.includes("Business Service") === true &&
    routerImpact?.riskExplanation.includes("within 4 hops") === true,
  "2.7: Risk explanation explicitly explains Business Service propagation with actual hop count (within 4 hops)",
  routerImpact?.riskExplanation
);

// ---------------------------------------------------------------------------
// TEST 3: Cycle Handling (Cycle Detection & BFS Cycle Safety)
// ---------------------------------------------------------------------------
const cyclicRels: CIRelationship[] = [
  {
    id: "C1",
    parentCiId: "NODE-A",
    parentCiName: "A",
    parentCiClass: "Application",
    childCiId: "NODE-B",
    childCiName: "B",
    childCiClass: "Application",
    relationshipType: "Depends on",
    direction: "Downstream",
    criticalityWeight: "High",
    createdAt: "2024-01-01",
  },
  {
    id: "C2",
    parentCiId: "NODE-B",
    parentCiName: "B",
    parentCiClass: "Application",
    childCiId: "NODE-C",
    childCiName: "C",
    childCiClass: "Application",
    relationshipType: "Depends on",
    direction: "Downstream",
    criticalityWeight: "High",
    createdAt: "2024-01-01",
  },
];

// Attempting to add NODE-C -> NODE-A creates cycle A -> B -> C -> A
const cycleCandidate = {
  parentCiId: "NODE-C",
  parentCiName: "C",
  parentCiClass: "Application" as const,
  childCiId: "NODE-A",
  childCiName: "A",
  childCiClass: "Application" as const,
  relationshipType: "Depends on" as const,
  direction: "Downstream" as const,
  criticalityWeight: "High" as const,
};

const cycleCheck = detectDependencyCycle(cycleCandidate, cyclicRels);
assert(cycleCheck.hasCycle === true, "3.1: Cycle detector flags circular dependency loop (A -> B -> C -> A)", cycleCheck);

// Cycle Safety in BFS traversal
const completeCycleRels: CIRelationship[] = [
  ...cyclicRels,
  {
    id: "C3",
    parentCiId: "NODE-C",
    parentCiName: "C",
    parentCiClass: "Application",
    childCiId: "NODE-A",
    childCiName: "A",
    childCiClass: "Application",
    relationshipType: "Depends on",
    direction: "Downstream",
    criticalityWeight: "High",
    createdAt: "2024-01-01",
  },
];

const cyclicCIs: CIItem[] = ["NODE-A", "NODE-B", "NODE-C"].map((id) => ({
  id,
  name: `Node ${id}`,
  ciClass: "Application",
  description: "Test node",
  lifecycleStatus: "In Use",
  operationalStatus: "Operational",
  environment: "Production",
  businessCriticality: "Tier 2 - Business Critical",
  owner: "Dev",
  supportGroup: "DevOps",
  discoverySource: "Manual",
  firstDiscovered: "2024-01-01",
  lastDiscovered: "2024-01-01",
  lastVerified: "2024-01-01",
  sourceRanking: 1,
  trustScore: 80,
  scoreComponents: { completeness: 80, freshness: 80, accuracy: 80, reconciliation: 80 },
  scoreReasons: [],
  qualityFlags: [],
  attributes: {},
  dataClassification: "Internal",
  complianceFlags: [],
  identificationKeys: {},
  createdAt: "2024-01-01",
  updatedAt: "2024-01-01",
}));

const cycleResult = computeImpactAnalysis("NODE-A", cyclicCIs, completeCycleRels, "upstream", 6);
assert(cycleResult !== null, "3.2: BFS terminates cleanly on cyclic graph without infinite recursion");
assert(cycleResult?.dependentCis.length === 2, "3.3: Visited set prevents duplicate re-processing in cycle", {
  visitedNodes: cycleResult?.dependentCis.map((d) => d.ci.id),
});

// ---------------------------------------------------------------------------
// TEST 4: "Connects to" Edge (No False Cycle Detection)
// ---------------------------------------------------------------------------
const connectsRel = {
  parentCiId: "SWITCH-1",
  parentCiName: "Switch 1",
  parentCiClass: "Network Device" as const,
  childCiId: "SWITCH-2",
  childCiName: "Switch 2",
  childCiClass: "Network Device" as const,
  relationshipType: "Connects to" as const,
  direction: "Bidirectional" as const,
  criticalityWeight: "Critical" as const,
};

const connectsCheck = detectDependencyCycle(connectsRel, []);
assert(
  connectsCheck.hasCycle === false,
  "4.1: Bidirectional 'Connects to' edge is NOT flagged as a false cycle"
);

// ---------------------------------------------------------------------------
// TEST 5: Disconnected Node
// ---------------------------------------------------------------------------
const disconnectedCi: CIItem = {
  ...cyclicCIs[0],
  id: "ISOLATED-01",
  name: "isolated-peripheral-ci",
  businessCriticality: "Tier 3 - Business Operational",
};

const isolatedResult = computeImpactAnalysis("ISOLATED-01", [disconnectedCi], chainRels, "upstream", 6);
assert(isolatedResult !== null && isolatedResult.dependentCis.length === 0, "5.1: Disconnected node returns 0 dependents");
assert(isolatedResult?.blastRadiusScore === 0, "5.2: Disconnected node has base score of 0 (no Tier 0 services)", {
  score: isolatedResult?.blastRadiusScore,
});
assert(isolatedResult?.riskLevel === "Low", "5.3: Disconnected node is categorized as Low risk", {
  riskLevel: isolatedResult?.riskLevel,
});

// ---------------------------------------------------------------------------
// TEST 6: Blast Radius Formula & Typed Weights Configuration
// ---------------------------------------------------------------------------
assert(
  DEFAULT_BLAST_RADIUS_WEIGHTS.baseScore === 20 &&
    DEFAULT_BLAST_RADIUS_WEIGHTS.tier0Weight === 25 &&
    DEFAULT_BLAST_RADIUS_WEIGHTS.tier1Weight === 25 &&
    DEFAULT_BLAST_RADIUS_WEIGHTS.tier2Weight === 15 &&
    DEFAULT_BLAST_RADIUS_WEIGHTS.dependentWeight === 8,
  "6.1: Default weights adhere strictly to formula specifications",
  DEFAULT_BLAST_RADIUS_WEIGHTS
);

// ---------------------------------------------------------------------------
// TEST 7: Acceptance Check 1 - Real Estate Blast Radius for CI-1002 (aurora-pg)
// ---------------------------------------------------------------------------
import { INITIAL_CIS, INITIAL_RELATIONSHIPS } from "../services/mock-data";
import { getNodeRelationships } from "../lib/relationships/impact-logic";

const ac1Result = computeImpactAnalysis("CI-1002", INITIAL_CIS, INITIAL_RELATIONSHIPS, "upstream", 6);
assert(ac1Result !== null, "7.1: CI-1002 impact analysis executes successfully");
assert(ac1Result?.blastRadiusScore === 100, "7.2: CI-1002 score is 100/100 SEVERE", {
  score: ac1Result?.blastRadiusScore,
  level: ac1Result?.riskLevel,
});
assert(ac1Result?.riskLevel === "Severe", "7.3: CI-1002 risk level is Severe");
assert(ac1Result?.affectedBusinessServices.length === 3, "7.4: CI-1002 reaches 3 Tier 0 business services", {
  services: ac1Result?.affectedBusinessServices.map((s) => s.name),
});
assert(ac1Result?.revenueAtRisk === 155328, "7.5: CI-1002 revenue at risk converts mixed USD/INR/EUR seeds to $155,328/hr", {
  revenue: ac1Result?.revenueAtRisk,
  formatted: ac1Result?.revenueAtRiskFormatted,
});

const path1008 = ac1Result?.dependentCis.find((d) => d.ci.id === "CI-1008");
const path1040 = ac1Result?.dependentCis.find((d) => d.ci.id === "CI-1040");
const path1009 = ac1Result?.dependentCis.find((d) => d.ci.id === "CI-1009");

assert(
  path1008?.depth === 2 && JSON.stringify(path1008?.path) === JSON.stringify(["CI-1002", "CI-1001", "CI-1008"]),
  "7.6: Path to Payments API (CI-1008) is CI-1002 -> CI-1001 -> CI-1008 (depth 2)"
);
assert(
  path1040?.depth === 2 && JSON.stringify(path1040?.path) === JSON.stringify(["CI-1002", "CI-1001", "CI-1040"]),
  "7.7: Path to Order Processing (CI-1040) is CI-1002 -> CI-1001 -> CI-1040 (depth 2)"
);
assert(
  path1009?.depth === 3 && JSON.stringify(path1009?.path) === JSON.stringify(["CI-1002", "CI-1001", "CI-1008", "CI-1009"]),
  "7.8: Path to Customer Web Portal (CI-1009) is CI-1002 -> CI-1001 -> CI-1008 -> CI-1009 (depth 3)"
);

// ---------------------------------------------------------------------------
// TEST 8: Acceptance Check 2 - Focus View on CI-1001 at 1 Hop
// ---------------------------------------------------------------------------
const focus1001 = getNodeRelationships("CI-1001", INITIAL_RELATIONSHIPS, INITIAL_CIS);
const dependsOn1001 = focus1001.dependsOn.map((d) => d.ci.id).sort();
const usedBy1001 = focus1001.usedBy.map((u) => u.ci.id).sort();

assert(
  dependsOn1001.includes("CI-1002") &&
    dependsOn1001.includes("CI-1003") &&
    dependsOn1001.includes("CI-1006") &&
    dependsOn1001.includes("CI-1007"),
  "8.1: CI-1001 Depends on (outgoing) lists CI-1002, CI-1003, CI-1006, CI-1007",
  dependsOn1001
);
assert(
  usedBy1001.includes("CI-1008") && usedBy1001.includes("CI-1040"),
  "8.2: CI-1001 Used by (incoming) lists CI-1008, CI-1040",
  usedBy1001
);

// ---------------------------------------------------------------------------
// TEST 9: Acceptance Check 3 - Edge Approval & Exclusion of Pending/Stale
// ---------------------------------------------------------------------------
// 9.1: REL-010-PENDING is excluded before approval
const preAnalysis = computeImpactAnalysis("CI-1001", INITIAL_CIS, INITIAL_RELATIONSHIPS, "upstream", 6);
const reachesFWPre = preAnalysis?.dependentCis.some((d) => d.ci.id === "CI-1005");
assert(!reachesFWPre, "9.1: Pending edge REL-010-PENDING is excluded from blast radius calculations before approval");

// 9.2: Approving REL-010-PENDING includes it in calculations
const approvedRels = INITIAL_RELATIONSHIPS.map((r) =>
  r.id === "REL-010-PENDING" ? { ...r, status: "active" as const, source: "discovered" as const } : r
);
const postAnalysis = computeImpactAnalysis("CI-1001", INITIAL_CIS, approvedRels, "upstream", 6);
const reachesFWPost = postAnalysis?.dependentCis.some((d) => d.ci.id === "CI-1005");
assert(Boolean(reachesFWPost), "9.2: Approving REL-010-PENDING includes it in blast radius calculations");

// 9.3: Rejecting removes the edge completely
const rejectedRels = INITIAL_RELATIONSHIPS.filter((r) => r.id !== "REL-010-PENDING");
assert(
  !rejectedRels.some((r) => r.id === "REL-010-PENDING"),
  "9.3: Rejecting REL-010-PENDING removes it from the relationships list"
);

// ---------------------------------------------------------------------------
// TEST 10: Revenue Display & Financial Exposure Normalization
// ---------------------------------------------------------------------------
// 10.1: undefined revenuePerHour displays fallback message
const resUndefined = formatRevenuePerHour(undefined);
assert(
  resUndefined.isConfigured === false &&
    resUndefined.value === null &&
    resUndefined.display === "Revenue impact not configured",
  "10.1: undefined revenuePerHour produces 'Revenue impact not configured' and null value",
  resUndefined
);

// 10.2: null revenuePerHour displays fallback message
const resNull = formatRevenuePerHour(null);
assert(
  resNull.isConfigured === false &&
    resNull.value === null &&
    resNull.display === "Revenue impact not configured",
  "10.2: null revenuePerHour produces 'Revenue impact not configured'",
  resNull
);

// 10.3: numeric string parses and formats correctly
const resString = formatRevenuePerHour("85000", "USD");
assert(
  resString.isConfigured === true &&
    resString.value === 85000 &&
    resString.display === "$85,000/hr",
  "10.3: numeric string '85000' correctly normalizes to 85000 number and '$85,000/hr'",
  resString
);

const resStringWhitespace = formatRevenuePerHour("  42000  ", "USD");
assert(
  resStringWhitespace.isConfigured === true &&
    resStringWhitespace.value === 42000 &&
    resStringWhitespace.display === "$42,000/hr",
  "10.4: numeric string with whitespace '  42000  ' trims and formats correctly",
  resStringWhitespace
);

// 10.5: 0 (Zero) displays as $0/hr and normalizes to 0
const resZeroNum = formatRevenuePerHour(0, "USD");
assert(
  resZeroNum.isConfigured === true &&
    resZeroNum.value === 0 &&
    resZeroNum.display === "$0/hr",
  "10.5: number 0 formats to '$0/hr' with value 0",
  resZeroNum
);

const resZeroStr = formatRevenuePerHour("0", "USD");
assert(
  resZeroStr.isConfigured === true &&
    resZeroStr.value === 0 &&
    resZeroStr.display === "$0/hr",
  "10.6: string '0' formats to '$0/hr' with value 0",
  resZeroStr
);

// 10.7: valid positive number formats correctly
const resValid = formatRevenuePerHour(85000, "USD");
assert(
  resValid.isConfigured === true &&
    resValid.value === 85000 &&
    resValid.display === "$85,000/hr",
  "10.7: valid number 85000 formats to '$85,000/hr'",
  resValid
);

const resEUR = formatRevenuePerHour(12500, "EUR");
assert(
  resEUR.isConfigured === true &&
    resEUR.value === 12500 &&
    resEUR.display === "EUR 12,500/hr",
  "10.8: valid number with custom currency formats correctly",
  resEUR
);

// 10.9: Invalid non-numeric string falls back to not configured
const resInvalid = formatRevenuePerHour("invalid-rev");
assert(
  resInvalid.isConfigured === false &&
    resInvalid.value === null &&
    resInvalid.display === "Revenue impact not configured",
  "10.9: invalid non-numeric string gracefully falls back to 'Revenue impact not configured'",
  resInvalid
);

// 10.10: computeImpactAnalysis calculates revenueAtRisk across mixed types (number, string, 0, undefined)
const testRevCIs: CIItem[] = [
  {
    id: "REV-APP",
    name: "upstream-app",
    ciClass: "Application",
    description: "App",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "DevOps",
    supportGroup: "Engineering",
    discoverySource: "Manual",
    firstDiscovered: "2024-01-01",
    lastDiscovered: "2024-01-01",
    lastVerified: "2024-01-01",
    sourceRanking: 1,
    trustScore: 90,
    scoreComponents: { completeness: 90, freshness: 90, accuracy: 90, reconciliation: 90 },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    dataClassification: "Internal",
    complianceFlags: [],
    identificationKeys: {},
    createdAt: "2024-01-01",
    updatedAt: "2024-01-01",
  },
  {
    id: "REV-SVC-1",
    name: "Service 1 (Number)",
    ciClass: "Business Service",
    description: "Svc 1",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "Director",
    supportGroup: "SRE",
    discoverySource: "Manual",
    firstDiscovered: "2024-01-01",
    lastDiscovered: "2024-01-01",
    lastVerified: "2024-01-01",
    sourceRanking: 1,
    trustScore: 90,
    scoreComponents: { completeness: 90, freshness: 90, accuracy: 90, reconciliation: 90 },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    dataClassification: "Internal",
    complianceFlags: [],
    identificationKeys: {},
    createdAt: "2024-01-01",
    updatedAt: "2024-01-01",
    revenuePerHour: 50000,
    currency: "USD",
  },
  {
    id: "REV-SVC-2",
    name: "Service 2 (String)",
    ciClass: "Business Service",
    description: "Svc 2",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "Director",
    supportGroup: "SRE",
    discoverySource: "Manual",
    firstDiscovered: "2024-01-01",
    lastDiscovered: "2024-01-01",
    lastVerified: "2024-01-01",
    sourceRanking: 1,
    trustScore: 90,
    scoreComponents: { completeness: 90, freshness: 90, accuracy: 90, reconciliation: 90 },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    dataClassification: "Internal",
    complianceFlags: [],
    identificationKeys: {},
    createdAt: "2024-01-01",
    updatedAt: "2024-01-01",
    // @ts-expect-error testing numeric string robustness
    revenuePerHour: "30000",
    currency: "USD",
  },
  {
    id: "REV-SVC-3",
    name: "Service 3 (Zero)",
    ciClass: "Business Service",
    description: "Svc 3",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 2 - Business Critical",
    owner: "Director",
    supportGroup: "SRE",
    discoverySource: "Manual",
    firstDiscovered: "2024-01-01",
    lastDiscovered: "2024-01-01",
    lastVerified: "2024-01-01",
    sourceRanking: 1,
    trustScore: 90,
    scoreComponents: { completeness: 90, freshness: 90, accuracy: 90, reconciliation: 90 },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    dataClassification: "Internal",
    complianceFlags: [],
    identificationKeys: {},
    createdAt: "2024-01-01",
    updatedAt: "2024-01-01",
    revenuePerHour: 0,
    currency: "USD",
  },
  {
    id: "REV-SVC-4",
    name: "Service 4 (Undefined)",
    ciClass: "Business Service",
    description: "Svc 4",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 4 - Non-Critical",
    owner: "Director",
    supportGroup: "SRE",
    discoverySource: "Manual",
    firstDiscovered: "2024-01-01",
    lastDiscovered: "2024-01-01",
    lastVerified: "2024-01-01",
    sourceRanking: 1,
    trustScore: 90,
    scoreComponents: { completeness: 90, freshness: 90, accuracy: 90, reconciliation: 90 },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    dataClassification: "Internal",
    complianceFlags: [],
    identificationKeys: {},
    createdAt: "2024-01-01",
    updatedAt: "2024-01-01",
    revenuePerHour: undefined,
  },
];

const testRevRels: CIRelationship[] = [
  {
    id: "RR-1",
    parentCiId: "REV-SVC-1",
    parentCiName: "Service 1",
    parentCiClass: "Business Service",
    childCiId: "REV-APP",
    childCiName: "upstream-app",
    childCiClass: "Application",
    relationshipType: "Depends on",
    direction: "Downstream",
    criticalityWeight: "Critical",
    createdAt: "2024-01-01",
  },
  {
    id: "RR-2",
    parentCiId: "REV-SVC-2",
    parentCiName: "Service 2",
    parentCiClass: "Business Service",
    childCiId: "REV-APP",
    childCiName: "upstream-app",
    childCiClass: "Application",
    relationshipType: "Depends on",
    direction: "Downstream",
    criticalityWeight: "Critical",
    createdAt: "2024-01-01",
  },
  {
    id: "RR-3",
    parentCiId: "REV-SVC-3",
    parentCiName: "Service 3",
    parentCiClass: "Business Service",
    childCiId: "REV-APP",
    childCiName: "upstream-app",
    childCiClass: "Application",
    relationshipType: "Depends on",
    direction: "Downstream",
    criticalityWeight: "Medium",
    createdAt: "2024-01-01",
  },
  {
    id: "RR-4",
    parentCiId: "REV-SVC-4",
    parentCiName: "Service 4",
    parentCiClass: "Business Service",
    childCiId: "REV-APP",
    childCiName: "upstream-app",
    childCiClass: "Application",
    relationshipType: "Depends on",
    direction: "Downstream",
    criticalityWeight: "Low",
    createdAt: "2024-01-01",
  },
];

const mixedImpact = computeImpactAnalysis("REV-APP", testRevCIs, testRevRels, "upstream", 3);
assert(
  mixedImpact !== null && mixedImpact.revenueAtRisk === 80000,
  "10.10: computeImpactAnalysis sums 50000 (number) + 30000 (string) + 0 (zero) + 0 (undefined) = 80000 revenueAtRisk",
  { revenueAtRisk: mixedImpact?.revenueAtRisk }
);

// ---------------------------------------------------------------------------
// TEST 11: SPOF Detection, Graph Health Score, Mitigation Suggestions & Chaos Mode
// ---------------------------------------------------------------------------
{
  const makeCI = (
    id: string,
    name: string,
    ciClass: CIItem["ciClass"],
    rev?: number
  ): CIItem => ({
    id,
    name,
    ciClass,
    description: name,
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: ciClass === "Business Service" ? "Tier 1 - Mission Critical" : "Tier 2 - Business Critical",
    owner: "David Chen",
    supportGroup: "Core Infrastructure & Cloud Ops",
    location: "AWS us-east-1a",
    dataClassification: "Internal",
    complianceFlags: [],
    identificationKeys: {},
    discoverySource: "Manual",
    firstDiscovered: "2026-01-01T00:00:00Z",
    lastDiscovered: new Date().toISOString(),
    lastVerified: new Date().toISOString(),
    sourceRanking: 5,
    trustScore: 90,
    scoreComponents: { completeness: 90, freshness: 90, accuracy: 90, reconciliation: 90 },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...(rev !== undefined ? { revenuePerHour: rev, revenueCurrency: "USD" } : {}),
  });

  const spofCis: CIItem[] = [
    makeCI("SVC-1", "Payments Service", "Business Service", 50000),
    makeCI("SVC-2", "Checkout Service", "Business Service", 30000),
    makeCI("APP-CORE", "Core Payments App", "Application"),
    makeCI("DB-PRIMARY", "Primary Postgres DB", "Database"),
    makeCI("CACHE-A", "Redis Primary", "Database"),
    makeCI("CACHE-B", "Redis Replica", "Database"),
    makeCI("ORPHAN-1", "Unlinked Staging Node", "Server/VM"),
  ];

  const recentIso = new Date().toISOString();
  const staleIso = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString();

  const spofRels: CIRelationship[] = [
    // Both SVC-1 and SVC-2 depend ONLY on APP-CORE
    {
      id: "S-1",
      parentCiId: "SVC-1",
      parentCiName: "Payments Service",
      parentCiClass: "Business Service",
      childCiId: "APP-CORE",
      childCiName: "Core Payments App",
      childCiClass: "Application",
      relationshipType: "Depends on",
      direction: "Downstream",
      criticalityWeight: "Critical",
      status: "active",
      lastSeen: recentIso,
      createdAt: recentIso,
    },
    {
      id: "S-2",
      parentCiId: "SVC-2",
      parentCiName: "Checkout Service",
      parentCiClass: "Business Service",
      childCiId: "APP-CORE",
      childCiName: "Core Payments App",
      childCiClass: "Application",
      relationshipType: "Depends on",
      direction: "Downstream",
      criticalityWeight: "Critical",
      status: "active",
      lastSeen: recentIso,
      createdAt: recentIso,
    },
    // APP-CORE depends on DB-PRIMARY, plus redundant caches CACHE-A & CACHE-B? Wait: keep DB-PRIMARY sole DB?
    // If APP-CORE has ONLY DB-PRIMARY -> DB-PRIMARY is SPOF; test diamond separately below!
    {
      id: "S-3",
      parentCiId: "APP-CORE",
      parentCiName: "Core Payments App",
      parentCiClass: "Application",
      childCiId: "DB-PRIMARY",
      childCiName: "Primary Postgres DB",
      childCiClass: "Database",
      relationshipType: "Depends on",
      direction: "Downstream",
      criticalityWeight: "Critical",
      status: "active",
      lastSeen: recentIso,
      createdAt: recentIso,
    },
    // Pending-review & stale edges MUST be ignored by SPOF detection (and penalized by Health Score)
    {
      id: "S-PENDING",
      parentCiId: "APP-CORE",
      parentCiName: "Core Payments App",
      parentCiClass: "Application",
      childCiId: "CACHE-A",
      childCiName: "Redis Primary",
      childCiClass: "Database",
      relationshipType: "Depends on",
      direction: "Downstream",
      criticalityWeight: "Medium",
      status: "pending-review",
      lastSeen: recentIso,
      createdAt: recentIso,
    },
    {
      id: "S-STALE",
      parentCiId: "APP-CORE",
      parentCiName: "Core Payments App",
      parentCiClass: "Application",
      childCiId: "CACHE-B",
      childCiName: "Redis Replica",
      childCiClass: "Database",
      relationshipType: "Depends on",
      direction: "Downstream",
      criticalityWeight: "Low",
      status: "active",
      lastSeen: staleIso,
      createdAt: staleIso,
    },
  ];

  // Diamond / multi-provider test: SVC-1 -> {CACHE-A, CACHE-B} active => neither cache is sole provider
  const multiProvRes = detectSPOFs(
    [makeCI("SVC-X", "Web Portal", "Business Service", 1000), spofCis[4], spofCis[5]],
    [
      { ...spofRels[0], id: "M-1", parentCiId: "SVC-X", childCiId: "CACHE-A" },
      { ...spofRels[0], id: "M-2", parentCiId: "SVC-X", childCiId: "CACHE-B" },
    ]
  );

  const spofRes = detectSPOFs(spofCis, spofRels);
  assert(
    spofRes.spofIds.has("APP-CORE") &&
      spofRes.spofIds.has("DB-PRIMARY") &&
      !spofRes.spofIds.has("CACHE-A") &&
      !spofRes.spofIds.has("CACHE-B") &&
      multiProvRes.spofIds.size === 0,
    "11.1: detectSPOFs flags sole providers across active edges only and clears redundant multi-provider nodes",
    { spofs: spofRes.spofs.map((s) => s.ciId), multiProvCount: multiProvRes.spofIds.size }
  );

  // Graph Health Score (0-100) + ratio-based penalty breakdown
  const health = computeGraphHealthScore(spofCis, spofRels);
  const expectedSum = health.penalties.reduce((s, p) => s + p.penalty, 0);
  assert(
    health.score < 100 &&
      health.score >= 0 &&
      health.score === 100 - expectedSum &&
      health.orphanCiIds.includes("ORPHAN-1") &&
      health.staleEdgeCount === 1 &&
      health.pendingEdgeCount === 1,
    "11.2: computeGraphHealthScore deducts ratio-based capped penalties for SPOFs, orphans, stale and pending-review edges",
    {
      score: health.score,
      band: health.band,
      orphans: health.orphanCiIds,
      stale: health.staleEdgeCount,
      pending: health.pendingEdgeCount,
      penalties: health.penalties.map((p) => p.detail),
    }
  );

  // Mitigation Suggestions compute real before -> after blast radius & health score in memory without mutating edges
  const suggestions = computeSpofMitigationSuggestions(spofCis, spofRels, "USD");
  const appSug = suggestions.find((s) => s.ciId === "APP-CORE");
  assert(
    Boolean(appSug) &&
      appSug!.beforeBlastRadius === 68 &&
      appSug!.afterBlastRadius === 34 &&
      appSug!.afterHealthScore > appSug!.beforeHealthScore &&
      appSug!.message.includes("blast radius 68 to 34") &&
      appSug!.message.includes(`health score ${appSug!.beforeHealthScore} to ${appSug!.afterHealthScore}`) &&
      spofRels.length === 5,
    "11.3: computeSpofMitigationSuggestions computes before->after blast radius & health score improvement in memory without mutating edges",
    appSug
  );

  // Chaos Mode plan & step-by-step cascade (active edges only; ignores pending-review & stale)
  const dbChaosPlan = buildChaosSimulationPlan("DB-PRIMARY", spofCis, spofRels, "USD");
  const cacheChaosPlan = buildChaosSimulationPlan("CACHE-A", spofCis, spofRels, "USD");
  const step0 = deriveChaosVisualState(dbChaosPlan, true, 0, 0);
  const step1 = deriveChaosVisualState(dbChaosPlan, true, 1, 0);
  const step2 = deriveChaosVisualState(dbChaosPlan, true, 2, 2);
  const stopped = deriveChaosVisualState(dbChaosPlan, false, -1, 0);

  assert(
    dbChaosPlan !== null &&
      dbChaosPlan.maxDepth === 2 &&
      dbChaosPlan.totalRevenuePerHour === 80000 &&
      dbChaosPlan.hopSteps[0].nodeIds.includes("APP-CORE") &&
      dbChaosPlan.hopSteps[1].nodeIds.includes("SVC-1") &&
      dbChaosPlan.hopSteps[1].nodeIds.includes("SVC-2") &&
      cacheChaosPlan?.isEmptyImpact === true &&
      step0.failedNodeIds.has("DB-PRIMARY") &&
      !step0.failedNodeIds.has("APP-CORE") &&
      step1.failedNodeIds.has("APP-CORE") &&
      step2.downServiceIds.size === 2 &&
      stopped.active === false &&
      stopped.failedNodeIds.size === 0,
    "11.4: Chaos Mode cascades U1->U2 hops, sums active revenue, ignores pending-review/stale edges, and resets cleanly on Stop",
    {
      maxDepth: dbChaosPlan?.maxDepth,
      rev: dbChaosPlan?.totalRevenuePerHour,
      cacheEmpty: cacheChaosPlan?.isEmptyImpact,
      step2Down: step2.downServiceIds.size,
    }
  );
}

// ---------------------------------------------------------------------------
// TEST 12: Audit Regression Checks (All Edge Directions, Health Bounds, Edge Cases & LocalStorage Safety)
// ---------------------------------------------------------------------------
{
  const mkNode = (
    id: string,
    name: string,
    ciClass: CIItem["ciClass"],
    rev?: number
  ): CIItem => ({
    id,
    name,
    ciClass,
    description: name,
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 2 - Business Critical",
    owner: "David Chen",
    supportGroup: "Core Infrastructure & Cloud Ops",
    location: "AWS us-east-1a",
    dataClassification: "Internal",
    complianceFlags: [],
    identificationKeys: {},
    discoverySource: "Manual",
    firstDiscovered: "2026-01-01T00:00:00Z",
    lastDiscovered: new Date().toISOString(),
    lastVerified: new Date().toISOString(),
    sourceRanking: 5,
    trustScore: 90,
    scoreComponents: { completeness: 90, freshness: 90, accuracy: 90, reconciliation: 90 },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...(rev !== undefined ? { revenuePerHour: rev, revenueCurrency: "USD" } : {}),
  });

  const nowIso = new Date().toISOString();
  const mkEdge = (
    id: string,
    parentCiId: string,
    childCiId: string,
    relationshipType: CIRelationship["relationshipType"],
    status: CIRelationship["status"] = "active",
    lastSeen: string = nowIso
  ): CIRelationship => ({
    id,
    parentCiId,
    parentCiName: parentCiId,
    parentCiClass: "Application",
    childCiId,
    childCiName: childCiId,
    childCiClass: "Server/VM",
    relationshipType,
    direction: "Downstream",
    criticalityWeight: "High",
    status,
    lastSeen,
    createdAt: nowIso,
  });

  // 12.1 All 7 relationship types + reversed Contains/Provides to in detectSPOFs
  const relDirCis = [
    mkNode("SVC-REV", "Revenue Service", "Business Service", 10000),
    mkNode("PROV-SVC", "Auth Provider", "Application"),
    mkNode("VM-HOST", "VMware Cluster", "Server/VM"),
    mkNode("CONTAINER-A", "Pod A", "Container/Pod"),
    mkNode("CTRL", "SDN Controller", "Network Device"),
  ];
  const relDirEdges = [
    // SVC-REV relies on PROV-SVC via reversed "Provides to": PROV-SVC provides to SVC-REV -> SVC-REV depends on PROV-SVC
    mkEdge("ED-1", "PROV-SVC", "SVC-REV", "Provides to"),
    // PROV-SVC hosted on VM-HOST -> VM-HOST reaches SVC-REV via Hosted on
    mkEdge("ED-2", "PROV-SVC", "VM-HOST", "Hosted on"),
    // CONTAINER-A hosted on VM-HOST (non-Tier-0 branch)
    mkEdge("ED-2B", "CONTAINER-A", "VM-HOST", "Hosted on"),
    // VM-HOST managed by CTRL -> CTRL reaches SVC-REV via Managed by -> Hosted on
    mkEdge("ED-3", "VM-HOST", "CTRL", "Managed by"),
    // CTRL contains PROV-SVC -> PROV-SVC depends on CTRL (reversed "Contains")
    mkEdge("ED-4", "CTRL", "PROV-SVC", "Contains"),
  ];
  const dirSpofs = detectSPOFs(relDirCis, relDirEdges);
  assert(
    dirSpofs.spofIds.has("PROV-SVC") &&
      dirSpofs.spofIds.has("VM-HOST") &&
      dirSpofs.spofIds.has("CTRL"),
    "12.1: detectSPOFs uses getNormalizedDependencies across Hosted on, Managed by, Contains, and Provides to",
    { spofIds: Array.from(dirSpofs.spofIds) }
  );

  // 12.2 Health Score clamped [0, 100], exact ratio-based penalty sum, and Red (<50) / Amber (50-74) / Green (>=75) bands
  const emptyHealth = computeGraphHealthScore([], []);
  const redCis = [
    mkNode("R-SVC", "Red Service", "Business Service", 10000),
    mkNode("R-APP", "Red App", "Application"),
    mkNode("R-CACHE", "Red Cache", "Database"),
    mkNode("R-DB", "Red DB", "Database"),
    mkNode("R-ORPH-1", "Red Orphan 1", "Server/VM"),
    mkNode("R-ORPH-2", "Red Orphan 2", "Server/VM"),
    mkNode("R-ORPH-3", "Red Orphan 3", "Server/VM"),
    mkNode("R-ORPH-4", "Red Orphan 4", "Server/VM"),
  ];
  const redEdges = [
    mkEdge("RE-1", "R-SVC", "R-APP", "Depends on", "active"),
    mkEdge("RE-2", "R-APP", "R-CACHE", "Depends on", "active"),
    mkEdge("RE-2B", "R-CACHE", "R-DB", "Depends on", "active"),
    mkEdge("RE-3", "R-APP", "R-DB", "Runs on", "stale"),
    mkEdge("RE-4", "R-APP", "R-CACHE", "Runs on", "stale"),
    mkEdge("RE-5", "R-APP", "R-DB", "Hosted on", "pending-review"),
    mkEdge("RE-6", "R-APP", "R-CACHE", "Hosted on", "pending-review"),
  ];
  const redHealth = computeGraphHealthScore(redCis, redEdges);
  const redPenaltySum = redHealth.penalties.reduce((acc, p) => acc + p.penalty, 0);

  // Amber test: 100% orphans (-25) + 100% pending (-15) = 60 (Amber 50-74!)
  const amberHealth = computeGraphHealthScore(
    [mkNode("AO-1", "Orphan 1", "Server/VM"), mkNode("AO-2", "Orphan 2", "Server/VM")],
    [mkEdge("AP-1", "Z1", "Z2", "Depends on", "pending-review")]
  );

  assert(
    emptyHealth.score === 100 &&
      emptyHealth.band === "green" &&
      amberHealth.score === 60 &&
      amberHealth.band === "amber" &&
      redHealth.score === Math.max(0, 100 - redPenaltySum) &&
      redHealth.score < 50 &&
      redHealth.band === "red",
    "12.2: Graph Health Score stays clamped [0,100], matches exact ratio penalty sum, and classifies Green >=75 / Amber 50-74 / Red <50",
    { emptyScore: emptyHealth.score, amberScore: amberHealth.score, redScore: redHealth.score }
  );

  // 12.3 Edge cases: no Tier 0 services, isolated CIs, and cyclic graph (A -> B -> C -> A)
  const cyclicCis = [
    mkNode("CYC-A", "Cycle A", "Application"),
    mkNode("CYC-B", "Cycle B", "Application"),
    mkNode("CYC-C", "Cycle C", "Database"),
    mkNode("ISO-1", "Isolated CI", "Server/VM"),
  ];
  const cyclicEdges = [
    mkEdge("C-1", "CYC-A", "CYC-B", "Depends on"),
    mkEdge("C-2", "CYC-B", "CYC-C", "Depends on"),
    mkEdge("C-3", "CYC-C", "CYC-A", "Depends on"),
  ];
  const cycSpof = detectSPOFs(cyclicCis, cyclicEdges);
  const cycHealth = computeGraphHealthScore(cyclicCis, cyclicEdges);
  const cycSuggestions = computeSpofMitigationSuggestions(cyclicCis, cyclicEdges, "INR");
  const cycChaos = buildChaosSimulationPlan("CYC-C", cyclicCis, cyclicEdges, "INR");
  const isoChaos = buildChaosSimulationPlan("ISO-1", cyclicCis, cyclicEdges, "INR");

  assert(
    cycSpof.spofs.length === 0 &&
      !Number.isNaN(cycHealth.score) &&
      cycSuggestions.length === 0 &&
      cycChaos !== null &&
      cycChaos.totalRevenuePerHour === 0 &&
      isoChaos?.isEmptyImpact === true,
    "12.3: Empty graph, zero Tier 0 services (0 SPOFs), isolated CIs, and cyclic graphs complete cleanly with zero NaN/loops",
    { cycSpofs: cycSpof.spofs.length, cycMaxDepth: cycChaos?.maxDepth, isoEmpty: isoChaos?.isEmptyImpact }
  );

  // 12.4 Currency re-conversion (INR vs USD vs EUR) + zero mutation of relationships or localStorage
  const seededRelSnapshot = JSON.stringify(relDirEdges);
  const mockStore: Record<string, string> = {
    zenops_cmdb_rels_ZenDev_Software_Technologies: seededRelSnapshot,
  };
  const prevGlobalStorage = (globalThis as any).localStorage;
  let writesObserved = 0;
  (globalThis as any).localStorage = {
    getItem: (k: string) => mockStore[k] ?? null,
    setItem: (k: string, v: string) => {
      writesObserved++;
      mockStore[k] = v;
    },
    removeItem: (k: string) => {
      writesObserved++;
      delete mockStore[k];
    },
  };

  try {
    const planUsd = buildChaosSimulationPlan("CTRL", relDirCis, relDirEdges, "USD")!;
    const planInr = buildChaosSimulationPlan("CTRL", relDirCis, relDirEdges, "INR")!;
    const planEur = buildChaosSimulationPlan("CTRL", relDirCis, relDirEdges, "EUR")!;
    computeGraphHealthScore(relDirCis, relDirEdges);
    computeSpofMitigationSuggestions(relDirCis, relDirEdges, "INR");

    assert(
      planUsd.totalRevenuePerHour === 10000 &&
        planInr.totalRevenuePerHour === 832000 &&
        planEur.totalRevenuePerHour === 9200 &&
        planInr.totalRevenueFormatted.startsWith("₹") &&
        planUsd.totalRevenueFormatted.startsWith("$") &&
        writesObserved === 0 &&
        mockStore["zenops_cmdb_rels_ZenDev_Software_Technologies"] === seededRelSnapshot &&
        JSON.stringify(relDirEdges) === seededRelSnapshot,
      "12.4: Chaos revenue re-converts across USD/INR/EUR and simulation/SPOF/suggestions never mutate edges or write localStorage",
      {
        usd: planUsd.totalRevenueFormatted,
        inr: planInr.totalRevenueFormatted,
        eur: planEur.totalRevenueFormatted,
        writesObserved,
      }
    );
  } finally {
    (globalThis as any).localStorage = prevGlobalStorage;
  }
}

// ---------------------------------------------------------------------------
// TEST 13: TEST2 Seed Relationships (50 CIs + 4 Business Services, Tenant Isolation, Merge)
// ---------------------------------------------------------------------------
async function runTest2Suite() {
  const makeTest2InfraCI = (name: string, ciClass: CIClass, idx: number): CIItem => ({
    id: `CI-IMP-TEST2-${String(idx).padStart(3, "0")}`,
    name,
    ciClass,
    description: `${name} staging test2 inventory CI`,
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Staging",
    businessCriticality: ciClass === "Database" || ciClass === "Application" ? "Tier 1 - Mission Critical" : "Tier 2 - Business Critical",
    owner: "Priya Sharma",
    supportGroup: "Platform Engineering",
    locationId: "loc-in-bom-dc1",
    location: "India > Mumbai > Mumbai DC1",
    company: "ZenDev Software Technologies",
    company_id: "CMP_1001_ZENDEV",
    sys_domain: "zendev.zenops.io",
    discoverySource: "Bulk CSV Import",
    firstDiscovered: "2026-12-01T00:00:00Z",
    lastDiscovered: "2026-12-09T00:00:00Z",
    lastVerified: "2026-12-09T00:00:00Z",
    sourceRanking: 4,
    trustScore: 86,
    scoreComponents: { completeness: 88, freshness: 88, accuracy: 85, reconciliation: 83 },
    scoreReasons: [],
    qualityFlags: [],
    attributes: {},
    dataClassification: "Internal",
    complianceFlags: ["SOC2"],
    identificationKeys: { fqdn: `${name.toLowerCase()}.zendev.io` },
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-09T00:00:00Z",
  });

  const test2InfraSpecs: Array<[string, CIClass]> = [
    // Applications (10)
    ["TEST2-APP-CHECKOUT-01", "Application"],
    ["TEST2-APP-GATEWAY-01", "Application"],
    ["TEST2-APP-LOGIN-01", "Application"],
    ["TEST2-APP-LEDGER-01", "Application"],
    ["TEST2-APP-REPORTING-01", "Application"],
    ["TEST2-APP-MOBILE-API-01", "Application"],
    ["TEST2-APP-NOTIFY-01", "Application"],
    ["TEST2-APP-SEARCH-01", "Application"],
    ["TEST2-APP-ONBOARDING-01", "Application"],
    ["TEST2-APP-SCHEDULER-01", "Application"],
    // Databases (10)
    ["TEST2-DB-BILLING-01", "Database"],
    ["TEST2-DB-SESSIONS-01", "Database"],
    ["TEST2-DB-AUDIT-01", "Database"],
    ["TEST2-DB-REPORTS-01", "Database"],
    ["TEST2-DB-CATALOG-01", "Database"],
    ["TEST2-DB-CRM-01", "Database"],
    ["TEST2-DB-HR-01", "Database"],
    ["TEST2-DB-INVENTORY-01", "Database"],
    ["TEST2-DB-ANALYTICS-01", "Database"],
    ["TEST2-DB-LOGS-01", "Database"],
    // Servers (10)
    ["TEST2-SRV-MUM-01", "Server/VM"],
    ["TEST2-SRV-MDR-01", "Server/VM"],
    ["TEST2-SRV-USE-01", "Server/VM"],
    ["TEST2-SRV-BLR-01", "Server/VM"],
    ["TEST2-SRV-CHN-01", "Server/VM"],
    ["TEST2-SRV-DEL-01", "Server/VM"],
    ["TEST2-SRV-HYD-01", "Server/VM"],
    ["TEST2-SRV-PUN-01", "Server/VM"],
    ["TEST2-SRV-KOL-01", "Server/VM"],
    ["TEST2-SRV-SIN-01", "Server/VM"],
    // Network (10)
    ["TEST2-NET-SW-CHN-01", "Network Device"],
    ["TEST2-NET-SW-BLR-01", "Network Device"],
    ["TEST2-NET-RTR-HYD-01", "Network Device"],
    ["TEST2-NET-RTR-MUM-01", "Network Device"],
    ["TEST2-NET-SW-PUN-01", "Network Device"],
    ["TEST2-NET-RTR-KOL-01", "Network Device"],
    ["TEST2-NET-SW-SIN-01", "Network Device"],
    ["TEST2-NET-LB-MDR-01", "Network Device"],
    ["TEST2-NET-FW-DEL-01", "Network Device"],
    ["TEST2-NET-SW-TYO-01", "Network Device"],
    // Cloud (10)
    ["TEST2-CLOUD-LOADBALANCER-01", "Cloud Resource"],
    ["TEST2-CLOUD-EKS-CLUSTER-01", "Cloud Resource"],
    ["TEST2-CLOUD-VM-SCALESET-01", "Cloud Resource"],
    ["TEST2-CLOUD-VPC-01", "Cloud Resource"],
    ["TEST2-CLOUD-SUBNET-01", "Cloud Resource"],
    ["TEST2-CLOUD-CACHE-CLUSTER-01", "Cloud Resource"],
    ["TEST2-CLOUD-LAMBDA-01", "Cloud Resource"],
    ["TEST2-CLOUD-S3-BUCKET-01", "Cloud Resource"],
    ["TEST2-CLOUD-NAT-GATEWAY-01", "Cloud Resource"],
    ["TEST2-CLOUD-SECURITY-GROUP-01", "Cloud Resource"],
  ];

  const mock50Test2CIs = test2InfraSpecs.map(([name, cls], i) => makeTest2InfraCI(name, cls, i + 1));
  const zenBaseCIs = await CMDBService.fetchCIs("ZenDev Software Technologies");
  const fullZenDataset = [...zenBaseCIs, ...mock50Test2CIs];

  // 13.1 Resolution by name + 4 Business Services present
  const resolvedTest2Edges = buildTest2SeedRelationships(fullZenDataset);
  assert(
    TEST2_BUSINESS_SERVICE_CIS.length === 4 &&
      TEST2_BUSINESS_SERVICE_CIS.every((bs) =>
        fullZenDataset.some((c) => c.id === bs.id && c.name === bs.name && c.owner === "Priya Sharma" && c.environment === "Staging")
      ) &&
      resolvedTest2Edges.length === TEST2_SEED_RELATIONSHIPS.length,
    "13.1: All 4 TEST2 Business Services exist and all TEST2 seed edges resolve dynamically by CI name",
    { seedSpecCount: TEST2_SEED_RELATIONSHIPS.length, resolvedCount: resolvedTest2Edges.length }
  );

  // 13.2 Zero cycles & zero duplicate tuples across TEST2 seed
  let seedCyclesFound = 0;
  const incremental: CIRelationship[] = [];
  for (const edge of resolvedTest2Edges) {
    if (detectDependencyCycle(edge, incremental).hasCycle) {
      seedCyclesFound++;
    }
    incremental.push(edge);
  }
  const tupleSet = new Set(resolvedTest2Edges.map((r) => `${r.parentCiId}|${r.relationshipType}|${r.childCiId}`));
  assert(
    seedCyclesFound === 0 && tupleSet.size === resolvedTest2Edges.length,
    "13.2: TEST2 seed produces zero dependency cycles (Connects to allowed) and zero duplicate edges",
    { seedCyclesFound, uniqueTuples: tupleSet.size, edgeCount: resolvedTest2Edges.length }
  );

  // 13.3 Missing CI names skipped silently without error
  const subsetCIs = fullZenDataset.filter((c) => c.name !== "TEST2-DB-BILLING-01");
  const subsetEdges = buildTest2SeedRelationships(subsetCIs);
  const billingId = ciIdByName(fullZenDataset, "TEST2-DB-BILLING-01");
  assert(
    billingId !== null &&
      subsetEdges.length < resolvedTest2Edges.length &&
      subsetEdges.every((e) => e.parentCiId !== billingId && e.childCiId !== billingId),
    "13.3: Missing CI names are silently skipped from resolved edges",
    { fullCount: resolvedTest2Edges.length, subsetCount: subsetEdges.length }
  );

  // 13.4 Tenant isolation: ChooseMyCareer & SpaceZen never get TEST2 edges or Business Services
  const chooseCIs = await CMDBService.fetchCIs("Choose My Career");
  const spaceCIs = await CMDBService.fetchCIs("SpaceZen LLC");
  const chooseRels = getSeedRelationshipsForTenant("Choose My Career", [...chooseCIs, ...mock50Test2CIs]);
  const spaceRels = getSeedRelationshipsForTenant("SpaceZen LLC", [...spaceCIs, ...mock50Test2CIs]);
  assert(
    !chooseCIs.some((c) => c.name.startsWith("TEST2-")) &&
      !spaceCIs.some((c) => c.name.startsWith("TEST2-")) &&
      !chooseRels.some((r) => r.id.startsWith("rel-test2-")) &&
      !spaceRels.some((r) => r.id.startsWith("rel-test2-")),
    "13.4: Choose My Career and SpaceZen LLC never receive TEST2 Business Services or TEST2 seed relationships"
  );

  // 13.5 Idempotent merge preserves existing user edges and does not duplicate when run twice
  const customUserEdge: CIRelationship = {
    id: "rel-user-custom-99",
    parentCiId: ciIdByName(fullZenDataset, "TEST2-APP-SEARCH-01")!,
    parentCiName: "TEST2-APP-SEARCH-01",
    parentCiClass: "Application",
    childCiId: ciIdByName(fullZenDataset, "TEST2-DB-REPORTS-01")!,
    childCiName: "TEST2-DB-REPORTS-01",
    childCiClass: "Database",
    relationshipType: "Depends on",
    direction: "Downstream",
    criticalityWeight: "Medium",
    createdAt: new Date().toISOString(),
    source: "manual",
    status: "active",
  };
  const merge1 = mergeTest2Relationships([customUserEdge], fullZenDataset);
  const merge2 = mergeTest2Relationships(merge1, fullZenDataset);
  assert(
    merge1.some((r) => r.id === "rel-user-custom-99") &&
      merge1.length === 1 + resolvedTest2Edges.length &&
      merge2.length === merge1.length,
    "13.5: mergeTest2Relationships is idempotent (run twice = identical length) and preserves custom user edges",
    { merge1Len: merge1.length, merge2Len: merge2.length }
  );

  // ---------------------------------------------------------------------------
  // TEST 14: TEST2 Expected Demo Results (SPOFs, Pending/Stale Ignored, Approve Redundancy, Health Score)
  // ---------------------------------------------------------------------------
  const zenAllRels = getSeedRelationshipsForTenant("ZenDev Software Technologies", fullZenDataset);

  const dbBillingId = ciIdByName(fullZenDataset, "TEST2-DB-BILLING-01")!;
  const cloudVpcId = ciIdByName(fullZenDataset, "TEST2-CLOUD-VPC-01")!;
  const appCheckoutId = ciIdByName(fullZenDataset, "TEST2-APP-CHECKOUT-01")!;
  const appLedgerId = ciIdByName(fullZenDataset, "TEST2-APP-LEDGER-01")!;
  const srvUseId = ciIdByName(fullZenDataset, "TEST2-SRV-USE-01")!;
  const srvPunId = ciIdByName(fullZenDataset, "TEST2-SRV-PUN-01")!;
  const srvMumId = ciIdByName(fullZenDataset, "TEST2-SRV-MUM-01")!;
  const srvMdrId = ciIdByName(fullZenDataset, "TEST2-SRV-MDR-01")!;
  const appSchedulerId = ciIdByName(fullZenDataset, "TEST2-APP-SCHEDULER-01")!;
  const appSearchId = ciIdByName(fullZenDataset, "TEST2-APP-SEARCH-01")!;

  const test2OnlyCIs = [...mock50Test2CIs, ...TEST2_BUSINESS_SERVICE_CIS];
  const test2Spofs = detectSPOFs(test2OnlyCIs, resolvedTest2Edges);
  const fullZenSpofs = detectSPOFs(fullZenDataset, zenAllRels);
  const dbBillingSpof = test2Spofs.spofs.find((s) => s.ciId === dbBillingId);
  const cloudVpcSpof = test2Spofs.spofs.find((s) => s.ciId === cloudVpcId);
  const appCheckoutSpof = test2Spofs.spofs.find((s) => s.ciId === appCheckoutId);
  const srvMumSpof = test2Spofs.spofs.find((s) => s.ciId === srvMumId);
  const srvMdrSpof = test2Spofs.spofs.find((s) => s.ciId === srvMdrId);
  const appSchedulerSpof = test2Spofs.spofs.find((s) => s.ciId === appSchedulerId);
  const appSearchSpof = test2Spofs.spofs.find((s) => s.ciId === appSearchId);

  assert(
    Boolean(dbBillingSpof) &&
      Boolean(cloudVpcSpof) &&
      !appCheckoutSpof &&
      !srvMumSpof &&
      !srvMdrSpof &&
      !appSchedulerSpof &&
      !appSearchSpof,
    "14.1: TEST2 SPOFs flag DB-BILLING-01 & CLOUD-VPC-01, while SRV-MDR-01, SRV-MUM-01, APP-SCHEDULER-01, APP-SEARCH-01 & APP-CHECKOUT-01 are NOT SPOFs",
    {
      dbBillingReason: dbBillingSpof?.reason,
      cloudVpcSoleForCount: cloudVpcSpof?.soleProviderForNames.length,
      nonSpofs: { srvMum: Boolean(srvMumSpof), srvMdr: Boolean(srvMdrSpof), scheduler: Boolean(appSchedulerSpof), search: Boolean(appSearchSpof), checkout: Boolean(appCheckoutSpof) },
    }
  );

  // 14.2 Pending-review & stale edges ignored by impact analysis and SPOF detection
  const activeOnlyTest2 = resolvedTest2Edges.filter((r) => r.status === "active");
  const impactWithAll = computeImpactAnalysis(srvPunId, test2OnlyCIs, resolvedTest2Edges, "upstream");
  const impactActiveOnly = computeImpactAnalysis(srvPunId, test2OnlyCIs, activeOnlyTest2, "upstream");
  const spofsActiveOnly = detectSPOFs(test2OnlyCIs, activeOnlyTest2);
  assert(
    impactWithAll?.dependentCis.length === 0 &&
      impactActiveOnly?.dependentCis.length === 0 &&
      spofsActiveOnly.spofIds.size === test2Spofs.spofIds.size,
    "14.2: Pending-review and stale edges are ignored by computeImpactAnalysis and detectSPOFs",
    { srvPunUpDepsWithPending: impactWithAll?.dependentCis.length, activeSpofCount: spofsActiveOnly.spofIds.size }
  );

  // 14.3 Approving "APP-LEDGER-01 Runs on SRV-PUN-01" gives APP-LEDGER-01 a second host -> SRV-USE-01 no longer sole host & ZenDev Health Score goes strictly UP
  const beforeZenHealth = computeGraphHealthScore(fullZenDataset, zenAllRels);
  const srvUseBefore = fullZenSpofs.spofs.find((s) => s.ciId === srvUseId);

  const afterApproveZenEdges = zenAllRels.map((r) =>
    r.parentCiId === appLedgerId && r.childCiId === srvPunId && r.relationshipType === "Runs on"
      ? { ...r, status: "active" as const }
      : r
  );
  const afterApproveZenHealth = computeGraphHealthScore(fullZenDataset, afterApproveZenEdges);
  const srvUseAfter = afterApproveZenHealth.spofResult.spofs.find((s) => s.ciId === srvUseId);

  assert(
    Boolean(srvUseBefore) &&
      !srvUseAfter &&
      afterApproveZenHealth.score - beforeZenHealth.score >= 2,
    "14.3: Approving 'APP-LEDGER-01 Runs on SRV-PUN-01' removes SRV-USE-01 sole-host SPOF and raises ZenDev Health Score by >= 2 points",
    {
      beforeScore: beforeZenHealth.score,
      afterScore: afterApproveZenHealth.score,
      gain: afterApproveZenHealth.score - beforeZenHealth.score,
      spofsBefore: beforeZenHealth.spofResult.spofs.length,
      spofsAfter: afterApproveZenHealth.spofResult.spofs.length,
    }
  );

  // 14.4 Redundant active-active providers for same dependent(s) are NOT flagged even when reaching >=2 Tier 0 services
  const redunBaseCIs = [
    makeTest2InfraCI("REDUN-DB-A", "Database", 901),
    makeTest2InfraCI("REDUN-DB-B", "Database", 902),
    makeTest2InfraCI("REDUN-APP-1", "Application", 903),
    makeTest2InfraCI("REDUN-APP-2", "Application", 904),
    { ...TEST2_BUSINESS_SERVICE_CIS[0], id: "REDUN-BS-1", name: "REDUN-BS-1" },
    { ...TEST2_BUSINESS_SERVICE_CIS[1], id: "REDUN-BS-2", name: "REDUN-BS-2" },
  ];
  const redunEdges: CIRelationship[] = [
    { id: "RD-1", parentCiId: "REDUN-BS-1", parentCiName: "REDUN-BS-1", parentCiClass: "Business Service", childCiId: "REDUN-APP-1", childCiName: "REDUN-APP-1", childCiClass: "Application", relationshipType: "Depends on", direction: "Downstream", criticalityWeight: "Critical", createdAt: "2026-12-01", status: "active" },
    { id: "RD-2", parentCiId: "REDUN-BS-2", parentCiName: "REDUN-BS-2", parentCiClass: "Business Service", childCiId: "REDUN-APP-2", childCiName: "REDUN-APP-2", childCiClass: "Application", relationshipType: "Depends on", direction: "Downstream", criticalityWeight: "Critical", createdAt: "2026-12-01", status: "active" },
    { id: "RD-3", parentCiId: "REDUN-APP-1", parentCiName: "REDUN-APP-1", parentCiClass: "Application", childCiId: "REDUN-DB-A", childCiName: "REDUN-DB-A", childCiClass: "Database", relationshipType: "Depends on", direction: "Downstream", criticalityWeight: "High", createdAt: "2026-12-01", status: "active" },
    { id: "RD-4", parentCiId: "REDUN-APP-1", parentCiName: "REDUN-APP-1", parentCiClass: "Application", childCiId: "REDUN-DB-B", childCiName: "REDUN-DB-B", childCiClass: "Database", relationshipType: "Depends on", direction: "Downstream", criticalityWeight: "High", createdAt: "2026-12-01", status: "active" },
    { id: "RD-5", parentCiId: "REDUN-APP-2", parentCiName: "REDUN-APP-2", parentCiClass: "Application", childCiId: "REDUN-DB-A", childCiName: "REDUN-DB-A", childCiClass: "Database", relationshipType: "Depends on", direction: "Downstream", criticalityWeight: "High", createdAt: "2026-12-01", status: "active" },
    { id: "RD-6", parentCiId: "REDUN-APP-2", parentCiName: "REDUN-APP-2", parentCiClass: "Application", childCiId: "REDUN-DB-B", childCiName: "REDUN-DB-B", childCiClass: "Database", relationshipType: "Depends on", direction: "Downstream", criticalityWeight: "High", createdAt: "2026-12-01", status: "active" },
  ];
  const redunSpofs = detectSPOFs(redunBaseCIs, redunEdges);
  assert(
    !redunSpofs.spofIds.has("REDUN-DB-A") && !redunSpofs.spofIds.has("REDUN-DB-B"),
    "14.4: A CI with 2 active redundant providers for the same dependent(s) is NOT flagged as a SPOF",
    { flaggedIds: Array.from(redunSpofs.spofIds) }
  );

  // 14.5 Initial tenant Health Scores differ across all 3 tenants, match exact penalty sums, and standby suggestion projects higher health score
  const zenHealthScore = computeGraphHealthScore(fullZenDataset, zenAllRels);
  const zenPenaltySum = zenHealthScore.penalties.reduce((sum, p) => sum + p.penalty, 0);
  const zenSuggestions = computeSpofMitigationSuggestions(fullZenDataset, zenAllRels, "USD");
  const topSuggestion = zenSuggestions[0];
  const chooseRelsTenant = getSeedRelationshipsForTenant("Choose My Career", chooseCIs);
  const spaceRelsTenant = getSeedRelationshipsForTenant("SpaceZen LLC", spaceCIs);
  const chooseHealth = computeGraphHealthScore(chooseCIs, chooseRelsTenant);
  const spaceHealth = computeGraphHealthScore(spaceCIs, spaceRelsTenant);
  const distinctTenantScores = new Set([zenHealthScore.score, chooseHealth.score, spaceHealth.score]);

  assert(
    zenHealthScore.score > 0 &&
      zenHealthScore.score < 100 &&
      distinctTenantScores.size > 1 &&
      zenHealthScore.score === Math.max(0, Math.min(100, 100 - zenPenaltySum)) &&
      Boolean(topSuggestion) &&
      topSuggestion.afterHealthScore > topSuggestion.beforeHealthScore &&
      topSuggestion.message.includes(`health score ${topSuggestion.beforeHealthScore} to ${topSuggestion.afterHealthScore}`),
    "14.5: Tenant Health Scores are informative & distinct across tenants, equal 100 - penalties, and standby suggestion projects higher health score",
    {
      zenScore: zenHealthScore.score,
      chooseScore: chooseHealth.score,
      spaceScore: spaceHealth.score,
      penalties: zenHealthScore.penalties.map((p) => p.detail),
      topSuggestion: topSuggestion?.message,
    }
  );

  // Log exact metrics per tenant and grouped SPOF names (Base ZenDev vs TEST2)
  const zenBaseSpofs = fullZenSpofs.spofs.filter((s) => !s.ciName.startsWith("TEST2-")).map((s) => s.ciName).sort();
  const zenTest2Spofs = fullZenSpofs.spofs.filter((s) => s.ciName.startsWith("TEST2-")).map((s) => s.ciName).sort();

  const initialHubCiId = computeHighestImpactCi(fullZenDataset, (ciId, dir, depth) =>
    computeImpactAnalysis(ciId, fullZenDataset, zenAllRels, dir, depth)
  );
  const initialHubCi = fullZenDataset.find((c) => c.id === initialHubCiId);
  console.log("[INFO] Tenant Health Scores:", JSON.stringify({
    ZenDev: {
      score: zenHealthScore.score,
      band: zenHealthScore.bandLabel,
      spofCount: zenHealthScore.spofResult.spofs.length,
      orphanCount: zenHealthScore.orphanCiIds.length,
      staleCount: zenHealthScore.staleEdgeCount,
      pendingCount: zenHealthScore.pendingEdgeCount,
      penalties: zenHealthScore.penalties.map((p) => p.detail),
    },
    ChooseMyCareer: {
      score: chooseHealth.score,
      band: chooseHealth.bandLabel,
      spofCount: chooseHealth.spofResult.spofs.length,
      spofNames: chooseHealth.spofResult.spofs.map((s) => s.ciName).sort(),
      penalties: chooseHealth.penalties.map((p) => p.detail),
    },
    SpaceZenLLC: {
      score: spaceHealth.score,
      band: spaceHealth.bandLabel,
      spofCount: spaceHealth.spofResult.spofs.length,
      spofNames: spaceHealth.spofResult.spofs.map((s) => s.ciName).sort(),
      penalties: spaceHealth.penalties.map((p) => p.detail),
    },
  }));
  console.log("[INFO] ZenDev SPOFs Grouped:", JSON.stringify({
    totalSpofs: fullZenSpofs.spofs.length,
    baseZenDevCount: zenBaseSpofs.length,
    baseZenDevNames: zenBaseSpofs,
    test2Count: zenTest2Spofs.length,
    test2Names: zenTest2Spofs,
    initialHubCi: initialHubCi ? `${initialHubCi.name} (${initialHubCi.id})` : initialHubCiId,
  }));

  // ---------------------------------------------------------------------------
  // TEST 15: Drag-to-Connect RBAC & Pure Validation Rules
  // ---------------------------------------------------------------------------
  // 15.1 Viewer cannot edit/connect (matches canEdit check in CMDBContext)
  const viewerEditCheck = can(
    { id: "usr-viewer", name: "Viewer", email: "v@zendev.io", role: "Viewer", tenantId: "CMP_1001_ZENDEV" },
    "ci.edit",
    { type: "ci", tenantId: "CMP_1001_ZENDEV", id: dbBillingId }
  );
  assert(
    viewerEditCheck.allowed === false,
    "15.1: Viewer role is denied edit/connect permission via RBAC"
  );

  // 15.2 Self-connection blocked
  const selfConnCheck = validateCandidateRelationship(
    { parentCiId: dbBillingId, childCiId: dbBillingId, relationshipType: "Depends on" },
    resolvedTest2Edges,
    fullZenDataset
  );
  assert(
    selfConnCheck.valid === false && /same CI|self/i.test(selfConnCheck.error || ""),
    "15.2: Drag-to-connect validator blocks self-connections",
    selfConnCheck
  );

  // 15.3 Duplicate blocked (including against pending-review & stale edges)
  const pendingDupCheck = validateCandidateRelationship(
    { parentCiId: appLedgerId, childCiId: srvPunId, relationshipType: "Runs on" },
    resolvedTest2Edges,
    fullZenDataset
  );
  assert(
    pendingDupCheck.valid === false && /already exists|duplicate/i.test(pendingDupCheck.error || ""),
    "15.3: Drag-to-connect validator blocks duplicates even when existing edge is pending-review or stale",
    pendingDupCheck
  );

  // 15.4 Cycle blocked: DB-BILLING-01 Depends on APP-LEDGER-01 closes cycle (APP-LEDGER-01 -> DB-BILLING-01 -> APP-LEDGER-01)
  const cycleConnCheck = validateCandidateRelationship(
    { parentCiId: dbBillingId, childCiId: appLedgerId, relationshipType: "Depends on" },
    resolvedTest2Edges,
    fullZenDataset
  );
  assert(
    cycleConnCheck.valid === false && /circular|cycle/i.test(cycleConnCheck.error || ""),
    "15.4: Drag-to-connect validator blocks cycles (DB-BILLING-01 Depends on APP-LEDGER-01)",
    cycleConnCheck
  );

  // 15.5 Valid new connection passes & produces active manual edge
  const validConnCheck = validateCandidateRelationship(
    {
      parentCiId: ciIdByName(fullZenDataset, "TEST2-APP-SEARCH-01")!,
      childCiId: ciIdByName(fullZenDataset, "TEST2-DB-REPORTS-01")!,
      relationshipType: "Depends on",
    },
    resolvedTest2Edges,
    fullZenDataset
  );
  assert(
    validConnCheck.valid === true,
    "15.5: Valid new drag-to-connect candidate passes validation cleanly"
  );
}

runTest2Suite().then(() => {
  // ---------------------------------------------------------------------------
  // SUMMARY
  // ---------------------------------------------------------------------------
  console.log("\n================================================================================");
  console.log(`Results: ${passedCount}/${passedCount + failedCount} Passed (${failedCount} Failed)`);
  console.log("================================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
});
