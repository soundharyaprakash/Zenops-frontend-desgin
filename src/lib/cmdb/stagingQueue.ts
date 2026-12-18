import type { CIItem, Environment, IREPayload, StagingDiscoveryRecord } from "@/types/cmdb";
import { safeGetJson, safeRemoveItem, safeSetJson } from "@/lib/storage";

export interface IREStagingQueueItem {
  queueId: string;
  kind: "ci" | "raw";
  ciId?: string;
  name: string;
  ciClass: CIItem["ciClass"];
  sysClassName: string;
  source: string;
  currentEnvironment: string;
  targetEnvironment: Environment;
  values: Record<string, unknown>;
}

export interface IREStagingQueueState {
  tenantId: string;
  targetEnvironment: Environment;
  items: IREStagingQueueItem[];
  createdAt: string;
}

const QUEUE_KEY_PREFIX = "zenops_cmdb_ire_queue_";

export function getStagingQueueKey(tenantName: string): string {
  return `${QUEUE_KEY_PREFIX}${tenantName.replace(/\s+/g, "_")}`;
}

export function saveStagingQueue(tenantName: string, state: IREStagingQueueState): void {
  safeSetJson(getStagingQueueKey(tenantName), state);
}

export function loadStagingQueue(tenantName: string): IREStagingQueueState | null {
  return safeGetJson<IREStagingQueueState | null>(getStagingQueueKey(tenantName), null);
}

export function clearStagingQueue(tenantName: string): void {
  safeRemoveItem(getStagingQueueKey(tenantName));
}

export function ciToQueueItem(
  ci: CIItem,
  targetEnvironment: Environment = "Production"
): IREStagingQueueItem {
  return {
    queueId: `Q-CI-${ci.id}`,
    kind: "ci",
    ciId: ci.id,
    name: ci.name,
    ciClass: ci.ciClass,
    sysClassName: ci.sys_class_name || "cmdb_ci_server",
    source: ci.discoverySource || "Staging Promotion",
    currentEnvironment: ci.environment,
    targetEnvironment,
    values: {
      ci_id: ci.id,
      name: ci.name,
      ci_class: ci.ciClass,
      ip_address: ci.identificationKeys?.ipAddress || ci.ip_address || "",
      mac_address: ci.identificationKeys?.macAddress || ci.mac_address || "",
      serial_number: ci.serialNumber || ci.identificationKeys?.serialNumber || "",
      fqdn: ci.identificationKeys?.fqdn || "",
      source_environment: ci.environment,
      target_environment: targetEnvironment,
    },
  };
}

export function rawRecordToQueueItem(
  rec: StagingDiscoveryRecord,
  targetEnvironment: Environment = "Production"
): IREStagingQueueItem {
  const raw = rec.rawPayload || rec.payload || {};
  const tagsName =
    raw.tags && typeof raw.tags === "object" ? (raw.tags as Record<string, string>).Name : undefined;
  const inferredName =
    (typeof raw.name === "string" && raw.name) ||
    (typeof raw.service === "string" && raw.service) ||
    (typeof raw.host === "string" && raw.host) ||
    tagsName ||
    rec.matchedCiId ||
    rec.id;

  return {
    queueId: `Q-RAW-${rec.id}`,
    kind: "raw",
    ciId: rec.matchedCiId,
    name: inferredName,
    ciClass: "Server/VM",
    sysClassName: rec.className || "cmdb_ci_server",
    source: rec.sourceFeed || rec.source || "Discovery Feed",
    currentEnvironment: "Staging",
    targetEnvironment,
    values: {
      staging_id: rec.id,
      matched_ci_id: rec.matchedCiId || "",
      name: inferredName,
      ip_address: raw.privateIp || raw.ip || "",
      mac_address: raw.mac || "",
      serial_number: raw.serialNumber || raw.resourceId || "",
      target_environment: targetEnvironment,
      ...raw,
    },
  };
}

export function buildIREPayloadFromQueue(
  items: IREStagingQueueItem[],
  companyId: string
): IREPayload {
  return {
    source: items[0]?.source || "Staging Reconciliation Pipeline",
    company_id: companyId,
    items: items.map((item) => ({
      className: item.sysClassName,
      values: item.values,
    })),
  };
}
