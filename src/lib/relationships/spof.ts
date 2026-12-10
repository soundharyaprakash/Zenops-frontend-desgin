import { CIItem, CIRelationship } from "../../types/cmdb";
import type { CurrencyCode } from "../currency";
import {
  computeImpactAnalysis,
  detectSPOFs,
  getNormalizedDependencies,
  isActiveRelationshipEdge,
  type SPOFDetectionResult,
} from "./impact-logic";

export interface HealthPenaltyItem {
  key: "spofs" | "orphans" | "stale" | "pending";
  label: string;
  count: number;
  penalty: number;
  detail: string;
}

export interface GraphHealthScoreResult {
  score: number;
  band: "green" | "amber" | "red";
  bandLabel: "Healthy" | "At Risk" | "Critical";
  spofResult: SPOFDetectionResult;
  orphanCiIds: string[];
  staleEdgeCount: number;
  pendingEdgeCount: number;
  penalties: HealthPenaltyItem[];
}

export interface GraphMitigationSuggestion {
  ciId: string;
  ciName: string;
  ciClass: CIItem["ciClass"];
  beforeBlastRadius: number;
  afterBlastRadius: number;
  reduction: number;
  beforeHealthScore: number;
  afterHealthScore: number;
  healthGain: number;
  message: string;
}

/**
 * Computes the overall 0-100 Graph Health Score by deducting capped penalties for:
 *  - SPOF nodes
 *  - Orphan CIs (no incoming or outgoing edges)
 *  - Stale edges (>30d or status === "stale")
 *  - Pending-review discovery edges
 */
export function computeGraphHealthScore(
  cis: CIItem[],
  relationships: CIRelationship[],
  nowMs: number = Date.now()
): GraphHealthScoreResult {
  const spofResult = detectSPOFs(cis, relationships, nowMs);

  const activeConnectedIds = new Set<string>();
  const connectedIds = new Set<string>();
  let staleEdgeCount = 0;
  let pendingEdgeCount = 0;

  for (const rel of relationships || []) {
    connectedIds.add(rel.parentCiId);
    connectedIds.add(rel.childCiId);

    const isPending = rel.status === "pending-review" || rel.status === "pending";
    const isStale =
      rel.status === "stale" ||
      (!isPending &&
        Boolean(rel.lastSeen) &&
        nowMs - new Date(rel.lastSeen!).getTime() > 30 * 24 * 60 * 60 * 1000);

    if (isPending) pendingEdgeCount++;
    else if (isStale) staleEdgeCount++;
    else {
      activeConnectedIds.add(rel.parentCiId);
      activeConnectedIds.add(rel.childCiId);
    }
  }

  const orphanCiIds = (cis || [])
    .filter((ci) => !connectedIds.has(ci.id))
    .map((ci) => ci.id);

  // Ratio-based, capped penalties scaled by CIs with at least one active edge (no *2 saturation)
  const totalCiCount = (cis || []).length;
  const activeConnectedCiCount = (cis || []).filter((ci) =>
    activeConnectedIds.has(ci.id)
  ).length;
  const totalEdgeCount = (relationships || []).length;

  const spofPenalty = Math.min(
    40,
    Math.round((40 * spofResult.spofs.length) / Math.max(1, activeConnectedCiCount))
  );
  const orphanPenalty = Math.round(
    (25 * orphanCiIds.length) / Math.max(1, totalCiCount)
  );
  const stalePenalty = Math.round(
    (20 * staleEdgeCount) / Math.max(1, totalEdgeCount)
  );
  const pendingPenalty = Math.round(
    (15 * pendingEdgeCount) / Math.max(1, totalEdgeCount)
  );

  const totalPenalty = spofPenalty + orphanPenalty + stalePenalty + pendingPenalty;
  const score = Math.max(0, Math.min(100, 100 - totalPenalty));

  const band: GraphHealthScoreResult["band"] =
    score >= 75 ? "green" : score >= 50 ? "amber" : "red";
  const bandLabel: GraphHealthScoreResult["bandLabel"] =
    band === "green" ? "Healthy" : band === "amber" ? "At Risk" : "Critical";

  const penalties: HealthPenaltyItem[] = [
    {
      key: "spofs",
      label: "Single Points of Failure",
      count: spofResult.spofs.length,
      penalty: spofPenalty,
      detail: `${spofResult.spofs.length} SPOF node(s) (−${spofPenalty} pts)`,
    },
    {
      key: "orphans",
      label: "Orphan CIs (no edges)",
      count: orphanCiIds.length,
      penalty: orphanPenalty,
      detail: `${orphanCiIds.length} unlinked CI(s) (−${orphanPenalty} pts)`,
    },
    {
      key: "stale",
      label: "Stale edges (>30d)",
      count: staleEdgeCount,
      penalty: stalePenalty,
      detail: `${staleEdgeCount} stale edge(s) (−${stalePenalty} pts)`,
    },
    {
      key: "pending",
      label: "Pending review edges",
      count: pendingEdgeCount,
      penalty: pendingPenalty,
      detail: `${pendingEdgeCount} unapproved edge(s) (−${pendingPenalty} pts)`,
    },
  ];

  return {
    score,
    band,
    bandLabel,
    spofResult,
    orphanCiIds,
    staleEdgeCount,
    pendingEdgeCount,
    penalties,
  };
}

/**
 * Simulates adding an in-memory standby provider for top SPOFs and invokes computeImpactAnalysis()
 * to calculate the concrete before -> after blast radius improvement. Never persists anything.
 */
export function computeSpofMitigationSuggestions(
  cis: CIItem[],
  relationships: CIRelationship[],
  displayCurrency: CurrencyCode = "USD",
  limit: number = 4,
  nowMs: number = Date.now()
): GraphMitigationSuggestion[] {
  const { spofs } = detectSPOFs(cis, relationships, nowMs);
  if (spofs.length === 0) return [];

  const beforeHealthScore = computeGraphHealthScore(cis, relationships, nowMs).score;
  const ciMap = new Map<string, CIItem>((cis || []).map((c) => [c.id, c]));
  const suggestions: GraphMitigationSuggestion[] = [];

  // Prioritize highest-fanout SPOFs and cap candidate evaluations so large tenants stay instant
  const candidateSpofs = [...spofs]
    .sort(
      (a, b) =>
        b.unprotectedServiceIds.length * 10 +
        b.soleProviderForIds.length -
        (a.unprotectedServiceIds.length * 10 + a.soleProviderForIds.length)
    )
    .slice(0, 20);

  for (const spof of candidateSpofs) {
    const targetCi = ciMap.get(spof.ciId);
    if (!targetCi) continue;

    // Skip Tier 0 Business Services themselves as standby infrastructure suggestions
    if (
      targetCi.ciClass === "Business Service" ||
      targetCi.ciClass === "Service Offering"
    ) {
      continue;
    }

    const beforeImpact = computeImpactAnalysis(
      targetCi.id,
      cis,
      relationships,
      "upstream",
      6,
      undefined,
      displayCurrency
    );
    const beforeScore = beforeImpact?.blastRadiusScore ?? 0;
    if (beforeScore <= 0) continue;

    // Construct an in-memory standby CI & failover topology clone (never saved)
    const standbyCi: CIItem = {
      ...targetCi,
      id: `${targetCi.id}-STANDBY-SIM`,
      name: `${targetCi.name}-standby`,
    };

    const incomingToSpof = relationships.filter((rel) => {
      if (!isActiveRelationshipEdge(rel, nowMs)) return false;
      return getNormalizedDependencies(rel).some((n) => n.providerId === targetCi.id);
    });

    if (incomingToSpof.length === 0) continue;

    // Reroute half of upstream dependent branches (at least 1 edge) onto the standby node
    const edgesToReroute = new Set<string>();
    if (incomingToSpof.length === 1) {
      edgesToReroute.add(incomingToSpof[0].id);
    } else {
      const rerouteCount = Math.max(1, Math.ceil(incomingToSpof.length / 2));
      incomingToSpof.slice(0, rerouteCount).forEach((rel) => edgesToReroute.add(rel.id));
    }

    const simulatedRels: CIRelationship[] = relationships.map((rel) => {
      if (!edgesToReroute.has(rel.id)) return rel;
      if (rel.childCiId === targetCi.id) {
        return {
          ...rel,
          childCiId: standbyCi.id,
          childCiName: standbyCi.name,
        };
      }
      if (rel.parentCiId === targetCi.id) {
        return {
          ...rel,
          parentCiId: standbyCi.id,
          parentCiName: standbyCi.name,
        };
      }
      return rel;
    });

    const afterImpact = computeImpactAnalysis(
      targetCi.id,
      [...cis, standbyCi],
      simulatedRels,
      "upstream",
      6,
      undefined,
      displayCurrency
    );
    const afterScore = afterImpact?.blastRadiusScore ?? 0;

    if (afterScore < beforeScore) {
      // Model active failover standby in-memory by mirroring incoming provider links to standbyCi
      // (so every dependent gains a 2nd active provider without orphaning targetCi).
      const standbyFailoverEdges: CIRelationship[] = incomingToSpof.map((rel, idx) =>
        rel.childCiId === targetCi.id
          ? {
              ...rel,
              id: `${rel.id}-standby-${idx}`,
              childCiId: standbyCi.id,
              childCiName: standbyCi.name,
            }
          : {
              ...rel,
              id: `${rel.id}-standby-${idx}`,
              parentCiId: standbyCi.id,
              parentCiName: standbyCi.name,
            }
      );
      const afterHealthScore = computeGraphHealthScore(
        [...cis, standbyCi],
        [...relationships, ...standbyFailoverEdges],
        nowMs
      ).score;

      suggestions.push({
        ciId: targetCi.id,
        ciName: targetCi.name,
        ciClass: targetCi.ciClass,
        beforeBlastRadius: beforeScore,
        afterBlastRadius: afterScore,
        reduction: beforeScore - afterScore,
        beforeHealthScore,
        afterHealthScore,
        healthGain: afterHealthScore - beforeHealthScore,
        message: `Add a standby for ${targetCi.name}: blast radius ${beforeScore} to ${afterScore}, health score ${beforeHealthScore} to ${afterHealthScore}`,
      });
    }
  }

  return suggestions
    .sort((a, b) => {
      if (b.reduction !== a.reduction) return b.reduction - a.reduction;
      return b.beforeBlastRadius - a.beforeBlastRadius;
    })
    .slice(0, limit);
}

export { detectSPOFs };
