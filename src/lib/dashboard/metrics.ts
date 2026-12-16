import {
  CIItem,
  CILocation,
  CIRelationship,
  DiscoverySource,
  DiscoveryRunRecord,
  DataQualityTask,
  AttestationCampaign,
  CIAuditHistory,
} from "../../types/cmdb";
import {
  TRUST_TARGET,
  HEALTH_BANDS,
  getBand,
  getHealthBand,
  getTargetStatus,
  isBelowTarget,
  getCanonicalServiceRecords,
} from "../services/serviceRecord";
import {
  getCanonicalDiscoverySources,
  DiscoverySourceRecord,
} from "../discovery/sourceRecord";
import { computeEstateDiscoveryCoverage } from "../discovery/sourceSelectors";
import {
  isCIStale,
  hasOwner,
  DEFAULT_TRUST_SCORE_WEIGHTS,
  type TrustScoreWeights,
} from "../cmdb-metrics";
import {
  buildMasterLocationTree,
  getSeedLocationsForTenant,
  matchesLocationFilter,
  resolveCILocation,
} from "../cmdb/locations";
import {
  dashboardAttestationMetrics,
  type DashboardAttestationMetrics,
} from "../attestation/selectors";
import { formatLifecycleStatus } from "../constants";

export {
  TRUST_TARGET,
  HEALTH_BANDS,
  getBand,
  getHealthBand,
  getTargetStatus,
  isBelowTarget,
};

// ============================================================================
// ARCHITECTURE CATEGORY SPEC
// ============================================================================
export interface ArchitectureSegment {
  id: string;
  name: string;
  count: number;
  pct: number;
  color: string;
  strokeColor: string;
}

// ============================================================================
// DISCOVERY STATUS SPEC (Priority 1, Item 4 & Priority 4, Item 18)
// ============================================================================
export type DiscoveryHealthStatus = "green" | "amber" | "red" | "gray";

export interface ComputedDiscoverySource {
  id: string;
  name: string;
  type: string;
  role: "discovery" | "import";
  schedule: string;
  lastRun: string;
  lastSyncedText: string;
  nextRunTime: string;
  intervalMs: number;
  syncAgeMs: number;
  health: "Healthy" | "Late" | "Failed" | "Paused";
  healthStatus: DiscoveryHealthStatus;
  statusBadge: "Healthy" | "Late" | "Failed" | "Paused";
  badgeVariant: "success" | "warning" | "danger" | "neutral";
  cisDiscovered: number;
  cisUpdated: number;
  errorCount: number;
  estateCoveredPct: number;
  estateCoveredDisplay?: string;
  state: "active" | "paused" | "disabled";
}

// ============================================================================
// REMEDIATION TASK SPEC (Priority 4, Item 17)
// ============================================================================
export interface PrioritizedRemediationTask {
  id: string;
  ciId: string;
  ciName: string;
  issueType: string;
  label: string;
  severity: "Critical" | "High" | "Medium" | "Low";
  age: string;
  owner: string;
  actionLabel: string;
  actionHref: string;
  proposedFix: string;
}

// ============================================================================
// SERVICE HEALTH SPEC (Priority 1, Item 1 & 6, Item 12)
// ============================================================================
export interface BusinessServiceHealth {
  id: string;
  name: string;
  score: number;
  count: number;
  tier: string;
  band: typeof HEALTH_BANDS[keyof typeof HEALTH_BANDS];
  targetStatus: { label: "Target met" | "Below trust target"; variant: "success" | "danger" };
  color: string;
  revenuePerHour: number;
  revenueKnown: boolean;
  sourceCurrency: string;
  rtoExposure: number | null;
}

// ============================================================================
// 5 PILLARS OF WEIGHTED TRUST SCORE (Priority 1, Item 5)
// ============================================================================
export interface TrustPillar {
  id: "freshness" | "completeness" | "consistency" | "topology" | "ownership";
  label: string;
  weightPct: number;
  weightLabel: string;
  score: number;
  contribution: number;
  color: string;
  description: string;
  status: string;
}

// ============================================================================
// OWNER COVERAGE BY TEAM SPEC (New Metrics Item 22)
// ============================================================================
export interface TeamOwnerCoverage {
  team: string;
  totalCIs: number;
  ownedCIs: number;
  coveragePct: number;
}

// ============================================================================
// MASTER DASHBOARD METRICS INTERFACE
// ============================================================================
export interface DashboardMetricsResult {
  // Volume & KPIs
  totalCIs: number;
  operationalCIs: number;
  nonOperationalCIs: number;
  discoveryCoveragePct: number; // e.g. 94%

  // Weighted Trust Score
  weightedTrustScore: number;
  trustBand: typeof HEALTH_BANDS[keyof typeof HEALTH_BANDS];
  trustPillars: TrustPillar[];

  // Remediation / Hygiene (Matched 1:1 with Task List)
  staleCount: number;
  stalePercent: number;
  missingOwnerCount: number;
  missingOwnerPercent: number;
  duplicateSuspectsCount: number;
  duplicateRate: number;

  // New Metrics (Requirement 22 + Real Attestation Selectors)
  relationshipCoveragePct: number;
  orphanCICount: number;
  attestationCompletionPct: number;
  attestationMetrics: DashboardAttestationMetrics;
  teamOwnerCoverage: TeamOwnerCoverage[];
  ciCountByClass: Array<{ label: string; count: number }>;
  ciCountByLifecycle: Array<{ label: string; count: number }>;
  servicesCompleteDependencyPct: number;
  servicesCompleteDependencyCount: number;
  totalBusinessServicesCount: number;

  // Architecture breakdown (Sums to 100% with Uncategorized)
  architectureSegments: ArchitectureSegment[];

  // Location distribution breakdown
  locationBreakdown: Array<{
    id: string;
    name: string;
    path: string;
    type: string;
    count: number;
    pct: number;
  }>;

  // Discovery Sources
  discoverySources: ComputedDiscoverySource[];
  isAllDiscoveryGreen: boolean; // Controls "Live Synchronized" vs "Sync delayed"
  healthySourcesCount: number;

  // Services Health
  servicesHealth: BusinessServiceHealth[];

  // Prioritized Remediation Tasks
  remediationTasks: PrioritizedRemediationTask[];
  taskCategoryCounts: {
    stale: number;
    missingOwner: number;
    duplicate: number;
    conflicts: number;
    compliance?: number;
    unassignedSupport: number;
  };

  // Score Distribution Histogram (5 Bands)
  scoreHistogramBands: {
    range: string;
    label: string;
    count: number;
    pct: number;
    healthBand: typeof HEALTH_BANDS[keyof typeof HEALTH_BANDS];
  }[];

  // Audit trail with enriched CI names
  enrichedAudits: {
    id: string;
    ciId: string;
    ciName: string;
    fieldChanged: string;
    beforeValue: string;
    afterValue: string;
    changedBy: string;
    timestamp: string;
  }[];
}

// ============================================================================
// HELPER: PARSE SCAN INTERVAL
// ============================================================================
function parseScheduleIntervalMs(schedule: string): number {
  const s = schedule.toLowerCase();
  if (s.includes("30 min")) return 30 * 60 * 1000;
  if (s.includes("hourly") || s.includes("1 hour") || s.includes("every hour")) return 60 * 60 * 1000;
  if (s.includes("2 hour")) return 2 * 60 * 60 * 1000;
  if (s.includes("6 hour")) return 6 * 60 * 60 * 1000;
  if (s.includes("12 hour")) return 12 * 60 * 60 * 1000;
  if (s.includes("daily") || s.includes("24 hour")) return 24 * 60 * 60 * 1000;
  if (s.includes("weekly")) return 7 * 24 * 60 * 60 * 1000;
  // Default to 2 hours
  return 2 * 60 * 60 * 1000;
}

// ============================================================================
// HELPER: FORMAT RELATIVE TIME (e.g. "Last synced 6 days ago")
// ============================================================================
function formatRelativeSyncTime(diffMs: number): string {
  if (diffMs < 0) return "Just synced";
  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 60) return "Last synced just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Last synced ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Last synced ${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `Last synced ${days} days ago`;
}

// ============================================================================
// MASTER SELECTOR FUNCTION
// ============================================================================
export function getDashboardMetrics(
  cis: CIItem[],
  relationships: CIRelationship[] = [],
  discoverySources: DiscoverySource[] = [],
  dataQualityTasks: DataQualityTask[] = [],
  attestationCampaigns: AttestationCampaign[] = [],
  auditHistory: CIAuditHistory[] = [],
  environmentFilter: string = "All",
  tenantName: string = "",
  discoveryRuns: DiscoveryRunRecord[] = [],
  locationFilterIds: string[] = [],
  locations: CILocation[] = [],
  trustWeights: TrustScoreWeights = DEFAULT_TRUST_SCORE_WEIGHTS
): DashboardMetricsResult {
  // 1. Filter CIs by Global Location first (including descendants), then Environment (AND logic)
  const effectiveLocations =
    locations.length > 0
      ? locations
      : tenantName
      ? getSeedLocationsForTenant(tenantName)
      : [];
  const masterLocTree = buildMasterLocationTree(effectiveLocations, cis);
  const locationScopedCIs =
    locationFilterIds.length > 0
      ? cis.filter((c) =>
          matchesLocationFilter(
            c,
            locationFilterIds,
            masterLocTree.byId,
            masterLocTree.descendantsById
          )
        )
      : cis;

  const filteredCIs =
    !environmentFilter || environmentFilter === "All"
      ? locationScopedCIs
      : locationScopedCIs.filter((c) => c.environment === environmentFilter);

  const isGlobalScopeFiltered =
    locationFilterIds.length > 0 || (Boolean(environmentFilter) && environmentFilter !== "All");
  const filteredCIIdSet = new Set(filteredCIs.map((c) => c.id));
  const scopedDataQualityTasks = isGlobalScopeFiltered
    ? dataQualityTasks.filter((t) => filteredCIIdSet.has(t.ciId))
    : dataQualityTasks;

  const total = Math.max(0, filteredCIs.length);
  const safeTotal = Math.max(1, total);

  // 2. Operational state counts
  const operationalCIs = filteredCIs.filter((c) => c.operationalStatus === "Operational").length;
  const nonOperationalCIs = filteredCIs.filter((c) => c.operationalStatus !== "Operational").length;

  // 3. Stale CIs (derived from isCIStale predicate for 1:1 consistency with Freshness pillar)
  const staleCIsList = filteredCIs.filter((c) => isCIStale(c.lastDiscovered, c.ciClass).isStale);
  const staleCount = staleCIsList.length;
  const stalePercent = Math.round((staleCount / safeTotal) * 100);

  // 4. Missing Owner (derived from hasOwner predicate for 1:1 consistency with Ownership pillar)
  const missingOwnerList = filteredCIs.filter((c) => !hasOwner(c));
  const missingOwnerCount = missingOwnerList.length;
  const missingOwnerPercent = Math.round((missingOwnerCount / safeTotal) * 100);

  // 5. Duplicate Suspects (Counted from DQ tasks or identified collisions)
  const duplicateTasks = scopedDataQualityTasks.filter(
    (t) =>
      t.issueType === "Duplicate Suspect" &&
      t.status !== "Applied" &&
      t.status !== "Auto-resolved" &&
      t.status !== "Dismissed" &&
      t.status !== "Rejected"
  );
  const duplicateSuspectsCount = duplicateTasks.length;
  const duplicateRate = Number(((duplicateSuspectsCount / safeTotal) * 100).toFixed(1));

  // 6. Relationship & Topology Coverage (Priority 1, Item 5 & New Metrics Item 22)
  const cisInRelationships = new Set<string>();
  relationships.forEach((r) => {
    if (r.parentCiId) cisInRelationships.add(r.parentCiId);
    if (r.childCiId) cisInRelationships.add(r.childCiId);
  });
  const mappedCIs = filteredCIs.filter((c) => cisInRelationships.has(c.id)).length;
  const relationshipCoveragePct = Math.round((mappedCIs / safeTotal) * 100);
  const orphanCICount = Math.max(0, total - mappedCIs);

  // 7. Trust Score Pillars (Freshness 30, Completeness 25, Consistency 20, Topology 15, Owner 10)
  // Freshness: % of CIs updated in last 14d
  const freshCIsCount = total - staleCount;
  const freshnessScore = Math.min(100, Math.max(0, Math.round((freshCIsCount / safeTotal) * 100)));

  // Completeness: CIs with both owner and supportGroup valid
  const completeCIs = filteredCIs.filter(
    (c) =>
      c.owner &&
      c.owner !== "Unassigned" &&
      c.supportGroup &&
      c.supportGroup !== "Unassigned"
  ).length;
  const completenessScore = Math.min(100, Math.max(0, Math.round((completeCIs / safeTotal) * 100)));

  // Consistency: collision-free rate
  const consistencyScore = Math.min(
    100,
    Math.max(0, Math.round(100 - (duplicateSuspectsCount / safeTotal) * 100))
  );

  // Topology: relationship mapped %
  const topologyScore = Math.min(100, Math.max(0, relationshipCoveragePct));

  // Ownership: % of CIs with designated owner
  const ownedCIsCount = total - missingOwnerCount;
  const ownershipScore = Math.min(100, Math.max(0, Math.round((ownedCIsCount / safeTotal) * 100)));

  // Single unified weighted score formula across entire dashboard
  const wFresh = trustWeights.freshness;
  const wComp = trustWeights.completeness;
  const wCons = trustWeights.consistency;
  const wTop = trustWeights.relationships;
  const wOwn = trustWeights.ownership;

  const weightedTrustScore = Math.round(
    freshnessScore * (wFresh / 100) +
      completenessScore * (wComp / 100) +
      consistencyScore * (wCons / 100) +
      topologyScore * (wTop / 100) +
      ownershipScore * (wOwn / 100)
  );
  const trustBand = getHealthBand(weightedTrustScore);

  const trustPillars: TrustPillar[] = [
    {
      id: "freshness",
      label: "Freshness",
      weightPct: wFresh,
      weightLabel: `${wFresh}%`,
      score: freshnessScore,
      contribution: Number(((freshnessScore * wFresh) / 100).toFixed(1)),
      color: "#1F845A",
      description: "Telemetry age <14 days across all connectors",
      status: freshnessScore >= 80 ? "Healthy" : "Needs Sync",
    },
    {
      id: "completeness",
      label: "Completeness",
      weightPct: wComp,
      weightLabel: `${wComp}%`,
      score: completenessScore,
      contribution: Number(((completenessScore * wComp) / 100).toFixed(1)),
      color: "#1F6BFF",
      description: "Mandatory core attributes filled & valid",
      status: completenessScore >= 80 ? "Healthy" : "Missing Data",
    },
    {
      id: "consistency",
      label: "Consistency",
      weightPct: wCons,
      weightLabel: `${wCons}%`,
      score: consistencyScore,
      contribution: Number(((consistencyScore * wCons) / 100).toFixed(1)),
      color: "#19C8F0",
      description: "Reconciliation engine collision-free status",
      status: consistencyScore >= 80 ? "Reconciled" : "Conflicts",
    },
    {
      id: "topology",
      label: "Topology",
      weightPct: wTop,
      weightLabel: `${wTop}%`,
      score: topologyScore,
      contribution: Number(((topologyScore * wTop) / 100).toFixed(1)),
      color: "#6E5DC6",
      description: "Upstream & downstream dependency links",
      status: topologyScore >= 80 ? "Mapped" : "Orphan CIs",
    },
    {
      id: "ownership",
      label: "Ownership",
      weightPct: wOwn,
      weightLabel: `${wOwn}%`,
      score: ownershipScore,
      contribution: Number(((ownershipScore * wOwn) / 100).toFixed(1)),
      color: "#3EF2B5",
      description: "Assigned technical engineer & support group",
      status: ownershipScore >= 80 ? "Assigned" : "Unassigned",
    },
  ];

  // 8. Architecture breakdown: Compute, K8s, Cloud, Databases, Microservices, Uncategorized
  // Must sum to EXACTLY 100% (Priority 1, Item 2)
  const rawBuckets = [
    {
      id: "compute",
      name: "Compute & Virtualization",
      match: (c: CIItem) =>
        c.ciClass === "Server/VM" ||
        c.sys_class_name === "cmdb_ci_server" ||
        c.sys_class_name === "cmdb_ci_vm_instance",
      color: "#1F6BFF",
      strokeColor: "#1F6BFF",
    },
    {
      id: "k8s",
      name: "Kubernetes & Containers",
      match: (c: CIItem) =>
        c.ciClass === "Container/Pod" ||
        c.sys_class_name === "cmdb_ci_kubernetes_cluster" ||
        c.sys_class_name === "cmdb_ci_docker_container",
      color: "#19C8F0",
      strokeColor: "#19C8F0",
    },
    {
      id: "cloud",
      name: "Cloud & VPC Infrastructure",
      match: (c: CIItem) =>
        c.ciClass === "Cloud Resource" ||
        c.sys_class_name === "cmdb_ci_cloud_resource" ||
        c.sys_class_name === "cmdb_ci_aws_resource",
      color: "#3EF2B5",
      strokeColor: "#3EF2B5",
    },
    {
      id: "databases",
      name: "Databases & Storage",
      match: (c: CIItem) =>
        c.ciClass === "Database" || c.sys_class_name === "cmdb_ci_database",
      color: "#F5CD47",
      strokeColor: "#F5CD47",
    },
    {
      id: "microservices",
      name: "Applications & Microservices",
      match: (c: CIItem) =>
        c.ciClass === "Application" || c.sys_class_name === "cmdb_ci_appl",
      color: "#0C66E4",
      strokeColor: "#0C66E4",
    },
  ];

  // Tally counts
  const categorizedCounts: number[] = rawBuckets.map(
    (b) => filteredCIs.filter((c) => b.match(c)).length
  );
  const categorizedTotal = categorizedCounts.reduce((acc, n) => acc + n, 0);
  const uncategorizedCount = Math.max(0, total - categorizedTotal);

  // All 6 buckets
  const allBucketItems = [
    ...rawBuckets.map((b, i) => ({
      id: b.id,
      name: b.name,
      count: categorizedCounts[i],
      color: b.color,
      strokeColor: b.strokeColor,
    })),
    {
      id: "uncategorized",
      name: "Uncategorized Assets",
      count: uncategorizedCount,
      color: "#9F8FEF",
      strokeColor: "#9F8FEF",
    },
  ];

  // Largest remainder algorithm to ensure sum is exactly 100%
  let architectureSegments: ArchitectureSegment[] = [];
  if (total === 0) {
    architectureSegments = allBucketItems.map((b) => ({ ...b, pct: 0 }));
  } else {
    const rawPcts = allBucketItems.map((b) => (b.count / total) * 100);
    const floorPcts = rawPcts.map((p) => Math.floor(p));
    const remainders = rawPcts.map((p, i) => ({ idx: i, rem: p - floorPcts[i] }));
    remainders.sort((a, b) => b.rem - a.rem);

    let sumFloors = floorPcts.reduce((acc, n) => acc + n, 0);
    let diff = 100 - sumFloors;
    for (let i = 0; i < diff && i < remainders.length; i++) {
      floorPcts[remainders[i].idx] += 1;
    }

    architectureSegments = allBucketItems.map((b, i) => ({
      ...b,
      pct: floorPcts[i],
    }));
  }

  // 9. Attestation metrics derived from real per-CI items (tenant & global-filter scoped)
  const scopedAttestationCampaigns = isGlobalScopeFiltered
    ? attestationCampaigns.map((c) => ({
        ...c,
        items: (c.items || []).filter((item) => filteredCIIdSet.has(item.ciId)),
      }))
    : attestationCampaigns;
  const attestationMetrics = dashboardAttestationMetrics(
    scopedAttestationCampaigns,
    filteredCIs,
    tenantName || undefined
  );
  const attestationCompletionPct = attestationMetrics.completionPct;

  // 10. Owner coverage by team (New Metrics Item 22)
  const teamMap = new Map<string, { total: number; owned: number }>();
  filteredCIs.forEach((c) => {
    const team = c.supportGroup || "Unassigned Operations";
    const isOwned = c.owner && c.owner !== "Unassigned";
    const current = teamMap.get(team) || { total: 0, owned: 0 };
    current.total += 1;
    if (isOwned) current.owned += 1;
    teamMap.set(team, current);
  });

  const teamOwnerCoverage: TeamOwnerCoverage[] = Array.from(teamMap.entries())
    .map(([team, val]) => ({
      team,
      totalCIs: val.total,
      ownedCIs: val.owned,
      coveragePct: Math.round((val.owned / Math.max(1, val.total)) * 100),
    }))
    .sort((a, b) => b.totalCIs - a.totalCIs);

  // 11. Discovery Sources Calculation (Derived from CIs + Discovery Runs + Data Quality)
  const canonicalDiscovery = getCanonicalDiscoverySources(Date.now(), {
    cis: filteredCIs,
    discoveryRuns,
    discoverySources,
    dataQualityTasks: scopedDataQualityTasks,
  });
  const computedDiscoverySources: ComputedDiscoverySource[] = canonicalDiscovery.map((s) => ({
    id: s.id,
    name: s.name,
    type: s.type,
    role: s.role,
    schedule: s.cadence.description,
    lastRun: s.lastRun.startedAt,
    lastSyncedText: s.syncAgeText,
    nextRunTime: s.nextRunText,
    intervalMs: s.cadence.intervalMinutes * 60 * 1000,
    syncAgeMs: s.syncAgeMs,
    health: s.health,
    healthStatus:
      s.health === "Healthy"
        ? "green"
        : s.health === "Late"
        ? "amber"
        : s.health === "Failed"
        ? "red"
        : "gray",
    statusBadge: s.health,
    badgeVariant: s.badgeVariant,
    cisDiscovered: s.cisDiscovered,
    cisUpdated: s.cisUpdated,
    errorCount: s.lastRun.errors,
    estateCoveredPct: s.coveragePct ?? 0,
    estateCoveredDisplay: s.coverageDisplay || (filteredCIs.length > 0 ? `${s.coveragePct ?? 0}%` : "N/A"),
    state: s.state,
  }));

  const healthySourcesCount = computedDiscoverySources.filter((s) => s.health === "Healthy").length;
  const isAllDiscoveryGreen = healthySourcesCount === computedDiscoverySources.length;

  // 12. Services by Trust Score (Derived from canonical service record model - Priority 1, Item 1 & 3)
  const canonicalServices = getCanonicalServiceRecords(filteredCIs, relationships);
  const servicesHealth: BusinessServiceHealth[] = canonicalServices.map((svc) => ({
    id: svc.id,
    name: svc.canonicalName,
    score: svc.trustScore,
    count: svc.ciCount,
    tier: svc.tierLabel,
    band: svc.band,
    targetStatus: svc.targetStatus,
    color: svc.band.color,
    revenuePerHour: svc.revenueRisk.sourceAmount,
    revenueKnown: svc.revenueRisk.isKnown,
    sourceCurrency: svc.revenueRisk.sourceCurrency,
    rtoExposure: svc.rtoExposure,
  }));

  // 13. Remediation Tasks (Priority 4, Item 17)
  // Ensure counts equal KPI tiles exactly (Priority 1, Item 3)
  const taskCategoryCounts = {
    stale: staleCount,
    missingOwner: missingOwnerCount,
    duplicate: duplicateSuspectsCount,
    conflicts: scopedDataQualityTasks.filter((t) => t.issueType === "Attribute Conflict" && t.status !== "Applied" && t.status !== "Auto-resolved" && t.status !== "Dismissed" && t.status !== "Rejected").length,
    compliance: scopedDataQualityTasks.filter((t) => t.issueType === "Compliance Mismatch" && t.status !== "Applied" && t.status !== "Auto-resolved" && t.status !== "Dismissed" && t.status !== "Rejected").length,
    unassignedSupport: filteredCIs.filter((c) => !c.supportGroup || c.supportGroup === "Unassigned").length,
  };

  const remediationTasks: PrioritizedRemediationTask[] = [];

  // Add duplicate tasks first (Critical)
  duplicateTasks.slice(0, 3).forEach((t, i) => {
    remediationTasks.push({
      id: t.id || `dq-dup-${i}`,
      ciId: t.ciId || `CI-DUP-${i}`,
      ciName: t.ciName || "Duplicate Suspect Collision",
      issueType: "Duplicate Suspect",
      label: "Duplicate Suspect",
      severity: "Critical",
      age: `${i + 1}d ago`,
      owner: "Reconciliation Engine",
      actionLabel: "Merge Records",
      actionHref: "/ire-console",
      proposedFix: t.proposedFix || "Merge MAC and Serial identifiers",
    });
  });

  // Add missing owner tasks (High)
  missingOwnerList.slice(0, 4).forEach((c, i) => {
    remediationTasks.push({
      id: `dq-owner-${c.id}`,
      ciId: c.id,
      ciName: c.name,
      issueType: "Missing Required Ownership",
      label: "Missing Owner",
      severity: "High",
      age: `${(i * 2) + 1}d ago`,
      owner: "Unassigned",
      actionLabel: "Auto-Assign",
      actionHref: `/cis/${c.id}?tab=governance`,
      proposedFix: "Assign primary engineer based on last discovery actor",
    });
  });

  // Add stale discovery tasks (Medium)
  staleCIsList.slice(0, 4).forEach((c, i) => {
    remediationTasks.push({
      id: `dq-stale-${c.id}`,
      ciId: c.id,
      ciName: c.name,
      issueType: "Stale Discovery",
      label: "Stale Telemetry (>14d)",
      severity: "Medium",
      age: `${(i * 3) + 14}d ago`,
      owner: c.owner || "Platform Ops",
      actionLabel: "Trigger Sync",
      actionHref: "/discovery-sources",
      proposedFix: "Execute targeted poll via connector agent",
    });
  });

  // Sort tasks by severity priority
  const severityOrder: Record<string, number> = {
    Critical: 0,
    High: 1,
    Medium: 2,
    Low: 3,
  };
  remediationTasks.sort(
    (a, b) => (severityOrder[a.severity] ?? 99) - (severityOrder[b.severity] ?? 99)
  );

  // 14. Score Histogram Bands (Derived from shared TRUST_TARGET & HEALTH_BANDS)
  const scoreHistogramBands = [
    {
      range: `${HEALTH_BANDS.HEALTHY.min}–100`,
      label: HEALTH_BANDS.HEALTHY.label,
      count: filteredCIs.filter((c) => !isBelowTarget(c.trustScore || 80)).length,
      pct: 0,
      healthBand: HEALTH_BANDS.HEALTHY,
    },
    {
      range: `${HEALTH_BANDS.AT_RISK.min}–${HEALTH_BANDS.AT_RISK.max}`,
      label: HEALTH_BANDS.AT_RISK.label,
      count: filteredCIs.filter((c) => getBand(c.trustScore || 80).key === "AT_RISK").length,
      pct: 0,
      healthBand: HEALTH_BANDS.AT_RISK,
    },
    {
      range: `0–${HEALTH_BANDS.CRITICAL.max}`,
      label: HEALTH_BANDS.CRITICAL.label,
      count: filteredCIs.filter((c) => getBand(c.trustScore || 80).key === "CRITICAL").length,
      pct: 0,
      healthBand: HEALTH_BANDS.CRITICAL,
    },
  ];

  scoreHistogramBands.forEach((b) => {
    b.pct = Math.round((b.count / safeTotal) * 100);
  });

  // 15. Enriched Audit History (Priority 4, Item 19 & Priority 2, Item 7)
  const scopedAudits = isGlobalScopeFiltered
    ? (auditHistory || []).filter((aud) => filteredCIIdSet.has(aud.ciId))
    : auditHistory || [];
  const enrichedAudits = scopedAudits.slice(0, 6).map((aud) => {
    const ci = filteredCIs.find((c) => c.id === aud.ciId);
    return {
      id: aud.id,
      ciId: aud.ciId,
      ciName: aud.ciName || ci?.name || aud.ciId,
      fieldChanged: aud.fieldChanged,
      beforeValue: String(aud.beforeValue ?? "—"),
      afterValue: String(aud.afterValue ?? "—"),
      changedBy: aud.changedBy || "Automation Engine",
      timestamp: aud.timestamp || new Date().toISOString(),
    };
  });

  const discoveryCoveragePct =
    computeEstateDiscoveryCoverage(filteredCIs, discoverySources) ?? 0;

  // 16. CIs by Location distribution
  const locCountsMap = new Map<
    string,
    { id: string; name: string; path: string; type: string; count: number }
  >();
  filteredCIs.forEach((c) => {
    const resolved = resolveCILocation(c, masterLocTree.byId);
    const id = resolved?.id || "unassigned";
    const name = resolved?.name || "Unassigned";
    const path = resolved?.path || name;
    const type = resolved?.type || "Unassigned";
    const existingEntry = locCountsMap.get(id);
    if (existingEntry) {
      existingEntry.count += 1;
    } else {
      locCountsMap.set(id, { id, name, path, type, count: 1 });
    }
  });
  const locationBreakdown = Array.from(locCountsMap.values())
    .sort((a, b) => b.count - a.count)
    .map((entry) => ({
      ...entry,
      pct: Math.round((entry.count / safeTotal) * 100),
    }));

  const classMap = new Map<string, number>();
  const lifecycleMap = new Map<string, number>();
  filteredCIs.forEach((c) => {
    classMap.set(c.ciClass, (classMap.get(c.ciClass) || 0) + 1);
    const normalizedLife = formatLifecycleStatus(c.lifecycleStatus);
    lifecycleMap.set(normalizedLife, (lifecycleMap.get(normalizedLife) || 0) + 1);
  });
  const ciCountByClass = Array.from(classMap.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
  const ciCountByLifecycle = Array.from(lifecycleMap.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);

  const serviceCIs = filteredCIs.filter(
    (c) => c.ciClass === "Business Service" || c.ciClass === "Service Offering"
  );
  const totalBusinessServicesCount = serviceCIs.length;
  const activeLinkedCiIds = new Set<string>();
  relationships.forEach((r) => {
    if (r.status !== "stale" && r.status !== "retired" && r.status !== "pending" && r.status !== "pending-review") {
      activeLinkedCiIds.add(r.parentCiId);
      activeLinkedCiIds.add(r.childCiId);
    }
  });
  const servicesCompleteDependencyCount = serviceCIs.filter((s) =>
    activeLinkedCiIds.has(s.id)
  ).length;
  const servicesCompleteDependencyPct =
    totalBusinessServicesCount > 0
      ? Math.round((servicesCompleteDependencyCount / totalBusinessServicesCount) * 100)
      : 0;

  return {
    totalCIs: total,
    operationalCIs,
    nonOperationalCIs,
    discoveryCoveragePct,

    weightedTrustScore,
    trustBand,
    trustPillars,

    staleCount,
    stalePercent,
    missingOwnerCount,
    missingOwnerPercent,
    duplicateSuspectsCount,
    duplicateRate,

    relationshipCoveragePct,
    orphanCICount,
    attestationCompletionPct,
    attestationMetrics,
    teamOwnerCoverage,
    ciCountByClass,
    ciCountByLifecycle,
    servicesCompleteDependencyPct,
    servicesCompleteDependencyCount,
    totalBusinessServicesCount,

    architectureSegments,
    locationBreakdown,
    discoverySources: computedDiscoverySources,
    isAllDiscoveryGreen,
    healthySourcesCount,

    servicesHealth,
    remediationTasks,
    taskCategoryCounts,

    scoreHistogramBands,
    enrichedAudits,
  };
}
