import {
  CIRelationship,
  CIItem,
  ImpactAnalysisResult,
  ImpactAnalysisDependent,
  BlastRadiusWeights,
} from "../../types/cmdb";
import { convertDetailed, CurrencyCode, formatMoney } from "../currency";

export const DEFAULT_BLAST_RADIUS_WEIGHTS: BlastRadiusWeights = {
  baseScore: 20,
  dependentWeight: 8,
  tier0Weight: 25,
  tier1Weight: 25,
  tier2Weight: 15,
  minScore: 10,
  maxScore: 100,
};

export interface NormalizedDependencyEdge {
  dependentId: string; // The CI that depends on the provider (source)
  providerId: string;  // The CI that provides capability (target)
  relationship: CIRelationship;
  isBidirectional?: boolean;
}

/**
 * Normalizes edge direction based on the universal rule:
 * An edge means "source depends on target".
 * - "Depends on", "Hosted on", "Runs on", "Managed by": parent depends on child
 *   (e.g. A hosted on B => A depends on B; A managed by B => A depends on B)
 * - "Contains", "Provides to": child depends on parent (reverse direction)
 *   (e.g. A contains B => B depends on A; A provides to B => B depends on A)
 * - "Connects to": bidirectional (both directions)
 */
export function getNormalizedDependencies(rel: CIRelationship): NormalizedDependencyEdge[] {
  switch (rel.relationshipType) {
    case "Depends on":
    case "Hosted on":
    case "Runs on":
    case "Managed by":
    case "Owned by":
      return [{ dependentId: rel.parentCiId, providerId: rel.childCiId, relationship: rel, isBidirectional: false }];
    case "Contains":
    case "Provides to":
    case "Backs up":
    case "Used by":
      return [{ dependentId: rel.childCiId, providerId: rel.parentCiId, relationship: rel, isBidirectional: false }];
    case "Connects to":
      return [
        { dependentId: rel.parentCiId, providerId: rel.childCiId, relationship: rel, isBidirectional: true },
        { dependentId: rel.childCiId, providerId: rel.parentCiId, relationship: rel, isBidirectional: true },
      ];
    default:
      return [{ dependentId: rel.parentCiId, providerId: rel.childCiId, relationship: rel, isBidirectional: false }];
  }
}

/**
 * Cycle detection for dependency-type edges:
 * Runs only on the normalized dependency graph.
 * Does NOT flag "Connects to" (bidirectional) as a cycle.
 * Treats "Contains" using the reversed direction.
 */
export function detectDependencyCycle(
  candidateRel: Omit<CIRelationship, "id" | "createdAt">,
  existingRels: CIRelationship[]
): { hasCycle: boolean; cyclePath?: string[] } {
  // 1. "Connects to" is bidirectional by definition and must NOT be flagged as a cycle
  if (candidateRel.relationshipType === "Connects to") {
    return { hasCycle: false };
  }

  // 2. Identify the normalized dependency direction for candidateRel:
  let candidateDependent = candidateRel.parentCiId;
  let candidateProvider = candidateRel.childCiId;
  if (candidateRel.relationshipType === "Contains") {
    candidateDependent = candidateRel.childCiId;
    candidateProvider = candidateRel.parentCiId;
  }

  if (candidateDependent === candidateProvider) {
    return { hasCycle: true, cyclePath: [candidateDependent, candidateProvider] };
  }

  // Build adjacency list for existing normalized dependency edges (ignoring bidirectional "Connects to"):
  const adj = new Map<string, string[]>();
  for (const rel of existingRels) {
    if (rel.relationshipType === "Connects to") continue;
    const normEdges = getNormalizedDependencies(rel);
    for (const edge of normEdges) {
      if (edge.isBidirectional) continue;
      const list = adj.get(edge.dependentId) || [];
      list.push(edge.providerId);
      adj.set(edge.dependentId, list);
    }
  }

  // BFS from candidateProvider to candidateDependent:
  const queue: { current: string; path: string[] }[] = [{ current: candidateProvider, path: [candidateProvider] }];
  const visited = new Set<string>([candidateProvider]);

  while (queue.length > 0) {
    const { current, path } = queue.shift()!;
    if (current === candidateDependent) {
      return { hasCycle: true, cyclePath: [...path, candidateDependent] };
    }
    const neighbors = adj.get(current) || [];
    for (const nxt of neighbors) {
      if (!visited.has(nxt)) {
        visited.add(nxt);
        queue.push({ current: nxt, path: [...path, nxt] });
      }
    }
  }

  return { hasCycle: false };
}

/**
 * Formats and normalizes revenue per hour for business services.
 * Handles undefined, null, numeric strings, zero, and positive numbers.
 */
export function formatRevenuePerHour(
  revenuePerHour: number | string | undefined | null,
  currency: string = "USD"
): { display: string; value: number | null; isConfigured: boolean } {
  if (revenuePerHour === undefined || revenuePerHour === null) {
    return { display: "Revenue impact not configured", value: null, isConfigured: false };
  }

  const rawNum =
    typeof revenuePerHour === "number"
      ? revenuePerHour
      : typeof revenuePerHour === "string" && revenuePerHour.trim() !== ""
        ? Number(revenuePerHour)
        : NaN;

  if (isNaN(rawNum)) {
    return { display: "Revenue impact not configured", value: null, isConfigured: false };
  }

  const currSymbol = currency === "USD" ? "$" : currency ? `${currency} ` : "$";
  return {
    display: `${currSymbol}${rawNum.toLocaleString()}/hr`,
    value: rawNum,
    isConfigured: true,
  };
}

/**
 * Pure, cycle-safe BFS traversal and blast radius risk calculator.
 * Operates on the normalized dependency graph.
 */
export function computeImpactAnalysis(
  ciId: string,
  cis: CIItem[],
  relationships: CIRelationship[],
  mode: "upstream" | "downstream" = "upstream",
  maxDepth = 6,
  weights: BlastRadiusWeights = DEFAULT_BLAST_RADIUS_WEIGHTS,
  displayCurrency: CurrencyCode = "USD"
): ImpactAnalysisResult | null {
  const target = cis.find((c) => c.id === ciId);
  if (!target) return null;

  // Build adjacency list according to normalized dependency direction:
  // Rule: "source depends on target" -> dependentId depends on providerId.
  // In Upstream mode (Change Impact): "If target changes/fails, who depends on it?"
  // Traversal direction: providerId -> dependentId (from target upward to dependent consumers)
  // In Downstream mode (Root Cause): "If target is degraded, what does it depend on?"
  // Traversal direction: dependentId -> providerId (from target downward to underlying infrastructure)
  const adj = new Map<string, { neighborId: string; relationship: CIRelationship }[]>();

  relationships.forEach((rel) => {
    // Only active edges count; pending-review, pending, and stale (>30d or explicit) are ignored.
    if (!isActiveRelationshipEdge(rel)) {
      return;
    }
    const normEdges = getNormalizedDependencies(rel);
    for (const norm of normEdges) {
      if (mode === "upstream") {
        const list = adj.get(norm.providerId) || [];
        list.push({ neighborId: norm.dependentId, relationship: rel });
        adj.set(norm.providerId, list);
      } else {
        const list = adj.get(norm.dependentId) || [];
        list.push({ neighborId: norm.providerId, relationship: rel });
        adj.set(norm.dependentId, list);
      }
    }
  });

  const queue: { ciId: string; depth: number; path: string[]; lastRel: CIRelationship }[] = [];
  const visited = new Set<string>();
  visited.add(ciId);

  const directNeighbors = adj.get(ciId) || [];
  for (const edge of directNeighbors) {
    if (!visited.has(edge.neighborId)) {
      visited.add(edge.neighborId);
      queue.push({
        ciId: edge.neighborId,
        depth: 1,
        path: [ciId, edge.neighborId],
        lastRel: edge.relationship,
      });
    }
  }

  const dependents: ImpactAnalysisDependent[] = [];

  while (queue.length > 0) {
    const item = queue.shift()!;
    const relatedCi = cis.find((c) => c.id === item.ciId);

    if (relatedCi) {
      const isTier0 = relatedCi.ciClass === "Business Service" || relatedCi.ciClass === "Service Offering";
      const isTier1 = relatedCi.businessCriticality.includes("Tier 1") || relatedCi.ciClass === "Application";
      const isTier2 =
        relatedCi.businessCriticality.includes("Tier 2") ||
        relatedCi.ciClass === "Container/Pod" ||
        relatedCi.ciClass === "Server/VM";

      let impactSeverity: "Severe" | "High" | "Moderate" | "Low" = "Moderate";
      if (isTier0 || isTier1) impactSeverity = "Severe";
      else if (isTier2) impactSeverity = "High";
      else if (relatedCi.businessCriticality.includes("Tier 3")) impactSeverity = "Moderate";
      else impactSeverity = "Low";

      dependents.push({
        ci: relatedCi,
        relationship: item.lastRel,
        depth: item.depth,
        path: item.path,
        impactSeverity,
      });

      if (item.depth < maxDepth) {
        const nextNeighbors = adj.get(item.ciId) || [];
        for (const nextEdge of nextNeighbors) {
          if (!visited.has(nextEdge.neighborId)) {
            visited.add(nextEdge.neighborId);
            queue.push({
              ciId: nextEdge.neighborId,
              depth: item.depth + 1,
              path: [...item.path, nextEdge.neighborId],
              lastRel: nextEdge.relationship,
            });
          }
        }
      }
    }
  }

  const affectedBusinessServices = dependents
    .map((d) => d.ci)
    .filter((c) => c.ciClass === "Business Service" || c.ciClass === "Service Offering");

  const tier0Count = affectedBusinessServices.length;
  const tier1Count = dependents.filter(
    (d) => d.ci.businessCriticality.includes("Tier 1") || d.ci.ciClass === "Application"
  ).length;
  const tier2Count = dependents.filter(
    (d) =>
      d.ci.businessCriticality.includes("Tier 2") ||
      d.ci.ciClass === "Container/Pod" ||
      d.ci.ciClass === "Server/VM"
  ).length;

  // Blast Radius Score Formula: min(100, 34 * weighted Tier 0 services reached; default numericWeight = 1)
  const weightedTier0Count = dependents
    .filter((d) => d.ci.ciClass === "Business Service" || d.ci.ciClass === "Service Offering")
    .reduce((sum, d) => sum + (typeof d.relationship.numericWeight === "number" && d.relationship.numericWeight > 0 ? d.relationship.numericWeight : 1), 0);
  const blastRadiusScore = Math.min(100, Math.round(34 * weightedTier0Count));

  // Risk Level: >=75 SEVERE, >=40 HIGH, >0 MODERATE, 0 LOW
  let riskLevel: "Severe" | "High" | "Moderate" | "Low" = "Low";
  if (blastRadiusScore >= 75) riskLevel = "Severe";
  else if (blastRadiusScore >= 40) riskLevel = "High";
  else if (blastRadiusScore > 0) riskLevel = "Moderate";
  else riskLevel = "Low";

  // Revenue at risk: sum of revenue/hr of the business services reached (converted to displayCurrency)
  const rawRevenueAtRisk = affectedBusinessServices.reduce((sum, svc) => {
    const srcCurr = svc.revenueCurrency || svc.currency || "USD";
    const { value } = formatRevenuePerHour(svc.revenuePerHour, srcCurr);
    if (value === null) return sum;
    const conv = convertDetailed(value, srcCurr, displayCurrency);
    return sum + (conv.rateAvailable && conv.amount !== null ? conv.amount : value);
  }, 0);
  const revenueAtRisk = Math.round(rawRevenueAtRisk);
  const revenueAtRiskFormatted = `${formatMoney(revenueAtRisk, displayCurrency, {
    showDecimals: false,
  })}/hr`;

  // Actual maximum hop count reached among affected business services (or all dependents)
  const actualHops =
    affectedBusinessServices.length > 0
      ? Math.max(
          ...dependents
            .filter((d) => affectedBusinessServices.some((s) => s.id === d.ci.id))
            .map((d) => d.depth)
        )
      : dependents.length > 0
      ? Math.max(...dependents.map((d) => d.depth))
      : 0;

  let riskExplanation = "";
  if (riskLevel === "Severe") {
    if (tier0Count > 0) {
      riskExplanation = `Severe risk: propagates to ${tier0Count} Business Service(s) ('${affectedBusinessServices
        .map((s) => s.name)
        .join("', '")}') within ${actualHops} hop${actualHops === 1 ? "" : "s"}.`;
    } else {
      riskExplanation = `Severe risk: high-density cascade across ${dependents.length} interconnected CIs.`;
    }
  } else if (riskLevel === "High") {
    riskExplanation = `High risk: propagates to ${tier0Count} Business Service(s) within ${actualHops} hop${actualHops === 1 ? "" : "s"}.`;
  } else if (riskLevel === "Moderate") {
    riskExplanation = `Moderate risk: propagates to ${tier0Count} Business Service(s) within ${actualHops} hop${actualHops === 1 ? "" : "s"}.`;
  } else {
    riskExplanation = `Low risk: minimal propagation to business services.`;
  }

  const impactedPaths = dependents.map((d) => ({
    ci: d.ci,
    depth: d.depth,
    path: d.path,
  }));

  const rootCauseCandidates = mode === "downstream" ? impactedPaths : undefined;

  return {
    targetCi: target,
    dependentCis: dependents,
    affectedBusinessServices,
    blastRadiusScore,
    riskLevel,
    riskExplanation,
    impactSummary: `${dependents.length} interconnected CIs directly/indirectly affected (${tier0Count} Tier 0 services, ${tier1Count} Tier 1 apps).`,
    revenueAtRisk,
    revenueAtRiskFormatted,
    impactedPaths,
    rootCauseCandidates,
  };
}

export interface NodeNeighborRelationship {
  ci: CIItem;
  relationship: CIRelationship;
  relType: string;
  status: string;
  criticality: string;
}

export interface NodeFocusRelationships {
  dependsOn: NodeNeighborRelationship[];
  usedBy: NodeNeighborRelationship[];
}

/**
 * Returns the incoming ("Used by") and outgoing ("Depends on") relationships for a node.
 */
export function getNodeRelationships(
  ciId: string,
  relationships: CIRelationship[],
  cis: CIItem[]
): NodeFocusRelationships {
  const dependsOn: NodeNeighborRelationship[] = [];
  const usedBy: NodeNeighborRelationship[] = [];

  for (const rel of relationships) {
    const normEdges = getNormalizedDependencies(rel);
    for (const norm of normEdges) {
      if (norm.dependentId === ciId) {
        // ciId depends on norm.providerId (outgoing dependency)
        const otherCi = cis.find((c) => c.id === norm.providerId);
        if (otherCi && !dependsOn.some((d) => d.ci.id === otherCi.id && d.relationship.id === rel.id)) {
          dependsOn.push({
            ci: otherCi,
            relationship: rel,
            relType: rel.relationshipType,
            status: rel.status || "manual",
            criticality: rel.criticalityWeight,
          });
        }
      } else if (norm.providerId === ciId) {
        // norm.dependentId depends on ciId (incoming dependent, i.e. used by)
        const otherCi = cis.find((c) => c.id === norm.dependentId);
        if (otherCi && !usedBy.some((u) => u.ci.id === otherCi.id && u.relationship.id === rel.id)) {
          usedBy.push({
            ci: otherCi,
            relationship: rel,
            relType: rel.relationshipType,
            status: rel.status || "manual",
            criticality: rel.criticalityWeight,
          });
        }
      }
    }
  }

  return { dependsOn, usedBy };
}

export interface SPOFEntry {
  ciId: string;
  ciName: string;
  ciClass: CIItem["ciClass"];
  soleProviderForIds: string[];
  soleProviderForNames: string[];
  unprotectedServiceIds: string[];
  unprotectedServiceNames: string[];
  reason: string;
}

export interface SPOFDetectionResult {
  spofIds: Set<string>;
  spofs: SPOFEntry[];
  activeEdgeCount: number;
}

/**
 * Checks whether a relationship edge is currently active (ignores pending, pending-review, and stale).
 */
export function isRelationshipStale(
  rel: CIRelationship,
  thresholdDays: number = 30,
  nowMs: number = Date.now()
): boolean {
  if (rel.status === "stale") return true;
  if (!rel.lastSeen) return false;
  const thresholdMs = thresholdDays * 24 * 60 * 60 * 1000;
  const seenMs = new Date(rel.lastSeen).getTime();
  return !isNaN(seenMs) && nowMs - seenMs > thresholdMs;
}

export function isActiveRelationshipEdge(rel: CIRelationship, nowMs: number = Date.now()): boolean {
  if (
    rel.status === "pending-review" ||
    rel.status === "pending" ||
    rel.status === "stale" ||
    rel.status === "retired"
  ) {
    return false;
  }
  if (isRelationshipStale(rel, 30, nowMs)) {
    return false;
  }
  return true;
}

/**
 * Feature 2: Detects Single Points of Failure (SPOFs) across active CMDB edges.
 * A CI is flagged as a SPOF if:
 *  1) It is the ONLY active provider of at least one dependent CI, OR
 *  2) Removing it leaves at least one Tier 0 Business Service with no alternate path
 *     to downstream providers/infrastructure.
 */
export function detectSPOFs(
  cis: CIItem[],
  relationships: CIRelationship[],
  nowMs: number = Date.now()
): SPOFDetectionResult {
  const activeEdges = (relationships || []).filter((r) => isActiveRelationshipEdge(r, nowMs));
  const ciMap = new Map<string, CIItem>((cis || []).map((c) => [c.id, c]));

  // dependentId -> Set<providerId>
  const providersByDependent = new Map<string, Set<string>>();
  // dependentId -> Set<providerId> strictly for compute/hosting edges ("Runs on" / "Hosted on")
  const hostsByDependent = new Map<string, Set<string>>();
  // dependentId -> Set<providerId> for non-host edges ("Depends on", "Contains", "Provides to", etc.)
  const nonHostProvidersByDependent = new Map<string, Set<string>>();
  // providerId -> Set<dependentId>
  const dependentsByProvider = new Map<string, Set<string>>();

  for (const rel of activeEdges) {
    const isHostEdge = rel.relationshipType === "Runs on" || rel.relationshipType === "Hosted on";
    for (const norm of getNormalizedDependencies(rel)) {
      if (!ciMap.has(norm.dependentId) || !ciMap.has(norm.providerId)) continue;
      if (norm.dependentId === norm.providerId) continue;

      if (!providersByDependent.has(norm.dependentId)) {
        providersByDependent.set(norm.dependentId, new Set());
      }
      providersByDependent.get(norm.dependentId)!.add(norm.providerId);

      if (isHostEdge) {
        if (!hostsByDependent.has(norm.dependentId)) {
          hostsByDependent.set(norm.dependentId, new Set());
        }
        hostsByDependent.get(norm.dependentId)!.add(norm.providerId);
      } else {
        if (!nonHostProvidersByDependent.has(norm.dependentId)) {
          nonHostProvidersByDependent.set(norm.dependentId, new Set());
        }
        nonHostProvidersByDependent.get(norm.dependentId)!.add(norm.providerId);
      }

      if (!dependentsByProvider.has(norm.providerId)) {
        dependentsByProvider.set(norm.providerId, new Set());
      }
      dependentsByProvider.get(norm.providerId)!.add(norm.dependentId);
    }
  }

  const tier0Services = (cis || []).filter(
    (c) => c.ciClass === "Business Service" || c.ciClass === "Service Offering"
  );

  // Baseline downstream reachable leaf/provider count per Tier 0 service
  const hasAnyProvider = (ciId: string) => (providersByDependent.get(ciId)?.size ?? 0) > 0;
  const reachCountWithout = (startId: string, blockedId?: string): number => {
    const visited = new Set<string>([startId]);
    const queue: string[] = [startId];
    let count = 0;
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const providers = providersByDependent.get(curr);
      if (!providers) continue;
      for (const p of providers) {
        if (p === blockedId || visited.has(p)) continue;
        visited.add(p);
        count++;
        queue.push(p);
      }
    }
    return count;
  };

  const baselineReachByService = new Map<string, number>();
  for (const svc of tier0Services) {
    baselineReachByService.set(svc.id, reachCountWithout(svc.id));
  }

  // Upstream Tier 0 propagation check respecting multi-host compute/hosting failover
  const propagatesToTier0 = (initialFailedIds: string[]): boolean => {
    const failed = new Set<string>(initialFailedIds);
    const queue: string[] = [...initialFailedIds];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const deps = dependentsByProvider.get(curr);
      if (!deps) continue;
      for (const depId of deps) {
        if (failed.has(depId)) continue;
        // If `depId` relies on `curr` only via a host edge while another active host remains healthy, failover absorbs it
        const depHosts = hostsByDependent.get(depId);
        const hasNonHostLink = nonHostProvidersByDependent.get(depId)?.has(curr) ?? false;
        if (
          !hasNonHostLink &&
          depHosts &&
          depHosts.has(curr) &&
          depHosts.size >= 2 &&
          Array.from(depHosts).some((h) => !failed.has(h))
        ) {
          continue;
        }
        const depCi = ciMap.get(depId);
        if (
          depCi &&
          (depCi.ciClass === "Business Service" || depCi.ciClass === "Service Offering")
        ) {
          return true;
        }
        failed.add(depId);
        queue.push(depId);
      }
    }
    return false;
  };

  const spofIds = new Set<string>();
  const spofs: SPOFEntry[] = [];

  for (const ci of cis || []) {
    const myDependents = dependentsByProvider.get(ci.id);
    if (!myDependents || myDependents.size === 0) continue;

    // 1. Direct sole-provider / sole-host check filtered to branches that propagate upstream to >=1 Tier 0 service
    const soleProviderForIds: string[] = [];
    for (const depId of myDependents) {
      const depProviders = providersByDependent.get(depId);
      const depHosts = hostsByDependent.get(depId);
      const isSoleOverall = Boolean(depProviders && depProviders.size === 1 && depProviders.has(ci.id));
      const isSoleHost = Boolean(depHosts && depHosts.size === 1 && depHosts.has(ci.id));
      if (!isSoleOverall && !isSoleHost) continue;

      const depCi = ciMap.get(depId);
      const depIsTier0 =
        depCi?.ciClass === "Business Service" || depCi?.ciClass === "Service Offering";
      if (depIsTier0 || propagatesToTier0([ci.id, depId])) {
        soleProviderForIds.push(depId);
      }
    }

    // 2. Tier 0 Business Service impact / alternate-path check:
    // Find upstream Tier 0 services relying on `ci.id`; check if removing `ci.id`
    // disconnects the service OR if a shared Database / infrastructure CI fans out to >=2 Tier 0 services.
    const unprotectedServiceIds: string[] = [];
    const reachableServices: string[] = [];
    for (const svc of tier0Services) {
      if (svc.id === ci.id || !hasAnyProvider(svc.id)) continue;
      const visited = new Set<string>([svc.id]);
      const q = [svc.id];
      let reachesCi = false;
      while (q.length > 0) {
        const curr = q.shift()!;
        for (const p of providersByDependent.get(curr) || []) {
          if (p === ci.id) {
            reachesCi = true;
            break;
          }
          if (!visited.has(p)) {
            visited.add(p);
            q.push(p);
          }
        }
        if (reachesCi) break;
      }
      if (!reachesCi) continue;
      reachableServices.push(svc.id);

      const baselineCount = baselineReachByService.get(svc.id) || 0;
      const withoutCiCount = reachCountWithout(svc.id, ci.id);
      if (baselineCount > 0 && withoutCiCount === 0) {
        unprotectedServiceIds.push(svc.id);
      }
    }

    // Only flag shared Database / Cloud / Network CIs fanning out to >=2 Tier 0 services
    // if no peer CI already provides redundant active coverage across all of its dependents.
    const hasFullFailoverPeer = Array.from(dependentsByProvider.entries()).some(
      ([peerId, peerDeps]) => {
        if (peerId === ci.id) return false;
        const peerCi = ciMap.get(peerId);
        if (peerCi && peerCi.ciClass !== ci.ciClass) return false;
        return Array.from(myDependents).every((depId) => peerDeps.has(depId));
      }
    );

    const isMultiServiceSharedDataOrInfra =
      reachableServices.length >= 2 &&
      ci.ciClass !== "Business Service" &&
      ci.ciClass !== "Service Offering" &&
      ci.ciClass !== "Application" &&
      myDependents.size >= 2 &&
      !hasFullFailoverPeer;

    if (
      (soleProviderForIds.length > 0 || unprotectedServiceIds.length > 0 || isMultiServiceSharedDataOrInfra) &&
      (soleProviderForIds.length > 0 || propagatesToTier0([ci.id]))
    ) {
      spofIds.add(ci.id);
      const effectiveUnprotected =
        unprotectedServiceIds.length > 0
          ? unprotectedServiceIds
          : isMultiServiceSharedDataOrInfra
          ? reachableServices
          : [];
      const soleProviderForNames = soleProviderForIds
        .map((id) => ciMap.get(id)?.name || id)
        .sort();
      const unprotectedServiceNames = effectiveUnprotected
        .map((id) => ciMap.get(id)?.name || id)
        .sort();

      const parts: string[] = [];
      if (soleProviderForNames.length > 0) {
        parts.push(
          `Only active provider for ${soleProviderForNames.slice(0, 2).join(", ")}${
            soleProviderForNames.length > 2 ? ` +${soleProviderForNames.length - 2} more` : ""
          }`
        );
      }
      if (unprotectedServiceNames.length > 0) {
        parts.push(
          `Impacts ${unprotectedServiceNames.join(", ")} with no redundant failover path`
        );
      }

      spofs.push({
        ciId: ci.id,
        ciName: ci.name,
        ciClass: ci.ciClass,
        soleProviderForIds,
        soleProviderForNames,
        unprotectedServiceIds: effectiveUnprotected,
        unprotectedServiceNames,
        reason: parts.join(" • "),
      });
    }
  }

  return {
    spofIds,
    spofs,
    activeEdgeCount: activeEdges.length,
  };
}

/**
 * Part B3: Pure validator for Add Edge / Drag-to-Connect modals.
 * Blocks self-loops, exact duplicates (across active/pending/stale edges), and dependency cycles.
 */
export function validateCandidateRelationship(
  candidate: {
    parentCiId: string;
    childCiId: string;
    relationshipType: CIRelationship["relationshipType"];
    criticalityWeight?: CIRelationship["criticalityWeight"];
    direction?: CIRelationship["direction"];
  },
  existingRelationships: CIRelationship[],
  cis: CIItem[] = []
): { valid: boolean; error?: string; cyclePath?: string[] } {
  if (!candidate.parentCiId || !candidate.childCiId) {
    return { valid: false, error: "Both Source CI and Target CI are required." };
  }
  if (candidate.parentCiId === candidate.childCiId) {
    return {
      valid: false,
      error: "Self-connection prohibited: Source CI and Target CI cannot be the same.",
    };
  }
  const dup = existingRelationships.find(
    (r) =>
      r.parentCiId === candidate.parentCiId &&
      r.childCiId === candidate.childCiId &&
      r.relationshipType === candidate.relationshipType
  );
  if (dup) {
    return {
      valid: false,
      error: `Duplicate edge: A '${candidate.relationshipType}' relationship already exists between these CIs (${dup.status || "active"}).`,
    };
  }
  const parentCi = cis.find((c) => c.id === candidate.parentCiId);
  const childCi = cis.find((c) => c.id === candidate.childCiId);
  const fullCandidate: Omit<CIRelationship, "id" | "createdAt"> = {
    parentCiId: candidate.parentCiId,
    parentCiName: parentCi?.name || candidate.parentCiId,
    parentCiClass: parentCi?.ciClass || "Application",
    childCiId: candidate.childCiId,
    childCiName: childCi?.name || candidate.childCiId,
    childCiClass: childCi?.ciClass || "Application",
    relationshipType: candidate.relationshipType,
    direction:
      candidate.direction ||
      (candidate.relationshipType === "Connects to" ? "Bidirectional" : "Downstream"),
    criticalityWeight: candidate.criticalityWeight || "High",
  };
  const cycleRes = detectDependencyCycle(fullCandidate, existingRelationships);
  if (cycleRes.hasCycle) {
    const nameById = new Map(cis.map((c) => [c.id, c.name]));
    const readablePath = (cycleRes.cyclePath || [])
      .map((id) => nameById.get(id) || id)
      .join(" → ");
    return {
      valid: false,
      cyclePath: cycleRes.cyclePath,
      error: `Dependency cycle blocked: adding this edge creates a circular dependency (${readablePath}). Use 'Connects to' for bidirectional links.`,
    };
  }
  return { valid: true };
}
