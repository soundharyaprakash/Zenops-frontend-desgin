import type { CurrencyCode } from "@/lib/currency";

export type InvoiceStatus = "draft" | "open" | "paid" | "past_due" | "void";

export type InvoiceLineKind = "plan" | "addon" | "one_off" | "discount";

export type InvoiceSource = "auto" | "manual";

export interface InvoiceLineItem {
  id: string;
  kind: InvoiceLineKind;
  description: string;
  quantity: number;
  unitPrice: number;
  recurring: boolean;
}

export interface InvoiceHistoryEntry {
  at: string;
  actor: string;
  action: string;
  from?: string;
  to?: string;
  note?: string;
}

export interface Invoice {
  id: string;
  tenantId: string;
  tenantName: string;
  period: string; // YYYY-MM
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  paidDate?: string; // YYYY-MM-DD
  status: InvoiceStatus;
  currency: CurrencyCode;
  lineItems: InvoiceLineItem[];
  subtotal: number;
  tax: number;
  total: number;
  notes?: string;
  source: InvoiceSource;
  history: InvoiceHistoryEntry[];
  locked: boolean;
}
