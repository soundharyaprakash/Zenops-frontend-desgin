/**
 * CMDB Single-Source-of-Truth Integrity Validator (Phase 4)
 *
 * Pure validator checking all cross-module invariants across:
 * CIs, Relationships, Discovery Sources & Runs, Business Services,
 * Audit History, and Dashboard Selectors.
 */

import {
  AttestationCampaign,
  CIItem,
  CIRelationship,
  CIAuditHistory,
  DataQualityTask,
  DiscoveryRunRecord,
  DiscoverySource,
  ReconciliationRule,
} from "../../types/cmdb";
import { dashboardAttestationMetrics } from "../attestation/selectors";
import { getInventoryMetrics } from "../cmdb-metrics/inventory";
import { getDashboardMetrics } from "../dashboard/metrics";
import { deriveDiscoverySourceStats } from "../discovery/sourceSelectors";
import { getCanonicalServiceRecords } from "../services/serviceRecord";

export interface CMDBIntegrityInput {
  cis: CIItem[];
  relationships: CIRelationship[];
  discoverySources: DiscoverySource[];
  discoveryRuns?: DiscoveryRunRecord[];
  auditHistory: CIAuditHistory[];
  dataQualityTasks?: DataQualityTask[];
  reconciliationRules?: ReconciliationRule[];
  attestationCampaigns?: AttestationCampaign[];
  tenantName?: string;
}

export interface IntegrityCheckSummary {
  passed: boolean;
  missingRelationshipEndpoints: Array<{
    relationshipId: string;
    side: "parent" | "child";
    missingCiId: string;
  }>;
  invalidCISources: Array<{
    ciId: string;
    reason: string;
    sourceId?: string;
  }>;
  orphanedAuditTargets: Array<{
    auditId: string;
    ciId: string;
  }>;
  unmappedBusinessServices: Array<{
    serviceId: string;
    reason: string;
  }>;
  dashboardMetricMismatches: Array<{
    metric: string;
    dashboardValue: unknown;
    selectorValue: unknown;
  }>;
  totalIssues: number;
}

/**
 * Validate all CMDB referential integrity invariants against a snapshot.
 */
export function checkCMDBIntegrity(input: CMDBIntegrityInput): IntegrityCheckSummary {
  const {
    cis,
    relationships,
    discoverySources,
    discoveryRuns = [],
    auditHistory,
    dataQualityTasks = [],
    reconciliationRules = [],
    attestationCampaigns = [],
    tenantName = "",
  } = input;

  const ciById = new Map(cis.map((c) => [c.id, c]));
  const sourceIds = new Set(discoverySources.map((s) => s.id));
  const ruleIds = new Set(reconciliationRules.map((r) => r.id));
  const campaignIds = new Set(attestationCampaigns.map((c) => c.id));
  const dqTaskIds = new Set(dataQualityTasks.map((t) => t.id));

  // 1. Every relationship endpoint must exist in cis
  const missingRelationshipEndpoints: IntegrityCheckSummary["missingRelationshipEndpoints"] = [];
  relationships.forEach((rel) => {
    if (!ciById.has(rel.parentCiId)) {
      missingRelationshipEndpoints.push({
        relationshipId: rel.id,
        side: "parent",
        missingCiId: rel.parentCiId,
      });
    }
    if (!ciById.has(rel.childCiId)) {
      missingRelationshipEndpoints.push({
        relationshipId: rel.id,
        side: "child",
        missingCiId: rel.childCiId,
      });
    }
  });

  // 2. Every CI must have sources[] and each sourceId must exist in discoverySources or be "manual"
  const invalidCISources: IntegrityCheckSummary["invalidCISources"] = [];
  cis.forEach((ci) => {
    if (!Array.isArray(ci.sources) || ci.sources.length === 0) {
      invalidCISources.push({
        ciId: ci.id,
        reason: "CI missing backfilled sources[] array",
      });
      return;
    }
    ci.sources.forEach((link) => {
      if (link.sourceId !== "manual" && !sourceIds.has(link.sourceId)) {
        invalidCISources.push({
          ciId: ci.id,
          sourceId: link.sourceId,
          reason: `Unknown discovery sourceId '${link.sourceId}'`,
        });
      }
    });
  });

  // 3. Every audit ciId exists in cis (or matches a known system entity if prefixed)
  const orphanedAuditTargets: IntegrityCheckSummary["orphanedAuditTargets"] = [];
  auditHistory.forEach((entry) => {
    const id = entry.ciId;
    const isKnownEntity =
      ciById.has(id) ||
      (id.startsWith("DSC-") && sourceIds.has(id)) ||
      (id.startsWith("REC-") && ruleIds.has(id)) ||
      ((id.startsWith("ATC-") || id.startsWith("ATT-")) && campaignIds.has(id)) ||
      (id.startsWith("DQ-") && dqTaskIds.has(id));
    if (!isKnownEntity) {
      orphanedAuditTargets.push({
        auditId: entry.id,
        ciId: id,
      });
    }
  });

  // 4. Every Business Service maps 1:1 to a Business Service CI
  const unmappedBusinessServices: IntegrityCheckSummary["unmappedBusinessServices"] = [];
  const serviceRecords = getCanonicalServiceRecords(cis, relationships);
  const serviceCIs = cis.filter((c) => c.ciClass === "Business Service");
  const serviceRecordIds = new Set(serviceRecords.map((s) => s.ciId));

  serviceRecords.forEach((svc) => {
    const matchingCI = ciById.get(svc.ciId);
    if (!matchingCI || matchingCI.ciClass !== "Business Service") {
      unmappedBusinessServices.push({
        serviceId: svc.id,
        reason: `Service '${svc.canonicalName}' does not map to a Business Service CI`,
      });
    }
  });
  serviceCIs.forEach((ci) => {
    if (!serviceRecordIds.has(ci.id)) {
      unmappedBusinessServices.push({
        serviceId: ci.id,
        reason: `Business Service CI '${ci.name}' missing from derived service records`,
      });
    }
  });

  // 5. Dashboard totals equal selector totals
  const dashboardMetricMismatches: IntegrityCheckSummary["dashboardMetricMismatches"] = [];
  const dashboard = getDashboardMetrics(
    cis,
    relationships,
    discoverySources,
    dataQualityTasks,
    attestationCampaigns,
    auditHistory,
    "All",
    tenantName,
    discoveryRuns
  );
  const inv = getInventoryMetrics(cis);
  const att = dashboardAttestationMetrics(attestationCampaigns, cis, tenantName || undefined);

  if (dashboard.totalCIs !== inv.totalCIs) {
    dashboardMetricMismatches.push({
      metric: "totalCIs",
      dashboardValue: dashboard.totalCIs,
      selectorValue: inv.totalCIs,
    });
  }
  if (dashboard.operationalCIs !== inv.operationalCIs) {
    dashboardMetricMismatches.push({
      metric: "operationalCIs",
      dashboardValue: dashboard.operationalCIs,
      selectorValue: inv.operationalCIs,
    });
  }
  if (dashboard.nonOperationalCIs !== inv.nonOperationalCIs) {
    dashboardMetricMismatches.push({
      metric: "nonOperationalCIs",
      dashboardValue: dashboard.nonOperationalCIs,
      selectorValue: inv.nonOperationalCIs,
    });
  }
  if (dashboard.attestationCompletionPct !== att.completionPct) {
    dashboardMetricMismatches.push({
      metric: "attestationCompletionPct",
      dashboardValue: dashboard.attestationCompletionPct,
      selectorValue: att.completionPct,
    });
  }
  if (dashboard.servicesHealth.length !== serviceRecords.length) {
    dashboardMetricMismatches.push({
      metric: "servicesHealth.length",
      dashboardValue: dashboard.servicesHealth.length,
      selectorValue: serviceRecords.length,
    });
  } else {
    serviceRecords.forEach((svc, idx) => {
      const dashSvc = dashboard.servicesHealth[idx];
      if (!dashSvc || dashSvc.id !== svc.id || dashSvc.count !== svc.ciCount || dashSvc.score !== svc.trustScore) {
        dashboardMetricMismatches.push({
          metric: `servicesHealth[${svc.id}]`,
          dashboardValue: dashSvc ? { id: dashSvc.id, count: dashSvc.count, score: dashSvc.score } : null,
          selectorValue: { id: svc.id, count: svc.ciCount, score: svc.trustScore },
        });
      }
    });
  }

  dashboard.discoverySources.forEach((dashSrc) => {
    const srcDef = discoverySources.find((s) => s.id === dashSrc.id) || {
      id: dashSrc.id,
      name: dashSrc.name,
      lastRun: dashSrc.lastRun,
    };
    const stats = deriveDiscoverySourceStats(
      srcDef,
      cis,
      discoveryRuns,
      dataQualityTasks,
      discoverySources
    );
    if (dashSrc.cisDiscovered !== stats.cisDiscovered) {
      dashboardMetricMismatches.push({
        metric: `discoverySources[${dashSrc.id}].cisDiscovered`,
        dashboardValue: dashSrc.cisDiscovered,
        selectorValue: stats.cisDiscovered,
      });
    }
  });

  const totalIssues =
    missingRelationshipEndpoints.length +
    invalidCISources.length +
    orphanedAuditTargets.length +
    unmappedBusinessServices.length +
    dashboardMetricMismatches.length;

  return {
    passed: totalIssues === 0,
    missingRelationshipEndpoints,
    invalidCISources,
    orphanedAuditTargets,
    unmappedBusinessServices,
    dashboardMetricMismatches,
    totalIssues,
  };
}
