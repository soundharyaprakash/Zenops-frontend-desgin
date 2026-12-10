import { CIItem, CIRelationship } from "../../types/cmdb";
import { CurrencyCode, formatMoney } from "../currency";
import { computeImpactAnalysis } from "./impact-logic";

export const CHAOS_HOP_INTERVAL_MS = 700;

export interface ChaosHopStep {
  depth: number;
  nodeIds: string[];
  edgeIds: string[];
  serviceIds: string[];
}

export interface ChaosSimulationPlan {
  sourceCiId: string;
  sourceCiName: string;
  hopSteps: ChaosHopStep[];
  maxDepth: number;
  affectedServices: CIItem[];
  totalRevenuePerHour: number;
  totalRevenueFormatted: string;
  isEmptyImpact: boolean;
}

export interface ChaosVisualState {
  active: boolean;
  sourceCiId: string | null;
  currentHop: number;
  failedNodeIds: Set<string>;
  rippleNodeIds: Set<string>;
  failedEdgeIds: Set<string>;
  downServiceIds: Set<string>;
}

/**
 * Builds the hop-by-hop Chaos Mode cascade timeline from upstream BFS traversal.
 * Strictly ignores pending-review, pending, and stale edges via computeImpactAnalysis().
 */
export function buildChaosSimulationPlan(
  sourceCiId: string,
  cis: CIItem[],
  relationships: CIRelationship[],
  displayCurrency: CurrencyCode = "USD"
): ChaosSimulationPlan | null {
  const sourceCi = cis.find((c) => c.id === sourceCiId);
  if (!sourceCi) return null;

  const impact = computeImpactAnalysis(
    sourceCiId,
    cis,
    relationships,
    "upstream",
    6,
    undefined,
    displayCurrency
  );

  const dependents = impact?.dependentCis || [];
  const stepMap = new Map<number, ChaosHopStep>();

  for (const dep of dependents) {
    const step = stepMap.get(dep.depth) || {
      depth: dep.depth,
      nodeIds: [],
      edgeIds: [],
      serviceIds: [],
    };
    if (!step.nodeIds.includes(dep.ci.id)) step.nodeIds.push(dep.ci.id);
    if (!step.edgeIds.includes(dep.relationship.id)) step.edgeIds.push(dep.relationship.id);
    if (
      (dep.ci.ciClass === "Business Service" || dep.ci.ciClass === "Service Offering") &&
      !step.serviceIds.includes(dep.ci.id)
    ) {
      step.serviceIds.push(dep.ci.id);
    }
    stepMap.set(dep.depth, step);
  }

  const hopSteps = Array.from(stepMap.values()).sort((a, b) => a.depth - b.depth);
  const maxDepth = hopSteps.length > 0 ? hopSteps[hopSteps.length - 1].depth : 0;

  // Preserve topological hop order for blinking Tier 0 services one by one
  const affectedServices: CIItem[] = [];
  const seenSvcIds = new Set<string>();
  const ciMap = new Map(cis.map((c) => [c.id, c]));

  for (const step of hopSteps) {
    for (const svcId of step.serviceIds) {
      if (!seenSvcIds.has(svcId)) {
        seenSvcIds.add(svcId);
        const svc = ciMap.get(svcId);
        if (svc) affectedServices.push(svc);
      }
    }
  }
  // If source CI itself is a Tier 0 service, include it at depth 0
  if (
    (sourceCi.ciClass === "Business Service" || sourceCi.ciClass === "Service Offering") &&
    !seenSvcIds.has(sourceCi.id)
  ) {
    affectedServices.unshift(sourceCi);
  }

  const totalRevenuePerHour = impact?.revenueAtRisk ?? 0;
  const totalRevenueFormatted = formatMoney(totalRevenuePerHour, displayCurrency, {
    compact: false,
    showDecimals: false,
    unit: "hr",
  });

  return {
    sourceCiId: sourceCi.id,
    sourceCiName: sourceCi.name,
    hopSteps,
    maxDepth,
    affectedServices,
    totalRevenuePerHour,
    totalRevenueFormatted,
    isEmptyImpact: dependents.length === 0,
  };
}

/**
 * Computes visual node/edge/service sets at a given cascade hop depth & service-blink cursor.
 */
export function deriveChaosVisualState(
  plan: ChaosSimulationPlan | null,
  active: boolean,
  currentHop: number,
  downServiceCount: number
): ChaosVisualState {
  if (!active || !plan) {
    return {
      active: false,
      sourceCiId: null,
      currentHop: -1,
      failedNodeIds: new Set(),
      rippleNodeIds: new Set(),
      failedEdgeIds: new Set(),
      downServiceIds: new Set(),
    };
  }

  const failedNodeIds = new Set<string>([plan.sourceCiId]);
  const rippleNodeIds = new Set<string>();
  const failedEdgeIds = new Set<string>();

  if (currentHop === 0) {
    rippleNodeIds.add(plan.sourceCiId);
  }

  for (const step of plan.hopSteps) {
    if (step.depth <= currentHop) {
      step.nodeIds.forEach((id) => failedNodeIds.add(id));
      step.edgeIds.forEach((id) => failedEdgeIds.add(id));
      if (step.depth === currentHop) {
        step.nodeIds.forEach((id) => rippleNodeIds.add(id));
      }
    }
  }

  const downServiceIds = new Set<string>(
    plan.affectedServices.slice(0, Math.max(0, downServiceCount)).map((s) => s.id)
  );

  return {
    active: true,
    sourceCiId: plan.sourceCiId,
    currentHop,
    failedNodeIds,
    rippleNodeIds,
    failedEdgeIds,
    downServiceIds,
  };
}
