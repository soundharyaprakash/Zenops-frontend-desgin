/**
 * n8n-Style Workflow Canvas Theme & Style Specifications
 * Defines colors, edge styles, markers, and animations for ZenOps CMDB graph.
 */

import { CIClass, CriticalityWeight, RelationshipType } from "../../../types/cmdb";

export interface EdgeStyleConfig {
  stroke: string;
  strokeDasharray?: string;
  markerEnd?: string;
  markerStart?: string;
  strokeWidth: number;
  labelBg: string;
  labelColor: string;
}

export const TIER_CONFIG = [
  { tier: 0, label: "Tier 0 · Business Services", subtitle: "Customer-facing & revenue impact", color: "#3B82F6" },
  { tier: 1, label: "Tier 1 · Applications", subtitle: "Core microservices & web apps", color: "#6366F1" },
  { tier: 2, label: "Tier 2 · Compute & Pods", subtitle: "Kubernetes containers & VMs", color: "#06B6D4" },
  { tier: 3, label: "Tier 3 · Databases & Storage", subtitle: "Stateful persistence & caches", color: "#10B981" },
  { tier: 4, label: "Tier 4 · Network & Security", subtitle: "Routing, gateways & firewalls", color: "#F59E0B" },
];

export function getTierFromClass(ciClass: CIClass): number {
  switch (ciClass) {
    case "Business Service":
    case "Service Offering":
      return 0;
    case "Application":
    case "SaaS Subscription":
      return 1;
    case "Container/Pod":
    case "Server/VM":
      return 2;
    case "Database":
      return 3;
    case "Network Device":
    case "Security Devices":
    case "Cloud Resource":
      return 4;
    default:
      return 2;
  }
}

/**
 * Edge visual styling by relationship type:
 * - Depends on: solid line, arrowhead, blue-grey
 * - Runs on: dashed line, purple, server icon
 * - Hosted on: dashed line, teal, fan-out
 * - Connects to: dotted line, orange
 * - Contains: thin solid line with diamond marker at parent
 * - Provides to: solid line, green, arrowhead
 */
export function getEdgeBaseColor(relType: RelationshipType): string {
  switch (relType) {
    case "Depends on":
      return "#64748B"; // slate-500
    case "Runs on":
      return "#A855F7"; // purple-500
    case "Hosted on":
      return "#14B8A6"; // teal-500
    case "Connects to":
      return "#F97316"; // orange-500
    case "Contains":
      return "#94A3B8"; // slate-400
    case "Provides to":
      return "#22C55E"; // green-500
    default:
      return "#64748B";
  }
}

export function getCriticalityStrokeWidth(crit?: CriticalityWeight): number {
  switch (crit) {
    case "Critical":
      return 3.5;
    case "High":
      return 2.5;
    case "Medium":
      return 2.0;
    case "Low":
    default:
      return 1.5;
  }
}
