/**
 * Unified Identification & Reconciliation Engine (Phase 3)
 *
 * Pure, deterministic reconciliation pipeline shared by:
 * - Discovery scans (`triggerDiscoveryRun`)
 * - Manual CI creation (`addCI`, `bulkAddCIs`)
 * - Manual CI updates (`updateCI`)
 *
 * No Math.random(), no side effects.
 */

import {
  BusinessCriticality,
  CIClass,
  CIItem,
  CILocation,
  CIRelationship,
  DiscoverySource,
  Environment,
  IdentificationKeys,
  LifecycleStatus,
  OperationalStatus,
  ReconciliationRule,
  StagingDiscoveryRecord,
} from "../../types/cmdb";
import { recalculateCITrustScore } from "../cmdb-metrics/trust-score";
import {
  extractExternalId,
  resolveSourceId,
  resolveSourceName,
  upsertCISourceLink,
} from "../discovery/sourceSelectors";
import { resolveMasterLocationFromInput } from "./locations";

export interface DiscoveredRelationshipInput {
  parentCiId?: string;
  childCiId?: string;
  targetCiId?: string;
  targetCiName?: string;
  targetCiClass?: CIClass;
  relationshipType?: CIRelationship["relationshipType"];
  direction?: CIRelationship["direction"];
  criticalityWeight?: CIRelationship["criticalityWeight"];
  confidence?: number;
  notes?: string;
}

export interface ReconcileInputRecord {
  id?: string;
  sourceId?: string;
  sourceName?: string;
  externalId?: string;
  lastSeen?: string;
  ciClass: CIClass;
  name?: string;
  owner?: string;
  supportGroup?: string;
  environment?: Environment;
  operationalStatus?: OperationalStatus;
  lifecycleStatus?: LifecycleStatus;
  businessCriticality?: BusinessCriticality;
  description?: string;
  locationId?: string | null;
  exactPosition?: string;
  location?: CILocation | string;
  costCenter?: string;
  serialNumber?: string;
  vendor?: string;
  manufacturer?: string;
  model?: string;
  ip_address?: string;
  mac_address?: string;
  fqdn?: string;
  revenuePerHour?: number;
  rtoMinutes?: number;
  rpoMinutes?: number;
  currency?: string;
  dataClassification?: CIItem["dataClassification"];
  complianceFlags?: string[];
  identificationKeys?: IdentificationKeys;
  attributes?: Record<string, any>;
  discoveredRelationships?: DiscoveredRelationshipInput[];
}

export interface ReconcileFieldDiff {
  field: string;
  before: string;
  after: string;
  winningSource: string;
  previousSource?: string;
}

export interface ReconcileCreateCandidate {
  input: ReconcileInputRecord;
  matchedRuleId?: string;
  sourceId: string;
  sourceName: string;
  proposedCI: Omit<CIItem, "id" | "createdAt" | "updatedAt"> & { id?: string };
}

export interface ReconcileUpdateCandidate {
  existingCiId: string;
  ciName: string;
  matchedKey: string;
  matchedRuleId?: string;
  sourceId: string;
  sourceName: string;
  updatedFields: Partial<CIItem>;
  diffs: ReconcileFieldDiff[];
  mergedCI: CIItem;
}

export interface ReconcileConflictItem {
  existingCiId: string;
  duplicateCiId?: string;
  ciName: string;
  ciClass: CIClass;
  field: string;
  currentValue: string;
  currentSource: string;
  incomingValue: string;
  incomingSource: string;
  issueType: "Attribute Conflict" | "Duplicate Suspect" | "Missing Location";
  severity: "Critical" | "High" | "Medium";
  proposedFix: string;
  confidence: number;
}

export interface ReconcilePendingRelationship {
  parentCiId: string;
  childCiId: string;
  relationshipType: CIRelationship["relationshipType"];
  direction: CIRelationship["direction"];
  criticalityWeight: CIRelationship["criticalityWeight"];
  confidence: number;
  notes: string;
}

export interface ReconcileResult {
  toCreate: ReconcileCreateCandidate[];
  toUpdate: ReconcileUpdateCandidate[];
  unchanged: Array<{ ciId: string; ciName: string; matchedKey: string }>;
  conflicts: ReconcileConflictItem[];
  discoveredRelationships: ReconcilePendingRelationship[];
}

export interface ReconcileOptions {
  discoverySources?: DiscoverySource[];
  locations?: CILocation[];
  nowIso?: string;
  company?: string;
  companyId?: string;
  sysDomain?: string;
  /** When true (explicit single-CI UI edit targeting `record.id`), explicit edits update fields unless blocked by duplicate keys */
  isExplicitEdit?: boolean;
}

const DEFAULT_IDENTIFIERS = [
  "cloudResourceId",
  "serialNumber",
  "macAddress",
  "fqdn",
  "ipAddress",
  "uuid",
  "name",
];

const RECONCILABLE_SCALAR_FIELDS: (keyof CIItem)[] = [
  "name",
  "description",
  "lifecycleStatus",
  "operationalStatus",
  "environment",
  "businessCriticality",
  "owner",
  "supportGroup",
  "vendor",
  "manufacturer",
  "model",
  "serialNumber",
  "location",
  "costCenter",
  "ip_address",
  "mac_address",
  "fqdn",
  "revenuePerHour",
  "rtoMinutes",
  "rpoMinutes",
  "currency",
  "dataClassification",
];

/**
 * Normalize an attribute key so snake_case / aliases match identificationKeys uniformly.
 */
export function extractIdentifierValue(
  item: Partial<CIItem> & { identificationKeys?: IdentificationKeys; attributes?: Record<string, any> },
  key: string
): string | null {
  const k = key.trim();
  const lower = k.toLowerCase();
  const idKeys = item.identificationKeys || {};
  const attrs = item.attributes || {};

  let raw: unknown;

  if (idKeys[k] !== undefined) raw = idKeys[k];
  else if ((item as Record<string, unknown>)[k] !== undefined) raw = (item as Record<string, unknown>)[k];
  else if (attrs[k] !== undefined) raw = attrs[k];
  else if (lower === "macaddress" || lower === "mac") {
    raw = idKeys.macAddress ?? item.mac_address ?? attrs.macAddress ?? attrs.mac;
  } else if (lower === "ipaddress" || lower === "ip" || lower === "managementip") {
    raw = idKeys.ipAddress ?? item.ip_address ?? attrs.ipAddress ?? attrs.ip ?? attrs.privateIp;
  } else if (lower === "cloudresourceid" || lower === "resourceid" || lower === "vmid") {
    raw = idKeys.cloudResourceId ?? attrs.cloudResourceId ?? attrs.resourceId ?? attrs.vmId;
  } else if (lower === "serialnumber") {
    raw = item.serialNumber ?? idKeys.serialNumber ?? attrs.serialNumber;
  } else if (lower === "fqdn") {
    raw = idKeys.fqdn ?? item.fqdn ?? attrs.fqdn ?? attrs.host;
  } else if (lower === "workloadname") {
    raw = idKeys.workloadName ?? attrs.workloadName ?? attrs.containerId ?? item.name;
  } else if (lower === "clustername") {
    raw = idKeys.clusterName ?? attrs.clusterName;
  } else if (lower === "namespace") {
    raw = idKeys.namespace ?? attrs.namespace;
  }

  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim().toLowerCase();
  return s === "" ? null : s;
}

export function findRuleForClass(
  ciClass: CIClass,
  rules: ReconciliationRule[]
): ReconciliationRule | undefined {
  return rules.find((r) => r.active && r.ciClass === ciClass);
}

/**
 * Determine precedence rank for a source according to the rule's `sourcePriority` list.
 * Lower index = higher precedence (0 wins over 1). Unlisted sources receive `999`.
 */
export function getSourcePrecedenceRank(
  sourceNameOrId: string | undefined,
  rule?: ReconciliationRule,
  discoverySources: DiscoverySource[] = []
): number {
  if (!sourceNameOrId || !rule || rule.sourcePriority.length === 0) return 999;

  const targetId = resolveSourceId(sourceNameOrId, discoverySources);
  const targetName = resolveSourceName(targetId, discoverySources).toLowerCase();
  const rawLower = sourceNameOrId.trim().toLowerCase();

  for (let i = 0; i < rule.sourcePriority.length; i++) {
    const entry = rule.sourcePriority[i];
    const entryId = resolveSourceId(entry, discoverySources);
    const entryLower = entry.trim().toLowerCase();
    if (
      entryId === targetId ||
      entryLower === rawLower ||
      entryLower === targetName
    ) {
      return i;
    }
  }
  return 999;
}

function findMatchingCI(
  record: ReconcileInputRecord,
  cisList: CIItem[],
  rule?: ReconciliationRule,
  excludeCiId?: string
): { ci: CIItem; matchedKey: string } | null {
  const keys =
    rule && rule.identifierAttributes.length > 0
      ? rule.identifierAttributes
      : DEFAULT_IDENTIFIERS;

  const sameClassPool = cisList.filter(
    (c) => c.id !== excludeCiId && (!record.ciClass || c.ciClass === record.ciClass)
  );
  const fallbackPool = cisList.filter((c) => c.id !== excludeCiId);

  for (const key of keys) {
    const incomingVal = extractIdentifierValue(record, key);
    if (!incomingVal) continue;

    for (const candidate of sameClassPool) {
      const candidateVal = extractIdentifierValue(candidate, key);
      if (candidateVal && candidateVal === incomingVal) {
        return { ci: candidate, matchedKey: `${key}=${incomingVal}` };
      }
    }
    for (const candidate of fallbackPool) {
      const candidateVal = extractIdentifierValue(candidate, key);
      if (candidateVal && candidateVal === incomingVal) {
        return { ci: candidate, matchedKey: `${key}=${incomingVal}` };
      }
    }
  }
  return null;
}

function isEmptyOrUnassigned(val: unknown): boolean {
  if (val === undefined || val === null) return true;
  if (typeof val === "string") {
    const trimmed = val.trim().toLowerCase();
    return trimmed === "" || trimmed === "unassigned" || trimmed === "unknown";
  }
  return false;
}

/**
 * Pure deterministic identification & reconciliation engine.
 * Matches incoming records by rule identification keys in order,
 * resolves attribute updates via source precedence, and reports
 * creates, updates, unchanged items, conflicts, and discovered relationships.
 */
export function reconcileRecords(
  records: ReconcileInputRecord[],
  rules: ReconciliationRule[],
  cis: CIItem[],
  options: ReconcileOptions = {}
): ReconcileResult {
  const discoverySources = options.discoverySources || [];
  const nowIso = options.nowIso || new Date().toISOString();
  const workingCIs: CIItem[] = cis.map((c) => ({ ...c }));

  const toCreate: ReconcileCreateCandidate[] = [];
  const toUpdate: ReconcileUpdateCandidate[] = [];
  const unchanged: Array<{ ciId: string; ciName: string; matchedKey: string }> = [];
  const conflicts: ReconcileConflictItem[] = [];
  const discoveredRelationships: ReconcilePendingRelationship[] = [];

  for (const record of records) {
    const rule = findRuleForClass(record.ciClass, rules);
    const sourceId = resolveSourceId(
      record.sourceId || record.sourceName,
      discoverySources
    );
    const sourceName =
      record.sourceName || resolveSourceName(sourceId, discoverySources);
    const lastSeen = record.lastSeen || nowIso;

    let targetMatch: { ci: CIItem; matchedKey: string } | null = null;
    if (record.id) {
      const exact = workingCIs.find((c) => c.id === record.id);
      if (exact) {
        targetMatch = { ci: exact, matchedKey: `id=${exact.id}` };
        // Duplicate suspect check against OTHER CIs when updating identifiers manually
        const collision = findMatchingCI(record, workingCIs, rule, exact.id);
        if (collision) {
          conflicts.push({
            existingCiId: exact.id,
            duplicateCiId: collision.ci.id,
            ciName: exact.name,
            ciClass: exact.ciClass,
            field: collision.matchedKey.split("=")[0],
            currentValue: collision.matchedKey.split("=")[1] || "",
            currentSource: collision.ci.discoverySource,
            incomingValue: collision.matchedKey.split("=")[1] || "",
            incomingSource: sourceName,
            issueType: "Duplicate Suspect",
            severity: "High",
            proposedFix: `Review duplicate identifier (${collision.matchedKey}) shared with ${collision.ci.name} (${collision.ci.id}).`,
            confidence: 92,
          });
        }
      }
    }

    if (!targetMatch) {
      targetMatch = findMatchingCI(record, workingCIs, rule);
    }

    // Location Field Mapping (discovered string -> master locationId + exactPosition)
    let resolvedMasterLocId: string | null | undefined = record.locationId;
    let resolvedExactPos: string | undefined = record.exactPosition;
    if (options.locations && options.locations.length > 0 && record.location !== undefined) {
      const locRes = resolveMasterLocationFromInput(record.location, options.locations);
      if (locRes.location && (locRes.location.status || "Active") === "Active") {
        resolvedMasterLocId = locRes.location.id;
        resolvedExactPos = resolvedExactPos || locRes.exactPosition;
      } else {
        resolvedMasterLocId = null;
        const rawLocStr =
          typeof record.location === "string"
            ? record.location.trim()
            : record.location?.name?.trim() || "";
        if (rawLocStr && rawLocStr.toLowerCase() !== "unassigned") {
          conflicts.push({
            existingCiId:
              targetMatch?.ci.id ||
              record.id ||
              extractExternalId({
                id: record.id || record.externalId || record.name || "discovered-asset",
                serialNumber: record.serialNumber,
                identificationKeys: record.identificationKeys || {},
              }),
            ciName: targetMatch?.ci.name || record.name || "Discovered Asset",
            ciClass: record.ciClass,
            field: "location",
            currentValue: "Unassigned",
            currentSource: "Location Master Catalog",
            incomingValue: rawLocStr,
            incomingSource: sourceName,
            issueType: "Missing Location",
            severity: "Medium",
            proposedFix: `Discovered location "${rawLocStr}" could not be mapped to an active master location; queued for manual assignment.`,
            confidence: 80,
          });
        }
      }
    }

    // Collect any discovered relationship payloads targeting existing/resolved CIs
    if (record.discoveredRelationships && record.discoveredRelationships.length > 0) {
      const anchorCiId = targetMatch?.ci.id || record.id || "";
      if (anchorCiId) {
        for (const rel of record.discoveredRelationships) {
          const parentCiId = rel.parentCiId || anchorCiId;
          const childCiId = rel.childCiId || rel.targetCiId || "";
          if (parentCiId && childCiId && parentCiId !== childCiId) {
            discoveredRelationships.push({
              parentCiId,
              childCiId,
              relationshipType: rel.relationshipType || "Depends on",
              direction: rel.direction || "Downstream",
              criticalityWeight: rel.criticalityWeight || "High",
              confidence: rel.confidence ?? 88,
              notes:
                rel.notes ||
                `Discovered by ${sourceName} during automated dependency sync`,
            });
          }
        }
      }
    }

    if (!targetMatch) {
      // CREATE candidate
      const owner = record.owner || "Unassigned";
      const supportGroup = record.supportGroup || "Unassigned";
      const environment: Environment = record.environment || "Production";
      const operationalStatus: OperationalStatus =
        record.operationalStatus || "Operational";
      const lifecycleStatus: LifecycleStatus =
        record.lifecycleStatus || "In Use";
      const businessCriticality: BusinessCriticality =
        record.businessCriticality || "Tier 2 - Business Critical";

      const isLive =
        operationalStatus === "Operational" || lifecycleStatus === "In Use";
      const qualityFlags: string[] = [];
      const scoreReasons: string[] = [];
      if (isLive && isEmptyOrUnassigned(owner)) {
        qualityFlags.push("Missing Required Owner");
        scoreReasons.push("Live CI lacks designated owner");
      }
      if (isLive && isEmptyOrUnassigned(supportGroup)) {
        qualityFlags.push("Missing Support Group");
        scoreReasons.push("Live CI lacks assigned support group");
      }

      const extId =
        record.externalId ||
        record.identificationKeys?.cloudResourceId ||
        record.identificationKeys?.uuid ||
        record.identificationKeys?.fqdn ||
        record.serialNumber ||
        record.name ||
        `NEW-${toCreate.length + 1}`;

      const tempCI: CIItem = {
        id: record.id || `TEMP-${toCreate.length + 1}`,
        name: record.name || extId,
        ciClass: record.ciClass,
        description:
          record.description || `${record.ciClass} discovered via ${sourceName}`,
        lifecycleStatus,
        operationalStatus,
        environment,
        businessCriticality,
        owner,
        supportGroup,
        vendor: record.vendor,
        manufacturer: record.manufacturer,
        model: record.model,
        serialNumber: record.serialNumber,
        locationId: resolvedMasterLocId ?? null,
        exactPosition: resolvedExactPos,
        location: options.locations && options.locations.length > 0 ? undefined : record.location,
        costCenter: record.costCenter,
        ip_address: record.ip_address,
        mac_address: record.mac_address,
        fqdn: record.fqdn,
        revenuePerHour: record.revenuePerHour,
        rtoMinutes: record.rtoMinutes,
        rpoMinutes: record.rpoMinutes,
        currency: record.currency || "USD",
        company: options.company,
        company_id: options.companyId,
        sys_domain: options.sysDomain,
        dataClassification: record.dataClassification || "Internal",
        complianceFlags: record.complianceFlags || [],
        identificationKeys: record.identificationKeys || {},
        discoverySource: sourceName,
        sources: [{ sourceId, externalId: extId, lastSeen }],
        firstDiscovered: nowIso,
        lastDiscovered: lastSeen,
        lastVerified: nowIso,
        sourceRanking: Math.max(1, 5 - Math.min(4, getSourcePrecedenceRank(sourceName, rule, discoverySources))),
        trustScore: 85,
        scoreComponents: {
          completeness: 80,
          freshness: 92,
          accuracy: 88,
          reconciliation: 90,
        },
        scoreReasons,
        qualityFlags,
        attributes: record.attributes || {},
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const recalculated = recalculateCITrustScore(tempCI, new Date(nowIso));
      tempCI.trustScore = recalculated.trustScore;
      tempCI.scoreComponents = recalculated.scoreComponents;

      const { createdAt: _c, updatedAt: _u, ...proposedCI } = tempCI;
      toCreate.push({
        input: record,
        matchedRuleId: rule?.id,
        sourceId,
        sourceName,
        proposedCI: record.id ? proposedCI : { ...proposedCI, id: undefined },
      });

      // Push into workingCIs so subsequent items in the same batch deduplicate against it
      workingCIs.push(tempCI);
      continue;
    }

    // UPDATE or UNCHANGED against matched CI
    const existing = targetMatch.ci;
    const incomingRank = getSourcePrecedenceRank(
      sourceName,
      rule,
      discoverySources
    );
    const diffs: ReconcileFieldDiff[] = [];
    const updatedFields: Partial<CIItem> = {};
    const nextFieldSources = { ...(existing.field_sources || {}) };

    for (const field of RECONCILABLE_SCALAR_FIELDS) {
      if (field === "location" && options.locations && options.locations.length > 0) {
        continue;
      }
      const incomingVal = (record as unknown as Record<string, unknown>)[field];
      if (incomingVal === undefined || incomingVal === null) continue;
      if (typeof incomingVal === "string" && incomingVal.trim() === "") continue;

      const existingVal = existing[field];
      const formatScalarVal = (v: unknown): string => {
        if (v === undefined || v === null) return "";
        if (field === "location" && typeof v === "object" && "name" in v) {
          return String((v as CILocation).name ?? "").trim();
        }
        return String(v);
      };
      const existingDisplay = formatScalarVal(existingVal);
      const incomingDisplay = formatScalarVal(incomingVal);
      if (existingDisplay === incomingDisplay) continue;

      const currentFieldSource =
        nextFieldSources[field]?.source || existing.discoverySource;
      const currentRank = getSourcePrecedenceRank(
        currentFieldSource,
        rule,
        discoverySources
      );

      const canOverwrite =
        options.isExplicitEdit === true ||
        isEmptyOrUnassigned(existingVal) ||
        incomingRank <= currentRank;

      if (canOverwrite) {
        (updatedFields as Record<string, unknown>)[field] = incomingVal;
        diffs.push({
          field: String(field),
          before: existingDisplay || "—",
          after: incomingDisplay || "—",
          winningSource: sourceName,
          previousSource: currentFieldSource,
        });
        nextFieldSources[String(field)] = {
          source: sourceName,
          timestamp: nowIso,
        };
      } else {
        conflicts.push({
          existingCiId: existing.id,
          ciName: existing.name,
          ciClass: existing.ciClass,
          field: String(field),
          currentValue: existingDisplay || "—",
          currentSource: currentFieldSource,
          incomingValue: incomingDisplay || "—",
          incomingSource: sourceName,
          issueType: "Attribute Conflict",
          severity: rule?.mergeAction === "Require Approval" ? "High" : "Medium",
          proposedFix: `Source "${sourceName}" reported ${String(field)}="${
            incomingDisplay || "—"
          }" conflicting with higher-precedence "${currentFieldSource}" value "${
            existingDisplay || "—"
          }".`,
          confidence: 86,
        });
        nextFieldSources[String(field)] = {
          source: currentFieldSource,
          timestamp: nextFieldSources[String(field)]?.timestamp || existing.updatedAt,
          conflict: true,
        };
      }
    }

    // Master locationId reconciliation when options.locations is provided
    if (options.locations && options.locations.length > 0 && resolvedMasterLocId !== undefined) {
      const prevLocId = existing.locationId ?? null;
      if (resolvedMasterLocId !== prevLocId && (resolvedMasterLocId !== null || prevLocId === null)) {
        const locById = new Map(options.locations.map((l) => [l.id, l.name]));
        const beforeName = prevLocId ? locById.get(prevLocId) || prevLocId : "Unassigned";
        const afterName = resolvedMasterLocId ? locById.get(resolvedMasterLocId) || resolvedMasterLocId : "Unassigned";
        const currentFieldSource = nextFieldSources["location"]?.source || existing.discoverySource;
        const currentRank = getSourcePrecedenceRank(currentFieldSource, rule, discoverySources);
        const canOverwriteLoc =
          options.isExplicitEdit === true ||
          prevLocId === null ||
          incomingRank <= currentRank;

        if (canOverwriteLoc && resolvedMasterLocId !== null) {
          updatedFields.locationId = resolvedMasterLocId;
          if (resolvedExactPos) updatedFields.exactPosition = resolvedExactPos;
          diffs.push({
            field: "locationId",
            before: beforeName,
            after: afterName,
            winningSource: sourceName,
            previousSource: currentFieldSource,
          });
          nextFieldSources["location"] = { source: sourceName, timestamp: nowIso };
        } else if (!canOverwriteLoc && resolvedMasterLocId !== null) {
          conflicts.push({
            existingCiId: existing.id,
            ciName: existing.name,
            ciClass: existing.ciClass,
            field: "location",
            currentValue: beforeName,
            currentSource: currentFieldSource,
            incomingValue: afterName,
            incomingSource: sourceName,
            issueType: "Attribute Conflict",
            severity: rule?.mergeAction === "Require Approval" ? "High" : "Medium",
            proposedFix: `Source "${sourceName}" reported location "${afterName}" conflicting with higher-precedence "${currentFieldSource}" location "${beforeName}".`,
            confidence: 86,
          });
        }
      }
    }

    // Merge identificationKeys & attributes non-destructively
    const mergedIdKeys: IdentificationKeys = {
      ...(existing.identificationKeys || {}),
      ...(record.identificationKeys || {}),
    };
    const mergedAttributes = {
      ...(existing.attributes || {}),
      ...(record.attributes || {}),
    };

    const extId =
      record.externalId || extractExternalId(existing);
    const nextSources = upsertCISourceLink(existing.sources, {
      sourceId,
      externalId: extId,
      lastSeen,
    });
    const sourceLinkAdded =
      (existing.sources?.length || 0) !== nextSources.length;

    const mergedCI: CIItem = {
      ...existing,
      ...updatedFields,
      identificationKeys: mergedIdKeys,
      attributes: mergedAttributes,
      field_sources: nextFieldSources,
      sources: nextSources,
      lastDiscovered: lastSeen,
      updatedAt: diffs.length > 0 || sourceLinkAdded ? nowIso : existing.updatedAt,
    };

    const recalc = recalculateCITrustScore(mergedCI, new Date(nowIso));
    mergedCI.trustScore = recalc.trustScore;
    mergedCI.scoreComponents = recalc.scoreComponents;

    if (diffs.length > 0 || sourceLinkAdded) {
      toUpdate.push({
        existingCiId: existing.id,
        ciName: mergedCI.name,
        matchedKey: targetMatch.matchedKey,
        matchedRuleId: rule?.id,
        sourceId,
        sourceName,
        updatedFields: {
          ...updatedFields,
          identificationKeys: mergedIdKeys,
          attributes: mergedAttributes,
          field_sources: nextFieldSources,
          sources: nextSources,
          lastDiscovered: lastSeen,
          trustScore: mergedCI.trustScore,
          scoreComponents: mergedCI.scoreComponents,
        },
        diffs,
        mergedCI,
      });

      const idx = workingCIs.findIndex((c) => c.id === existing.id);
      if (idx !== -1) workingCIs[idx] = mergedCI;
    } else {
      unchanged.push({
        ciId: existing.id,
        ciName: existing.name,
        matchedKey: targetMatch.matchedKey,
      });
    }
  }

  return {
    toCreate,
    toUpdate,
    unchanged,
    conflicts,
    discoveredRelationships,
  };
}

/**
 * Build deterministic discovery input payloads for a source from staging payloads
 * and matching CIs in the tenant catalog. Never uses Math.random().
 */
export function buildDiscoveryPayloadsForSource(
  source: Pick<DiscoverySource, "id" | "name">,
  stagingRecords: StagingDiscoveryRecord[],
  cis: CIItem[],
  nowIso: string = new Date().toISOString()
): ReconcileInputRecord[] {
  const payloads: ReconcileInputRecord[] = [];
  const coveredCiIds = new Set<string>();

  // 1. Convert matching staging payloads for this connector
  stagingRecords.forEach((stg) => {
    const stgSourceId = resolveSourceId(stg.source);
    if (stgSourceId !== source.id && stg.source.toLowerCase() !== source.name.toLowerCase()) {
      return;
    }
    const raw = stg.rawPayload || stg.payload || {};
    const matchedCI = stg.matchedCiId
      ? cis.find((c) => c.id === stg.matchedCiId)
      : undefined;
    if (matchedCI) coveredCiIds.add(matchedCI.id);

    const inferredClass: CIClass =
      matchedCI?.ciClass ||
      (raw.vmId || raw.instanceType ? "Server/VM" : raw.containerId ? "Container/Pod" : "Server/VM");

    const nameFromTags =
      raw.tags && typeof raw.tags === "object" ? raw.tags.Name : undefined;

    payloads.push({
      id: matchedCI?.id,
      sourceId: source.id,
      sourceName: source.name,
      externalId:
        stg.externalId ||
        raw.resourceId ||
        raw.vmId ||
        raw.containerId ||
        raw.mac ||
        stg.id,
      lastSeen: nowIso,
      ciClass: inferredClass,
      name:
        matchedCI?.name ||
        nameFromTags ||
        raw.service ||
        raw.vmId ||
        raw.containerId ||
        stg.id,
      environment:
        (raw.tags?.Environment as Environment) || matchedCI?.environment || "Production",
      ip_address: raw.privateIp || raw.ip || matchedCI?.ip_address,
      mac_address: raw.mac || matchedCI?.mac_address,
      fqdn: raw.host || matchedCI?.fqdn,
      identificationKeys: {
        ...(matchedCI?.identificationKeys || {}),
        ...(raw.resourceId ? { cloudResourceId: String(raw.resourceId) } : {}),
        ...(raw.vmId ? { cloudResourceId: String(raw.vmId) } : {}),
        ...(raw.mac ? { macAddress: String(raw.mac) } : {}),
        ...(raw.ip || raw.privateIp ? { ipAddress: String(raw.ip || raw.privateIp) } : {}),
        ...(raw.containerId ? { workloadName: String(raw.containerId) } : {}),
      },
      attributes: raw,
    });
  });

  // 2. Include existing CIs linked to this connector for deterministic freshness check
  cis.forEach((ci) => {
    if (coveredCiIds.has(ci.id)) return;
    const isLinked =
      ci.sources?.some((s) => s.sourceId === source.id) ||
      resolveSourceId(ci.discoverySource) === source.id;
    if (!isLinked) return;

    payloads.push({
      id: ci.id,
      sourceId: source.id,
      sourceName: source.name,
      externalId: extractExternalId(ci),
      lastSeen: nowIso,
      ciClass: ci.ciClass,
      name: ci.name,
      identificationKeys: ci.identificationKeys,
    });
  });

  return payloads;
}
