"use client";

import { useCallback, useEffect, useState } from "react";
import { safeGetJson, safeSetJson } from "@/lib/storage";
import type { CurrencyCode } from "@/lib/currency";
import { appendPlatformAuditEvent } from "./platform-audit-store";
import { getPlatformSession } from "./storage";
import { formatDateKeyInTimeZone } from "../timezone/timezone";
import { getCanonicalTenantName, mapLegacyTenantId } from "./tenant-resolve";
import { usePlatformTenants } from "./tenants-store";
import { usePlatformPlans } from "./plans-store";
import {
  buildMissingAutoInvoices,
  computeInvoiceTotals,
  deriveEffectiveInvoiceStatus,
  getInvoiceTotal,
  nextInvoiceId,
} from "./invoice-helpers";
export { getInvoiceTotal };
import type { Invoice, InvoiceLineItem, InvoiceStatus } from "./invoice-types";

export const INVOICES_STORAGE_KEY = "zenops_platform_invoices_v1";
export const INVOICES_SYNC_EVENT = "zenops:platform-invoices-updated";

function getActorName(): string {
  return getPlatformSession()?.name || "Aisha Rahman";
}

function normalizeInvoice(raw: Partial<Invoice>): Invoice | null {
  if (!raw || typeof raw !== "object" || !raw.id || !raw.tenantId) return null;
  const lineItems = Array.isArray(raw.lineItems) ? raw.lineItems : [];
  const history = Array.isArray(raw.history) ? raw.history : [];
  const currency: CurrencyCode = raw.currency || "USD";
  const subtotal = typeof raw.subtotal === "number" && Number.isFinite(raw.subtotal) ? raw.subtotal : 0;
  const tax = typeof raw.tax === "number" && Number.isFinite(raw.tax) ? raw.tax : 0;
  const total = getInvoiceTotal({ ...raw, lineItems, currency, subtotal, tax });

  const rawTenantId = String(raw.tenantId);
  const tenantId = mapLegacyTenantId(rawTenantId);
  const canonicalName = getCanonicalTenantName(tenantId);
  const tenantName =
    tenantId !== rawTenantId
      ? canonicalName || String(raw.tenantName || tenantId)
      : String(raw.tenantName || canonicalName || "Unknown tenant");

  return {
    id: String(raw.id),
    tenantId,
    tenantName,
    period: String(raw.period || ""),
    issueDate: String(raw.issueDate || ""),
    dueDate: String(raw.dueDate || ""),
    paidDate: raw.paidDate ? String(raw.paidDate) : undefined,
    status: raw.status || "open",
    currency,
    lineItems,
    subtotal,
    tax,
    total,
    notes: raw.notes ? String(raw.notes) : undefined,
    source: raw.source === "manual" ? "manual" : "auto",
    history,
    locked: Boolean(raw.locked),
  };
}

function readInvoicesFromStorage(): Invoice[] {
  const stored = safeGetJson<Partial<Invoice>[] | null>(INVOICES_STORAGE_KEY, null);
  if (!Array.isArray(stored)) return [];
  return stored.map(normalizeInvoice).filter((inv): inv is Invoice => inv !== null);
}

function writeInvoicesToStorage(invoices: Invoice[]) {
  safeSetJson(INVOICES_STORAGE_KEY, invoices);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(INVOICES_SYNC_EVENT));
  }
}

export function listStoredInvoices(): Invoice[] {
  return readInvoicesFromStorage();
}

export function recordPaidSelfServeInvoice(input: {
  tenantId: string;
  tenantName: string;
  period: string;
  issueDate: string;
  dueDate: string;
  currency: CurrencyCode;
  lineItems: InvoiceLineItem[];
  note?: string;
}): Invoice {
  const actor = "Self-serve Checkout";
  const nowIso = new Date().toISOString();
  const current = readInvoicesFromStorage();
  const [yrStr, moStr] = input.period.split("-");
  const yr = Number(yrStr) || new Date().getUTCFullYear();
  const moIdx = (Number(moStr) || 1) - 1;
  const id = nextInvoiceId(current, yr, moIdx);
  const totals = computeInvoiceTotals(input.lineItems, input.currency);

  const created: Invoice = {
    id,
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    period: input.period,
    issueDate: input.issueDate,
    dueDate: input.dueDate,
    paidDate: input.issueDate,
    status: "paid",
    currency: input.currency,
    lineItems: input.lineItems,
    subtotal: totals.subtotal,
    tax: totals.tax,
    total: totals.total,
    notes: input.note?.trim() || undefined,
    source: "manual",
    locked: true,
    history: [
      {
        at: nowIso,
        actor,
        action: "invoice.paid",
        to: "paid",
        note: input.note?.trim() || "Paid via self-serve checkout",
      },
    ],
  };

  writeInvoicesToStorage([created, ...current]);

  appendPlatformAuditEvent({
    module: "billing",
    action: "invoice.created",
    target: `${input.tenantName} (${created.id})`,
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    summary: `Paid ${input.currency} invoice ${created.id} for ${input.period} (${totals.total.toLocaleString()})`,
    afterValue: `paid · ${totals.total} ${input.currency}`,
    severity: "notice",
  });

  return created;
}

export interface CreateInvoiceInput {
  tenantId: string;
  tenantName: string;
  period: string;
  issueDate: string;
  dueDate: string;
  currency: CurrencyCode;
  status: Extract<InvoiceStatus, "draft" | "open">;
  lineItems: InvoiceLineItem[];
  note?: string;
}

export function useInvoices() {
  const { tenants, hydrated: tenantsHydrated } = usePlatformTenants();
  const { plans, hydrated: plansHydrated } = usePlatformPlans();

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const syncWithEffectiveStatus = useCallback((raw: Invoice[]) => {
    const nowMs = Date.now();
    return raw.map((inv) => ({
      ...inv,
      status: deriveEffectiveInvoiceStatus(inv, nowMs),
    }));
  }, []);

  const syncFromStorage = useCallback(() => {
    setInvoices(syncWithEffectiveStatus(readInvoicesFromStorage()));
    setHydrated(true);
  }, [syncWithEffectiveStatus]);

  useEffect(() => {
    syncFromStorage();
    window.addEventListener(INVOICES_SYNC_EVENT, syncFromStorage);
    return () => window.removeEventListener(INVOICES_SYNC_EVENT, syncFromStorage);
  }, [syncFromStorage]);

  // Idempotent auto-generation in useEffect after tenants + plans hydrate
  useEffect(() => {
    if (!tenantsHydrated || !plansHydrated) return;
    const now = new Date();
    const existing = readInvoicesFromStorage();
    const missing = buildMissingAutoInvoices(
      existing,
      tenants,
      plans,
      now.getUTCFullYear(),
      now.getUTCMonth()
    );
    if (missing.length > 0) {
      const merged = [...missing, ...existing].sort((a, b) =>
        b.period.localeCompare(a.period)
      );
      writeInvoicesToStorage(merged);
      setInvoices(syncWithEffectiveStatus(merged));
    }
  }, [tenantsHydrated, plansHydrated, tenants, plans, syncWithEffectiveStatus]);

  const commit = useCallback(
    (updater: (prev: Invoice[]) => Invoice[]) => {
      const current = readInvoicesFromStorage();
      const next = updater(current);
      writeInvoicesToStorage(next);
      setInvoices(syncWithEffectiveStatus(next));
    },
    [syncWithEffectiveStatus]
  );

  const createInvoice = useCallback(
    (input: CreateInvoiceInput): Invoice => {
      const actor = getActorName();
      const nowIso = new Date().toISOString();
      const current = readInvoicesFromStorage();
      const [yrStr, moStr] = input.period.split("-");
      const yr = Number(yrStr) || new Date().getUTCFullYear();
      const moIdx = (Number(moStr) || 1) - 1;
      const id = nextInvoiceId(current, yr, moIdx);
      const totals = computeInvoiceTotals(input.lineItems, input.currency);

      const created: Invoice = {
        id,
        tenantId: input.tenantId,
        tenantName: input.tenantName,
        period: input.period,
        issueDate: input.issueDate,
        dueDate: input.dueDate,
        status: input.status,
        currency: input.currency,
        lineItems: input.lineItems,
        subtotal: totals.subtotal,
        tax: totals.tax,
        total: totals.total,
        notes: input.note?.trim() || undefined,
        source: "manual",
        locked: false,
        history: [
          {
            at: nowIso,
            actor,
            action: "invoice.created",
            to: input.status,
            note: input.note?.trim() || "Created manual invoice",
          },
        ],
      };

      commit((prev) => [created, ...prev]);

      appendPlatformAuditEvent({
        module: "billing",
        action: "invoice.created",
        target: `${input.tenantName} (${created.id})`,
        summary: `Created manual ${input.currency} invoice for ${input.period} (${totals.total.toLocaleString()})`,
        afterValue: `${input.status} · ${totals.total} ${input.currency}`,
        severity: "change",
      });

      return created;
    },
    [commit]
  );

  const updateInvoice = useCallback(
    (
      invoiceId: string,
      patch: {
        issueDate?: string;
        dueDate: string;
        currency: CurrencyCode;
        lineItems: InvoiceLineItem[];
        notes?: string;
        note?: string;
      }
    ) => {
      const actor = getActorName();
      const nowIso = new Date().toISOString();
      commit((prev) =>
        prev.map((inv) => {
          if (inv.id !== invoiceId || inv.locked || inv.status === "void") return inv;
          const totals = computeInvoiceTotals(patch.lineItems, patch.currency);

          appendPlatformAuditEvent({
            module: "billing",
            action: "invoice.updated",
            target: `${inv.tenantName} (${inv.id})`,
            summary: `Updated invoice line items/dates`,
            beforeValue: `${getInvoiceTotal(inv)} ${inv.currency}`,
            afterValue: `${totals.total} ${patch.currency}`,
            severity: "change",
          });

          return {
            ...inv,
            issueDate: patch.issueDate ?? inv.issueDate,
            dueDate: patch.dueDate,
            currency: patch.currency,
            lineItems: patch.lineItems,
            subtotal: totals.subtotal,
            tax: totals.tax,
            total: totals.total,
            notes: patch.notes !== undefined ? patch.notes : inv.notes,
            history: [
              {
                at: nowIso,
                actor,
                action: "invoice.updated",
                from: `${getInvoiceTotal(inv)} ${inv.currency}`,
                to: `${totals.total} ${patch.currency}`,
                note: patch.note?.trim() || "Edited invoice details",
              },
              ...inv.history,
            ],
          };
        })
      );
    },
    [commit]
  );

  const unlockInvoice = useCallback(
    (invoiceId: string, reason: string) => {
      const actor = getActorName();
      const nowIso = new Date().toISOString();
      commit((prev) =>
        prev.map((inv) => {
          if (inv.id !== invoiceId) return inv;
          appendPlatformAuditEvent({
            module: "billing",
            action: "invoice.unlocked",
            target: `${inv.tenantName} (${inv.id})`,
            summary: `Unlocked paid invoice for edit: ${reason.trim()}`,
            beforeValue: "locked",
            afterValue: "unlocked",
            severity: "sensitive",
          });
          return {
            ...inv,
            locked: false,
            history: [
              {
                at: nowIso,
                actor,
                action: "invoice.unlocked",
                from: "locked",
                to: "unlocked",
                note: reason.trim(),
              },
              ...inv.history,
            ],
          };
        })
      );
    },
    [commit]
  );

  const changeInvoiceStatus = useCallback(
    (invoiceId: string, nextStatus: InvoiceStatus, note?: string) => {
      const actor = getActorName();
      const nowIso = new Date().toISOString();
      commit((prev) =>
        prev.map((inv) => {
          if (inv.id !== invoiceId || inv.status === nextStatus) return inv;
          appendPlatformAuditEvent({
            module: "billing",
            action: `invoice.status_${nextStatus}`,
            target: `${inv.tenantName} (${inv.id})`,
            summary: `Changed invoice status from ${inv.status} to ${nextStatus}`,
            beforeValue: inv.status,
            afterValue: nextStatus,
            severity: nextStatus === "void" ? "sensitive" : "change",
          });
          return {
            ...inv,
            status: nextStatus,
            paidDate: nextStatus === "paid" ? formatDateKeyInTimeZone(new Date(nowIso), "UTC") : inv.paidDate,
            locked: nextStatus === "paid" || nextStatus === "void" ? true : inv.locked,
            history: [
              {
                at: nowIso,
                actor,
                action: "invoice.status_changed",
                from: inv.status,
                to: nextStatus,
                note: note?.trim(),
              },
              ...inv.history,
            ],
          };
        })
      );
    },
    [commit]
  );

  const sendInvoiceReminder = useCallback(
    (invoiceId: string) => {
      const actor = getActorName();
      const nowIso = new Date().toISOString();
      commit((prev) =>
        prev.map((inv) => {
          if (inv.id !== invoiceId) return inv;
          appendPlatformAuditEvent({
            module: "billing",
            action: "invoice.reminder_sent",
            target: `${inv.tenantName} (${inv.id})`,
            summary: `Sent payment reminder for ${inv.period} (${getInvoiceTotal(inv)} ${inv.currency})`,
            severity: "info",
          });
          return {
            ...inv,
            history: [
              {
                at: nowIso,
                actor,
                action: "invoice.reminder_sent",
                note: `Reminder sent for ${inv.period}`,
              },
              ...inv.history,
            ],
          };
        })
      );
    },
    [commit]
  );

  const voidInvoice = useCallback(
    (invoiceId: string, reason?: string) => {
      changeInvoiceStatus(invoiceId, "void", reason || "Voided by Platform Admin");
    },
    [changeInvoiceStatus]
  );

  const resetMockData = useCallback(() => {
    const now = new Date();
    const fresh = buildMissingAutoInvoices(
      [],
      tenants,
      plans,
      now.getUTCFullYear(),
      now.getUTCMonth()
    ).sort((a, b) => b.period.localeCompare(a.period));
    writeInvoicesToStorage(fresh);
    setInvoices(syncWithEffectiveStatus(fresh));
    appendPlatformAuditEvent({
      module: "billing",
      action: "invoices.reset",
      target: "Invoices Ledger",
      summary: "Restored auto-generated mock invoices",
      severity: "info",
    });
  }, [tenants, plans, syncWithEffectiveStatus]);

  return {
    invoices,
    hydrated: hydrated && tenantsHydrated && plansHydrated,
    createInvoice,
    updateInvoice,
    unlockInvoice,
    changeInvoiceStatus,
    setInvoiceStatus: changeInvoiceStatus,
    voidInvoice,
    sendInvoiceReminder,
    sendReminder: sendInvoiceReminder,
    resetMockData,
  };
}
