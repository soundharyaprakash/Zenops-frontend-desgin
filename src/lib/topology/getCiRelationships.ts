import {
  CIClass,
  CIItem,
  CIRelationship,
  CriticalityWeight,
  RelationshipSource,
  RelationshipStatus,
  RelationshipType,
} from "../../types/cmdb";
import { resolveTenantId } from "../attestation/selectors";

export type TopologyDirection = "both" | "upstream" | "downstream";
export type TopologyDepth = 1 | 2 | 3;

export interface TopologyNodeItem {
  id: string;
  name: string;
  ciClass: CIClass;
  operationalStatus: string;
  lifecycleStatus: string;
  environment: string;
  businessCriticality: string;
  trustScore: number;
  role: "focus" | "upstream" | "downstream";
  /** 0 for focus, negative (-1..-3) for upstream, positive (+1..+3) for downstream */
  hop: number;
  isHealthy: boolean;
}

export interface TopologyEdgeItem {
  id: string;
  source: string;
  target: string;
  relationshipType: RelationshipType;
  direction: "upstream" | "downstream";
  criticalityWeight: CriticalityWeight;
  status?: RelationshipStatus;
  sourceType?: RelationshipSource;
  hop: number;
}

export interface TopologyNeighborRow {
  relationshipId: string;
  ciId: string;
  ciName: string;
  ciClass: CIClass;
  operationalStatus: string;
  environment: string;
  relationshipType: RelationshipType;
  direction: "upstream" | "downstream";
  hop: number;
  status?: RelationshipStatus;
}

export interface CiRelationshipsSummary {
  dependsOnCount: number;
  impactsCount: number;
  businessServicesAffected: number;
  criticality: string;
}

export interface GetCiRelationshipsOptions {
  cis: CIItem[];
  relationships: CIRelationship[];
  activeTenant?: string;
  depth?: TopologyDepth;
  direction?: TopologyDirection;
  types?: RelationshipType[];
  maxNodes?: number;
}

export interface GetCiRelationshipsResult {
  focusCi: CIItem | null;
  nodes: TopologyNodeItem[];
  edges: TopologyEdgeItem[];
  upstream: TopologyNeighborRow[];
  downstream: TopologyNeighborRow[];
  summary: CiRelationshipsSummary;
  availableTypes: RelationshipType[];
  totalNodeCount: number;
  isCapped: boolean;
}

function isCiInTenant(ci: CIItem, activeTenant?: string): boolean {
  if (!activeTenant) return true;
  const targetTenantId = resolveTenantId(activeTenant);
  if (ci.company_id && targetTenantId) {
    return ci.company_id === targetTenantId;
  }
  if (ci.company) {
    return ci.company === activeTenant;
  }
  return true;
}

function toNodeItem(
  ci: CIItem,
  role: TopologyNodeItem["role"],
  hop: number
): TopologyNodeItem {
  return {
    id: ci.id,
    name: ci.name,
    ciClass: ci.ciClass,
    operationalStatus: ci.operationalStatus,
    lifecycleStatus: ci.lifecycleStatus,
    environment: ci.environment,
    businessCriticality: ci.businessCriticality,
    trustScore: ci.trustScore,
    role,
    hop,
    isHealthy: ci.operationalStatus === "Operational",
  };
}

/**
 * Pure graph builder for CI-scoped topology views.
 * Enforces active-tenant isolation, cycle protection, depth/direction/type filters, and node capping.
 */
export function getCiRelationships(
  ciId: string,
  options: GetCiRelationshipsOptions
): GetCiRelationshipsResult {
  const {
    cis,
    relationships,
    activeTenant,
    depth = 1,
    direction = "both",
    types = [],
    maxNodes = 60,
  } = options;

  const tenantCiMap = new Map<string, CIItem>();
  for (const ci of cis) {
    if (isCiInTenant(ci, activeTenant)) {
      tenantCiMap.set(ci.id, ci);
    }
  }

  const focusCi = tenantCiMap.get(ciId) ?? null;
  if (!focusCi) {
    return {
      focusCi: null,
      nodes: [],
      edges: [],
      upstream: [],
      downstream: [],
      summary: {
        dependsOnCount: 0,
        impactsCount: 0,
        businessServicesAffected: 0,
        criticality: "Unknown",
      },
      availableTypes: [],
      totalNodeCount: 0,
      isCapped: false,
    };
  }

  // Strictly scope relationships to edges where both endpoints exist in the active tenant
  const tenantRelationships = relationships.filter(
    (rel) => tenantCiMap.has(rel.parentCiId) && tenantCiMap.has(rel.childCiId)
  );

  // Collect all relationship types reachable within `depth` (before type filter) for filter UI
  const availableTypeSet = new Set<RelationshipType>();
  {
    const scanVisited = new Set<string>([ciId]);
    const scanQueue: Array<{ id: string; hop: number }> = [{ id: ciId, hop: 0 }];
    while (scanQueue.length > 0) {
      const curr = scanQueue.shift()!;
      if (curr.hop >= depth) continue;
      for (const rel of tenantRelationships) {
        if (rel.childCiId === curr.id && rel.parentCiId !== curr.id) {
          availableTypeSet.add(rel.relationshipType);
          if (!scanVisited.has(rel.parentCiId)) {
            scanVisited.add(rel.parentCiId);
            scanQueue.push({ id: rel.parentCiId, hop: curr.hop + 1 });
          }
        }
        if (rel.parentCiId === curr.id && rel.childCiId !== curr.id) {
          availableTypeSet.add(rel.relationshipType);
          if (!scanVisited.has(rel.childCiId)) {
            scanVisited.add(rel.childCiId);
            scanQueue.push({ id: rel.childCiId, hop: curr.hop + 1 });
          }
        }
      }
    }
  }

  const typeFilterSet = types.length > 0 ? new Set<RelationshipType>(types) : null;
  const nodeMap = new Map<string, TopologyNodeItem>();
  nodeMap.set(focusCi.id, toNodeItem(focusCi, "focus", 0));

  const edges: TopologyEdgeItem[] = [];
  const seenEdgeIds = new Set<string>();
  const upstream: TopologyNeighborRow[] = [];
  const downstream: TopologyNeighborRow[] = [];

  // Upstream BFS: parentCiId -> childCiId (items that focusCi depends on)
  if (direction === "both" || direction === "upstream") {
    const upVisited = new Set<string>([ciId]);
    const upQueue: Array<{ id: string; hop: number }> = [{ id: ciId, hop: 0 }];

    while (upQueue.length > 0) {
      const curr = upQueue.shift()!;
      if (curr.hop >= depth) continue;

      for (const rel of tenantRelationships) {
        if (rel.childCiId !== curr.id || rel.parentCiId === curr.id) continue;
        if (typeFilterSet && !typeFilterSet.has(rel.relationshipType)) continue;

        const parentCi = tenantCiMap.get(rel.parentCiId);
        if (!parentCi) continue;

        const nextHop = curr.hop + 1;
        if (!seenEdgeIds.has(rel.id)) {
          seenEdgeIds.add(rel.id);
          edges.push({
            id: rel.id,
            source: rel.parentCiId,
            target: rel.childCiId,
            relationshipType: rel.relationshipType,
            direction: "upstream",
            criticalityWeight: rel.criticalityWeight,
            status: rel.status,
            sourceType: rel.source,
            hop: nextHop,
          });
          upstream.push({
            relationshipId: rel.id,
            ciId: parentCi.id,
            ciName: parentCi.name,
            ciClass: parentCi.ciClass,
            operationalStatus: parentCi.operationalStatus,
            environment: parentCi.environment,
            relationshipType: rel.relationshipType,
            direction: "upstream",
            hop: nextHop,
            status: rel.status,
          });
        }

        if (!nodeMap.has(parentCi.id)) {
          nodeMap.set(parentCi.id, toNodeItem(parentCi, "upstream", -nextHop));
        }

        if (!upVisited.has(parentCi.id)) {
          upVisited.add(parentCi.id);
          upQueue.push({ id: parentCi.id, hop: nextHop });
        }
      }
    }
  }

  // Downstream BFS: parentCiId -> childCiId (items impacted by focusCi)
  if (direction === "both" || direction === "downstream") {
    const downVisited = new Set<string>([ciId]);
    const downQueue: Array<{ id: string; hop: number }> = [{ id: ciId, hop: 0 }];

    while (downQueue.length > 0) {
      const curr = downQueue.shift()!;
      if (curr.hop >= depth) continue;

      for (const rel of tenantRelationships) {
        if (rel.parentCiId !== curr.id || rel.childCiId === curr.id) continue;
        if (typeFilterSet && !typeFilterSet.has(rel.relationshipType)) continue;

        const childCi = tenantCiMap.get(rel.childCiId);
        if (!childCi) continue;

        const nextHop = curr.hop + 1;
        if (!seenEdgeIds.has(rel.id)) {
          seenEdgeIds.add(rel.id);
          edges.push({
            id: rel.id,
            source: rel.parentCiId,
            target: rel.childCiId,
            relationshipType: rel.relationshipType,
            direction: "downstream",
            criticalityWeight: rel.criticalityWeight,
            status: rel.status,
            sourceType: rel.source,
            hop: nextHop,
          });
          downstream.push({
            relationshipId: rel.id,
            ciId: childCi.id,
            ciName: childCi.name,
            ciClass: childCi.ciClass,
            operationalStatus: childCi.operationalStatus,
            environment: childCi.environment,
            relationshipType: rel.relationshipType,
            direction: "downstream",
            hop: nextHop,
            status: rel.status,
          });
        }

        if (!nodeMap.has(childCi.id)) {
          nodeMap.set(childCi.id, toNodeItem(childCi, "downstream", nextHop));
        }

        if (!downVisited.has(childCi.id)) {
          downVisited.add(childCi.id);
          downQueue.push({ id: childCi.id, hop: nextHop });
        }
      }
    }
  }

  // Apply node cap (keep focus node + closest nodes by hop)
  const focusNode = nodeMap.get(focusCi.id)!;
  const otherNodes = Array.from(nodeMap.values())
    .filter((n) => n.id !== focusCi.id)
    .sort((a, b) => {
      const hopDiff = Math.abs(a.hop) - Math.abs(b.hop);
      if (hopDiff !== 0) return hopDiff;
      return a.name.localeCompare(b.name);
    });

  const totalNodeCount = 1 + otherNodes.length;
  const isCapped = totalNodeCount > maxNodes;
  const keptOthers = isCapped ? otherNodes.slice(0, Math.max(0, maxNodes - 1)) : otherNodes;
  const keptNodes = [focusNode, ...keptOthers];
  const keptNodeIds = new Set(keptNodes.map((n) => n.id));

  const keptEdges = edges.filter(
    (e) => keptNodeIds.has(e.source) && keptNodeIds.has(e.target)
  );

  const uniqueUpstreamIds = new Set(upstream.map((u) => u.ciId));
  const uniqueDownstreamIds = new Set(downstream.map((d) => d.ciId));
  const affectedBusinessServices = new Set(
    downstream
      .filter((d) => d.ciClass === "Business Service")
      .map((d) => d.ciId)
  );

  return {
    focusCi,
    nodes: keptNodes,
    edges: keptEdges,
    upstream,
    downstream,
    summary: {
      dependsOnCount: uniqueUpstreamIds.size,
      impactsCount: uniqueDownstreamIds.size,
      businessServicesAffected: affectedBusinessServices.size,
      criticality: focusCi.businessCriticality || "Not Specified",
    },
    availableTypes: Array.from(availableTypeSet).sort(),
    totalNodeCount,
    isCapped,
  };
}
