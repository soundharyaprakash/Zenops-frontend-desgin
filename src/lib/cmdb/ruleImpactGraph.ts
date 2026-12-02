import {
  CIItem,
  CIRelationship,
  DiscoverySource,
  ReconciliationRule,
} from "../../types/cmdb";
import { simulateRuleExecution, RuleSimulationResult } from "../cmdb-metrics/rule-simulation";
import { computeImpactAnalysis } from "../relationships/impact-logic";

export type RuleEdgeStyleKind = "manual" | "discovered" | "review";

export interface RuleSourceNodeModel {
  id: string;
  name: string;
  rank: number;
  edgeStyle: RuleEdgeStyleKind;
  healthStatus?: string;
}

export interface RuleHubNodeModel {
  id: string;
  ruleId: string;
  name: string;
  ciClass: string;
  mergeAction: string;
  active: boolean;
  identificationKeys: string[];
  matchedCIs: number;
  wouldUpdate: number;
  needsReview: number;
}

export interface RuleClassNodeModel {
  id: string;
  ciClass: string;
  matchedCount: number;
  wouldUpdateCount: number;
  needsReviewCount: number;
  matchedCiIds: string[];
  matchedCiPreviews: Array<{ id: string; name: string; environment: string; owner: string }>;
  edgeStyle: RuleEdgeStyleKind;
}

export interface RuleServiceNodeModel {
  id: string;
  ciId: string;
  name: string;
  ciClass: string;
  criticality: string;
  operationalStatus: string;
  impactedByCount: number;
  edgeStyle: RuleEdgeStyleKind;
}

export interface RuleImpactEdgeModel {
  id: string;
  source: string;
  target: string;
  label: string;
  edgeStyle: RuleEdgeStyleKind;
}

export interface RuleReviewQueueRef {
  ciId: string;
  ciClass: string;
  status: string;
  sourceA?: { name: string };
  sourceB?: { name: string };
}

export interface RuleImpactGraphModel {
  hub: RuleHubNodeModel;
  sources: RuleSourceNodeModel[];
  targetClassNode: RuleClassNodeModel | null;
  impactedServices: RuleServiceNodeModel[];
  edges: RuleImpactEdgeModel[];
  simulation: RuleSimulationResult;
  hasZeroMatches: boolean;
}

/**
 * Classifies an upstream discovery source's edge style:
 * - "manual": human/manual provisioning sources
 * - "review": source involved in pending review conflict, degraded/failed telemetry, or draft rule approval
 * - "discovered": automated discovery connector flowing normally
 */
export function classifySourceEdgeStyle(
  sourceName: string,
  rule: ReconciliationRule,
  discoverySources: Pick<DiscoverySource, "name" | "status" | "result">[] = [],
  pendingQueueForClass: RuleReviewQueueRef[] = []
): { edgeStyle: RuleEdgeStyleKind; healthStatus?: string } {
  const lower = sourceName.toLowerCase();
  if (lower.includes("manual")) {
    return { edgeStyle: "manual", healthStatus: "Manual" };
  }

  const dsMatch = discoverySources.find(
    (ds) => ds.name.toLowerCase() === lower
  );
  const hasConflictInQueue = pendingQueueForClass.some(
    (q) =>
      q.sourceA?.name.toLowerCase() === lower ||
      q.sourceB?.name.toLowerCase() === lower
  );

  if (
    hasConflictInQueue ||
    rule.approvalStatus === "Pending Approval" ||
    dsMatch?.status === "Error" ||
    dsMatch?.result === "Failed"
  ) {
    return {
      edgeStyle: "review",
      healthStatus: dsMatch?.status === "Error" ? "Failed" : dsMatch?.status || "Needs Review",
    };
  }

  return { edgeStyle: "discovered", healthStatus: dsMatch?.status || "Active" };
}

/**
 * Builds the pure left-to-right graph model for a selected ReconciliationRule:
 * Sources (rank 1..N) -> Rule Hub (with key chips) -> CI Class (matched counts) -> Impacted Business Services.
 */
export function buildRuleImpactGraphModel(params: {
  rule: ReconciliationRule;
  cis: CIItem[];
  relationships: CIRelationship[];
  discoverySources?: Pick<DiscoverySource, "name" | "status" | "result">[];
  reviewQueue?: RuleReviewQueueRef[];
}): RuleImpactGraphModel {
  const { rule, cis, relationships, discoverySources = [], reviewQueue = [] } = params;
  const simulation = simulateRuleExecution(rule, cis);
  const matchedSet = new Set(simulation.matchedCiIds);
  const matchedCis = cis.filter((c) => matchedSet.has(c.id));

  const pendingQueueForClass = reviewQueue.filter(
    (q) =>
      q.status === "Pending" &&
      q.ciClass.toLowerCase() === (rule.ciClass || "").toLowerCase()
  );

  const reviewCiIds = new Set<string>();
  for (const ci of matchedCis) {
    if (ci.qualityFlags && ci.qualityFlags.length > 0) {
      reviewCiIds.add(ci.id);
    }
  }
  for (const q of pendingQueueForClass) {
    reviewCiIds.add(q.ciId);
  }

  const needsReviewCount = reviewCiIds.size;
  const wouldUpdateCount = simulation.attributesModified;

  const hubId = `rule-hub-${rule.id}`;
  const hub: RuleHubNodeModel = {
    id: hubId,
    ruleId: rule.id,
    name: rule.name,
    ciClass: rule.ciClass,
    mergeAction: rule.mergeAction,
    active: rule.active,
    identificationKeys: [...(rule.identifierAttributes || [])],
    matchedCIs: simulation.matchedCIs,
    wouldUpdate: wouldUpdateCount,
    needsReview: needsReviewCount,
  };

  const edges: RuleImpactEdgeModel[] = [];

  // 1. Upstream Discovery Sources in configured precedence order
  const sources: RuleSourceNodeModel[] = (rule.sourcePriority || []).map((srcName, idx) => {
    const rank = idx + 1;
    const nodeId = `rule-src-${rule.id}-${idx}`;
    const { edgeStyle, healthStatus } = classifySourceEdgeStyle(
      srcName,
      rule,
      discoverySources,
      pendingQueueForClass
    );
    edges.push({
      id: `edge-${nodeId}-to-${hubId}`,
      source: nodeId,
      target: hubId,
      label: `Rank #${rank}`,
      edgeStyle,
    });
    return {
      id: nodeId,
      name: srcName,
      rank,
      edgeStyle,
      healthStatus,
    };
  });

  if (simulation.matchedCIs === 0) {
    return {
      hub,
      sources,
      targetClassNode: null,
      impactedServices: [],
      edges,
      simulation,
      hasZeroMatches: true,
    };
  }

  // 2. Downstream CI Class Node
  const classNodeId = `rule-class-${rule.id}`;
  const classEdgeStyle: RuleEdgeStyleKind =
    needsReviewCount > 0 ? "review" : "discovered";

  const targetClassNode: RuleClassNodeModel = {
    id: classNodeId,
    ciClass: rule.ciClass,
    matchedCount: simulation.matchedCIs,
    wouldUpdateCount,
    needsReviewCount,
    matchedCiIds: simulation.matchedCiIds,
    matchedCiPreviews: matchedCis.slice(0, 5).map((c) => ({
      id: c.id,
      name: c.name,
      environment: c.environment,
      owner: c.owner,
    })),
    edgeStyle: classEdgeStyle,
  };

  edges.push({
    id: `edge-${hubId}-to-${classNodeId}`,
    source: hubId,
    target: classNodeId,
    label: `${simulation.matchedCIs} matched`,
    edgeStyle: classEdgeStyle,
  });

  // 3. Far-Right Impacted Business Services (reusing calculateImpact upstream traversal)
  const serviceAgg = new Map<
    string,
    { ci: CIItem; matchedDrivers: Set<string>; edgeStyles: Set<RuleEdgeStyleKind> }
  >();

  for (const matchedCiId of simulation.matchedCiIds) {
    const impact = computeImpactAnalysis(matchedCiId, cis, relationships, "upstream", 3);
    if (!impact) continue;
    for (const dep of impact.dependentCis) {
      if (
        dep.ci.ciClass === "Business Service" ||
        dep.ci.ciClass === "Service Offering"
      ) {
        const relStyle: RuleEdgeStyleKind =
          dep.relationship.status === "pending-review" ||
          dep.relationship.status === "pending"
            ? "review"
            : dep.relationship.source === "discovered"
            ? "discovered"
            : "manual";
        const existing = serviceAgg.get(dep.ci.id) || {
          ci: dep.ci,
          matchedDrivers: new Set<string>(),
          edgeStyles: new Set<RuleEdgeStyleKind>(),
        };
        existing.matchedDrivers.add(matchedCiId);
        existing.edgeStyles.add(relStyle);
        serviceAgg.set(dep.ci.id, existing);
      }
    }
  }

  const impactedServices: RuleServiceNodeModel[] = Array.from(serviceAgg.values())
    .sort(
      (a, b) =>
        b.matchedDrivers.size - a.matchedDrivers.size ||
        a.ci.name.localeCompare(b.ci.name)
    )
    .slice(0, 5)
    .map(({ ci, matchedDrivers, edgeStyles }) => {
      const resolvedStyle: RuleEdgeStyleKind = edgeStyles.has("review")
        ? "review"
        : edgeStyles.has("discovered")
        ? "discovered"
        : "manual";
      const svcNodeId = `rule-svc-${ci.id}`;
      edges.push({
        id: `edge-${classNodeId}-to-${svcNodeId}`,
        source: classNodeId,
        target: svcNodeId,
        label: `${matchedDrivers.size} CIs`,
        edgeStyle: resolvedStyle,
      });
      return {
        id: svcNodeId,
        ciId: ci.id,
        name: ci.name,
        ciClass: ci.ciClass,
        criticality: ci.businessCriticality,
        operationalStatus: ci.operationalStatus,
        impactedByCount: matchedDrivers.size,
        edgeStyle: resolvedStyle,
      };
    });

  return {
    hub,
    sources,
    targetClassNode,
    impactedServices,
    edges,
    simulation,
    hasZeroMatches: false,
  };
}
