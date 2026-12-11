/**
 * ZenOps CMDB Role-Based Access Control (RBAC) - Security Audit & Access Alerts
 *
 * Append-only security audit log and real-time behavioral access alerts.
 */

import { PERMISSIONS } from "./permissions";
import { AuditCategory, UserContext, isAuditEntryVisibleToUser } from "./scope";
import { safeGetJson, safeSetJson } from "../storage";

export interface AccessAuditEntry {
  id: string;
  timestamp: string; // ISO 8601
  actorId: string;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  actor?: string;
  action?: string;
  permission: string;
  resourceId?: string;
  resourceName?: string;
  tenantId: string;
  allowed: boolean;
  decision?: "allowed" | "denied";
  reason: string;
  ruleId?: string;
  auditFlag?: string;
  category?: AuditCategory;
  oldValue?: unknown;
  newValue?: unknown;
  archivedAt?: string;
  requiresSecondApprover?: boolean;
  owner?: string;
  ownerGroup?: string;
  service?: string;
  services?: string[];
  entityType?: string;
  metadata?: Record<string, any>;
}

export interface AccessAlert {
  id: string;
  timestamp: string;
  severity: "low" | "medium" | "high" | "critical";
  type:
    | "break_glass_used"
    | "repeated_denials"
    | "role_modified"
    | "bulk_production_mutation"
    | "service_account_anomaly"
    | "sod_violation_attempt";
  title: string;
  description: string;
  actor: string;
  status: "active" | "investigating" | "pending_review" | "resolved";
  resolver?: string;
  resolvedAt?: string;
  resolutionNote?: string;
  reviewSlaExpiresAt?: string;
  tenantId?: string;
  metadata?: Record<string, any>;
}

export interface AlertThresholds {
  denialThreshold: number;
  denialWindowMinutes: number;
  bulkMutationThreshold: number;
}

export interface AuditQueryOptions {
  page?: number;
  pageSize?: number;
  search?: string;
  user?: string;
  role?: string;
  decision?: "all" | "allowed" | "denied";
  category?: AuditCategory | "all";
  from?: string;
  to?: string;
  includeArchived?: boolean;
  viewer?: UserContext;
  viewerRoles?: string[];
}

export interface AuditQueryResult {
  items: AccessAuditEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

const STORAGE_KEY_AUDIT_LOG = "zenops_rbac_audit_log";
const STORAGE_KEY_ALERTS = "zenops_rbac_alerts";

let _inMemoryAuditLog: AccessAuditEntry[] = [];

export const BREAK_GLASS_REVIEW_SLA_HOURS = 24;

export const INITIAL_ALERTS: AccessAlert[] = [
  {
    id: "ALT-9001",
    timestamp: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(), // > 24h -> demonstrates overdue SLA badge
    severity: "critical",
    type: "break_glass_used",
    title: "Break-Glass Account Invoked",
    description: "Emergency credential breakglass@zenops.io accessed the platform during active incident INC-10294.",
    actor: "breakglass@zenops.io",
    status: "pending_review",
    reviewSlaExpiresAt: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
    tenantId: "CMP_1001_ZENDEV",
  },
  {
    id: "ALT-9002",
    timestamp: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    severity: "high",
    type: "sod_violation_attempt",
    title: "Separation of Duties Denial: admin_cannot_approve",
    description: "User Sarah Jenkins (CMDB Administrator) attempted to approve data quality fix for prod-auth-db. Action was blocked.",
    actor: "sarah.jenkins@gmail.com",
    status: "resolved",
    resolver: "david.chen@gmail.com",
    resolvedAt: new Date(Date.now() - 1000 * 60 * 120).toISOString(),
    resolutionNote: "Confirmed SoD guardrail blocked admin self-approval.",
    tenantId: "CMP_1001_ZENDEV",
  },
  {
    id: "ALT-9003",
    timestamp: new Date(Date.now() - 1000 * 60 * 360).toISOString(),
    severity: "medium",
    type: "service_account_anomaly",
    title: "Connector Ingestion Outside Routine Window",
    description: "svc-discovery-aws ingested 450 staging records outside scheduled batch window.",
    actor: "svc-discovery-aws",
    status: "resolved",
    resolver: "devon.brooks@zenops.local",
    resolvedAt: new Date(Date.now() - 1000 * 60 * 240).toISOString(),
    resolutionNote: "Verified scheduled backfill by Cloud Platform Team.",
    tenantId: "CMP_1001_ZENDEV",
  },
];

let _inMemoryAlerts: AccessAlert[] = [...INITIAL_ALERTS];
let _alertThresholds: AlertThresholds = {
  denialThreshold: 5,
  denialWindowMinutes: 10,
  bulkMutationThreshold: 10,
};

export function inferAuditCategory(entry: Pick<AccessAuditEntry, "category" | "permission" | "auditFlag" | "entityType">): AuditCategory {
  if (entry.category) return entry.category;
  const perm = (entry.permission || "").toLowerCase();
  const flag = (entry.auditFlag || "").toLowerCase();
  if (perm.includes("relationship") || flag.includes("change") || entry.entityType === "change") return "change";
  if (perm.includes("discovery") || perm.includes("staging") || flag.includes("discovery") || flag.includes("connector")) {
    return "discovery";
  }
  if (perm.startsWith("roles.") || perm.startsWith("rules.") || flag.includes("role") || flag.includes("sod") || flag.includes("break_glass")) {
    return "rbac";
  }
  if (perm.includes("attestation") || perm === PERMISSIONS.CI_ATTEST) return "attestation";
  if (perm.startsWith("ci.")) return "ci";
  return "general";
}

export function isBreakGlassAlertOverdue(alert: AccessAlert, nowMs = Date.now()): boolean {
  if (alert.type !== "break_glass_used" || alert.status === "resolved") return false;
  if (alert.reviewSlaExpiresAt) {
    return new Date(alert.reviewSlaExpiresAt).getTime() < nowMs;
  }
  const createdMs = new Date(alert.timestamp).getTime();
  return !Number.isNaN(createdMs) && nowMs - createdMs > BREAK_GLASS_REVIEW_SLA_HOURS * 60 * 60 * 1000;
}

export class AccessAuditService {
  public static getThresholds(): AlertThresholds {
    return { ..._alertThresholds };
  }

  public static setThresholds(partial: Partial<AlertThresholds>): AlertThresholds {
    _alertThresholds = {
      denialThreshold: Math.max(1, partial.denialThreshold ?? _alertThresholds.denialThreshold),
      denialWindowMinutes: Math.max(1, partial.denialWindowMinutes ?? _alertThresholds.denialWindowMinutes),
      bulkMutationThreshold: Math.max(1, partial.bulkMutationThreshold ?? _alertThresholds.bulkMutationThreshold),
    };
    return this.getThresholds();
  }

  public static getLog(): AccessAuditEntry[] {
    if (typeof window === "undefined") return _inMemoryAuditLog;
    return safeGetJson<AccessAuditEntry[]>(STORAGE_KEY_AUDIT_LOG, _inMemoryAuditLog, (p): p is AccessAuditEntry[] =>
      Array.isArray(p)
    );
  }

  public static queryLog(options: AuditQueryOptions = {}): AuditQueryResult {
    const page = Math.max(1, options.page || 1);
    const pageSize = Math.max(1, Math.min(200, options.pageSize || 20));
    const logs = this.getLog();

    const filtered = logs.filter((entry) => {
      if (!options.includeArchived && entry.archivedAt) return false;
      if (options.viewer && options.viewerRoles) {
        const visible = isAuditEntryVisibleToUser(options.viewer, options.viewerRoles, {
          ...entry,
          category: inferAuditCategory(entry),
        });
        if (!visible) return false;
      }
      if (options.decision === "allowed" && !entry.allowed) return false;
      if (options.decision === "denied" && entry.allowed) return false;
      if (options.category && options.category !== "all" && inferAuditCategory(entry) !== options.category) {
        return false;
      }
      if (options.user) {
        const u = options.user.toLowerCase().trim();
        if (
          !entry.actorEmail.toLowerCase().includes(u) &&
          !entry.actorName.toLowerCase().includes(u) &&
          !entry.actorId.toLowerCase().includes(u)
        ) {
          return false;
        }
      }
      if (options.role) {
        if (!entry.actorRole.toLowerCase().includes(options.role.toLowerCase().trim())) return false;
      }
      if (options.from) {
        const fromMs = new Date(options.from).getTime();
        if (!Number.isNaN(fromMs) && new Date(entry.timestamp).getTime() < fromMs) return false;
      }
      if (options.to) {
        const toMs = new Date(options.to).getTime();
        if (!Number.isNaN(toMs) && new Date(entry.timestamp).getTime() > toMs) return false;
      }
      if (options.search) {
        const q = options.search.toLowerCase().trim();
        const matches =
          entry.id.toLowerCase().includes(q) ||
          (entry.auditFlag || "").toLowerCase().includes(q) ||
          entry.actorEmail.toLowerCase().includes(q) ||
          entry.actorName.toLowerCase().includes(q) ||
          entry.actorRole.toLowerCase().includes(q) ||
          entry.permission.toLowerCase().includes(q) ||
          entry.reason.toLowerCase().includes(q) ||
          (entry.resourceName || "").toLowerCase().includes(q) ||
          (entry.resourceId || "").toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;

    return {
      items: filtered.slice(start, start + pageSize),
      total,
      page: safePage,
      pageSize,
      totalPages,
    };
  }

  public static append(entry: Omit<AccessAuditEntry, "id" | "timestamp">): AccessAuditEntry {
    const list = [...this.getLog()];
    const created: AccessAuditEntry = {
      ...entry,
      actor: entry.actor || entry.actorEmail || entry.actorName,
      action: entry.action || entry.permission,
      decision: entry.decision || (entry.allowed ? "allowed" : "denied"),
      category: inferAuditCategory(entry),
      id: `SEC-${Math.floor(100000 + Math.random() * 900000)}`,
      timestamp: new Date().toISOString(),
    };

    // Append-only stream: NEVER truncate or delete entries (Item 2: remove 1,000 cap)
    list.unshift(created);
    _inMemoryAuditLog = list;

    if (typeof window !== "undefined") {
      safeSetJson(STORAGE_KEY_AUDIT_LOG, list);
    }

    // Check if an alert needs to be triggered
    this.checkForAlerts(created, list);

    return created;
  }

  /**
   * Non-destructive retention archival: marks entries older than cutoff with archivedAt.
   */
  public static archiveOlderThan(cutoffIso: string): { archivedCount: number } {
    const cutoffMs = new Date(cutoffIso).getTime();
    if (Number.isNaN(cutoffMs)) return { archivedCount: 0 };
    const nowIso = new Date().toISOString();
    let archivedCount = 0;
    const updated = this.getLog().map((entry) => {
      if (!entry.archivedAt && new Date(entry.timestamp).getTime() < cutoffMs) {
        archivedCount += 1;
        return { ...entry, archivedAt: nowIso };
      }
      return entry;
    });
    _inMemoryAuditLog = updated;
    if (typeof window !== "undefined") {
      safeSetJson(STORAGE_KEY_AUDIT_LOG, updated);
    }
    return { archivedCount };
  }

  public static getAlerts(): AccessAlert[] {
    if (typeof window === "undefined") return _inMemoryAlerts;
    const stored = safeGetJson<AccessAlert[] | null>(
      STORAGE_KEY_ALERTS,
      null,
      (p): p is AccessAlert[] => Array.isArray(p)
    );
    if (stored) return stored;
    this.saveAlerts(_inMemoryAlerts);
    return _inMemoryAlerts;
  }

  public static saveAlerts(alerts: AccessAlert[]): void {
    // Append-only / uncapped alert list
    _inMemoryAlerts = alerts;
    if (typeof window === "undefined") return;
    safeSetJson(STORAGE_KEY_ALERTS, alerts);
  }

  public static addAlert(
    alert: Omit<AccessAlert, "id" | "timestamp" | "status"> & { status?: AccessAlert["status"] }
  ): AccessAlert {
    const alerts = [...this.getAlerts()];
    const now = Date.now();
    const isBreakGlass = alert.type === "break_glass_used";
    const created: AccessAlert = {
      ...alert,
      id: `ALT-${Math.floor(1000 + Math.random() * 9000)}`,
      timestamp: new Date(now).toISOString(),
      status: alert.status || (isBreakGlass ? "pending_review" : "active"),
      reviewSlaExpiresAt:
        alert.reviewSlaExpiresAt ||
        (isBreakGlass ? new Date(now + BREAK_GLASS_REVIEW_SLA_HOURS * 60 * 60 * 1000).toISOString() : undefined),
    };
    alerts.unshift(created);
    this.saveAlerts(alerts);
    return created;
  }

  public static resolveAlert(
    alertId: string,
    resolver: string,
    resolutionNote: string
  ): { success: boolean; alert?: AccessAlert; error?: string; ruleId?: string } {
    const alerts = [...this.getAlerts()];
    const idx = alerts.findIndex((a) => a.id === alertId);
    if (idx === -1) {
      return { success: false, error: "Alert not found." };
    }
    const target = alerts[idx];
    const cleanResolver = resolver.trim();
    if (!cleanResolver || !resolutionNote.trim()) {
      return { success: false, error: "Reviewer identity and resolution note are mandatory." };
    }

    // Break-glass SLA: reviewer must differ from the break-glass actor
    if (target.type === "break_glass_used") {
      const sameActor =
        cleanResolver.toLowerCase() === target.actor.trim().toLowerCase() ||
        cleanResolver.toLowerCase().includes("breakglass");
      if (sameActor) {
        this.append({
          actorId: cleanResolver,
          actorEmail: cleanResolver,
          actorName: cleanResolver,
          actorRole: "Break-glass Administrator",
          permission: PERMISSIONS.AUDIT_VIEW,
          tenantId: target.tenantId || "CMP_1001_ZENDEV",
          allowed: false,
          ruleId: "SOD_VIOLATION_BLOCKED",
          auditFlag: "SOD_VIOLATION_BLOCKED",
          category: "rbac",
          resourceId: target.id,
          resourceName: target.title,
          reason: `Break-glass post-incident review blocked: Actor '${cleanResolver}' cannot review/resolve their own break-glass alert '${target.id}'.`,
        });
        return {
          success: false,
          ruleId: "SOD_VIOLATION_BLOCKED",
          error: "SOD_VIOLATION_BLOCKED: Break-glass reviewer must be a different person from the emergency actor.",
        };
      }
    }

    const resolved: AccessAlert = {
      ...target,
      status: "resolved",
      resolver: cleanResolver,
      resolvedAt: new Date().toISOString(),
      resolutionNote: resolutionNote.trim(),
    };
    alerts[idx] = resolved;
    this.saveAlerts(alerts);

    this.append({
      actorId: cleanResolver,
      actorEmail: cleanResolver,
      actorName: cleanResolver,
      actorRole: "Security Reviewer",
      permission: PERMISSIONS.AUDIT_VIEW,
      tenantId: target.tenantId || "CMP_1001_ZENDEV",
      allowed: true,
      category: "rbac",
      resourceId: resolved.id,
      resourceName: resolved.title,
      auditFlag: "ALERT_RESOLVED",
      oldValue: { status: target.status },
      newValue: { status: "resolved", resolver: cleanResolver, resolutionNote: resolutionNote.trim() },
      reason: `Security alert '${resolved.id}' (${resolved.type}) resolved by ${cleanResolver}: ${resolutionNote.trim()}`,
    });

    return { success: true, alert: resolved };
  }

  public static recordBulkMutationAlert(params: {
    actor: string;
    count: number;
    action: "merge" | "retire" | "bulk_update";
    tenantId: string;
    environment?: string;
  }): AccessAlert | null {
    if (params.count <= _alertThresholds.bulkMutationThreshold) return null;
    return this.addAlert({
      severity: "high",
      type: "bulk_production_mutation",
      title: `Bulk CI ${params.action} threshold exceeded (${params.count} CIs)`,
      description: `Actor '${params.actor}' initiated bulk ${params.action} across ${params.count} CIs (threshold > ${_alertThresholds.bulkMutationThreshold})${params.environment ? ` in ${params.environment}` : ""}.`,
      actor: params.actor,
      tenantId: params.tenantId,
      metadata: { count: params.count, action: params.action, threshold: _alertThresholds.bulkMutationThreshold },
    });
  }

  public static recordServiceAccountIpAlert(params: {
    accountName: string;
    sourceIp: string;
    allowedCidrs: string[];
    tenantId: string;
    reason?: string;
  }): AccessAlert {
    return this.addAlert({
      severity: "high",
      type: "service_account_anomaly",
      title: `Service Account Used From Unexpected IP (${params.sourceIp})`,
      description:
        params.reason ||
        `Service account '${params.accountName}' attempted access from '${params.sourceIp}', outside allow-list [${params.allowedCidrs.join(", ")}].`,
      actor: params.accountName,
      tenantId: params.tenantId,
      metadata: { sourceIp: params.sourceIp, allowedCidrs: params.allowedCidrs },
    });
  }

  private static checkForAlerts(entry: AccessAuditEntry, recentLogs: AccessAuditEntry[]): void {
    // 1. Break-glass alert (24h review SLA, status = pending_review)
    if (entry.auditFlag === "SECURITY_ALERT_BREAK_GLASS_USED" || entry.actorEmail.includes("breakglass")) {
      const now = Date.now();
      this.addAlert({
        severity: "critical",
        type: "break_glass_used",
        title: "Break-Glass Account Invoked (24h Review SLA)",
        description: `Emergency credential executed '${entry.permission}' on '${entry.resourceName || entry.resourceId || "platform"}'. Post-incident review required within 24 hours.`,
        actor: entry.actorEmail || entry.actorName,
        status: "pending_review",
        reviewSlaExpiresAt: new Date(now + BREAK_GLASS_REVIEW_SLA_HOURS * 60 * 60 * 1000).toISOString(),
        tenantId: entry.tenantId,
      });
    }

    // 2. Role created / changed / assigned alert (any role mutation)
    if (
      entry.permission === PERMISSIONS.ROLES_DEFINE ||
      entry.permission === PERMISSIONS.ROLES_ASSIGN ||
      entry.auditFlag === "ROLE_DEFINED" ||
      entry.auditFlag === "ROLE_MODIFIED" ||
      entry.auditFlag === "ROLE_ASSIGNMENT_APPROVED" ||
      entry.auditFlag === "ROLE_ASSIGNMENT_DUAL_CUSTODY_REQUIRED"
    ) {
      this.addAlert({
        severity:
          entry.metadata?.newRoleKey?.includes("admin") || entry.permission === PERMISSIONS.ROLES_DEFINE
            ? "critical"
            : "medium",
        type: "role_modified",
        title: "Role Created / Changed / Assigned Alert",
        description: `Role governance event (${entry.auditFlag || entry.permission}): '${entry.metadata?.newRoleKey || entry.metadata?.roleKey || entry.resourceName || entry.permission}' by '${entry.actorEmail}'. Reason: ${entry.reason}`,
        actor: entry.actorEmail,
        tenantId: entry.tenantId,
      });
    }

    // 3. Repeated denials check (configurable threshold, default 5 denials within 10 minutes)
    if (!entry.allowed) {
      const windowMs = _alertThresholds.denialWindowMinutes * 60 * 1000;
      const cutoff = Date.now() - windowMs;
      const recentDenials = recentLogs.filter(
        (l) => !l.allowed && l.actorEmail === entry.actorEmail && new Date(l.timestamp).getTime() >= cutoff
      );
      if (recentDenials.length >= _alertThresholds.denialThreshold) {
        this.addAlert({
          severity: "high",
          type: "repeated_denials",
          title: "Repeated Access Denials Detected",
          description: `User '${entry.actorEmail}' recorded ${recentDenials.length} permission denials within ${_alertThresholds.denialWindowMinutes} minutes (threshold: ${_alertThresholds.denialThreshold}).`,
          actor: entry.actorEmail,
          tenantId: entry.tenantId,
        });
      }
    }

    // 4. Bulk production mutation threshold alert if metadata carries affectedCount
    const affectedCount = Number(entry.metadata?.affectedCount || 0);
    if (affectedCount > _alertThresholds.bulkMutationThreshold) {
      this.recordBulkMutationAlert({
        actor: entry.actorEmail || entry.actorName,
        count: affectedCount,
        action: entry.permission === PERMISSIONS.CI_MERGE ? "merge" : entry.permission === PERMISSIONS.CI_RETIRE ? "retire" : "bulk_update",
        tenantId: entry.tenantId,
        environment: entry.metadata?.resourceContext?.environment,
      });
    }
  }
}
