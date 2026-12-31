/**
 * CMDB Enterprise Service Abstraction Layer (services/cmdb-service.ts)
 *
 * The ONLY data and API abstraction layer for the ZenOps CMDB platform.
 * Enforces strict multi-tenant isolation (ZenDev Software Technologies, Choose My Career, SpaceZen LLC).
 * Components interact exclusively through this service.
 */

import {
  CIItem,
  CIRelationship,
  DiscoverySource,
  ReconciliationRule,
  DataQualityTask,
  AttestationCampaign,
  CIAuditHistory,
  BusinessServiceItem,
  StagingDiscoveryRecord,
  IREPayload,
  IRESimulationResult,
} from "../types/cmdb";

import zendevData from "../data/tenants/CMP_1001_ZENDEV.json";
import chooseCyData from "../data/tenants/CMP_1009_CHOOSECY.json";
import spaceZenData from "../data/tenants/CMP_1015_SPACEZEN.json";
import businessServicesData from "../data/business-services.json";
import stagingRecordsData from "../data/staging-records.json";
import { backfillCISources } from "../lib/discovery/sourceSelectors";
import { backfillTenantLocations, normalizeCILocation } from "../lib/cmdb/locations";
import { TEST2_BUSINESS_SERVICE_CIS } from "../lib/cmdb/seed-test2-relationships";
import { mergeIncidentSeedCIs } from "../lib/cmdb/seed-incident-cis";
import { buildSeededCampaignsForTenant } from "../lib/attestation/seed";
import { resolveTenantId } from "../lib/attestation/selectors";
import {
  INITIAL_CIS,
  INITIAL_RELATIONSHIPS,
  INITIAL_DISCOVERY_SOURCES,
  INITIAL_RECONCILIATION_RULES,
  INITIAL_DATA_QUALITY_TASKS,
  INITIAL_ATTESTATION_CAMPAIGNS,
  INITIAL_AUDIT_HISTORY,
  getSeedRelationshipsForTenant,
  getSeedAuditHistoryForTenant,
} from "./mock-data";

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface CIPaginationParams {
  tenant?: string;
  environment?: string;
  page?: number;
  pageSize?: number;
  search?: string;
  ciClass?: string;
  operationalStatus?: string;
  lifecycleStatus?: string;
  criticality?: string;
  sortField?: string;
  sortOrder?: "asc" | "desc";
}

export class CMDBService {
  // ---------------------------------------------------------------------------
  // TENANT ISOLATION HELPERS (Pure In-Memory Mock Datasets)
  // ---------------------------------------------------------------------------
  private static getTenantDataset(tenantName = "ZenDev Software Technologies"): CIItem[] {
    const t = (tenantName || "").toLowerCase();
    const stagingList = stagingRecordsData as unknown as StagingDiscoveryRecord[];
    if (t.includes("choose") || t.includes("career")) {
      return backfillTenantLocations(
        backfillCISources(
          chooseCyData as unknown as CIItem[],
          stagingList,
          INITIAL_DISCOVERY_SOURCES
        ).map((ci) => ({
          ...ci,
          location: normalizeCILocation(ci.location) ?? undefined,
        })),
        "CMP_1009_CHOOSECY"
      );
    }
    if (t.includes("space")) {
      return backfillTenantLocations(
        backfillCISources(
          spaceZenData as unknown as CIItem[],
          stagingList,
          INITIAL_DISCOVERY_SOURCES
        ).map((ci) => ({
          ...ci,
          location: normalizeCILocation(ci.location) ?? undefined,
        })),
        "CMP_1015_SPACEZEN"
      );
    }
    // Default to ZenDev Software Technologies: combine seeded 58-column data with baseline demo CIs
    const combined = [...(zendevData as unknown as CIItem[])];
    INITIAL_CIS.forEach((ci) => {
      if (!combined.some((item) => item.id === ci.id)) {
        combined.push({
          ...ci,
          company: "ZenDev Software Technologies",
          company_id: "CMP_1001_ZENDEV",
          sys_domain: "zendev.zenops.io",
        });
      }
    });
    TEST2_BUSINESS_SERVICE_CIS.forEach((bs) => {
      const bsNameLower = bs.name.trim().toLowerCase();
      if (
        !combined.some(
          (item) => item.id === bs.id || item.name.trim().toLowerCase() === bsNameLower
        )
      ) {
        combined.push(bs);
      }
    });
    const withIncidentCIs = mergeIncidentSeedCIs(combined).cis;
    return backfillTenantLocations(
      backfillCISources(withIncidentCIs, stagingList, INITIAL_DISCOVERY_SOURCES),
      "CMP_1001_ZENDEV"
    );
  }

  // ---------------------------------------------------------------------------
  // CI RETRIEVAL & FILTERING
  // ---------------------------------------------------------------------------
  static async fetchCIs(tenant = "ZenDev Software Technologies", env = "All"): Promise<CIItem[]> {
    let list = this.getTenantDataset(tenant);
    if (env && env !== "All") {
      list = list.filter((ci) => ci.environment === env || ci.environment.toLowerCase().includes(env.toLowerCase()));
    }
    return list;
  }

  static async fetchPaginatedCIs(params: CIPaginationParams): Promise<PaginatedResult<CIItem>> {
    const {
      tenant = "ZenDev Software Technologies",
      environment = "All",
      page = 1,
      pageSize = 15,
      search = "",
      ciClass = "",
      operationalStatus = "",
      criticality = "",
      sortField = "id",
      sortOrder = "asc",
    } = params;

    let dataset = await this.fetchCIs(tenant, environment);

    // Apply multi-filters
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      dataset = dataset.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          c.ciClass.toLowerCase().includes(q) ||
          c.owner.toLowerCase().includes(q) ||
          c.supportGroup?.toLowerCase().includes(q) ||
          c.attributes?.ipAddress?.includes(q) ||
          c.ip_address?.includes(q) ||
          c.mac_address?.toLowerCase().includes(q) ||
          c.fqdn?.toLowerCase().includes(q) ||
          c.serialNumber?.toLowerCase().includes(q) ||
          c.assetTag?.toLowerCase().includes(q)
      );
    }

    if (ciClass) {
      dataset = dataset.filter((c) => c.ciClass === ciClass);
    }

    if (operationalStatus) {
      dataset = dataset.filter((c) => c.operationalStatus === operationalStatus);
    }

    if (criticality) {
      dataset = dataset.filter((c) => c.businessCriticality.includes(criticality));
    }

    // Sort
    dataset.sort((a: any, b: any) => {
      const valA = a[sortField] ?? "";
      const valB = b[sortField] ?? "";
      if (typeof valA === "number" && typeof valB === "number") {
        return sortOrder === "asc" ? valA - valB : valB - valA;
      }
      return sortOrder === "asc"
        ? String(valA).localeCompare(String(valB))
        : String(valB).localeCompare(String(valA));
    });

    const total = dataset.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.max(1, Math.min(totalPages, page));
    const start = (safePage - 1) * pageSize;
    const items = dataset.slice(start, start + pageSize);

    return {
      items,
      total,
      page: safePage,
      pageSize,
      totalPages,
    };
  }

  static async fetchCIById(id: string, tenant = "ZenDev Software Technologies"): Promise<CIItem | null> {
    const list = this.getTenantDataset(tenant);
    return list.find((c) => c.id === id) || null;
  }

  // ---------------------------------------------------------------------------
  // BUSINESS SERVICES
  // ---------------------------------------------------------------------------
  static async fetchBusinessServices(tenant = "ZenDev Software Technologies"): Promise<BusinessServiceItem[]> {
    const targetTenantId = resolveTenantId(tenant);
    return (businessServicesData as unknown as BusinessServiceItem[]).filter(
      (svc) => resolveTenantId(svc.tenantId || svc.companyId || "CMP_1001_ZENDEV") === targetTenantId
    );
  }

  // ---------------------------------------------------------------------------
  // RAW DISCOVERY STAGING
  // ---------------------------------------------------------------------------
  static async fetchStagingRecords(tenant = "ZenDev Software Technologies"): Promise<StagingDiscoveryRecord[]> {
    const targetTenantId = resolveTenantId(tenant);
    return (stagingRecordsData as unknown as StagingDiscoveryRecord[]).filter(
      (rec) =>
        resolveTenantId(rec.tenantId || rec.companyId || rec.companyName || "CMP_1001_ZENDEV") ===
        targetTenantId
    );
  }

  // ---------------------------------------------------------------------------
  // IRE SIMULATION ENGINE
  // ---------------------------------------------------------------------------
  static async simulateIRE(
    payload: IREPayload,
    tenantOrCIs?: string | CIItem[]
  ): Promise<IRESimulationResult[]> {
    const results: IRESimulationResult[] = [];
    const targetPool: CIItem[] = Array.isArray(tenantOrCIs)
      ? tenantOrCIs
      : this.getTenantDataset(
          tenantOrCIs || payload.company_id || "ZenDev Software Technologies"
        );

    payload.items.forEach((item) => {
      const { className, values } = item;
      const mac = values.mac_address || values.mac;
      const serial = values.serial_number || values.serialNumber;
      const name = values.name;

      let matchedRule = "Rule 4: Fallback (No Match -> Create New CI)";
      let action: "Create" | "Update" | "Review Required" = "Create";
      let confidenceScore = 100;
      let matchedCI: CIItem | undefined;

      // Rule 1: MAC address identification rule
      if (mac) {
        matchedCI = targetPool.find(
          (c) =>
            c.identificationKeys?.macAddress?.toLowerCase() === mac.toLowerCase() ||
            c.mac_address?.toLowerCase() === mac.toLowerCase()
        );
        if (matchedCI) {
          matchedRule = "Rule 1: MAC Address Exact Match (mac_address)";
          action = "Update";
          confidenceScore = 98;
        }
      }

      // Rule 2: Serial number identification rule
      if (!matchedCI && serial) {
        matchedCI = targetPool.find(
          (c) =>
            c.serialNumber?.toLowerCase() === serial.toLowerCase() ||
            c.identificationKeys?.serialNumber?.toLowerCase() === serial.toLowerCase()
        );
        if (matchedCI) {
          matchedRule = "Rule 2: Serial Number Hardware Match (serial_number)";
          action = "Update";
          confidenceScore = 94;
        }
      }

      // Rule 3: Name + sys_class_name identification rule
      if (!matchedCI && name) {
        matchedCI = targetPool.find((c) => c.name.toLowerCase() === name.toLowerCase());
        if (matchedCI) {
          matchedRule = "Rule 3: Composite Name + Class Match (name + sys_class_name)";
          action = "Update";
          confidenceScore = 88;
        }
      }

      // Calculate attribute winners based on source weight
      const winningAttributes = Object.entries(values).map(([field, val]) => {
        let weight = 80;
        if (field.includes("cpu") || field.includes("ram") || field.includes("disk")) {
          weight = payload.source.toLowerCase().includes("sccm") ? 100 : 70;
        } else if (field.includes("ip") || field.includes("mac")) {
          weight = payload.source.toLowerCase().includes("solarwinds") ? 100 : 85;
        }
        return {
          field,
          winnerSource: payload.source,
          weight,
          value: val,
        };
      });

      const resultingCI: Partial<CIItem> = {
        name: values.name || (matchedCI ? matchedCI.name : "NEW-CI"),
        ciClass: "Server/VM",
        operationalStatus: values.operational_status === 1 ? "Operational" : "Degraded",
        identificationKeys: {
          macAddress: mac,
          ipAddress: values.ip_address,
        },
      };

      const auditEntry = {
        action: action === "Create" ? "IRE Ingestion: Create" : "IRE Ingestion: Update",
        actor: `Discovery Connector (${payload.source})`,
        timestamp: new Date().toISOString(),
        ruleApplied: matchedRule,
      };

      results.push({
        matchedRule,
        action,
        confidenceScore,
        winningAttributes,
        resultingCI,
        matchedCI,
        auditEntry,
      });
    });

    return results;
  }

  // ---------------------------------------------------------------------------
  // GOVERNANCE, AUDIT & METRICS
  // ---------------------------------------------------------------------------
  static async fetchRelationships(
    tenant = "ZenDev Software Technologies",
    cisOverride?: CIItem[]
  ): Promise<CIRelationship[]> {
    const resolvedCIs = cisOverride || this.getTenantDataset(tenant);
    return getSeedRelationshipsForTenant(tenant, resolvedCIs);
  }

  static async fetchDiscoverySources(): Promise<DiscoverySource[]> {
    return INITIAL_DISCOVERY_SOURCES;
  }

  static async fetchReconciliationRules(): Promise<ReconciliationRule[]> {
    return INITIAL_RECONCILIATION_RULES;
  }

  static async fetchDataQualityTasks(tenant = "ZenDev Software Technologies"): Promise<DataQualityTask[]> {
    return resolveTenantId(tenant) === "CMP_1001_ZENDEV" ? INITIAL_DATA_QUALITY_TASKS : [];
  }

  static async fetchAttestationCampaigns(tenant = "ZenDev Software Technologies"): Promise<AttestationCampaign[]> {
    const dataset = this.getTenantDataset(tenant);
    return buildSeededCampaignsForTenant(tenant, dataset);
  }

  static async fetchAuditHistory(tenant = "ZenDev Software Technologies"): Promise<CIAuditHistory[]> {
    return getSeedAuditHistoryForTenant(tenant);
  }

  static async saveCI(ci: Partial<CIItem>): Promise<CIItem | null> {
    const newCI: CIItem = {
      id: ci.id || `CI-${Math.floor(1000 + Math.random() * 9000)}`,
      name: ci.name || "New Configuration Item",
      ciClass: ci.ciClass || "Server/VM",
      description: ci.description || "Created in mock demo mode",
      lifecycleStatus: ci.lifecycleStatus || "In Use",
      operationalStatus: ci.operationalStatus || "Operational",
      environment: ci.environment || "Production",
      businessCriticality: ci.businessCriticality || "Tier 2 - Business Critical",
      owner: ci.owner || "Demo User",
      company: ci.company || "ZenDev Software Technologies",
      trustScore: 90,
      tags: ci.tags || ["mock-demo"],
      attributes: ci.attributes || {},
      relationships: [],
      relatedITSM: [],
      lastDiscovered: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...ci,
    } as CIItem;
    return newCI;
  }
}
