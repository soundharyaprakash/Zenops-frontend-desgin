import {
  CIItem,
  CILocation,
  DataQualityTask,
  DiscoverySource,
  ReconciliationRule,
} from "../../types/cmdb";
import { recalculateCITrustScore, type TrustScoreWeights } from "../cmdb-metrics/trust-score";
import { extractExternalId, resolveSourceId, upsertCISourceLink } from "../discovery/sourceSelectors";
import { resolveMasterLocationFromInput } from "./locations";
import { findRuleForClass, reconcileRecords } from "./reconcileEngine";

export interface BulkImportSummary {
  rowsRead: number;
  created: number;
  mergedUpdated: number;
  duplicateSuspect: number;
  failed: number;
}

export interface BulkImportAuditEntry {
  ciId: string;
  ciName: string;
  fieldChanged: string;
  beforeValue: string;
  afterValue: string;
  changedBy: string;
  changeType: "Create" | "Update" | "Reconcile";
}

export interface BulkReconcileResult {
  nextCis: CIItem[];
  createdItems: CIItem[];
  newDQTasks: DataQualityTask[];
  auditEntries: BulkImportAuditEntry[];
  summary: BulkImportSummary;
}

const MERGE_ACTIONS = new Set<string>([
  "Auto Merge",
  "Merge duplicates",
  "Update",
  "Overwrite",
]);

export function executeBulkReconcileImport(params: {
  newCIsList: Omit<CIItem, "id" | "createdAt" | "updatedAt">[];
  existingCis: CIItem[];
  reconciliationRules: ReconciliationRule[];
  discoverySources: DiscoverySource[];
  locations: CILocation[];
  activeTenant: string;
  actor: string;
  existingDQTasks?: DataQualityTask[];
  trustScoreWeights?: TrustScoreWeights;
  nowIso?: string;
}): BulkReconcileResult {
  const {
    newCIsList,
    existingCis,
    reconciliationRules,
    discoverySources,
    locations,
    activeTenant,
    actor,
    existingDQTasks = [],
    trustScoreWeights,
    nowIso = new Date().toISOString(),
  } = params;

  const workingCIs: CIItem[] = existingCis.map((c) => ({ ...c }));
  let currentIdNum = 1000 + existingCis.length;
  const createdItems: CIItem[] = [];
  const newDQTasks: DataQualityTask[] = [];
  const auditEntries: BulkImportAuditEntry[] = [];

  let created = 0;
  let mergedUpdated = 0;
  let duplicateSuspect = 0;
  let failed = 0;

  const compId = activeTenant.includes("Choose")
    ? "CMP_1009_CHOOSECY"
    : activeTenant.includes("Space")
    ? "CMP_1015_SPACEZEN"
    : "CMP_1001_ZENDEV";
  const compDomain = activeTenant.includes("Choose")
    ? "choosecy.zenops.io"
    : activeTenant.includes("Space")
    ? "spacezen.zenops.io"
    : "zendev.zenops.io";

  newCIsList.forEach((newCI) => {
    if (!newCI.name || !newCI.name.trim()) {
      failed += 1;
      return;
    }

    const sourceId = resolveSourceId(newCI.discoverySource || "manual", discoverySources);
    const sourceName =
      sourceId === "manual"
        ? "Manual Provisioning"
        : newCI.discoverySource || "Manual Provisioning";

    const reconcileResult = reconcileRecords(
      [
        {
          ...newCI,
          sourceId,
          sourceName,
          lastSeen: nowIso,
        },
      ],
      reconciliationRules,
      workingCIs,
      {
        discoverySources,
        nowIso,
        company: newCI.company || activeTenant,
        companyId: newCI.company_id || compId,
        sysDomain: newCI.sys_domain || compDomain,
      }
    );

    const rule = findRuleForClass(newCI.ciClass, reconciliationRules);
    const toUpdateMatch = reconcileResult.toUpdate[0];
    const unchangedMatch = reconcileResult.unchanged[0];
    const matchedInfo = toUpdateMatch
      ? {
          id: toUpdateMatch.existingCiId,
          name: toUpdateMatch.ciName,
          matchedKey: toUpdateMatch.matchedKey,
        }
      : unchangedMatch
      ? {
          id: unchangedMatch.ciId,
          name: unchangedMatch.ciName,
          matchedKey: unchangedMatch.matchedKey,
        }
      : null;

    const shouldMergeExisting =
      Boolean(matchedInfo) && (!rule || MERGE_ACTIONS.has(rule.mergeAction));

    if (shouldMergeExisting && matchedInfo) {
      if (toUpdateMatch) {
        const recalc = recalculateCITrustScore(
          toUpdateMatch.mergedCI,
          new Date(nowIso),
          trustScoreWeights
        );
        const mergedWithTrust: CIItem = {
          ...toUpdateMatch.mergedCI,
          trustScore: recalc.trustScore,
          scoreComponents: recalc.scoreComponents,
          scoreReasons: recalc.scoreReasons,
          updatedAt: nowIso,
        };
        const idx = workingCIs.findIndex((c) => c.id === toUpdateMatch.existingCiId);
        if (idx >= 0) {
          workingCIs[idx] = mergedWithTrust;
        }
        if (toUpdateMatch.diffs.length > 0) {
          toUpdateMatch.diffs.forEach((d) => {
            auditEntries.push({
              ciId: toUpdateMatch.existingCiId,
              ciName: toUpdateMatch.ciName,
              fieldChanged: d.field,
              beforeValue: d.before,
              afterValue: d.after,
              changedBy: actor,
              changeType: "Reconcile",
            });
          });
        } else {
          auditEntries.push({
            ciId: toUpdateMatch.existingCiId,
            ciName: toUpdateMatch.ciName,
            fieldChanged: "lastDiscovered",
            beforeValue: "—",
            afterValue: nowIso,
            changedBy: actor,
            changeType: "Reconcile",
          });
        }
      } else {
        auditEntries.push({
          ciId: matchedInfo.id,
          ciName: matchedInfo.name,
          fieldChanged: "lastDiscovered",
          beforeValue: "—",
          afterValue: nowIso,
          changedBy: actor,
          changeType: "Reconcile",
        });
      }
      mergedUpdated += 1;
      return;
    }

    // Create new CI (either no match, or matched rule requires review / create new)
    currentIdNum += 1;
    const id = `CI-${currentIdNum}`;

    const isLive =
      newCI.operationalStatus === "Operational" ||
      newCI.lifecycleStatus === "In Use" ||
      newCI.lifecycleStatus === "Live";
    const hasOwner = Boolean(
      newCI.owner && newCI.owner.trim() !== "" && newCI.owner !== "Unassigned"
    );
    const hasSupport = Boolean(
      newCI.supportGroup &&
        newCI.supportGroup.trim() !== "" &&
        newCI.supportGroup !== "Unassigned"
    );

    let calculatedTrustScore = newCI.trustScore || 85;
    const qualityFlags = [...(newCI.qualityFlags || [])];
    const scoreReasons = [...(newCI.scoreReasons || [])];

    if (isLive && (!hasOwner || !hasSupport)) {
      calculatedTrustScore = Math.max(30, calculatedTrustScore - 30);
      if (!hasOwner && !qualityFlags.includes("Missing Required Owner")) {
        qualityFlags.push("Missing Required Owner");
        scoreReasons.push("Live CI lacks designated owner (-20 pts)");
      }
      if (!hasSupport && !qualityFlags.includes("Missing Support Group")) {
        qualityFlags.push("Missing Support Group");
        scoreReasons.push("Live CI lacks assigned support group (-10 pts)");
      }
    }

    if (matchedInfo && !qualityFlags.includes("Duplicate Suspect")) {
      qualityFlags.push("Duplicate Suspect");
      scoreReasons.push(`Matches reconciliation rule identifier key of ${matchedInfo.id}`);
    }

    let bulkLocId: string | null = newCI.locationId ?? null;
    let bulkExactPos: string | undefined = newCI.exactPosition;
    if (!bulkLocId && newCI.location) {
      const resLoc = resolveMasterLocationFromInput(newCI.location, locations);
      if (resLoc.location && (resLoc.location.status || "Active") === "Active") {
        bulkLocId = resLoc.location.id;
        bulkExactPos = bulkExactPos || resLoc.exactPosition;
      }
    } else if (bulkLocId) {
      const targetLoc = locations.find((l) => l.id === bulkLocId);
      if (!targetLoc || (targetLoc.status || "Active") === "Inactive") {
        bulkLocId = null;
      }
    }
    const { location: _discardBulkLoc, ...restBulkCI } = newCI;

    const createdItem: CIItem = {
      ...restBulkCI,
      id,
      locationId: bulkLocId,
      exactPosition: bulkExactPos,
      company: newCI.company || activeTenant,
      company_id: newCI.company_id || compId,
      sys_domain: newCI.sys_domain || compDomain,
      sources: upsertCISourceLink(newCI.sources, {
        sourceId,
        externalId: extractExternalId({
          id,
          serialNumber: newCI.serialNumber,
          identificationKeys: newCI.identificationKeys,
        }),
        lastSeen: nowIso,
      }),
      trustScore: calculatedTrustScore,
      qualityFlags,
      scoreReasons,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    createdItems.push(createdItem);
    workingCIs.unshift(createdItem);
    created += 1;

    auditEntries.push({
      ciId: id,
      ciName: createdItem.name,
      fieldChanged: "lifecycleStatus",
      beforeValue: "None",
      afterValue: createdItem.lifecycleStatus,
      changedBy: actor,
      changeType: "Create",
    });

    if (matchedInfo) {
      duplicateSuspect += 1;
      newDQTasks.push({
        id: `DQ-DUP-${currentIdNum}`,
        ciId: id,
        ciName: createdItem.name,
        ciClass: createdItem.ciClass,
        issueType: "Duplicate Suspect",
        proposedFix: `Rule matched identifier key (${matchedInfo.matchedKey}) with existing CI ${matchedInfo.name} (${matchedInfo.id}). Merge or assign distinct identifier.`,
        confidence: 92,
        approver: "Elena Rostova (Data Steward)",
        status: "Pending",
        severity: "High",
        createdAt: nowIso,
      });
    }

    if (isLive && (!hasOwner || !hasSupport)) {
      const issueType = !hasOwner ? "Missing Required Ownership" : "Unassigned Support Group";
      const hasOpenTask = [...existingDQTasks, ...newDQTasks].some(
        (t) =>
          t.ciId === id &&
          t.issueType === issueType &&
          (t.status === "Open" ||
            t.status === "Pending" ||
            t.status === "Approved" ||
            t.status === "Awaiting owner acceptance")
      );
      if (!hasOpenTask) {
        newDQTasks.push({
          id: `DQ-${Date.now().toString().slice(-4)}-${currentIdNum}`,
          ciId: id,
          ciName: createdItem.name,
          ciClass: createdItem.ciClass,
          issueType,
          proposedFix: `Assign primary owner and support group based on ${createdItem.environment} department ownership.`,
          confidence: 88,
          approver: "Platform Governance Team",
          status: "Pending",
          severity: "Critical",
          createdAt: nowIso,
        });
      }
    }
  });

  return {
    nextCis: workingCIs,
    createdItems,
    newDQTasks,
    auditEntries,
    summary: {
      rowsRead: newCIsList.length,
      created,
      mergedUpdated,
      duplicateSuspect,
      failed,
    },
  };
}
