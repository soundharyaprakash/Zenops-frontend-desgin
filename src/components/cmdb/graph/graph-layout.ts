/**
 * Graph Layout & Subgraph Extraction Logic
 * Uses Dagre for Left-to-Right layout and computes the initial highest-impact CI.
 */

import dagre from "dagre";
import { Node, Edge } from "@xyflow/react";
import { CIItem, CIRelationship } from "../../../types/cmdb";
import { getTierFromClass } from "./graph-theme";

export interface SubgraphResult {
  subgraphCis: CIItem[];
  subgraphRelationships: CIRelationship[];
}

/**
 * Computes the CI with the highest dependency score on page load:
 * 1. Blast radius score (upstream impact within 3 hops)
 * 2. Revenue exposure per hour as tie-breaker
 * 3. Total upstream + downstream relations within 3 hops as secondary tie-breaker
 */
export function computeHighestImpactCi(
  cis: CIItem[],
  getImpactAnalysis: (id: string, dir: "upstream" | "downstream", depth?: number) => {
    blastRadiusScore: number;
    revenueAtRisk?: number;
    dependentCis: any[];
  } | null
): string {
  if (!cis || cis.length === 0) return "";

  let bestCiId = cis[0].id;
  let maxScore = -1;
  let maxRevenue = -1;
  let maxRelations = -1;

  for (const ci of cis) {
    const upstream = getImpactAnalysis(ci.id, "upstream", 3);
    const downstream = getImpactAnalysis(ci.id, "downstream", 3);

    const blastScore = upstream?.blastRadiusScore ?? 0;
    const revenue =
      upstream?.revenueAtRisk ??
      (typeof ci.revenuePerHour === "number" ? ci.revenuePerHour : 0);
    const totalRelations =
      (upstream?.dependentCis?.length ?? 0) + (downstream?.dependentCis?.length ?? 0);

    if (
      blastScore > maxScore ||
      (blastScore === maxScore && revenue > maxRevenue) ||
      (blastScore === maxScore && revenue === maxRevenue && totalRelations > maxRelations)
    ) {
      maxScore = blastScore;
      maxRevenue = revenue;
      maxRelations = totalRelations;
      bestCiId = ci.id;
    }
  }

  return bestCiId;
}

/**
 * Extracts a visible subgraph up to 3 hops (or focus depth) around selected CI.
 * Preserves upstream consumers on the left and downstream infrastructure on the right.
 */
export function extractVisibleSubgraph(
  selectedCiId: string | null,
  cis: CIItem[],
  relationships: CIRelationship[],
  focusMode: boolean,
  focusDepth: 1 | 2 | 3 | 4 | 5 | "all",
  filterPredicate?: (ci: CIItem) => boolean,
  edgeFilterPredicate?: (rel: CIRelationship) => boolean,
  direction: "all" | "upstream" | "downstream" = "all"
): SubgraphResult {
  const ciMap = new Map(cis.map((c) => [c.id, c]));

  if (!selectedCiId || !ciMap.has(selectedCiId)) {
    // No CI selected: return all filtered CIs & edges
    const matchedCis = filterPredicate ? cis.filter(filterPredicate) : cis;
    const matchedIds = new Set(matchedCis.map((c) => c.id));
    const matchedRels = relationships.filter((r) => {
      const allowed = matchedIds.has(r.parentCiId) && matchedIds.has(r.childCiId);
      return allowed && (!edgeFilterPredicate || edgeFilterPredicate(r));
    });
    return { subgraphCis: matchedCis, subgraphRelationships: matchedRels };
  }

  const maxHops = focusDepth === "all" ? 5 : focusDepth;
  const includedNodeIds = new Set<string>([selectedCiId]);

  // BFS Upstream: Find CIs that depend on selectedCiId (incoming edges)
  if (direction === "all" || direction === "upstream") {
    let currentLayer = [selectedCiId];
    for (let hop = 0; hop < maxHops; hop++) {
      const nextLayer: string[] = [];
      relationships.forEach((r) => {
        if (currentLayer.includes(r.childCiId) && !includedNodeIds.has(r.parentCiId)) {
          includedNodeIds.add(r.parentCiId);
          nextLayer.push(r.parentCiId);
        }
      });
      currentLayer = nextLayer;
      if (currentLayer.length === 0) break;
    }
  }

  // BFS Downstream: Find CIs that selectedCiId depends on (outgoing edges)
  if (direction === "all" || direction === "downstream") {
    let currentLayer = [selectedCiId];
    for (let hop = 0; hop < maxHops; hop++) {
      const nextLayer: string[] = [];
      relationships.forEach((r) => {
        if (currentLayer.includes(r.parentCiId) && !includedNodeIds.has(r.childCiId)) {
          includedNodeIds.add(r.childCiId);
          nextLayer.push(r.childCiId);
        }
      });
      currentLayer = nextLayer;
      if (currentLayer.length === 0) break;
    }
  }

  // Filter CIs
  const subgraphCis: CIItem[] = [];
  includedNodeIds.forEach((id) => {
    const ci = ciMap.get(id);
    if (ci) {
      if (!filterPredicate || filterPredicate(ci) || ci.id === selectedCiId) {
        subgraphCis.push(ci);
      }
    }
  });

  const finalNodeIds = new Set(subgraphCis.map((c) => c.id));

  // Filter Edges between visible nodes
  const subgraphRelationships = relationships.filter((r) => {
    const hasBoth = finalNodeIds.has(r.parentCiId) && finalNodeIds.has(r.childCiId);
    if (!hasBoth) return false;
    if (edgeFilterPredicate && !edgeFilterPredicate(r)) return false;
    return true;
  });

  return { subgraphCis, subgraphRelationships };
}

export type GraphLayoutMode = "tiered" | "hierarchical" | "force" | "radial";

export interface DagreLayoutOptions {
  layoutMode?: GraphLayoutMode;
  nodeWidth?: number;
  nodeHeight?: number;
  hubWidth?: number;
  hubHeight?: number;
  nodesep?: number;
  ranksep?: number;
}

/**
 * Shortest undirected/directed BFS path between two CIs for Path Finder.
 */
export function findShortestDependencyPath(
  startId: string,
  endId: string,
  relationships: CIRelationship[]
): { nodeIds: Set<string>; edgeIds: Set<string>; pathLength: number } | null {
  if (!startId || !endId || startId === endId) return null;
  const visited = new Set<string>([startId]);
  const parentMap = new Map<string, { prevId: string; edgeId: string }>();
  const queue: string[] = [startId];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr === endId) {
      const nodeIds = new Set<string>([endId]);
      const edgeIds = new Set<string>();
      let cursor = endId;
      let len = 0;
      while (cursor !== startId) {
        const step = parentMap.get(cursor);
        if (!step) break;
        edgeIds.add(step.edgeId);
        nodeIds.add(step.prevId);
        cursor = step.prevId;
        len += 1;
      }
      return { nodeIds, edgeIds, pathLength: len };
    }

    for (const rel of relationships) {
      const nextId =
        rel.parentCiId === curr
          ? rel.childCiId
          : rel.childCiId === curr
          ? rel.parentCiId
          : null;
      if (nextId && !visited.has(nextId)) {
        visited.add(nextId);
        parentMap.set(nextId, { prevId: curr, edgeId: rel.id });
        queue.push(nextId);
      }
    }
  }
  return null;
}

/**
 * Layout helper supporting Tiered (LR Dagre), Hierarchical (TB Dagre), Radial, and Force-directed modes.
 */
export function layoutElementsWithDagre(
  nodes: Node[],
  edges: Edge[],
  selectedCiId: string | null,
  options: DagreLayoutOptions = {}
): { nodes: Node[]; edges: Edge[] } {
  if (nodes.length === 0) return { nodes: [], edges: [] };

  const mode: GraphLayoutMode = options.layoutMode ?? "tiered";

  if (mode === "radial") {
    const hub = selectedCiId && nodes.some((n) => n.id === selectedCiId) ? selectedCiId : nodes[0].id;
    const distMap = new Map<string, number>([[hub, 0]]);
    const q = [hub];
    while (q.length > 0) {
      const curr = q.shift()!;
      const d = distMap.get(curr)!;
      for (const e of edges) {
        const nb = e.source === curr ? e.target : e.target === curr ? e.source : null;
        if (nb && !distMap.has(nb)) {
          distMap.set(nb, d + 1);
          q.push(nb);
        }
      }
    }
    const rings = new Map<number, Node[]>();
    nodes.forEach((n) => {
      const d = distMap.get(n.id) ?? 2;
      const arr = rings.get(d) ?? [];
      arr.push(n);
      rings.set(d, arr);
    });
    const layoutedNodes = nodes.map((n) => {
      const d = distMap.get(n.id) ?? 2;
      if (d === 0) return { ...n, position: { x: 0, y: 0 } };
      const ring = rings.get(d) || [n];
      const idx = ring.indexOf(n);
      const radius = d * 210;
      const angle = (idx / ring.length) * Math.PI * 2 - Math.PI / 2;
      return {
        ...n,
        position: { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius },
      };
    });
    return { nodes: layoutedNodes, edges };
  }

  if (mode === "force") {
    const pos = new Map<string, { x: number; y: number }>();
    nodes.forEach((n, idx) => {
      const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2;
      const r = 180 + (idx % 3) * 80;
      pos.set(n.id, { x: Math.cos(angle) * r, y: Math.sin(angle) * r });
    });
    if (selectedCiId && pos.has(selectedCiId)) {
      pos.set(selectedCiId, { x: 0, y: 0 });
    }
    for (let iter = 0; iter < 28; iter++) {
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const pA = pos.get(nodes[i].id)!;
          const pB = pos.get(nodes[j].id)!;
          const dx = pB.x - pA.x || 1;
          const dy = pB.y - pA.y || 1;
          const dist = Math.max(40, Math.hypot(dx, dy));
          const rep = 4500 / (dist * dist);
          pA.x -= (dx / dist) * rep;
          pA.y -= (dy / dist) * rep;
          pB.x += (dx / dist) * rep;
          pB.y += (dy / dist) * rep;
        }
      }
      for (const e of edges) {
        const pA = pos.get(e.source);
        const pB = pos.get(e.target);
        if (!pA || !pB) continue;
        const dx = pB.x - pA.x;
        const dy = pB.y - pA.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const pull = (dist - 190) * 0.04;
        pA.x += (dx / dist) * pull;
        pA.y += (dy / dist) * pull;
        pB.x -= (dx / dist) * pull;
        pB.y -= (dy / dist) * pull;
      }
    }
    return {
      nodes: nodes.map((n) => ({ ...n, position: pos.get(n.id) || { x: 0, y: 0 } })),
      edges,
    };
  }

  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));

  const nodeWidth = options.nodeWidth ?? 120;
  const nodeHeight = options.nodeHeight ?? 110;
  const hubWidth = options.hubWidth ?? nodeWidth;
  const hubHeight = options.hubHeight ?? nodeHeight;

  dagreGraph.setGraph({
    rankdir: mode === "hierarchical" ? "TB" : "LR",
    nodesep: options.nodesep ?? 48,
    ranksep: options.ranksep ?? 110,
    marginx: 50,
    marginy: 60,
  });

  nodes.forEach((node) => {
    const isHub = Boolean(selectedCiId && node.id === selectedCiId);
    dagreGraph.setNode(node.id, {
      width: isHub ? hubWidth : nodeWidth,
      height: isHub ? hubHeight : nodeHeight,
    });
  });

  edges.forEach((edge) => {
    dagreGraph.setEdge(edge.source, edge.target);
  });

  dagre.layout(dagreGraph);

  // Map calculated coordinates back to nodes
  const layoutedNodes = nodes.map((node) => {
    const isHub = Boolean(selectedCiId && node.id === selectedCiId);
    const w = isHub ? hubWidth : nodeWidth;
    const h = isHub ? hubHeight : nodeHeight;
    const nodeWithPos = dagreGraph.node(node.id);
    const x = nodeWithPos.x - w / 2;
    let y = nodeWithPos.y - h / 2;

    // Special fan-out positioning for "Hosted on / Runs on" children directly below selected hub
    if (selectedCiId && node.id !== selectedCiId) {
      const isUnderHub = edges.some(
        (e) =>
          e.source === selectedCiId &&
          e.target === node.id &&
          (e.data?.relType === "Hosted on" ||
            e.data?.relType === "Runs on" ||
            e.data?.relType === "Contains")
      );

      if (isUnderHub) {
        const hubNode = dagreGraph.node(selectedCiId);
        if (hubNode) {
          // Keep in the same horizontal band as hub or slightly below
          y = Math.max(y, hubNode.y + hubHeight * 0.85);
        }
      }
    }

    return {
      ...node,
      position: { x, y },
    };
  });

  return { nodes: layoutedNodes, edges };
}
