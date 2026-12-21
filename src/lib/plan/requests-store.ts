"use client";

import { useCallback, useEffect, useState } from "react";
import { safeGetJson, safeSetJson } from "@/lib/storage";
import { endOfDateInTimeZoneMs } from "@/lib/timezone/timezone";
import type { CurrencyCode } from "@/lib/currency";
import { appendPlatformAuditEvent } from "@/lib/platform/platform-audit-store";
import {
  grantTenantFeatureOverride,
  upgradeTenantPlan,
} from "@/lib/platform/tenants-store";
import type { TenantPlan } from "@/lib/platform/types";

export const PLAN_REQUESTS_STORAGE_KEY = "zenops_plan_requests_v1";
export const PLAN_REQUESTS_SYNC_EVENT = "zenops:plan-requests-updated";

export type CustomerRequestType =
  | "add_feature"
  | "upgrade_plan"
  | "custom_development"
  | "other";

export type CustomerRequestPriority = "normal" | "urgent";

export type CustomerRequestStatus =
  | "submitted"
  | "in_review"
  | "quoted"
  | "approved"
  | "declined"
  | "completed"
  | "cancelled";

export interface CustomerRequestQuote {
  amount: number;
  currency: CurrencyCode;
  validUntil: string;
  note?: string;
  billing: "monthly" | "one_time";
}

export interface CustomerRequestHistoryEntry {
  at: string;
  actor: string;
  action: string;
  note?: string;
}

export interface CustomerRequest {
  id: string;
  tenantId: string;
  tenantName: string;
  type: CustomerRequestType;
  featureKey?: string;
  targetPlan?: TenantPlan;
  title: string;
  message: string;
  priority: CustomerRequestPriority;
  contactName: string;
  contactEmail: string;
  status: CustomerRequestStatus;
  quote?: CustomerRequestQuote;
  history: CustomerRequestHistoryEntry[];
  createdAt: string;
  updatedAt: string;
  orderId?: string;
}

export interface CreateCustomerRequestInput {
  tenantId: string;
  tenantName: string;
  type: CustomerRequestType;
  featureKey?: string;
  targetPlan?: TenantPlan;
  title: string;
  message: string;
  priority: CustomerRequestPriority;
  contactName: string;
  contactEmail: string;
  actor?: string;
}

const VALID_TYPES: CustomerRequestType[] = [
  "add_feature",
  "upgrade_plan",
  "custom_development",
  "other",
];

const VALID_STATUSES: CustomerRequestStatus[] = [
  "submitted",
  "in_review",
  "quoted",
  "approved",
  "declined",
  "completed",
  "cancelled",
];

export function normalizeCustomerRequest(
  raw: Partial<CustomerRequest>
): CustomerRequest | null {
  if (!raw || typeof raw !== "object" || !raw.id || !raw.tenantId) return null;
  const type = VALID_TYPES.includes(raw.type as CustomerRequestType)
    ? (raw.type as CustomerRequestType)
    : "other";
  const status = VALID_STATUSES.includes(raw.status as CustomerRequestStatus)
    ? (raw.status as CustomerRequestStatus)
    : "submitted";
  const priority: CustomerRequestPriority =
    raw.priority === "urgent" ? "urgent" : "normal";

  const quote =
    raw.quote && typeof raw.quote === "object"
      ? {
          amount:
            typeof raw.quote.amount === "number" && Number.isFinite(raw.quote.amount)
              ? raw.quote.amount
              : 0,
          currency: (raw.quote.currency || "USD") as CurrencyCode,
          validUntil: String(raw.quote.validUntil || ""),
          note: raw.quote.note ? String(raw.quote.note) : undefined,
          billing:
            raw.quote.billing === "one_time"
              ? ("one_time" as const)
              : ("monthly" as const),
        }
      : undefined;

  return {
    id: String(raw.id),
    tenantId: String(raw.tenantId),
    tenantName: String(raw.tenantName || raw.tenantId),
    type,
    featureKey: raw.featureKey ? String(raw.featureKey) : undefined,
    targetPlan: raw.targetPlan,
    title: String(raw.title || "Untitled request"),
    message: String(raw.message || ""),
    priority,
    contactName: String(raw.contactName || ""),
    contactEmail: String(raw.contactEmail || ""),
    status,
    quote,
    history: Array.isArray(raw.history) ? raw.history : [],
    createdAt: String(raw.createdAt || new Date(0).toISOString()),
    updatedAt: String(raw.updatedAt || raw.createdAt || new Date(0).toISOString()),
    orderId: raw.orderId ? String(raw.orderId) : undefined,
  };
}

function readAllRequests(): CustomerRequest[] {
  const raw = safeGetJson<Partial<CustomerRequest>[] | null>(
    PLAN_REQUESTS_STORAGE_KEY,
    null
  );
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeCustomerRequest)
    .filter((r): r is CustomerRequest => r !== null);
}

function writeAllRequests(requests: CustomerRequest[]): void {
  safeSetJson(PLAN_REQUESTS_STORAGE_KEY, requests);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(PLAN_REQUESTS_SYNC_EVENT));
  }
}

function nextRequestId(existing: CustomerRequest[], year: number): string {
  const prefix = `REQ-${year}-`;
  const maxSeq = existing.reduce((max, r) => {
    if (!r.id.startsWith(prefix)) return max;
    const seq = Number(r.id.slice(prefix.length));
    return Number.isFinite(seq) ? Math.max(max, seq) : max;
  }, 0);
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export function submitCustomerRequest(input: CreateCustomerRequestInput): CustomerRequest {
  const now = new Date();
  const nowIso = now.toISOString();
  const all = readAllRequests();
  const id = nextRequestId(all, now.getUTCFullYear());
  const actor = input.actor || input.contactName || "Customer Admin";

  const created: CustomerRequest = {
    id,
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    type: input.type,
    featureKey: input.featureKey,
    targetPlan: input.targetPlan,
    title: input.title.trim(),
    message: input.message.trim(),
    priority: input.priority,
    contactName: input.contactName.trim(),
    contactEmail: input.contactEmail.trim(),
    status: "submitted",
    history: [
      {
        at: nowIso,
        actor,
        action: "request.submitted",
        note: `Submitted ${input.type.replace(/_/g, " ")} request (${input.priority})`,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  writeAllRequests([created, ...all]);

  appendPlatformAuditEvent({
    module: "tenants",
    action: "plan_request.submitted",
    target: `${input.tenantName} (${created.id})`,
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    summary: `Customer requested: ${created.title}`,
    afterValue: "submitted",
    severity: input.priority === "urgent" ? "notice" : "info",
  });

  return created;
}

export function useCustomerRequests(tenantId: string) {
  const [requests, setRequests] = useState<CustomerRequest[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const sync = useCallback(() => {
    const list = readAllRequests()
      .filter((r) => r.tenantId === tenantId)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    setRequests(list);
    setHydrated(true);
  }, [tenantId]);

  useEffect(() => {
    sync();
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === PLAN_REQUESTS_STORAGE_KEY) sync();
    };
    window.addEventListener(PLAN_REQUESTS_SYNC_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PLAN_REQUESTS_SYNC_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, [sync]);

  const createRequest = useCallback(
    (input: CreateCustomerRequestInput): CustomerRequest => {
      return submitCustomerRequest(input);
    },
    []
  );

  const cancelRequest = useCallback((requestId: string, actor = "Customer Admin") => {
    const nowIso = new Date().toISOString();
    const all = readAllRequests();
    const target = all.find((r) => r.id === requestId);
    if (!target || !["submitted", "in_review"].includes(target.status)) return;

    const next = all.map((r) =>
      r.id === requestId
        ? {
            ...r,
            status: "cancelled" as const,
            updatedAt: nowIso,
            history: [
              {
                at: nowIso,
                actor,
                action: "request.cancelled",
                note: "Cancelled by customer",
              },
              ...r.history,
            ],
          }
        : r
    );
    writeAllRequests(next);

    appendPlatformAuditEvent({
      module: "tenants",
      action: "plan_request.cancelled",
      target: `${target.tenantName} (${target.id})`,
      tenantId: target.tenantId,
      tenantName: target.tenantName,
      summary: `Customer cancelled request: ${target.title}`,
      beforeValue: target.status,
      afterValue: "cancelled",
      severity: "info",
    });
  }, []);

  const declineQuote = useCallback((requestId: string, actor = "Customer Admin") => {
    const nowIso = new Date().toISOString();
    const all = readAllRequests();
    const target = all.find((r) => r.id === requestId);
    if (!target || target.status !== "quoted") return;

    const next = all.map((r) =>
      r.id === requestId
        ? {
            ...r,
            status: "declined" as const,
            updatedAt: nowIso,
            history: [
              {
                at: nowIso,
                actor,
                action: "quote.declined",
                note: "Quote declined by customer",
              },
              ...r.history,
            ],
          }
        : r
    );
    writeAllRequests(next);

    appendPlatformAuditEvent({
      module: "tenants",
      action: "plan_request.quote_declined",
      target: `${target.tenantName} (${target.id})`,
      tenantId: target.tenantId,
      tenantName: target.tenantName,
      summary: `Customer declined quote for: ${target.title}`,
      beforeValue: "quoted",
      afterValue: "declined",
      severity: "info",
    });
  }, []);

  const markCompleted = useCallback(
    (requestId: string, orderId: string, actor = "Self-serve Checkout") => {
      const nowIso = new Date().toISOString();
      const all = readAllRequests();
      const next = all.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: "completed" as const,
              orderId,
              updatedAt: nowIso,
              history: [
                {
                  at: nowIso,
                  actor,
                  action: "request.completed",
                  note: `Paid & activated (Order ${orderId})`,
                },
                ...r.history,
              ],
            }
          : r
      );
      writeAllRequests(next);
    },
    []
  );

  const activateFreeRequest = useCallback(
    (requestId: string, actor = "Customer Admin"): boolean => {
      const all = readAllRequests();
      const target = all.find((r) => r.id === requestId);
      if (!target || target.status !== "approved") return false;
      if (target.quote && target.quote.amount > 0) return false;

      if (target.targetPlan) {
        upgradeTenantPlan(target.tenantId, target.targetPlan, true);
      } else if (target.featureKey) {
        grantTenantFeatureOverride(
          target.tenantId,
          target.featureKey,
          `Approved zero-cost enablement (${target.id})`
        );
      }

      const nowIso = new Date().toISOString();
      const next = all.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: "completed" as const,
              updatedAt: nowIso,
              history: [
                {
                  at: nowIso,
                  actor,
                  action: "request.activated_free",
                  note: "Activated approved request (no charge)",
                },
                ...r.history,
              ],
            }
          : r
      );
      writeAllRequests(next);
      return true;
    },
    []
  );

  const simulateAdminStatus = useCallback(
    (
      requestId: string,
      nextStatus: "in_review" | "quoted" | "approved",
      quote?: CustomerRequestQuote
    ) => {
      const nowIso = new Date().toISOString();
      const all = readAllRequests();
      const next = all.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: nextStatus,
              quote: nextStatus === "quoted" ? quote : nextStatus === "approved" ? undefined : r.quote,
              updatedAt: nowIso,
              history: [
                {
                  at: nowIso,
                  actor: "Platform Admin (Sim)",
                  action: `admin.${nextStatus}`,
                  note:
                    nextStatus === "quoted" && quote
                      ? `Quoted ${quote.amount} ${quote.currency} (${quote.billing})`
                      : `Moved to ${nextStatus}`,
                },
                ...r.history,
              ],
            }
          : r
      );
      writeAllRequests(next);
    },
    []
  );

  return {
    requests,
    hydrated,
    createRequest,
    cancelRequest,
    declineQuote,
    markCompleted,
    activateFreeRequest,
    simulateAdminStatus,
  };
}

export function isQuoteExpired(
  quote?: CustomerRequestQuote,
  orgTimeZone: string = "UTC"
): boolean {
  if (!quote || !quote.validUntil) return false;
  const endMs = endOfDateInTimeZoneMs(quote.validUntil, orgTimeZone);
  if (endMs === Number.MAX_SAFE_INTEGER) return false;
  return Date.now() > endMs;
}

export function listAllRequests(): CustomerRequest[] {
  return readAllRequests().sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function moveToReview(id: string, note?: string): boolean {
  const all = readAllRequests();
  const target = all.find((r) => r.id === id);
  if (!target) return false;
  if (target.status !== "submitted" && target.status !== "quoted") return false;

  const isWithdraw = target.status === "quoted";
  const nowIso = new Date().toISOString();
  const next = all.map((r) =>
    r.id === id
      ? {
          ...r,
          status: "in_review" as const,
          quote: isWithdraw ? undefined : r.quote,
          updatedAt: nowIso,
          history: [
            {
              at: nowIso,
              actor: "Aisha Rahman",
              action: isWithdraw ? "quote.withdrawn" : "admin.in_review",
              note:
                note?.trim() ||
                (isWithdraw ? "Quote withdrawn; returned to review" : "Started review"),
            },
            ...r.history,
          ],
        }
      : r
  );
  writeAllRequests(next);

  appendPlatformAuditEvent({
    module: "tenants",
    action: isWithdraw ? "plan_request.quote_withdrawn" : "plan_request.in_review",
    target: `${target.tenantName} (${target.id})`,
    tenantId: target.tenantId,
    tenantName: target.tenantName,
    summary: isWithdraw
      ? `Admin withdrew quote for request ${target.id}`
      : `Admin started review on request ${target.id}`,
    beforeValue: target.status,
    afterValue: "in_review",
    severity: "info",
  });

  return true;
}

export function sendQuote(id: string, quote: CustomerRequestQuote): boolean {
  const all = readAllRequests();
  const target = all.find((r) => r.id === id);
  if (!target || target.status !== "in_review") return false;

  const nowIso = new Date().toISOString();
  const next = all.map((r) =>
    r.id === id
      ? {
          ...r,
          status: "quoted" as const,
          quote,
          updatedAt: nowIso,
          history: [
            {
              at: nowIso,
              actor: "Aisha Rahman",
              action: "admin.quoted",
              note: `Quoted ${quote.amount} ${quote.currency} (${quote.billing})${
                quote.note ? ` — ${quote.note}` : ""
              }`,
            },
            ...r.history,
          ],
        }
      : r
  );
  writeAllRequests(next);

  appendPlatformAuditEvent({
    module: "tenants",
    action: "plan_request.quoted",
    target: `${target.tenantName} (${target.id})`,
    tenantId: target.tenantId,
    tenantName: target.tenantName,
    summary: `Admin quoted request ${target.id} (${quote.amount} ${quote.currency} / ${quote.billing})`,
    beforeValue: "in_review",
    afterValue: `quoted · ${quote.amount} ${quote.currency}`,
    severity: "notice",
  });

  return true;
}

export function approveFree(id: string, note?: string): boolean {
  const all = readAllRequests();
  const target = all.find((r) => r.id === id);
  if (!target || target.status !== "in_review") return false;

  const nowIso = new Date().toISOString();
  const next = all.map((r) =>
    r.id === id
      ? {
          ...r,
          status: "approved" as const,
          quote: undefined,
          updatedAt: nowIso,
          history: [
            {
              at: nowIso,
              actor: "Aisha Rahman",
              action: "admin.approved_free",
              note: note?.trim() || "Approved at no cost",
            },
            ...r.history,
          ],
        }
      : r
  );
  writeAllRequests(next);

  appendPlatformAuditEvent({
    module: "tenants",
    action: "plan_request.approved_free",
    target: `${target.tenantName} (${target.id})`,
    tenantId: target.tenantId,
    tenantName: target.tenantName,
    summary: `Admin approved request ${target.id} at no cost`,
    beforeValue: "in_review",
    afterValue: "approved",
    severity: "notice",
  });

  return true;
}

export function declineRequest(id: string, reason: string): boolean {
  if (!reason.trim()) return false;
  const all = readAllRequests();
  const target = all.find((r) => r.id === id);
  if (!target || target.status !== "in_review") return false;

  const nowIso = new Date().toISOString();
  const next = all.map((r) =>
    r.id === id
      ? {
          ...r,
          status: "declined" as const,
          updatedAt: nowIso,
          history: [
            {
              at: nowIso,
              actor: "Aisha Rahman",
              action: "admin.declined",
              note: reason.trim(),
            },
            ...r.history,
          ],
        }
      : r
  );
  writeAllRequests(next);

  appendPlatformAuditEvent({
    module: "tenants",
    action: "plan_request.declined",
    target: `${target.tenantName} (${target.id})`,
    tenantId: target.tenantId,
    tenantName: target.tenantName,
    summary: `Admin declined request ${target.id}: ${reason.trim()}`,
    beforeValue: "in_review",
    afterValue: "declined",
    severity: "info",
  });

  return true;
}

export function useAllCustomerRequests() {
  const [requests, setRequests] = useState<CustomerRequest[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const sync = useCallback(() => {
    setRequests(listAllRequests());
    setHydrated(true);
  }, []);

  useEffect(() => {
    sync();
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === PLAN_REQUESTS_STORAGE_KEY) sync();
    };
    window.addEventListener(PLAN_REQUESTS_SYNC_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PLAN_REQUESTS_SYNC_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, [sync]);

  return {
    requests,
    hydrated,
    moveToReview,
    sendQuote,
    approveFree,
    declineRequest,
  };
}
