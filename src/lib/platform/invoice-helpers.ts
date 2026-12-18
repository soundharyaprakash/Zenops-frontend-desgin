import type { CurrencyCode } from "@/lib/currency";
import { deriveBillingSummary } from "./billing";
import type { PlatformPlanConfig } from "./plans-store";
import type { Tenant, TenantPlan } from "./types";
import type { Invoice, InvoiceLineItem, InvoiceStatus } from "./invoice-types";

export function computeLineAmount(item: InvoiceLineItem): number {
  const qty = Math.max(0, Number(item.quantity) || 0);
  const unit = Math.abs(Number(item.unitPrice) || 0);
  const raw = qty * unit;
  return item.kind === "discount" ? -raw : raw;
}

export function computeInvoiceTotals(
  lineItems: InvoiceLineItem[],
  currency: CurrencyCode
): { subtotal: number; tax: number; total: number } {
  const subtotal =
    Math.round(lineItems.reduce((sum, item) => sum + computeLineAmount(item), 0) * 100) / 100;
  // GST 18% only when currency is INR, otherwise 0
  const tax =
    currency === "INR"
      ? Math.round(Math.max(0, subtotal) * 0.18 * 100) / 100
      : 0;
  const total = Math.max(0, Math.round((subtotal + tax) * 100) / 100);
  return { subtotal, tax, total };
}

export function getInvoiceTotal(
  invoice: Partial<Invoice> | null | undefined
): number {
  if (!invoice) return 0;
  if (typeof invoice.total === "number" && Number.isFinite(invoice.total)) {
    return invoice.total;
  }
  const items = Array.isArray(invoice.lineItems) ? invoice.lineItems : [];
  const currency = invoice.currency || "USD";
  return computeInvoiceTotals(items, currency).total;
}

export function deriveEffectiveInvoiceStatus(
  invoice: Invoice,
  nowMs: number
): InvoiceStatus {
  if (invoice.status === "open") {
    const dueMs = new Date(`${invoice.dueDate}T23:59:59Z`).getTime();
    if (Number.isFinite(dueMs) && dueMs < nowMs) {
      return "past_due";
    }
  }
  return invoice.status;
}

export function nextInvoiceId(
  existingInvoices: Invoice[],
  year: number,
  monthIndexZeroBased: number,
  offset = 0
): string {
  const mm = String(monthIndexZeroBased + 1).padStart(2, "0");
  const prefix = `INV-${year}-${mm}-`;
  const maxSeq = existingInvoices.reduce((max, inv) => {
    if (!inv.id || !inv.id.startsWith(prefix)) return max;
    const m = inv.id.match(/INV-\d{4}-\d{2}-(\d+)/);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);
  return `${prefix}${String(maxSeq + 1 + offset).padStart(4, "0")}`;
}

export function buildMissingAutoInvoices(
  existingInvoices: Invoice[],
  tenants: Tenant[],
  plans: Record<TenantPlan, PlatformPlanConfig>,
  currentYear: number,
  currentMonthIndex: number
): Invoice[] {
  const summary = deriveBillingSummary(tenants, plans, currentYear, currentMonthIndex);
  const existingKeys = new Set(
    existingInvoices.map((inv) => `${inv.tenantId}:${inv.period}`)
  );

  const generated: Invoice[] = [];
  let seqOffset = 0;

  // Determine months from Jan 2026 (or max 12 months back) up to currentMonthIndex
  const startTotalMonths = currentYear * 12 + currentMonthIndex - 11;
  const endTotalMonths = currentYear * 12 + currentMonthIndex;

  for (const rec of summary.records) {
    if (!rec.isBillable) continue;
    const createdDate = new Date(rec.tenant.createdAt);
    const createdTotalMonths =
      createdDate.getUTCFullYear() * 12 + createdDate.getUTCMonth();

    const firstMonth = Math.max(startTotalMonths, createdTotalMonths);

    for (let mTotal = firstMonth; mTotal <= endTotalMonths; mTotal++) {
      const yr = Math.floor(mTotal / 12);
      const mIdx = mTotal % 12;
      const period = `${yr}-${String(mIdx + 1).padStart(2, "0")}`;
      const key = `${rec.tenant.id}:${period}`;
      if (existingKeys.has(key)) continue;

      const issueDate = `${period}-01`;
      const dueDate = `${period}-15`;

      const lineItems: InvoiceLineItem[] = [
        {
          id: `li-plan-${rec.tenant.id}-${period}`,
          kind: "plan",
          description: `${rec.planName} Subscription (${period})`,
          quantity: 1,
          unitPrice: rec.basePlanUsd,
          recurring: true,
        },
        ...rec.addons.map((a, idx) => ({
          id: `li-addon-${rec.tenant.id}-${period}-${idx}`,
          kind: "addon" as const,
          description: a.label,
          quantity: 1,
          unitPrice: a.monthlyUsd,
          recurring: true,
        })),
      ];

      const totals = computeInvoiceTotals(lineItems, "USD");
      const isCurrentMonth = yr === currentYear && mIdx === currentMonthIndex;
      const status: InvoiceStatus = isCurrentMonth
        ? rec.paymentStatus === "past_due"
          ? "past_due"
          : rec.paymentStatus === "due"
          ? "open"
          : "paid"
        : "paid";

      const id = nextInvoiceId([...existingInvoices, ...generated], yr, mIdx, seqOffset);
      seqOffset += 1;
      existingKeys.add(key);

      generated.push({
        id,
        tenantId: rec.tenant.id,
        tenantName: rec.tenant.name,
        period,
        issueDate,
        dueDate,
        status,
        currency: "USD",
        lineItems,
        subtotal: totals.subtotal,
        tax: totals.tax,
        total: totals.total,
        source: "auto",
        locked: status === "paid",
        history: [
          {
            at: `${issueDate}T00:05:00Z`,
            actor: "Billing Scheduler",
            action: "invoice.auto_generated",
            to: status,
            note: `Snapshotted ${rec.planName} pricing for ${period}`,
          },
        ],
      });
    }
  }

  return generated;
}
