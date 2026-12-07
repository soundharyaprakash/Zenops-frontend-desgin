/**
 * Pure Discovery Source Link & Selector Layer (Phase 2)
 *
 * Links every CI deterministically to its ingestion source(s) (`sources[]`)
 * and derives Discovery Sources metrics purely from `cis` + `discoveryRuns`
 * + `dataQualityTasks`. No hardcoded counters or Math.random().
 */

import {
  CIItem,
  CISourceLink,
  DataQualityTask,
  DiscoveryRunRecord,
  DiscoverySource,
  StagingDiscoveryRecord,
} from "../../types/cmdb";
import { isCIStale } from "../cmdb-metrics/stale-thresholds";

export const SOURCE_NAME_TO_ID: Record<string, string> = {
  "aws discovery connector": "DSC-01",
  "aws discovery": "DSC-01",
  "aws": "DSC-01",
  "dynatrace apm agent": "DSC-02",
  "dynatrace": "DSC-02",
  "kubernetes cluster operator": "DSC-03",
  "kubernetes operator": "DSC-03",
  "kubernetes": "DSC-03",
  "crowdstrike falcon sensor": "DSC-04",
  "crowdstrike": "DSC-04",
  "agent-based (osquery)": "DSC-04",
  "azure resource graph": "DSC-05",
  "azure": "DSC-05",
  "servicenow bridge": "DSC-06",
  "servicenow agent": "DSC-06",
  "servicenow": "DSC-06",
  "api integration": "DSC-06",
  "nmap network scanner": "DSC-07",
  "network / snmp discovery source": "DSC-07",
  "snmp": "DSC-07",
  "vmware vsphere connector": "DSC-08",
  "vmware": "DSC-08",
  "google cloud asset inventory": "DSC-09",
  "gcp": "DSC-09",
  "datadog apm agent": "DSC-10",
  "datadog": "DSC-10",
  "manual provisioning": "manual",
  "manual": "manual",
  "cmdb manual": "manual",
};

/**
 * Resolve any discovery source display name or identifier into a canonical sourceId.
 * Returns `"manual"` for manual entries.
 */
export function resolveSourceId(
  sourceNameOrId: string | undefined | null,
  discoverySources: DiscoverySource[] = []
): string {
  const raw = (sourceNameOrId || "").trim();
  if (!raw) return "manual";

  const lower = raw.toLowerCase();
  if (lower === "manual") return "manual";

  const direct = discoverySources.find(
    (s) => s.id.toLowerCase() === lower || s.name.toLowerCase() === lower
  );
  if (direct) return direct.id;

  const alias = SOURCE_NAME_TO_ID[lower];
  if (alias) return alias;

  return raw.startsWith("DSC-") ? raw : "manual";
}

/**
 * Resolve a sourceId back to its display label using known discoverySources or defaults.
 */
export function resolveSourceName(
  sourceId: string,
  discoverySources: DiscoverySource[] = []
): string {
  if (sourceId === "manual") return "Manual Provisioning";
  const found = discoverySources.find((s) => s.id === sourceId);
  if (found) return found.name;

  const fallbackNames: Record<string, string> = {
    "DSC-01": "AWS Discovery Connector",
    "DSC-02": "Dynatrace APM Agent",
    "DSC-03": "Kubernetes Cluster Operator",
    "DSC-04": "CrowdStrike Falcon Sensor",
    "DSC-05": "Azure Resource Graph",
    "DSC-06": "ServiceNow Bridge",
    "DSC-07": "Nmap Network Scanner",
    "DSC-08": "VMware vSphere Connector",
    "DSC-09": "Google Cloud Asset Inventory",
    "DSC-10": "Datadog APM Agent",
  };
  return fallbackNames[sourceId] || sourceId;
}

/**
 * Extract a deterministic external identifier from a staging record or CI keys.
 */
export function extractExternalId(
  ci: Pick<CIItem, "id" | "serialNumber" | "identificationKeys">,
  stagingRecord?: StagingDiscoveryRecord
): string {
  if (stagingRecord?.externalId) return stagingRecord.externalId;
  const payload = stagingRecord?.rawPayload || stagingRecord?.payload;
  if (payload) {
    const candidate =
      payload.resourceId ||
      payload.vmId ||
      payload.containerId ||
      payload.uuid ||
      payload.mac ||
      payload.ip ||
      payload.fqdn;
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }
  return (
    ci.identificationKeys?.cloudResourceId ||
    ci.identificationKeys?.uuid ||
    ci.identificationKeys?.fqdn ||
    ci.serialNumber ||
    ci.id
  );
}

/**
 * Upsert a source link cleanly, keeping the newest `lastSeen` for the same `sourceId`.
 */
export function upsertCISourceLink(
  existing: CISourceLink[] | undefined,
  link: CISourceLink
): CISourceLink[] {
  const list = Array.isArray(existing) ? [...existing] : [];
  const idx = list.findIndex((item) => item.sourceId === link.sourceId);
  if (idx === -1) {
    list.push(link);
    return list;
  }
  const prev = list[idx];
  const prevTs = Date.parse(prev.lastSeen || "");
  const nextTs = Date.parse(link.lastSeen || "");
  list[idx] = {
    sourceId: link.sourceId,
    externalId: link.externalId || prev.externalId,
    lastSeen:
      !Number.isNaN(nextTs) && (Number.isNaN(prevTs) || nextTs >= prevTs)
        ? link.lastSeen
        : prev.lastSeen,
  };
  return list;
}

/**
 * Deterministically backfill `ci.sources` across a CI list using existing
 * `discoverySource` metadata and matching `staging-records.json` entries.
 */
export function backfillCISources(
  cis: CIItem[],
  stagingRecords: StagingDiscoveryRecord[] = [],
  discoverySources: DiscoverySource[] = []
): CIItem[] {
  const stagingByCiId = new Map<string, StagingDiscoveryRecord[]>();
  stagingRecords.forEach((stg) => {
    if (!stg.matchedCiId) return;
    const arr = stagingByCiId.get(stg.matchedCiId) || [];
    arr.push(stg);
    stagingByCiId.set(stg.matchedCiId, arr);
  });

  return cis.map((ci) => {
    let links: CISourceLink[] = Array.isArray(ci.sources)
      ? ci.sources.map((s) => ({
          sourceId: resolveSourceId(s.sourceId, discoverySources),
          externalId: s.externalId || extractExternalId(ci),
          lastSeen: s.lastSeen || ci.lastDiscovered || ci.updatedAt || ci.createdAt,
        }))
      : [];

    // Primary discoverySource link (or "manual")
    const primarySourceId = resolveSourceId(ci.discoverySource, discoverySources);
    const primaryLastSeen = ci.lastDiscovered || ci.updatedAt || ci.createdAt || "";
    links = upsertCISourceLink(links, {
      sourceId: primarySourceId,
      externalId: extractExternalId(ci),
      lastSeen: primaryLastSeen,
    });

    // Any additional source links from field_sources provenance
    if (ci.field_sources) {
      Object.values(ci.field_sources).forEach((fs) => {
        if (!fs?.source) return;
        const sid = resolveSourceId(fs.source, discoverySources);
        links = upsertCISourceLink(links, {
          sourceId: sid,
          externalId: extractExternalId(ci),
          lastSeen: fs.timestamp || primaryLastSeen,
        });
      });
    }

    // Any matched staging payload records link the CI to that discovery connector
    const matchedStaging = stagingByCiId.get(ci.id) || [];
    matchedStaging.forEach((stg) => {
      const sid = resolveSourceId(stg.source, discoverySources);
      links = upsertCISourceLink(links, {
        sourceId: sid,
        externalId: extractExternalId(ci, stg),
        lastSeen: stg.discoveredAt || stg.receivedAt || primaryLastSeen,
      });
    });

    return {
      ...ci,
      sources: links,
    };
  });
}

export interface DiscoverySourceDerivedStats {
  sourceId: string;
  cisDiscovered: number;
  cisUpdated: number | null;
  cisUpdatedDisplay: string;
  lastSeen: string | null;
  lastSeenDisplay: string;
  coveragePct: number | null;
  coverageDisplay: string;
  onlyThisSource: number;
  sharedWithOthers: number;
  conflictsCount: number;
  staleCount: number;
  missingOwnerCount: number;
  latestRun: DiscoveryRunRecord | null;
  runHistory: DiscoveryRunRecord[];
  errorCount: number | null;
}

export function formatCountOrDash(val: number | null | undefined): string {
  return typeof val === "number" && !Number.isNaN(val) ? val.toLocaleString() : "-";
}

export function formatPctOrNA(val: number | null | undefined): string {
  return typeof val === "number" && !Number.isNaN(val) ? `${val}%` : "N/A";
}

/**
 * Derive live per-source discovery statistics exclusively from `cis`,
 * `discoveryRuns`, and `dataQualityTasks`. Unknown values yield `null` / `"-"` / `"N/A"`.
 */
export function deriveDiscoverySourceStats(
  source: Pick<DiscoverySource, "id" | "name" | "lastRun">,
  cis: CIItem[],
  discoveryRuns: DiscoveryRunRecord[] = [],
  dataQualityTasks: DataQualityTask[] = [],
  allDiscoverySources: DiscoverySource[] = []
): DiscoverySourceDerivedStats {
  const linkedCIs = cis.filter((ci) => {
    if (Array.isArray(ci.sources) && ci.sources.length > 0) {
      return ci.sources.some((link) => link.sourceId === source.id);
    }
    return resolveSourceId(ci.discoverySource, allDiscoverySources) === source.id;
  });

  const cisDiscovered = linkedCIs.length;
  const linkedIds = new Set(linkedCIs.map((c) => c.id));

  let onlyThisSource = 0;
  let sharedWithOthers = 0;
  linkedCIs.forEach((ci) => {
    const distinctSourceIds = new Set(
      (ci.sources || []).map((s) => s.sourceId).filter((sid) => sid && sid !== "manual")
    );
    if (distinctSourceIds.size <= 1) {
      onlyThisSource += 1;
    } else {
      sharedWithOthers += 1;
    }
  });

  const runHistory = discoveryRuns
    .filter((r) => r.sourceId === source.id)
    .sort((a, b) => Date.parse(b.startedAt || "") - Date.parse(a.startedAt || ""));
  const latestRun = runHistory[0] || null;

  // Latest seen timestamp across run history and linked CIs (never fabricated)
  let maxLastSeenMs = -1;
  let lastSeen: string | null = null;
  const considerTimestamp = (iso?: string | null) => {
    if (!iso) return;
    const ms = Date.parse(iso);
    if (!Number.isNaN(ms) && ms > maxLastSeenMs) {
      maxLastSeenMs = ms;
      lastSeen = iso;
    }
  };
  if (latestRun) considerTimestamp(latestRun.startedAt);
  considerTimestamp(source.lastRun);
  linkedCIs.forEach((ci) => {
    const link = ci.sources?.find((s) => s.sourceId === source.id);
    considerTimestamp(link?.lastSeen || ci.lastDiscovered);
  });

  const cisUpdated = latestRun ? latestRun.updated : null;
  const errorCount = latestRun ? latestRun.errors : null;
  const coveragePct =
    cis.length > 0 ? Math.min(100, Math.round((cisDiscovered / cis.length) * 100)) : null;

  const openDQ = dataQualityTasks.filter(
    (t) =>
      linkedIds.has(t.ciId) &&
      t.status !== "Applied" &&
      t.status !== "Auto-resolved" &&
      t.status !== "Dismissed" &&
      t.status !== "Rejected"
  );
  const conflictsCount = openDQ.filter(
    (t) => t.issueType === "Attribute Conflict" || t.issueType === "Duplicate Suspect"
  ).length;
  const staleCount = linkedCIs.filter(
    (ci) => isCIStale(ci.lastDiscovered, ci.ciClass).isStale
  ).length;
  const missingOwnerCount = linkedCIs.filter(
    (ci) => !ci.owner || ci.owner.trim() === "" || ci.owner.toLowerCase() === "unassigned"
  ).length;

  return {
    sourceId: source.id,
    cisDiscovered,
    cisUpdated,
    cisUpdatedDisplay: formatCountOrDash(cisUpdated),
    lastSeen,
    lastSeenDisplay: lastSeen ? lastSeen : "-",
    coveragePct,
    coverageDisplay: formatPctOrNA(coveragePct),
    onlyThisSource,
    sharedWithOthers,
    conflictsCount,
    staleCount,
    missingOwnerCount,
    latestRun,
    runHistory,
    errorCount,
  };
}

/**
 * Percentage of CIs covered by at least one automated discovery source (excluding `"manual"`).
 * Returns `null` when `cis` is empty so UI can show `"N/A"`.
 */
export function computeEstateDiscoveryCoverage(
  cis: CIItem[],
  discoverySources: DiscoverySource[] = []
): number | null {
  if (!cis || cis.length === 0) return null;
  const discoveredCount = cis.filter((ci) => {
    if (Array.isArray(ci.sources) && ci.sources.length > 0) {
      return ci.sources.some((s) => s.sourceId !== "manual");
    }
    return resolveSourceId(ci.discoverySource, discoverySources) !== "manual";
  }).length;
  return Math.min(100, Math.round((discoveredCount / cis.length) * 100));
}
