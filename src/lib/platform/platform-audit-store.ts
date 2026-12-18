"use client";

import { useCallback, useEffect, useState } from "react";
import { safeGetJson, safeSetJson } from "@/lib/storage";
import { getPlatformSession } from "./storage";
import { getCanonicalTenantName, mapLegacyTenantId } from "./tenant-resolve";
import { buildMockPlatformAuditEvents } from "@/data/mock/platform-mock-data";

export const PLATFORM_AUDIT_STORAGE_KEY = "zenops_platform_audit_v1";
const PLATFORM_AUDIT_SEEDED_KEY = "zenops_platform_audit_seeded_v1";
const PLATFORM_AUDIT_SYNC_EVENT = "zenops:platform-audit-updated";

export type PlatformAuditSeverity =
  | "info"
  | "change"
  | "notice"
  | "sensitive"
  | "critical";

export type PlatformAuditModule =
  | "tenants"
  | "plans"
  | "support"
  | "billing"
  | "auth"
  | "system";

export interface PlatformAuditEvent {
  id: string;
  module: PlatformAuditModule;
  action: string;
  actor: string;
  target: string;
  summary: string;
  beforeValue?: string;
  afterValue?: string;
  severity: PlatformAuditSeverity;
  timestamp: string;
  // Backward-compatible optional fields
  tenantId?: string;
  tenantName?: string;
  details?: string;
  ip?: string;
  source?: "live" | "seed";
}

function normalizeAuditEvent(raw: Partial<PlatformAuditEvent>): PlatformAuditEvent | null {
  if (!raw || typeof raw !== "object" || !raw.id) return null;
  const validModules: PlatformAuditModule[] = [
    "tenants",
    "plans",
    "support",
    "billing",
    "auth",
    "system",
  ];
  const validSeverities: PlatformAuditSeverity[] = [
    "info",
    "change",
    "notice",
    "sensitive",
    "critical",
  ];

  const mod = validModules.includes(raw.module as PlatformAuditModule)
    ? (raw.module as PlatformAuditModule)
    : "system";
  const sev = validSeverities.includes(raw.severity as PlatformAuditSeverity)
    ? (raw.severity as PlatformAuditSeverity)
    : "info";

  const rawTenantId = raw.tenantId ? String(raw.tenantId) : undefined;
  const mappedTenantId = rawTenantId ? mapLegacyTenantId(rawTenantId) : undefined;
  const canonicalName = mappedTenantId ? getCanonicalTenantName(mappedTenantId) : undefined;
  const tenantName =
    mappedTenantId && mappedTenantId !== rawTenantId
      ? canonicalName || (raw.tenantName ? String(raw.tenantName) : undefined)
      : raw.tenantName
        ? String(raw.tenantName)
        : canonicalName;

  return {
    id: String(raw.id),
    module: mod,
    action: String(raw.action || "platform.event"),
    actor: String(raw.actor || "System"),
    target: String(raw.target || "Control Plane"),
    summary: String(raw.summary || raw.action || "Platform event"),
    beforeValue: raw.beforeValue ? String(raw.beforeValue) : undefined,
    afterValue: raw.afterValue ? String(raw.afterValue) : undefined,
    severity: sev,
    timestamp: String(raw.timestamp || new Date(0).toISOString()),
    tenantId: mappedTenantId,
    tenantName,
    details: raw.details ? String(raw.details) : undefined,
    ip: raw.ip ? String(raw.ip) : undefined,
    source: raw.source === "seed" ? "seed" : "live",
  };
}

function buildSeedAuditEvents(anchorMs: number): PlatformAuditEvent[] {
  const templates: Array<{
    daysAgo: number;
    hour: number;
    module: PlatformAuditModule;
    action: string;
    actor: string;
    target: string;
    summary: string;
    severity: PlatformAuditSeverity;
    tenantId?: string;
    tenantName?: string;
    beforeValue?: string;
    afterValue?: string;
    ip?: string;
  }> = [
    { daysAgo: 0, hour: 9, module: "auth", action: "auth.admin_login", actor: "Aisha Rahman", target: "Control Plane", summary: "Platform admin signed in via demo SSO", severity: "info", ip: "10.24.8.14" },
    { daysAgo: 0, hour: 11, module: "billing", action: "invoice.auto_generated", actor: "Billing Scheduler", target: "ZenDev Software Technologies", summary: "Generated monthly recurring invoice INV-2026-12-0001", severity: "info", tenantId: "TNT-1001", tenantName: "ZenDev Software Technologies", afterValue: "Open · $3,049" },
    { daysAgo: 1, hour: 14, module: "support", action: "support.session_started", actor: "Aisha Rahman", target: "Acme Corp (SES-9012)", summary: "Started limited_write diagnostic session (1h)", severity: "sensitive", tenantId: "TNT-1002", tenantName: "Acme Corp", afterValue: "limited_write", ip: "10.24.8.14" },
    { daysAgo: 1, hour: 16, module: "support", action: "support.session_ended", actor: "Aisha Rahman", target: "Acme Corp (SES-9012)", summary: "Closed diagnostic session after verifying IRE rules", severity: "notice", tenantId: "TNT-1002", tenantName: "Acme Corp", beforeValue: "active", afterValue: "ended" },
    { daysAgo: 2, hour: 10, module: "tenants", action: "quota.overridden", actor: "Aisha Rahman", target: "Vanguard FinTech", summary: "Increased CI quota override for cloud expansion", severity: "change", tenantId: "TNT-1006", tenantName: "Vanguard FinTech", beforeValue: "25,000", afterValue: "35,000" },
    { daysAgo: 3, hour: 15, module: "plans", action: "plan.updated", actor: "Aisha Rahman", target: "Mid-Level", summary: "Adjusted Mid-Level CI quota ceiling", severity: "change", beforeValue: "8,000 CIs", afterValue: "10,000 CIs" },
    { daysAgo: 4, hour: 8, module: "tenants", action: "tenant.created", actor: "Aisha Rahman", target: "Pulse Media Labs", summary: "Provisioned Small Scale trial workspace", severity: "notice", tenantId: "TNT-1011", tenantName: "Pulse Media Labs", afterValue: "trial · 2,500 CIs" },
    { daysAgo: 4, hour: 17, module: "billing", action: "billing.reminder_sent", actor: "Aisha Rahman", target: "Northstar Logistics", summary: "Sent overdue payment reminder to dkim@northstarlogistics.com", severity: "info", tenantId: "TNT-1005", tenantName: "Northstar Logistics" },
    { daysAgo: 5, hour: 12, module: "tenants", action: "tenant.suspended", actor: "Aisha Rahman", target: "Helios Health Systems", summary: "Suspended tenant workspace pending compliance audit", severity: "critical", tenantId: "TNT-1007", tenantName: "Helios Health Systems", beforeValue: "active", afterValue: "suspended" },
    { daysAgo: 6, hour: 9, module: "auth", action: "auth.policy_checked", actor: "Control Plane Guard", target: "SSO Federation", summary: "Rotated SAML signing metadata cache", severity: "info", ip: "10.24.0.2" },
    { daysAgo: 7, hour: 13, module: "plans", action: "plan.feature_added", actor: "Aisha Rahman", target: "Enterprise · Four-Eyes Approvals", summary: "Enabled Four-Eyes Approval Workflows on Enterprise", severity: "change", beforeValue: "Not included", afterValue: "Included" },
    { daysAgo: 8, hour: 10, module: "support", action: "support.request_approved", actor: "Aisha Rahman", target: "Choose My Career · Priya Sharma", summary: "Approved read_only access for SOC 2 export verification", severity: "notice", tenantId: "TNT-1003", tenantName: "Choose My Career", beforeValue: "pending", afterValue: "approved" },
    { daysAgo: 9, hour: 18, module: "system", action: "system.ire_health_check", actor: "Telemetry Daemon", target: "IRE Pipeline", summary: "Completed nightly cross-tenant index consistency check", severity: "info" },
    { daysAgo: 10, hour: 11, module: "billing", action: "invoice.status_paid", actor: "Aisha Rahman", target: "Meridian Energy Grid", summary: "Settled monthly invoice and locked ledger entry", severity: "notice", tenantId: "TNT-1010", tenantName: "Meridian Energy Grid", beforeValue: "open", afterValue: "paid" },
    { daysAgo: 11, hour: 15, module: "tenants", action: "feature.toggled", actor: "Aisha Rahman", target: "SpaceZen LLC", summary: "Enabled ZenOps Copilot override for trial evaluation", severity: "change", tenantId: "TNT-1004", tenantName: "SpaceZen LLC", beforeValue: "Plan default", afterValue: "Enabled" },
    { daysAgo: 12, hour: 9, module: "support", action: "support.request_denied", actor: "Aisha Rahman", target: "Helios Health Systems · Dr. Ravi Menon", summary: "Denied break-glass request while workspace is suspended", severity: "sensitive", tenantId: "TNT-1007", tenantName: "Helios Health Systems", beforeValue: "pending", afterValue: "denied" },
    { daysAgo: 13, hour: 14, module: "billing", action: "invoice.unlocked", actor: "Aisha Rahman", target: "Acme Corp (INV-2026-11-0002)", summary: "Unlocked paid invoice to apply enterprise credit", severity: "sensitive", tenantId: "TNT-1002", tenantName: "Acme Corp", beforeValue: "locked", afterValue: "unlocked" },
    { daysAgo: 14, hour: 16, module: "auth", action: "auth.admin_login", actor: "Aisha Rahman", target: "Control Plane", summary: "Platform admin session started", severity: "info", ip: "10.24.8.14" },
    { daysAgo: 15, hour: 10, module: "plans", action: "feature.created", actor: "Aisha Rahman", target: "AI Drift & Anomaly Detection", summary: "Added AI Drift & Anomaly Detection to catalog", severity: "change", afterValue: "Unassigned" },
    { daysAgo: 16, hour: 12, module: "system", action: "system.backup_completed", actor: "Snapshot Worker", target: "Control Plane Store", summary: "Verified encrypted metadata snapshot", severity: "info" },
    { daysAgo: 17, hour: 11, module: "tenants", action: "tenant.created", actor: "Aisha Rahman", target: "Cobalt Cloud Retail", summary: "Provisioned Small Scale trial workspace", severity: "notice", tenantId: "TNT-1008", tenantName: "Cobalt Cloud Retail", afterValue: "trial · 2,500 CIs" },
    { daysAgo: 18, hour: 15, module: "support", action: "support.session_expired", actor: "System Timer", target: "ZenDev Software Technologies", summary: "Support session auto-expired after 1h window", severity: "info", tenantId: "TNT-1001", tenantName: "ZenDev Software Technologies", beforeValue: "active", afterValue: "expired" },
    { daysAgo: 19, hour: 9, module: "billing", action: "invoice.created", actor: "Aisha Rahman", target: "Aether Semiconductor", summary: "Created one-off onboarding invoice", severity: "change", tenantId: "TNT-1009", tenantName: "Aether Semiconductor", afterValue: "open · $1,200" },
    { daysAgo: 20, hour: 13, module: "auth", action: "auth.token_revoked", actor: "Security Policy", target: "Legacy API Key", summary: "Revoked expired control-plane automation token", severity: "critical", beforeValue: "active", afterValue: "revoked" },
    { daysAgo: 21, hour: 10, module: "tenants", action: "plan.changed", actor: "Aisha Rahman", target: "Vanguard FinTech", summary: "Upgraded workspace from Mid-Level to Enterprise", severity: "change", tenantId: "TNT-1006", tenantName: "Vanguard FinTech", beforeValue: "Mid-Level", afterValue: "Enterprise" },
    { daysAgo: 22, hour: 16, module: "plans", action: "plan.feature_moved", actor: "Aisha Rahman", target: "Immutable Audit & CSV Export", summary: "Moved feature into Mid-Level tier", severity: "change", beforeValue: "Enterprise", afterValue: "Mid-Level" },
    { daysAgo: 23, hour: 11, module: "system", action: "system.rate_limit_check", actor: "Edge Gateway", target: "API Ingress", summary: "Verified per-tenant rate limiter thresholds", severity: "info" },
    { daysAgo: 24, hour: 14, module: "billing", action: "invoice.status_void", actor: "Aisha Rahman", target: "Pulse Media Labs", summary: "Voided duplicate draft invoice", severity: "sensitive", tenantId: "TNT-1011", tenantName: "Pulse Media Labs", beforeValue: "draft", afterValue: "void" },
    { daysAgo: 25, hour: 9, module: "support", action: "support.request_approved", actor: "Aisha Rahman", target: "Northstar Logistics · Daniel Kim", summary: "Approved 4h Data Steward role escalation", severity: "notice", tenantId: "TNT-1005", tenantName: "Northstar Logistics", beforeValue: "pending", afterValue: "approved" },
    { daysAgo: 26, hour: 15, module: "auth", action: "auth.admin_login", actor: "Aisha Rahman", target: "Control Plane", summary: "Platform admin signed in", severity: "info", ip: "10.24.8.14" },
    { daysAgo: 27, hour: 10, module: "tenants", action: "feature.toggled", actor: "Aisha Rahman", target: "Acme Corp", summary: "Enabled Custom RBAC & Four-Eyes override", severity: "change", tenantId: "TNT-1002", tenantName: "Acme Corp", beforeValue: "Plan default", afterValue: "Enabled" },
    { daysAgo: 28, hour: 12, module: "system", action: "system.catalog_sync", actor: "Catalog Worker", target: "Plan Entitlements", summary: "Synchronized entitlement cache across partitions", severity: "info" },
    { daysAgo: 29, hour: 11, module: "billing", action: "billing.cycle_closed", actor: "Billing Scheduler", target: "November 2026 Ledger", summary: "Closed monthly billing cycle with 100% reconciliation", severity: "notice" },
    // Extra events on peak days for rich chart bars
    { daysAgo: 1, hour: 10, module: "tenants", action: "quota.checked", actor: "Quota Monitor", target: "Acme Corp", summary: "Flagged CI usage above 100% threshold", severity: "sensitive", tenantId: "TNT-1002", tenantName: "Acme Corp" },
    { daysAgo: 1, hour: 12, module: "billing", action: "billing.reminder_sent", actor: "Aisha Rahman", target: "Acme Corp", summary: "Dispatched past-due invoice reminder", severity: "notice", tenantId: "TNT-1002", tenantName: "Acme Corp" },
    { daysAgo: 4, hour: 11, module: "auth", action: "auth.mfa_verified", actor: "Aisha Rahman", target: "Control Plane", summary: "Verified hardware MFA challenge", severity: "info", ip: "10.24.8.14" },
    { daysAgo: 5, hour: 15, module: "support", action: "support.session_started", actor: "Aisha Rahman", target: "Helios Health Systems", summary: "Started read-only compliance verification session", severity: "sensitive", tenantId: "TNT-1007", tenantName: "Helios Health Systems" },
    { daysAgo: 8, hour: 14, module: "plans", action: "plan.updated", actor: "Aisha Rahman", target: "Enterprise", summary: "Updated Enterprise user limit to 500", severity: "change", beforeValue: "250 users", afterValue: "500 users" },
    { daysAgo: 12, hour: 16, module: "tenants", action: "tenant.audit_reviewed", actor: "Aisha Rahman", target: "Vanguard FinTech", summary: "Reviewed tenant isolation boundaries", severity: "info", tenantId: "TNT-1006", tenantName: "Vanguard FinTech" },
    { daysAgo: 17, hour: 16, module: "billing", action: "invoice.auto_generated", actor: "Billing Scheduler", target: "Choose My Career", summary: "Generated recurring invoice", severity: "info", tenantId: "TNT-1003", tenantName: "Choose My Career" },
    { daysAgo: 21, hour: 14, module: "system", action: "system.schema_verified", actor: "Control Plane", target: "CMDB Class Hierarchy", summary: "Verified class schema parity across tenants", severity: "info" },
  ];

  const anchor = new Date(anchorMs);
  return templates.map((t, idx) => {
    const d = new Date(
      Date.UTC(
        anchor.getUTCFullYear(),
        anchor.getUTCMonth(),
        anchor.getUTCDate() - t.daysAgo,
        t.hour,
        (idx * 7) % 60,
        0
      )
    );
    return {
      id: `PA-SEED-${String(1001 + idx)}`,
      module: t.module,
      action: t.action,
      actor: t.actor,
      target: t.target,
      summary: t.summary,
      beforeValue: t.beforeValue,
      afterValue: t.afterValue,
      severity: t.severity,
      timestamp: d.toISOString(),
      tenantId: t.tenantId,
      tenantName: t.tenantName,
      ip: t.ip,
      source: "seed",
    };
  });
}

function readAuditEvents(): PlatformAuditEvent[] {
  const stored = safeGetJson<Partial<PlatformAuditEvent>[] | null>(
    PLATFORM_AUDIT_STORAGE_KEY,
    null
  );
  if (!Array.isArray(stored)) return [];
  const normalized = stored
    .map(normalizeAuditEvent)
    .filter((e): e is PlatformAuditEvent => e !== null);
  const changed = normalized.some(
    (evt, i) =>
      evt.tenantId !== stored[i]?.tenantId || evt.tenantName !== stored[i]?.tenantName
  );
  if (changed) {
    safeSetJson(PLATFORM_AUDIT_STORAGE_KEY, normalized);
  }
  return normalized;
}

export function appendPlatformAuditEvent(input: {
  module: PlatformAuditModule;
  action: string;
  target: string;
  summary: string;
  beforeValue?: string;
  afterValue?: string;
  severity?: PlatformAuditSeverity;
  tenantId?: string;
  tenantName?: string;
  details?: string;
  ip?: string;
}): PlatformAuditEvent {
  const actor = getPlatformSession()?.name || "Aisha Rahman";
  const evt: PlatformAuditEvent = {
    id: `PA-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`,
    module: input.module,
    action: input.action,
    actor,
    target: input.target,
    summary: input.summary,
    beforeValue: input.beforeValue,
    afterValue: input.afterValue,
    severity: input.severity ?? "change",
    timestamp: new Date().toISOString(),
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    details: input.details,
    ip: input.ip,
    source: "live",
  };

  const current = readAuditEvents();
  safeSetJson(PLATFORM_AUDIT_STORAGE_KEY, [evt, ...current]);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(PLATFORM_AUDIT_SYNC_EVENT));
  }
  return evt;
}

export function usePlatformAudit() {
  const [events, setEvents] = useState<PlatformAuditEvent[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const sync = useCallback(() => {
    const list = readAuditEvents().sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    setEvents(list);
    setHydrated(true);
  }, []);

  useEffect(() => {
    const current = readAuditEvents();
    const alreadySeeded = safeGetJson<boolean>(PLATFORM_AUDIT_SEEDED_KEY, false);
    if (!alreadySeeded && current.length < 40) {
      const seeded = buildMockPlatformAuditEvents(Date.now());
      const existingIds = new Set(current.map((e) => e.id));
      const merged = [
        ...current,
        ...seeded.filter((s) => !existingIds.has(s.id)),
      ].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
      safeSetJson(PLATFORM_AUDIT_STORAGE_KEY, merged);
      safeSetJson(PLATFORM_AUDIT_SEEDED_KEY, true);
    }
    sync();
    window.addEventListener(PLATFORM_AUDIT_SYNC_EVENT, sync);
    return () => window.removeEventListener(PLATFORM_AUDIT_SYNC_EVENT, sync);
  }, [sync]);

  const refresh = useCallback(() => {
    sync();
  }, [sync]);

  const resetAuditData = useCallback(() => {
    const fresh = buildMockPlatformAuditEvents(Date.now()).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    safeSetJson(PLATFORM_AUDIT_STORAGE_KEY, fresh);
    safeSetJson(PLATFORM_AUDIT_SEEDED_KEY, true);
    setEvents(fresh);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(PLATFORM_AUDIT_SYNC_EVENT));
    }
  }, []);

  return { events, hydrated, refresh, resetAuditData };
}
