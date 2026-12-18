"use client";

import { useCallback, useEffect, useState } from "react";
import { safeGetJson, safeSetJson } from "@/lib/storage";
import { appendPlatformAuditEvent } from "./platform-audit-store";
import { getPlatformSession } from "./storage";
import { getCanonicalTenantName, mapLegacyTenantId } from "./tenant-resolve";
import { SEED_TENANTS } from "./tenants-store";
import {
  MOCK_SUPPORT_REQUESTS,
  MOCK_SUPPORT_SESSIONS,
} from "@/data/mock/platform-mock-data";
import type {
  SupportDurationOption,
  SupportRequest,
  SupportScope,
  SupportSession,
} from "./support-types";

export const SUPPORT_STORAGE_KEY = "zenops_platform_support_v1";
const SUPPORT_SYNC_EVENT = "zenops:platform-support-updated";

interface PersistedSupportState {
  requests: SupportRequest[];
  sessions: SupportSession[];
}

export const DURATION_MS_MAP: Record<SupportDurationOption, number> = {
  "10s": 10 * 1000,
  "15m": 15 * 60 * 1000,
  "1h": 60 * 60 * 1000,
  "4h": 4 * 60 * 60 * 1000,
  "8h": 8 * 60 * 60 * 1000,
};

function getInitialSupportState(): PersistedSupportState {
  return {
    requests: MOCK_SUPPORT_REQUESTS,
    sessions: MOCK_SUPPORT_SESSIONS,
  };
}

function getTenantLabel(tenantId: string): string {
  const mappedId = mapLegacyTenantId(tenantId);
  return (
    SEED_TENANTS.find((t) => t.id === mappedId)?.name ||
    getCanonicalTenantName(mappedId) ||
    mappedId
  );
}

function getActorName(): string {
  return getPlatformSession()?.name || "Aisha Rahman";
}

function readSupportState(): PersistedSupportState {
  const stored = safeGetJson<PersistedSupportState | null>(SUPPORT_STORAGE_KEY, null);
  if (stored && Array.isArray(stored.requests) && Array.isArray(stored.sessions)) {
    let changed = false;
    const requests = stored.requests.map((r) => {
      const mapped = mapLegacyTenantId(r.tenantId);
      if (mapped !== r.tenantId) {
        changed = true;
        return { ...r, tenantId: mapped };
      }
      return r;
    });
    const sessions = stored.sessions.map((s) => {
      const mapped = mapLegacyTenantId(s.tenantId);
      if (mapped !== s.tenantId) {
        changed = true;
        return { ...s, tenantId: mapped };
      }
      return s;
    });
    const normalized = { requests, sessions };
    if (changed) {
      safeSetJson(SUPPORT_STORAGE_KEY, normalized);
    }
    return normalized;
  }
  const initial = getInitialSupportState();
  safeSetJson(SUPPORT_STORAGE_KEY, initial);
  return initial;
}

function writeSupportState(next: PersistedSupportState) {
  safeSetJson(SUPPORT_STORAGE_KEY, next);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SUPPORT_SYNC_EVENT));
  }
}

export function useSupport() {
  const [requests, setRequests] = useState<SupportRequest[]>([]);
  const [sessions, setSessions] = useState<SupportSession[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const sync = useCallback(() => {
    const state = readSupportState();
    setRequests(state.requests);
    setSessions(state.sessions);
    setHydrated(true);
  }, []);

  useEffect(() => {
    sync();
    window.addEventListener(SUPPORT_SYNC_EVENT, sync);
    return () => window.removeEventListener(SUPPORT_SYNC_EVENT, sync);
  }, [sync]);

  const commit = useCallback(
    (updater: (prev: PersistedSupportState) => PersistedSupportState) => {
      const current = readSupportState();
      const next = updater(current);
      writeSupportState(next);
      setRequests(next.requests);
      setSessions(next.sessions);
    },
    []
  );

  // Auto-expire active sessions when expiresAt passes (runs in useEffect, never during render)
  useEffect(() => {
    if (!hydrated) return;

    const checkExpiry = () => {
      const nowMs = Date.now();
      const current = readSupportState();
      const expiredTargets = current.sessions.filter(
        (s) => s.status === "active" && new Date(s.expiresAt).getTime() <= nowMs
      );
      if (expiredTargets.length === 0) return;

      expiredTargets.forEach((s) => {
        appendPlatformAuditEvent({
          module: "support",
          action: "support.session_expired",
          target: `${getTenantLabel(s.tenantId)} (${s.id})`,
          summary: `Support session auto-expired after reaching time limit`,
          beforeValue: "active",
          afterValue: "expired",
          severity: "info",
        });
      });

      writeSupportState({
        ...current,
        sessions: current.sessions.map((s) =>
          s.status === "active" && new Date(s.expiresAt).getTime() <= nowMs
            ? { ...s, status: "expired" }
            : s
        ),
      });
      sync();
    };

    checkExpiry();
    const timer = setInterval(checkExpiry, 1000);
    return () => clearInterval(timer);
  }, [hydrated, sync]);

  const activeSession = sessions.find((s) => s.status === "active") || null;

  const approveRequest = useCallback(
    (
      requestId: string,
      options: { scope: SupportScope; duration: SupportDurationOption; note?: string; tenantName?: string }
    ) => {
      const actor = getActorName();
      const nowIso = new Date().toISOString();
      commit((prev) => {
        const req = prev.requests.find((r) => r.id === requestId);
        if (!req) return prev;
        const tenantLabel = options.tenantName || getTenantLabel(req.tenantId);

        appendPlatformAuditEvent({
          module: "support",
          action: "support.request_approved",
          target: `${tenantLabel} · ${req.requesterName}`,
          summary: `Approved ${req.type === "role_escalation" ? "role escalation" : "support access"} (${options.scope}, ${options.duration})`,
          beforeValue: req.status,
          afterValue: "approved",
          severity: "change",
        });

        return {
          ...prev,
          requests: prev.requests.map((r) =>
            r.id === requestId
              ? {
                  ...r,
                  status: "approved",
                  scope: options.scope,
                  requestedDuration: options.duration,
                  decidedBy: actor,
                  decidedAt: nowIso,
                  decisionNote: options.note?.trim() || "Approved by Platform Admin",
                }
              : r
          ),
        };
      });
    },
    [commit]
  );

  const denyRequest = useCallback(
    (requestId: string, reason: string, tenantName?: string) => {
      const actor = getActorName();
      const nowIso = new Date().toISOString();
      commit((prev) => {
        const req = prev.requests.find((r) => r.id === requestId);
        if (!req) return prev;
        const tenantLabel = tenantName || getTenantLabel(req.tenantId);

        appendPlatformAuditEvent({
          module: "support",
          action: "support.request_denied",
          target: `${tenantLabel} · ${req.requesterName}`,
          summary: `Denied support request: ${reason.trim()}`,
          beforeValue: req.status,
          afterValue: "denied",
          severity: "change",
        });

        return {
          ...prev,
          requests: prev.requests.map((r) =>
            r.id === requestId
              ? {
                  ...r,
                  status: "denied",
                  decidedBy: actor,
                  decidedAt: nowIso,
                  decisionNote: reason.trim(),
                }
              : r
          ),
        };
      });
    },
    [commit]
  );

  const startSession = useCallback(
    (input: {
      tenantId: string;
      tenantName: string;
      scope: SupportScope;
      duration: SupportDurationOption;
      reason: string;
    }): SupportSession => {
      const actor = getActorName();
      const now = Date.now();
      const expiresAt = new Date(now + DURATION_MS_MAP[input.duration]).toISOString();
      const created: SupportSession = {
        id: `SES-${now.toString().slice(-5)}`,
        tenantId: input.tenantId,
        scope: input.scope,
        reason: input.reason.trim(),
        startedAt: new Date(now).toISOString(),
        expiresAt,
        status: "active",
        startedBy: actor,
      };

      commit((prev) => {
        // End any previously active session cleanly before starting a new one
        const closedPrev = prev.sessions.map((s) =>
          s.status === "active"
            ? { ...s, status: "ended" as const, endedAt: new Date(now).toISOString() }
            : s
        );

        appendPlatformAuditEvent({
          module: "support",
          action: "support.session_started",
          target: `${input.tenantName} (${created.id})`,
          summary: `Started ${input.scope} support session (${input.duration}): ${created.reason}`,
          afterValue: `${input.scope} · expires ${input.duration}`,
          severity: "sensitive",
        });

        return {
          ...prev,
          sessions: [created, ...closedPrev],
        };
      });

      return created;
    },
    [commit]
  );

  const endSession = useCallback(
    (sessionId: string, tenantName?: string) => {
      const nowIso = new Date().toISOString();
      commit((prev) => {
        const target = prev.sessions.find((s) => s.id === sessionId);
        if (!target || target.status !== "active") return prev;
        const tenantLabel = tenantName || getTenantLabel(target.tenantId);

        appendPlatformAuditEvent({
          module: "support",
          action: "support.session_ended",
          target: `${tenantLabel} (${target.id})`,
          summary: `Manually ended active support session`,
          beforeValue: "active",
          afterValue: "ended",
          severity: "change",
        });

        return {
          ...prev,
          sessions: prev.sessions.map((s) =>
            s.id === sessionId ? { ...s, status: "ended", endedAt: nowIso } : s
          ),
        };
      });
    },
    [commit]
  );

  const resetMockData = useCallback(() => {
    const fresh = getInitialSupportState();
    writeSupportState(fresh);
    setRequests(fresh.requests);
    setSessions(fresh.sessions);
    appendPlatformAuditEvent({
      module: "support",
      action: "support.data_reset",
      target: "Support Tools",
      summary: "Reset support requests and sessions to demo seed data",
      severity: "info",
    });
  }, []);

  return {
    requests,
    sessions,
    activeSession,
    hydrated,
    approveRequest,
    denyRequest,
    startSession,
    endSession,
    resetMockData,
  };
}
