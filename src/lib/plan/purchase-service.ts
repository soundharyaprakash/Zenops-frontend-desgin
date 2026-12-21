import { safeGetJson, safeSetJson } from "@/lib/storage";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import { formatDateKeyInTimeZone } from "../timezone/timezone";
import type { Invoice } from "@/lib/platform/invoice-types";
import {
  listStoredInvoices,
  recordPaidSelfServeInvoice,
} from "@/lib/platform/invoices-store";
import { getInvoiceTotal } from "@/lib/platform/invoice-helpers";
import {
  grantTenantFeatureOverride,
  upgradeTenantPlan,
} from "@/lib/platform/tenants-store";
import {
  buildCheckoutLineItems,
  type CheckoutOrder,
} from "./checkout-helpers";

export const PLAN_ORDERS_STORAGE_KEY = "zenops_plan_orders_v1";

export interface ProcessedPlanOrder {
  orderId: string;
  tenantId: string;
  invoiceNumber: string;
  status: "invoice_created" | "completed";
}

function readProcessedOrders(): ProcessedPlanOrder[] {
  const raw = safeGetJson<ProcessedPlanOrder[] | null>(
    PLAN_ORDERS_STORAGE_KEY,
    null
  );
  return Array.isArray(raw) ? raw : [];
}

function upsertProcessedOrder(entry: ProcessedPlanOrder): void {
  const current = readProcessedOrders();
  const filtered = current.filter((o) => o.orderId !== entry.orderId);
  safeSetJson(PLAN_ORDERS_STORAGE_KEY, [entry, ...filtered]);
}

export function readTenantInvoices(tenantId: string): Invoice[] {
  if (!tenantId) return [];
  return listStoredInvoices().filter((inv) => inv.tenantId === tenantId);
}

export function createOrderId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  }
  return `ORD-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 9000 + 1000)}`;
}

export function completePurchase(
  orderId: string,
  order: CheckoutOrder,
  ctx: {
    tenantId: string;
    tenantName: string;
    currency: CurrencyCode;
    convertFromUsd: (usd: number) => number;
    convertAny?: (amount: number, from: CurrencyCode, to: CurrencyCode) => number;
  }
): { invoice: Invoice; alreadyProcessed: boolean } {
  const existing = readProcessedOrders().find((o) => o.orderId === orderId);

  if (existing && existing.status === "completed") {
    const found = listStoredInvoices().find(
      (inv) => inv.id === existing.invoiceNumber
    );
    if (found) {
      return { invoice: found, alreadyProcessed: true };
    }
  }

  let invoice: Invoice | undefined;
  if (existing && existing.status === "invoice_created") {
    invoice = listStoredInvoices().find(
      (inv) => inv.id === existing.invoiceNumber
    );
  }

  if (!invoice) {
    const now = new Date();
    const todayIso = formatDateKeyInTimeZone(now, "UTC");
    const period = todayIso.slice(0, 7);
    const pricing = buildCheckoutLineItems(
      order,
      ctx.currency,
      ctx.convertFromUsd,
      ctx.convertAny
    );

    invoice = recordPaidSelfServeInvoice({
      tenantId: ctx.tenantId,
      tenantName: ctx.tenantName,
      period,
      issueDate: todayIso,
      dueDate: todayIso,
      currency: ctx.currency,
      lineItems: pricing.lineItems,
      note:
        order.kind === "upgrade"
          ? `Self-serve upgrade: ${order.fromPlanName} -> ${order.toPlanName}`
          : order.kind === "quote"
            ? `Custom quote (${order.requestId}): ${order.title}`
            : `Self-serve add-on activation: ${order.featureName}`,
    });

    upsertProcessedOrder({
      orderId,
      tenantId: ctx.tenantId,
      invoiceNumber: invoice.id,
      status: "invoice_created",
    });
  }

  // Activate plan or add-on
  if (order.kind === "upgrade") {
    upgradeTenantPlan(ctx.tenantId, order.toPlan, true);
  } else if (order.kind === "quote") {
    if (order.targetPlan) {
      upgradeTenantPlan(ctx.tenantId, order.targetPlan, true);
    } else if (order.featureKey) {
      grantTenantFeatureOverride(
        ctx.tenantId,
        order.featureKey,
        `Activated via quote checkout (${invoice.id})`
      );
    }
  } else {
    grantTenantFeatureOverride(
      ctx.tenantId,
      order.featureKey,
      `Activated via self-serve checkout (${invoice.id})`
    );
  }

  upsertProcessedOrder({
    orderId,
    tenantId: ctx.tenantId,
    invoiceNumber: invoice.id,
    status: "completed",
  });

  return { invoice, alreadyProcessed: false };
}

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function openPrintableInvoice(invoice: Invoice): boolean {
  if (typeof window === "undefined") return false;
  const win = window.open("", "_blank", "width=820,height=900");
  if (!win) return false;

  const total = getInvoiceTotal(invoice);
  const rowsHtml = (invoice.lineItems || [])
    .map(
      (li) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">${escapeHtml(li.description)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-variant-numeric:tabular-nums;">${li.quantity}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${escapeHtml(formatMoney(li.unitPrice * li.quantity, invoice.currency))}</td>
      </tr>`
    )
    .join("");

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Invoice ${escapeHtml(invoice.id)}</title>
  <style>
    body { font-family: Inter, system-ui, -apple-system, sans-serif; color: #0f172a; margin: 36px; }
    .header { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #e2e8f0; padding-bottom:16px; margin-bottom:24px; }
    .badge { display:inline-block; padding:4px 10px; border-radius:999px; font-size:12px; font-weight:700; text-transform:uppercase; background:#dcfce7; color:#166534; }
    table { width:100%; border-collapse:collapse; margin-top:16px; }
    th { text-align:left; padding:10px 12px; background:#f8fafc; border-bottom:1px solid #cbd5e1; font-size:12px; text-transform:uppercase; color:#475569; }
    .totals { margin-top:20px; margin-left:auto; width:280px; font-size:14px; }
    .totals-row { display:flex; justify-content:space-between; padding:6px 0; }
    .totals-total { font-weight:700; font-size:16px; border-top:2px solid #0f172a; padding-top:10px; margin-top:6px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 style="margin:0;font-size:22px;">ZenOps Invoice</h1>
      <p style="margin:4px 0 0;color:#475569;font-size:13px;">Organization: <strong>${escapeHtml(invoice.tenantName)}</strong> (${escapeHtml(invoice.tenantId)})</p>
      <p style="margin:4px 0 0;color:#475569;font-size:13px;">Period: ${escapeHtml(invoice.period)} · Issued: ${escapeHtml(invoice.issueDate)}</p>
    </div>
    <div style="text-align:right;">
      <div style="font-family:monospace;font-size:16px;font-weight:700;margin-bottom:6px;">${escapeHtml(invoice.id)}</div>
      <span class="badge">${escapeHtml(invoice.status)}</span>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Description</th>
        <th style="text-align:right;">Qty</th>
        <th style="text-align:right;">Amount</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="totals">
    <div class="totals-row"><span>Subtotal</span><span style="font-family:monospace;">${escapeHtml(formatMoney(invoice.subtotal, invoice.currency))}</span></div>
    <div class="totals-row"><span>Tax / GST</span><span style="font-family:monospace;">${escapeHtml(formatMoney(invoice.tax, invoice.currency))}</span></div>
    <div class="totals-row totals-total"><span>Total</span><span style="font-family:monospace;">${escapeHtml(formatMoney(total, invoice.currency))}</span></div>
  </div>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
  return true;
}
