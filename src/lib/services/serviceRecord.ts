import { CIItem, CIRelationship, RevenueFigureSource } from "../../types/cmdb";
import { formatLifecycleStatus } from "../constants";
import businessServicesSeed from "../../data/business-services.json";
import { isCIStale } from "../cmdb-metrics/stale-thresholds";
import {
  convertDetailed,
  formatMoney,
  getRates,
  roundForCurrency,
  type FxRateTable,
} from "../currency";
import {
  TRUST_TARGET,
  HEALTH_BANDS,
  getBand,
  getHealthBand,
  isBelowTarget,
  isCriticalScore,
  getTargetStatus,
} from "./bands";

export {
  TRUST_TARGET,
  HEALTH_BANDS,
  getBand,
  getHealthBand,
  isBelowTarget,
  isCriticalScore,
  getTargetStatus,
};

export interface OwnerInfo {
  name: string;
  team: string;
  contact: string;
}

export interface RevenueRisk {
  amount: number;
  sourceAmount: number;
  isKnown: boolean;
  currency: string;
  sourceCurrency: string;
  source: RevenueFigureSource;
  validFrom: string;
  declaredBy: string;
  declaredAt: string;
  basis: string;
  timeUnit: string;
  formatted: string;
}

export interface ServiceLiveContext {
  openIncidents: number;
  upcomingChanges: number;
  lastAttestationDate: string;
  staleCiCount: number;
  scoreTrend: number[];
}

export interface ServiceRecord {
  id: string;
  ciId: string;
  canonicalName: string;
  name: string;
  tier: 0 | 1 | 2 | 3;
  tierLabel: string;
  environment: string;
  businessUnit: string;
  businessCapability: string;
  supportGroup: string;
  lifecycleStage: string;
  rtoMinutes: number | null;
  rpoMinutes: number | null;
  rtoFormatted: string;
  rpoFormatted: string;
  revenueRisk: RevenueRisk;
  rtoExposure: number | null;
  rtoExposureFormatted: string;
  businessOwner: OwnerInfo;
  technicalOwner: OwnerInfo;
  dependentCiIds: string[];
  dependentCIs: CIItem[];
  ciCount: number;
  ciCountByClass: Record<string, number>;
  staleCount: number;
  unassignedCount: number;
  lowestScoringCIs: { id: string; name: string; ciClass: string; score: number }[];
  topDrivers: string[];
  trustScore: number;
  scoreAsOf: string;
  calculatedAt: string;
  band: typeof HEALTH_BANDS[keyof typeof HEALTH_BANDS];
  targetStatus: { label: "Target met" | "Below trust target"; variant: "success" | "danger" };
  operationalStatus: "Operational" | "Degraded" | "Maintenance" | "Offline";
  description: string;
  liveContext: ServiceLiveContext;
  hasOwnerWarning: boolean;
  ownerWarningMessage?: string;
}

interface BusinessServiceSeedEntry {
  id: string;
  name: string;
  owner?: string;
  technicalOwner?: string;
  tier?: string;
  rto?: string;
  rpo?: string;
  revenuePerHour?: number;
  companyId?: string;
  tenantId?: string;
}

const SEED_ENTRIES = businessServicesSeed as BusinessServiceSeedEntry[];

function normalizeSeedTenantId(raw?: string): string {
  const s = (raw || "").trim().toLowerCase();
  if (!s) return "CMP_1001_ZENDEV";
  if (s.includes("choose") || s.includes("career")) return "CMP_1009_CHOOSECY";
  if (s.includes("space")) return "CMP_1015_SPACEZEN";
  return "CMP_1001_ZENDEV";
}

function findSeedMetadataForCI(
  ciName: string,
  tenantIdOrName?: string
): BusinessServiceSeedEntry | undefined {
  const lower = ciName.trim().toLowerCase();
  const targetTenant = tenantIdOrName ? normalizeSeedTenantId(tenantIdOrName) : null;
  const scopedSeeds = targetTenant
    ? SEED_ENTRIES.filter(
        (s) => normalizeSeedTenantId(s.tenantId || s.companyId) === targetTenant
      )
    : SEED_ENTRIES;
  return scopedSeeds.find((s) => {
    const seedLower = s.name.trim().toLowerCase();
    return seedLower === lower || seedLower.includes(lower) || lower.includes(seedLower);
  });
}

export function formatCurrency(amount: number, currency = "USD", compact = false): string {
  return formatMoney(amount, currency, { compact });
}

export function formatDurationMinutes(mins: number): string {
  if (mins === 0) return "< 1 min";
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const remainingMins = mins % 60;
  if (remainingMins === 0) return `${hours} hr`;
  return `${hours} hr ${remainingMins} min`;
}

function parseMinutesFromAttr(val: unknown): number | null {
  if (typeof val === "number" && !Number.isNaN(val) && val >= 0) {
    return val;
  }
  if (typeof val !== "string" || !val.trim()) return null;
  const s = val.trim().toLowerCase();
  const numMatch = s.match(/(\d+(?:\.\d+)?)/);
  if (!numMatch) return null;
  const num = Number(numMatch[1]);
  if (Number.isNaN(num)) return null;
  if (s.includes("sec")) return 0;
  if (s.includes("hr") || s.includes("hour")) return Math.round(num * 60);
  return Math.round(num);
}

function parseTierFromCriticality(criticality?: string): 0 | 1 | 2 | 3 {
  const s = (criticality || "").toLowerCase();
  if (s.includes("tier 0")) return 0;
  if (s.includes("tier 1")) return 1;
  if (s.includes("tier 2")) return 2;
  return 3;
}

function cleanOwnerName(owner?: string): string {
  if (!owner || !owner.trim()) return "Unassigned";
  return owner.replace(/\s*\([^)]*\)\s*/g, "").trim() || "Unassigned";
}

function deriveTeamFromOwner(owner: string | undefined, fallbackGroup: string): string {
  if (owner) {
    const paren = owner.match(/\(([^)]+)\)/);
    if (paren && paren[1]) return paren[1].trim();
  }
  return fallbackGroup || "Unassigned";
}

function deriveBusinessUnit(ci: CIItem): string {
  if (ci.businessUnit && ci.businessUnit.trim()) return ci.businessUnit.trim();
  const attrBu = ci.attributes?.businessUnit as string | undefined;
  if (attrBu && attrBu.trim()) return attrBu.trim();
  const cc = (ci.costCenter || "").toUpperCase();
  if (cc.includes("FINTECH") || cc.includes("PAY")) return "FinTech & Payments";
  if (cc.includes("ANALYTICS") || cc.includes("DATA")) return "Data & Analytics";
  if (cc.includes("CORP")) return "Corporate Operations";
  if (cc.includes("COMMERCE") || cc.includes("RETAIL")) return "Digital Commerce";
  return "Platform Engineering";
}

function deriveBusinessCapability(ci: CIItem): string {
  if (ci.businessCapability && ci.businessCapability.trim()) return ci.businessCapability.trim();
  const attrCap = ci.attributes?.businessCapability as string | undefined;
  if (attrCap && attrCap.trim()) return attrCap.trim();
  const lower = ci.name.toLowerCase();
  if (lower.includes("pay")) return "Payment Clearing & Settlement";
  if (lower.includes("portal") || lower.includes("web")) return "Customer Self-Service";
  if (lower.includes("order")) return "Order Orchestration & Fulfillment";
  if (lower.includes("warehouse") || lower.includes("data")) return "Enterprise Analytics & BI";
  if (lower.includes("hr")) return "Workforce & Payroll Administration";
  return "Core Business Operations";
}

function buildAdjacencyMap(relationships: CIRelationship[]): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const rel of relationships) {
    if (!rel.parentCiId || !rel.childCiId) continue;
    let children = adj.get(rel.parentCiId);
    if (!children) {
      children = [];
      adj.set(rel.parentCiId, children);
    }
    children.push(rel.childCiId);
  }
  return adj;
}

/**
 * Traverse downstream relationships from a Business Service CI using O(V + E) adjacency list.
 */
function collectDownstreamCIs(
  serviceCiId: string,
  ciMap: Map<string, CIItem>,
  adj: Map<string, string[]>
): CIItem[] {
  const visited = new Set<string>([serviceCiId]);
  const queue: string[] = [serviceCiId];
  const downstream: CIItem[] = [];
  let head = 0;

  while (head < queue.length) {
    const currentId = queue[head++];
    const children = adj.get(currentId);
    if (!children) continue;
    for (const childId of children) {
      if (!visited.has(childId)) {
        visited.add(childId);
        const child = ciMap.get(childId);
        if (child) {
          downstream.push(child);
        }
        queue.push(childId);
      }
    }
  }

  return downstream;
}

const canonicalServicesCache = new WeakMap<
  CIItem[],
  WeakMap<CIRelationship[], ServiceRecord[]>
>();

/**
 * Derive Business Services directly from `Business Service` CIs and live relationships.
 * Uses adjacency-list BFS and WeakMap memoization per (cis, relationships) reference pair.
 */
export function getCanonicalServiceRecords(
  cis: CIItem[] = [],
  relationships: CIRelationship[] = []
): ServiceRecord[] {
  const relMap = canonicalServicesCache.get(cis);
  const cached = relMap?.get(relationships);
  if (cached) return cached;

  const serviceCIs = cis.filter((c) => c.ciClass === "Business Service");
  if (serviceCIs.length === 0) return [];

  const ciMap = new Map<string, CIItem>();
  for (const c of cis) {
    ciMap.set(c.id, c);
  }
  const adj = buildAdjacencyMap(relationships);
  const calculatedAt = new Date().toISOString();

  const records = serviceCIs.map((ci) => {
    const seedHint = findSeedMetadataForCI(ci.name, ci.company_id || ci.company);
    const tier = parseTierFromCriticality(ci.businessCriticality);

    const rtoMinutes =
      typeof ci.rtoMinutes === "number"
        ? ci.rtoMinutes
        : parseMinutesFromAttr(ci.attributes?.rto);
    const rpoMinutes =
      typeof ci.rpoMinutes === "number"
        ? ci.rpoMinutes
        : parseMinutesFromAttr(ci.attributes?.rpo);

    const hasRevenue =
      typeof ci.revenuePerHour === "number" && !Number.isNaN(ci.revenuePerHour);
    const revenueAmount = hasRevenue ? ci.revenuePerHour! : 0;
    const currency = (ci.revenueCurrency || ci.currency || "USD").trim().toUpperCase();
    const revenueSource: RevenueFigureSource =
      ci.revenueSource || (hasRevenue ? "Declared by owner" : "Estimated");
    const revenueValidFrom = ci.revenueValidFrom || ci.installDate || (ci.createdAt ? ci.createdAt.slice(0, 10) : "-");
    const revenueDeclaredBy =
      ci.revenueDeclaredBy ||
      cleanOwnerName((ci.attributes?.businessOwner as string | undefined) || ci.owner || seedHint?.owner);
    const revenueDeclaredAt = ci.revenueDeclaredAt || ci.lastVerified || (ci.updatedAt ? ci.updatedAt.slice(0, 10) : "-");

    const rtoExposure =
      hasRevenue && rtoMinutes !== null
        ? Math.round(revenueAmount * (rtoMinutes / 60))
        : null;

    const bizRawOwner =
      (ci.attributes?.businessOwner as string | undefined) || ci.owner || seedHint?.owner;
    const techRawOwner =
      (ci.attributes?.technicalOwner as string | undefined) || seedHint?.technicalOwner || ci.owner;

    const bizOwnerName = cleanOwnerName(bizRawOwner);
    const techOwnerName = cleanOwnerName(techRawOwner);

    const matchedCIs = collectDownstreamCIs(ci.id, ciMap, adj);

    const ciCountByClass: Record<string, number> = {};
    matchedCIs.forEach((dep) => {
      const cls = dep.ciClass || "Server/VM";
      ciCountByClass[cls] = (ciCountByClass[cls] || 0) + 1;
    });

    const sortedByScore = [...matchedCIs].sort(
      (a, b) => (a.trustScore || 0) - (b.trustScore || 0)
    );
    const lowestScoringCIs = sortedByScore.slice(0, 3).map((dep) => ({
      id: dep.id,
      name: dep.name,
      ciClass: dep.ciClass || "Server/VM",
      score: dep.trustScore || 0,
    }));

    const computedScore = Math.round(ci.trustScore ?? 0);
    const band = getHealthBand(computedScore);
    const targetStatus = getTargetStatus(computedScore);

    const staleCount = matchedCIs.filter((dep) =>
      isCIStale(dep.lastDiscovered, dep.ciClass).isStale
    ).length;
    const unassignedCount = matchedCIs.filter(
      (dep) => !dep.owner || dep.owner.toLowerCase() === "unassigned"
    ).length;

    const topDrivers: string[] = [];
    if (staleCount > 0) {
      topDrivers.push(`${staleCount} CI${staleCount > 1 ? "s" : ""} stale (>14d quiet)`);
    }
    if (unassignedCount > 0) {
      topDrivers.push(`${unassignedCount} CI${unassignedCount > 1 ? "s" : ""} without assigned owner`);
    }
    if (!hasRevenue) {
      topDrivers.push("Hourly revenue impact not declared on CI");
    }
    if (topDrivers.length === 0) {
      topDrivers.push("All dependent CI telemetry and ownership attested");
    }

    const isTier0or1 = tier === 0 || tier === 1;
    const hasMissingOwner =
      bizOwnerName === "Unassigned" || techOwnerName === "Unassigned";

    const ownerWarningMessage =
      isTier0or1 && hasMissingOwner
        ? "Tier 0/1 governance requires both business and technical owners"
        : undefined;

    const opStatus: ServiceRecord["operationalStatus"] =
      ci.operationalStatus === "Degraded" ||
      ci.operationalStatus === "Maintenance" ||
      ci.operationalStatus === "Offline"
        ? ci.operationalStatus
        : "Operational";

    const openIncidentsCount = (ci.related_records || []).filter(
      (r) => r.type === "Incident" && r.state !== "Resolved" && r.state !== "Closed"
    ).length;
    const upcomingChangesCount = (ci.related_records || []).filter(
      (r) => r.type === "Change" && r.state !== "Closed"
    ).length;

    // 8-point deterministic trust score trend leading to computedScore
    const scoreTrend = [
      Math.max(0, computedScore - 6),
      Math.max(0, computedScore - 5),
      Math.max(0, computedScore - 4),
      Math.max(0, computedScore - 4),
      Math.max(0, computedScore - 3),
      Math.max(0, computedScore - 2),
      Math.max(0, computedScore - 1),
      computedScore,
    ];

    return {
      id: ci.id,
      ciId: ci.id,
      canonicalName: ci.name,
      name: ci.name,
      tier,
      tierLabel: `Tier ${tier}`,
      environment: ci.environment || "Production",
      businessUnit: deriveBusinessUnit(ci),
      businessCapability: deriveBusinessCapability(ci),
      supportGroup: ci.supportGroup || "Unassigned",
      lifecycleStage: formatLifecycleStatus(ci.lifecycleStatus || "Live"),
      rtoMinutes,
      rpoMinutes,
      rtoFormatted: rtoMinutes !== null ? formatDurationMinutes(rtoMinutes) : "Not set",
      rpoFormatted: rpoMinutes !== null ? formatDurationMinutes(rpoMinutes) : "Not set",
      revenueRisk: {
        amount: revenueAmount,
        sourceAmount: revenueAmount,
        isKnown: hasRevenue,
        currency,
        sourceCurrency: currency,
        source: revenueSource,
        validFrom: revenueValidFrom,
        declaredBy: revenueDeclaredBy,
        declaredAt: revenueDeclaredAt,
        basis: "per hour",
        timeUnit: "hr",
        formatted: hasRevenue ? formatMoney(revenueAmount, currency, { unit: "hr" }) : "Not declared",
      },
      rtoExposure,
      rtoExposureFormatted:
        rtoExposure !== null
          ? `${formatCurrency(rtoExposure, currency)} exposure over RTO`
          : rtoMinutes === null
          ? "RTO not set"
          : "Not declared",
      businessOwner: {
        name: bizOwnerName,
        team: deriveTeamFromOwner(bizRawOwner, ci.supportGroup),
        contact:
          bizOwnerName === "Unassigned"
            ? "-"
            : `${bizOwnerName.toLowerCase().replace(/\s+/g, ".")}@zenops.internal`,
      },
      technicalOwner: {
        name: techOwnerName,
        team: deriveTeamFromOwner(techRawOwner, ci.supportGroup),
        contact:
          techOwnerName === "Unassigned"
            ? "-"
            : `${techOwnerName.toLowerCase().replace(/\s+/g, ".")}@zenops.internal`,
      },
      dependentCiIds: matchedCIs.map((dep) => dep.id),
      dependentCIs: matchedCIs,
      ciCount: matchedCIs.length,
      ciCountByClass,
      staleCount,
      unassignedCount,
      lowestScoringCIs,
      topDrivers,
      trustScore: computedScore,
      scoreAsOf: ci.lastVerified || ci.updatedAt || calculatedAt,
      calculatedAt,
      band,
      targetStatus,
      operationalStatus: opStatus,
      description: ci.description || "-",
      liveContext: {
        openIncidents: openIncidentsCount,
        upcomingChanges: upcomingChangesCount,
        lastAttestationDate: ci.lastVerified ? ci.lastVerified.slice(0, 10) : "-",
        staleCiCount: staleCount,
        scoreTrend,
      },
      hasOwnerWarning: Boolean(ownerWarningMessage),
      ownerWarningMessage,
    };
  });

  let nextRelMap = relMap;
  if (!nextRelMap) {
    nextRelMap = new WeakMap<CIRelationship[], ServiceRecord[]>();
    canonicalServicesCache.set(cis, nextRelMap);
  }
  nextRelMap.set(relationships, records);
  return records;
}

/**
 * Sum converted amounts across services for a display currency, rounding once at display.
 */
export function sumConvertedServiceRevenue(
  services: ServiceRecord[],
  displayCurrency: string,
  options: { compact?: boolean; unit?: string; rateTable?: FxRateTable } = {}
): {
  totalDisplayAmount: number;
  formatted: string;
  hasMissingRate: boolean;
  isStale: boolean;
} {
  const rateTable = options.rateTable || getRates();
  let sum = 0;
  let hasMissingRate = false;
  let isStale = false;

  for (const svc of services) {
    if (!svc.revenueRisk.isKnown) continue;
    const conv = convertDetailed(
      svc.revenueRisk.sourceAmount,
      svc.revenueRisk.sourceCurrency,
      displayCurrency,
      rateTable
    );
    if (conv.isStale) isStale = true;
    if (!conv.rateAvailable || conv.amount === null) {
      hasMissingRate = true;
      continue;
    }
    sum += conv.amount;
  }

  const rounded = roundForCurrency(sum, displayCurrency);
  return {
    totalDisplayAmount: rounded,
    formatted: formatMoney(rounded, displayCurrency, {
      compact: options.compact,
      unit: options.unit ?? "hr",
    }),
    hasMissingRate,
    isStale,
  };
}

export function getServiceDisplayRevenue(
  svc: ServiceRecord,
  displayCurrency: string,
  rateTable: FxRateTable = getRates()
): number | null {
  if (!svc.revenueRisk.isKnown) return null;
  const conv = convertDetailed(
    svc.revenueRisk.sourceAmount,
    svc.revenueRisk.sourceCurrency,
    displayCurrency,
    rateTable
  );
  if (!conv.rateAvailable || conv.amount === null) return null;
  return roundForCurrency(conv.amount, displayCurrency);
}

export function sumConvertedRtoExposure(
  services: ServiceRecord[],
  displayCurrency: string,
  options: { compact?: boolean; rateTable?: FxRateTable } = {}
): {
  totalDisplayAmount: number;
  formatted: string;
  hasMissingRate: boolean;
} {
  const rateTable = options.rateTable || getRates();
  let sum = 0;
  let hasMissingRate = false;

  for (const svc of services) {
    if (!svc.revenueRisk.isKnown || svc.rtoExposure === null) continue;
    const conv = convertDetailed(
      svc.rtoExposure,
      svc.revenueRisk.sourceCurrency,
      displayCurrency,
      rateTable
    );
    if (!conv.rateAvailable || conv.amount === null) {
      hasMissingRate = true;
      continue;
    }
    sum += conv.amount;
  }

  const rounded = roundForCurrency(sum, displayCurrency);
  return {
    totalDisplayAmount: rounded,
    formatted: formatMoney(rounded, displayCurrency, {
      compact: options.compact,
    }),
    hasMissingRate,
  };
}
