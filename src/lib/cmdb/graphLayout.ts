import type {
  CIClass,
  CIItem,
  CIRelationship,
  CriticalityWeight,
  RelationshipType,
} from "../../types/cmdb";
import { resolveTenantId } from "../attestation/selectors";

export type GraphDirection = "both" | "upstream" | "downstream";
export type GraphDepth = 1 | 2 | 3;

export const NODE_W = 220;
export const NODE_H = 64;
export const FOCUS_W = 240;
export const FOCUS_H = 72;
export const COL_GAP = 120;
export const ROW_GAP = 28;
export const BOUNDS_PADDING = 48;
export const MAX_NODES_CAP = 150;
export const COLLAPSE_TYPE_THRESHOLD = 6;

const CLASS_SORT_ORDER: Record<string, number> = {
  "Business Service": 0,
  "Service Offering": 1,
  Application: 2,
  Database: 3,
  "Cloud Resource": 4,
  "SaaS Subscription": 5,
  "Server/VM": 6,
  "Container/Pod": 7,
  "Network Device": 8,
  Network: 9,
  "Security Devices": 10,
  Storage: 11,
};

const CRITICALITY_RANK: Record<string, number> = {
  "Tier 0 - Mission Critical": 0,
  "Tier 1 - Mission Critical": 1,
  "Tier 2 - Business Critical": 2,
  "Tier 2 - Business Operational": 3,
  "Tier 3 - Business Operational": 4,
  "Tier 4 - Non-Critical": 5,
};

export interface LayoutGraphNode {
  id: string;
  name: string;
  ciClass: CIClass;
  environment: string;
  operationalStatus: string;
  lifecycleStatus: string;
  businessCriticality: string;
  owner: string;
  trustScore: number;
  revenuePerHour?: number;
  column: number; // 0 = focus, negative = upstream, positive = downstream
  x: number;
  y: number;
  width: number;
  height: number;
  isFocus: boolean;
  isCollapsedGroup?: boolean;
  collapsedCount?: number;
  collapsedGroupKey?: string;
  collapsedMemberIds?: string[];
  dependentCount: number;
}

export interface LayoutGraphEdge {
  id: string;
  source: string;
  target: string;
  relationshipType: RelationshipType;
  relations: Array<{
    id: string;
    relationshipType: RelationshipType;
    criticalityWeight: CriticalityWeight;
    status?: string;
  }>;
  count: number;
  isBidirectional: boolean;
  path: string;
  labelX: number;
  labelY: number;
  parallelIndex: number;
}

export interface GraphBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface GraphLayoutResult {
  focusCi: CIItem | null;
  nodes: LayoutGraphNode[];
  edges: LayoutGraphEdge[];
  availableTypeCounts: Array<{ type: RelationshipType; count: number }>;
  totalNodesBeforeCap: number;
  isCapped: boolean;
  hasUpstream: boolean;
  hasDownstream: boolean;
  bounds: GraphBounds;
}

export interface BuildGraphLayoutOptions {
  cis: CIItem[];
  relationships: CIRelationship[];
  activeTenant?: string;
  depth?: GraphDepth;
  direction?: GraphDirection;
  types?: RelationshipType[];
  expandedGroupKeys?: string[];
  maxNodes?: number;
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

function getClassRank(ciClass: string): number {
  return CLASS_SORT_ORDER[ciClass] ?? 99;
}

function getCriticalityRank(crit: string): number {
  return CRITICALITY_RANK[crit] ?? 99;
}

function sanitizeFinite(val: number, fallback: number, label: string): number {
  if (typeof val === "number" && Number.isFinite(val)) {
    return val;
  }
  if (typeof process !== "undefined" && process.env.NODE_ENV !== "production") {
    console.warn(`[graphLayout] Replaced non-finite ${label} (${String(val)}) with ${fallback}`);
  }
  return fallback;
}

/**
 * Generates an orthogonal smooth-step SVG path with 8px corner radius
 * leaving from right-middle of source and entering left-middle of target.
 */
export function buildSmoothStepPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  parallelOffset = 0,
  radius = 8
): { path: string; labelX: number; labelY: number } {
  const startX = sanitizeFinite(x1, 0, "edge.x1");
  const startY = sanitizeFinite(y1, 0, "edge.y1");
  const endX = sanitizeFinite(x2, 0, "edge.x2");
  const endY = sanitizeFinite(y2, 0, "edge.y2");

  const dy = endY - startY;
  const dx = endX - startX;

  if (Math.abs(dy) < 1 && Math.abs(parallelOffset) < 1 && dx > 0) {
    return {
      path: `M ${startX} ${startY} L ${endX} ${endY}`,
      labelX: (startX + endX) / 2,
      labelY: startY,
    };
  }

  if (dx >= 24) {
    const midX = startX + dx * 0.5 + parallelOffset * 2;
    const r = Math.min(radius, Math.abs(dx) / 4, Math.max(2, Math.abs(dy) / 2));

    if (Math.abs(dy) < 2) {
      if (Math.abs(parallelOffset) < 2) {
        return {
          path: `M ${startX} ${startY} L ${endX} ${endY}`,
          labelX: (startX + endX) / 2,
          labelY: startY,
        };
      }
      const detourY = startY + parallelOffset;
      const r2 = Math.min(radius, Math.abs(parallelOffset) / 2);
      const sign = parallelOffset > 0 ? 1 : -1;
      const xA = startX + 24;
      const xB = endX - 24;
      const path = [
        `M ${startX} ${startY}`,
        `L ${xA - r2} ${startY}`,
        `Q ${xA} ${startY} ${xA} ${startY + sign * r2}`,
        `L ${xA} ${detourY - sign * r2}`,
        `Q ${xA} ${detourY} ${xA + r2} ${detourY}`,
        `L ${xB - r2} ${detourY}`,
        `Q ${xB} ${detourY} ${xB} ${detourY - sign * r2}`,
        `L ${xB} ${endY + sign * r2}`,
        `Q ${xB} ${endY} ${xB + r2} ${endY}`,
        `L ${endX} ${endY}`,
      ].join(" ");
      return { path, labelX: (xA + xB) / 2, labelY: detourY };
    }

    const signY = dy > 0 ? 1 : -1;
    const path = [
      `M ${startX} ${startY}`,
      `L ${midX - r} ${startY}`,
      `Q ${midX} ${startY} ${midX} ${startY + signY * r}`,
      `L ${midX} ${endY - signY * r}`,
      `Q ${midX} ${endY} ${midX + r} ${endY}`,
      `L ${endX} ${endY}`,
    ].join(" ");

    return {
      path,
      labelX: midX,
      labelY: (startY + endY) / 2,
    };
  }

  // Backwards or same-column edge: route cleanly around
  const loopOffset = (parallelOffset || 0) + 52;
  const outX = startX + 26;
  const inX = endX - 26;
  const routeY = Math.max(startY, endY) + loopOffset;
  const r = 8;
  const path = [
    `M ${startX} ${startY}`,
    `L ${outX - r} ${startY}`,
    `Q ${outX} ${startY} ${outX} ${startY + r}`,
    `L ${outX} ${routeY - r}`,
    `Q ${outX} ${routeY} ${outX - r} ${routeY}`,
    `L ${inX + r} ${routeY}`,
    `Q ${inX} ${routeY} ${inX} ${routeY - r}`,
    `L ${inX} ${endY + r}`,
    `Q ${inX} ${endY} ${inX + r} ${endY}`,
    `L ${endX} ${endY}`,
  ].join(" ");

  return {
    path,
    labelX: (outX + inX) / 2,
    labelY: routeY,
  };
}

/**
 * Pure single-pass layered left-to-right graph layout builder for CI 360.
 * 1. Filters nodes by depth/direction/type via BFS.
 * 2. Keeps only edges whose both endpoints exist.
 * 3. Assigns deterministic finite coordinates and exact padded bounds.
 */
export function buildCI360GraphLayout(
  focusCiId: string,
  options: BuildGraphLayoutOptions
): GraphLayoutResult {
  const {
    cis,
    relationships,
    activeTenant,
    depth = 1,
    direction = "both",
    types = [],
    expandedGroupKeys = [],
    maxNodes = MAX_NODES_CAP,
  } = options;

  const tenantCiMap = new Map<string, CIItem>();
  for (const ci of cis) {
    if (isCiInTenant(ci, activeTenant)) {
      tenantCiMap.set(ci.id, ci);
    }
  }

  const focusCi = tenantCiMap.get(focusCiId) ?? null;
  if (!focusCi) {
    return {
      focusCi: null,
      nodes: [],
      edges: [],
      availableTypeCounts: [],
      totalNodesBeforeCap: 0,
      isCapped: false,
      hasUpstream: false,
      hasDownstream: false,
      bounds: {
        minX: -FOCUS_W / 2 - BOUNDS_PADDING,
        minY: -FOCUS_H / 2 - BOUNDS_PADDING,
        maxX: FOCUS_W / 2 + BOUNDS_PADDING,
        maxY: FOCUS_H / 2 + BOUNDS_PADDING,
        width: FOCUS_W + BOUNDS_PADDING * 2,
        height: FOCUS_H + BOUNDS_PADDING * 2,
      },
    };
  }

  const tenantRels = relationships.filter(
    (r) =>
      tenantCiMap.has(r.parentCiId) &&
      tenantCiMap.has(r.childCiId) &&
      r.parentCiId !== r.childCiId
  );

  // Downstream dependent count per CI
  const dependentCountMap = new Map<string, number>();
  for (const r of tenantRels) {
    dependentCountMap.set(r.parentCiId, (dependentCountMap.get(r.parentCiId) ?? 0) + 1);
  }

  // Scan reachable edges within depth & direction for type filter counts
  const typeCounts = new Map<RelationshipType, number>();
  const scanSeenEdges = new Set<string>();
  const scanReachable = (dir: "upstream" | "downstream") => {
    const visited = new Set<string>([focusCiId]);
    const queue: Array<{ id: string; hop: number }> = [{ id: focusCiId, hop: 0 }];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (curr.hop >= depth) continue;
      for (const rel of tenantRels) {
        const isMatch =
          dir === "upstream" ? rel.childCiId === curr.id : rel.parentCiId === curr.id;
        if (!isMatch) continue;
        const neighborId = dir === "upstream" ? rel.parentCiId : rel.childCiId;
        if (!scanSeenEdges.has(rel.id)) {
          scanSeenEdges.add(rel.id);
          typeCounts.set(rel.relationshipType, (typeCounts.get(rel.relationshipType) ?? 0) + 1);
        }
        if (!visited.has(neighborId)) {
          visited.add(neighborId);
          queue.push({ id: neighborId, hop: curr.hop + 1 });
        }
      }
    }
  };
  if (direction === "both" || direction === "upstream") scanReachable("upstream");
  if (direction === "both" || direction === "downstream") scanReachable("downstream");

  const availableTypeCounts = Array.from(typeCounts.entries())
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));

  const typeFilterSet = types.length > 0 ? new Set<RelationshipType>(types) : null;

  // Step 1: BFS depth level assignment (upstream = negative, downstream = positive)
  const upDistMap = new Map<string, number>();
  const downDistMap = new Map<string, number>();

  if (direction === "both" || direction === "upstream") {
    const upQueue: Array<{ id: string; hop: number }> = [{ id: focusCiId, hop: 0 }];
    upDistMap.set(focusCiId, 0);
    while (upQueue.length > 0) {
      const curr = upQueue.shift()!;
      if (curr.hop >= depth) continue;
      for (const rel of tenantRels) {
        if (rel.childCiId !== curr.id) continue;
        if (typeFilterSet && !typeFilterSet.has(rel.relationshipType)) continue;
        const nextHop = curr.hop + 1;
        if (!upDistMap.has(rel.parentCiId)) {
          upDistMap.set(rel.parentCiId, nextHop);
          upQueue.push({ id: rel.parentCiId, hop: nextHop });
        }
      }
    }
  }

  if (direction === "both" || direction === "downstream") {
    const downQueue: Array<{ id: string; hop: number }> = [{ id: focusCiId, hop: 0 }];
    downDistMap.set(focusCiId, 0);
    while (downQueue.length > 0) {
      const curr = downQueue.shift()!;
      if (curr.hop >= depth) continue;
      for (const rel of tenantRels) {
        if (rel.parentCiId !== curr.id) continue;
        if (typeFilterSet && !typeFilterSet.has(rel.relationshipType)) continue;
        const nextHop = curr.hop + 1;
        if (!downDistMap.has(rel.childCiId)) {
          downDistMap.set(rel.childCiId, nextHop);
          downQueue.push({ id: rel.childCiId, hop: nextHop });
        }
      }
    }
  }

  // Merge into final column assignment: smaller |dist|, ties break to upstream (negative)
  const colMap = new Map<string, number>();
  colMap.set(focusCiId, 0);

  const reachableIds = new Set<string>([
    ...upDistMap.keys(),
    ...downDistMap.keys(),
  ]);

  for (const id of reachableIds) {
    if (id === focusCiId) continue;
    const u = upDistMap.get(id);
    const d = downDistMap.get(id);
    if (u !== undefined && d !== undefined) {
      colMap.set(id, u <= d ? -u : d);
    } else if (u !== undefined) {
      colMap.set(id, -u);
    } else if (d !== undefined) {
      colMap.set(id, d);
    } else {
      colMap.set(id, 1);
    }
  }

  // Step 2: Apply 150-node cap sorted by hop distance + criticality
  const allOtherIds = Array.from(colMap.keys()).filter((id) => id !== focusCiId);
  const totalNodesBeforeCap = 1 + allOtherIds.length;
  const isCapped = totalNodesBeforeCap > maxNodes;

  let keptIds = new Set<string>([focusCiId, ...allOtherIds]);
  if (isCapped) {
    const sortedOthers = allOtherIds.sort((a, b) => {
      const hopDiff = Math.abs(colMap.get(a) ?? 1) - Math.abs(colMap.get(b) ?? 1);
      if (hopDiff !== 0) return hopDiff;
      const ciA = tenantCiMap.get(a)!;
      const ciB = tenantCiMap.get(b)!;
      return getCriticalityRank(ciA.businessCriticality) - getCriticalityRank(ciB.businessCriticality);
    });
    keptIds = new Set<string>([focusCiId, ...sortedOthers.slice(0, Math.max(0, maxNodes - 1))]);
  }

  // Step 3: Filter edges so ONLY edges with both endpoints in keptIds remain
  const filteredEdges = tenantRels.filter((rel) => {
    if (!keptIds.has(rel.parentCiId) || !keptIds.has(rel.childCiId)) return false;
    if (typeFilterSet && !typeFilterSet.has(rel.relationshipType)) return false;
    const pCol = colMap.get(rel.parentCiId);
    const cCol = colMap.get(rel.childCiId);
    if (pCol === undefined || cCol === undefined) return false;
    if (direction === "upstream") return cCol <= 0 && pCol <= 0;
    if (direction === "downstream") return pCol >= 0 && cCol >= 0;
    return true;
  });

  // Step 4: Group nodes by column, collapse >6 per class, and compute finite (x, y)
  const expandedSet = new Set(expandedGroupKeys);
  const nodesByColumn = new Map<number, LayoutGraphNode[]>();
  const collapsedRedirectMap = new Map<string, string>();

  const rawByColumn = new Map<number, CIItem[]>();
  for (const id of keptIds) {
    const ci = tenantCiMap.get(id);
    if (!ci) continue;
    const col = sanitizeFinite(colMap.get(id) ?? 1, 1, `col(${id})`);
    const arr = rawByColumn.get(col) ?? [];
    arr.push(ci);
    rawByColumn.set(col, arr);
  }

  const colPitch = NODE_W + COL_GAP;
  const rowPitch = NODE_H + ROW_GAP;

  for (const [col, colCis] of rawByColumn.entries()) {
    const sorted = [...colCis].sort((a, b) => {
      if (a.id === focusCiId) return -1;
      if (b.id === focusCiId) return 1;
      const rDiff = getClassRank(a.ciClass) - getClassRank(b.ciClass);
      if (rDiff !== 0) return rDiff;
      return a.name.localeCompare(b.name);
    });

    const byClass = new Map<CIClass, CIItem[]>();
    for (const item of sorted) {
      if (item.id === focusCiId) continue;
      const list = byClass.get(item.ciClass) ?? [];
      list.push(item);
      byClass.set(item.ciClass, list);
    }

    const colNodes: LayoutGraphNode[] = [];
    if (col === 0) {
      colNodes.push({
        id: focusCi.id,
        name: focusCi.name,
        ciClass: focusCi.ciClass,
        environment: focusCi.environment,
        operationalStatus: focusCi.operationalStatus,
        lifecycleStatus: focusCi.lifecycleStatus,
        businessCriticality: focusCi.businessCriticality,
        owner: focusCi.owner,
        trustScore: focusCi.trustScore,
        revenuePerHour: focusCi.revenuePerHour,
        column: 0,
        x: -FOCUS_W / 2,
        y: -FOCUS_H / 2,
        width: FOCUS_W,
        height: FOCUS_H,
        isFocus: true,
        dependentCount: dependentCountMap.get(focusCi.id) ?? 0,
      });
    }

    for (const [ciClass, groupList] of byClass.entries()) {
      const groupKey = `col:${col}:class:${ciClass}`;
      if (groupList.length > COLLAPSE_TYPE_THRESHOLD && !expandedSet.has(groupKey)) {
        const groupId = `group-${col}-${ciClass.replace(/[^a-zA-Z0-9]/g, "_")}`;
        for (const m of groupList) {
          collapsedRedirectMap.set(m.id, groupId);
        }
        colNodes.push({
          id: groupId,
          name: `+${groupList.length} ${ciClass}s`,
          ciClass,
          environment: "Mixed",
          operationalStatus: "Operational",
          lifecycleStatus: "Live",
          businessCriticality: groupList[0].businessCriticality,
          owner: "Multiple",
          trustScore: 90,
          column: col,
          x: 0,
          y: 0,
          width: NODE_W,
          height: NODE_H,
          isFocus: false,
          isCollapsedGroup: true,
          collapsedCount: groupList.length,
          collapsedGroupKey: groupKey,
          collapsedMemberIds: groupList.map((m) => m.id),
          dependentCount: groupList.reduce(
            (sum, m) => sum + (dependentCountMap.get(m.id) ?? 0),
            0
          ),
        });
      } else {
        for (const item of groupList) {
          colNodes.push({
            id: item.id,
            name: item.name,
            ciClass: item.ciClass,
            environment: item.environment,
            operationalStatus: item.operationalStatus,
            lifecycleStatus: item.lifecycleStatus,
            businessCriticality: item.businessCriticality,
            owner: item.owner,
            trustScore: item.trustScore,
            revenuePerHour: item.revenuePerHour,
            column: col,
            x: 0,
            y: 0,
            width: NODE_W,
            height: NODE_H,
            isFocus: false,
            dependentCount: dependentCountMap.get(item.id) ?? 0,
          });
        }
      }
    }

    // Center column vertically around y = 0; Focus at (0, 0) center
    const count = colNodes.length;
    const totalHeightSpan = (count - 1) * rowPitch;
    colNodes.forEach((n, idx) => {
      const centerX = col * colPitch;
      const centerY = -totalHeightSpan / 2 + idx * rowPitch;
      n.x = sanitizeFinite(centerX - n.width / 2, 0, `node(${n.id}).x`);
      n.y = sanitizeFinite(centerY - n.height / 2, 0, `node(${n.id}).y`);
    });

    nodesByColumn.set(col, colNodes);
  }

  const allNodes = Array.from(nodesByColumn.values()).flat();
  const nodePosMap = new Map(allNodes.map((n) => [n.id, n]));

  // Step 5: Collapse duplicate / bi-directional edges & compute orthogonal paths
  const edgePairMap = new Map<
    string,
    {
      source: string;
      target: string;
      relations: Array<{
        id: string;
        relationshipType: RelationshipType;
        criticalityWeight: CriticalityWeight;
        status?: string;
      }>;
      directions: Set<string>;
    }
  >();

  for (const rel of filteredEdges) {
    const srcId = collapsedRedirectMap.get(rel.parentCiId) ?? rel.parentCiId;
    const tgtId = collapsedRedirectMap.get(rel.childCiId) ?? rel.childCiId;
    if (srcId === tgtId) continue;
    if (!nodePosMap.has(srcId) || !nodePosMap.has(tgtId)) continue;

    const pairKey = [srcId, tgtId].sort().join("::");
    const existing = edgePairMap.get(pairKey);
    if (!existing) {
      edgePairMap.set(pairKey, {
        source: srcId,
        target: tgtId,
        relations: [
          {
            id: rel.id,
            relationshipType: rel.relationshipType,
            criticalityWeight: rel.criticalityWeight,
            status: rel.status,
          },
        ],
        directions: new Set([`${srcId}->${tgtId}`]),
      });
    } else {
      existing.relations.push({
        id: rel.id,
        relationshipType: rel.relationshipType,
        criticalityWeight: rel.criticalityWeight,
        status: rel.status,
      });
      existing.directions.add(`${srcId}->${tgtId}`);
    }
  }

  const layoutEdges: LayoutGraphEdge[] = Array.from(edgePairMap.entries()).map(
    ([pairKey, group], idx) => {
      const srcNode = nodePosMap.get(group.source)!;
      const tgtNode = nodePosMap.get(group.target)!;

      const x1 = srcNode.x + srcNode.width;
      const y1 = srcNode.y + srcNode.height / 2;
      const x2 = tgtNode.x;
      const y2 = tgtNode.y + tgtNode.height / 2;

      const parallelIndex = idx % 3 === 0 ? 0 : idx % 3 === 1 ? 1 : -1;
      const parallelOffset = parallelIndex * 6;
      const { path, labelX, labelY } = buildSmoothStepPath(x1, y1, x2, y2, parallelOffset, 8);
      const primaryRel = group.relations[0];

      return {
        id: `edge-${pairKey}`,
        source: group.source,
        target: group.target,
        relationshipType: primaryRel.relationshipType,
        relations: group.relations,
        count: group.relations.length,
        isBidirectional: group.directions.size > 1,
        path,
        labelX,
        labelY,
        parallelIndex,
      };
    }
  );

  // Step 6: Compute real bounding box from actual node positions + 48px padding
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const n of allNodes) {
    minX = Math.min(minX, n.x);
    maxX = Math.max(maxX, n.x + n.width);
    minY = Math.min(minY, n.y);
    maxY = Math.max(maxY, n.y + n.height);
  }

  if (!Number.isFinite(minX)) {
    minX = -FOCUS_W / 2;
    maxX = FOCUS_W / 2;
    minY = -FOCUS_H / 2;
    maxY = FOCUS_H / 2;
  }

  minX -= BOUNDS_PADDING;
  maxX += BOUNDS_PADDING;
  minY -= BOUNDS_PADDING;
  maxY += BOUNDS_PADDING;

  // Keep Focus CI horizontally centered when direction === "both"
  if (direction === "both") {
    const halfX = Math.max(Math.abs(minX), Math.abs(maxX));
    minX = -halfX;
    maxX = halfX;
  }

  return {
    focusCi,
    nodes: allNodes,
    edges: layoutEdges,
    availableTypeCounts,
    totalNodesBeforeCap,
    isCapped,
    hasUpstream: allNodes.some((n) => n.column < 0),
    hasDownstream: allNodes.some((n) => n.column > 0),
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    },
  };
}

export interface SimulatedImpactResult {
  rootCiId: string;
  impactedByHop: Map<string, number>;
  impactedCount: number;
  businessServicesCount: number;
  estimatedRevenueExposure: number;
}

export function computeSimulatedImpact(
  rootCiId: string,
  nodes: LayoutGraphNode[],
  edges: LayoutGraphEdge[]
): SimulatedImpactResult {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const impactedByHop = new Map<string, number>();
  const queue: Array<{ id: string; hop: number }> = [{ id: rootCiId, hop: 0 }];
  const visited = new Set<string>([rootCiId]);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const edge of edges) {
      if (edge.source !== curr.id) continue;
      if (!visited.has(edge.target)) {
        visited.add(edge.target);
        const nextHop = curr.hop + 1;
        impactedByHop.set(edge.target, nextHop);
        queue.push({ id: edge.target, hop: nextHop });
      }
    }
  }

  let businessServicesCount = 0;
  let estimatedRevenueExposure = 0;

  for (const id of impactedByHop.keys()) {
    const node = nodeMap.get(id);
    if (!node) continue;
    if (node.ciClass === "Business Service") {
      businessServicesCount += 1;
    }
    if (typeof node.revenuePerHour === "number" && node.revenuePerHour > 0) {
      estimatedRevenueExposure += node.revenuePerHour;
    }
  }

  return {
    rootCiId,
    impactedByHop,
    impactedCount: impactedByHop.size,
    businessServicesCount,
    estimatedRevenueExposure,
  };
}
