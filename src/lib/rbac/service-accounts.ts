/**
 * ZenOps CMDB Role-Based Access Control (RBAC) - Automated Service Accounts
 *
 * Dedicated non-human credentials strictly bound to individual discovery connectors.
 * Scoped exclusively to staging.write.
 */

import { safeGetJson, safeSetJson } from "../storage";
import { AccessAuditService } from "./audit";

export type ServiceAccountRoleKey =
  | "integration_service_account"
  | "integration_reader_service_account";

export interface ServiceAccount {
  id: string;
  name: string;
  roleKey: ServiceAccountRoleKey;
  connectorId: string;
  connectorName: string;
  owner: string;
  lastRotated: string; // ISO date
  rotationIntervalDays: number;
  ipAllowList: string[];
  permissions: string[];
  status: "active" | "rotation_due" | "disabled";
  tokenPrefix: string;
  vaultRef: string;
  tenantId: string;
  description: string;
}

const STORAGE_KEY_SERVICE_ACCOUNTS = "zenops_rbac_service_accounts_v2";

export const INITIAL_SERVICE_ACCOUNTS: ServiceAccount[] = [
  {
    id: "SA-AWS-01",
    name: "svc-discovery-aws",
    roleKey: "integration_service_account",
    connectorId: "SRC-101",
    connectorName: "AWS Production CloudTrail & EC2 Collector",
    owner: "Cloud Platform Team",
    lastRotated: "2026-10-15T00:00:00Z",
    rotationIntervalDays: 90,
    ipAllowList: ["10.120.0.0/16", "52.94.76.0/24"],
    permissions: ["staging.write"],
    status: "active",
    tokenPrefix: "zen_sec_aws_948a...",
    vaultRef: "vault://kv/zenops/sa/svc-discovery-aws",
    tenantId: "CMP_1001_ZENDEV",
    description: "Automated ingestion worker for AWS EC2, S3, RDS and VPC subnets (staging.write only).",
  },
  {
    id: "SA-K8S-02",
    name: "svc-discovery-k8s",
    roleKey: "integration_service_account",
    connectorId: "SRC-102",
    connectorName: "Kubernetes Cluster Daemon (EKS & GKE)",
    owner: "Container Reliability Engineering",
    lastRotated: "2026-11-01T00:00:00Z",
    rotationIntervalDays: 90,
    ipAllowList: ["10.244.0.0/16", "172.20.0.0/16"],
    permissions: ["staging.write"],
    status: "active",
    tokenPrefix: "zen_sec_k8s_71c2...",
    vaultRef: "vault://kv/zenops/sa/svc-discovery-k8s",
    tenantId: "CMP_1001_ZENDEV",
    description: "Pods, services, namespaces, and node topology synchronization connector (staging.write only).",
  },
  {
    id: "SA-AZR-03",
    name: "svc-discovery-azure",
    roleKey: "integration_service_account",
    connectorId: "SRC-103",
    connectorName: "Azure Resource Graph Sync",
    owner: "Enterprise Infrastructure Lead",
    lastRotated: "2026-08-01T00:00:00Z", // > 90 days ago -> rotation due
    rotationIntervalDays: 90,
    ipAllowList: ["20.190.128.0/18"],
    permissions: ["staging.write"],
    status: "rotation_due",
    tokenPrefix: "zen_sec_azr_100b...",
    vaultRef: "vault://kv/zenops/sa/svc-discovery-azure",
    tenantId: "CMP_1001_ZENDEV",
    description: "Telemetry bridge for Azure App Services and Cosmos DB instances (staging.write only).",
  },
  {
    id: "SA-SNOW-04",
    name: "svc-servicenow-bridge",
    roleKey: "integration_service_account",
    connectorId: "SRC-104",
    connectorName: "ServiceNow Staging Ingestion Bridge",
    owner: "ITSM Integrations Lead",
    lastRotated: "2026-09-20T00:00:00Z",
    rotationIntervalDays: 90,
    ipAllowList: ["192.168.10.45/32", "192.168.10.46/32"],
    permissions: ["staging.write"],
    status: "active",
    tokenPrefix: "zen_sec_snow_f419...",
    vaultRef: "vault://kv/zenops/sa/svc-servicenow-bridge",
    tenantId: "CMP_1001_ZENDEV",
    description: "Connector-scoped ingestion account pushing ServiceNow discovery payloads into staging.",
  },
  {
    id: "SA-ITSM-READ-05",
    name: "svc-itsm-readonly",
    roleKey: "integration_reader_service_account",
    connectorId: "SRC-ITSM-READ",
    connectorName: "Incident & Change Read-Only Topology Sync",
    owner: "ITSM Integrations Lead",
    lastRotated: "2026-10-20T00:00:00Z",
    rotationIntervalDays: 90,
    ipAllowList: ["10.50.0.0/16", "127.0.0.1/32"],
    permissions: ["ci.view"],
    status: "active",
    tokenPrefix: "zen_sec_itsm_22e8...",
    vaultRef: "vault://kv/zenops/sa/svc-itsm-readonly",
    tenantId: "CMP_1001_ZENDEV",
    description: "Read-only ITSM integration account (ci.view only) for Incident & Change CI lookups.",
  },
];

function ipToInt(ip: string): number | null {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    num = (num << 8) + n;
  }
  return num >>> 0;
}

export function isIpInAllowList(sourceIp: string, allowList: string[]): boolean {
  if (!sourceIp || allowList.length === 0) return false;
  const cleanIp = sourceIp.trim();
  const ipNum = ipToInt(cleanIp);
  return allowList.some((entry) => {
    const cleanEntry = entry.trim();
    if (!cleanEntry.includes("/")) return cleanEntry === cleanIp;
    const [network, prefixStr] = cleanEntry.split("/");
    const netNum = ipToInt(network);
    const prefix = Number(prefixStr);
    if (ipNum === null || netNum === null || Number.isNaN(prefix) || prefix < 0 || prefix > 32) {
      return false;
    }
    const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
    return (ipNum & mask) === (netNum & mask);
  });
}

let _inMemoryServiceAccounts: ServiceAccount[] = [...INITIAL_SERVICE_ACCOUNTS];

export class ServiceAccountService {
  public static getAccounts(): ServiceAccount[] {
    const now = Date.now();
    if (typeof window === "undefined") {
      return _inMemoryServiceAccounts.map((sa) => {
        const daysSinceRotation = (now - new Date(sa.lastRotated).getTime()) / (1000 * 60 * 60 * 24);
        if (daysSinceRotation > sa.rotationIntervalDays && sa.status !== "disabled") {
          return { ...sa, status: "rotation_due" };
        }
        return sa;
      });
    }
    const stored = safeGetJson<ServiceAccount[] | null>(
      STORAGE_KEY_SERVICE_ACCOUNTS,
      null,
      (p): p is ServiceAccount[] => Array.isArray(p)
    );
    if (stored) {
      stored.forEach((sa) => {
        const daysSinceRotation = (now - new Date(sa.lastRotated).getTime()) / (1000 * 60 * 60 * 24);
        if (daysSinceRotation > sa.rotationIntervalDays && sa.status !== "disabled") {
          sa.status = "rotation_due";
        }
      });
      _inMemoryServiceAccounts = stored;
      return stored;
    }
    this.saveAccounts(INITIAL_SERVICE_ACCOUNTS);
    return INITIAL_SERVICE_ACCOUNTS;
  }

  public static saveAccounts(accounts: ServiceAccount[]): void {
    _inMemoryServiceAccounts = accounts;
    if (typeof window === "undefined") return;
    safeSetJson(STORAGE_KEY_SERVICE_ACCOUNTS, accounts);
  }

  public static updateIpAllowList(id: string, ipAllowList: string[]): ServiceAccount | null {
    const accounts = [...this.getAccounts()];
    const idx = accounts.findIndex((a) => a.id === id);
    if (idx === -1) return null;
    accounts[idx] = { ...accounts[idx], ipAllowList: ipAllowList.filter((ip) => ip.trim().length > 0) };
    this.saveAccounts(accounts);
    return accounts[idx];
  }

  public static enforceServiceAccountAccess(
    accountOrId: ServiceAccount | string,
    sourceIp: string
  ): { allowed: boolean; reason: string; account?: ServiceAccount } {
    const account =
      typeof accountOrId === "string"
        ? this.getAccounts().find((a) => a.id === accountOrId || a.name === accountOrId)
        : accountOrId;

    if (!account) {
      return { allowed: false, reason: "Unknown service account credential." };
    }
    if (account.status === "disabled") {
      return { allowed: false, account, reason: `Service account '${account.name}' is disabled.` };
    }
    if (!isIpInAllowList(sourceIp, account.ipAllowList)) {
      AccessAuditService.recordServiceAccountIpAlert({
        accountName: account.name,
        sourceIp,
        allowedCidrs: account.ipAllowList,
        tenantId: account.tenantId,
      });
      return {
        allowed: false,
        account,
        reason: `IP allow-list violation: '${sourceIp}' is not within [${account.ipAllowList.join(", ")}] for '${account.name}'.`,
      };
    }
    return { allowed: true, account, reason: "Service account IP and credential verified." };
  }

  public static rotateSecret(id: string): ServiceAccount | null {
    const accounts = [...this.getAccounts()];
    const idx = accounts.findIndex((a) => a.id === id);
    if (idx !== -1) {
      accounts[idx] = {
        ...accounts[idx],
        lastRotated: new Date().toISOString(),
        status: "active",
        tokenPrefix: `zen_sec_${Math.random().toString(36).substring(2, 6)}_${Math.random().toString(36).substring(2, 6)}...`,
      };
      this.saveAccounts(accounts);
      return accounts[idx];
    }
    return null;
  }
}
