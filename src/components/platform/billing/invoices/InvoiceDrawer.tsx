"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  Edit3,
  History,
  Lock,
  Plus,
  Send,
  Trash2,
  Unlock,
} from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Lozenge } from "@/components/ui/Lozenge";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { formatMoney, SUPPORTED_CURRENCIES, type CurrencyCode } from "@/lib/currency";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import { resolveTenantDisplay } from "@/lib/platform/tenant-resolve";
import { computeInvoiceTotals, computeLineAmount, getInvoiceTotal } from "@/lib/platform/invoice-helpers";
import type {
  Invoice,
  InvoiceLineItem,
  InvoiceLineKind,
  InvoiceStatus,
} from "@/lib/platform/invoice-types";
import { getInvoiceStatusBadgeProps } from "./InvoicesTable";

interface InvoiceDrawerProps {
  invoice: Invoice | null;
  onClose: () => void;
  onUpdate: (
    invoiceId: string,
    patch: {
      issueDate?: string;
      dueDate: string;
      currency: CurrencyCode;
      lineItems: InvoiceLineItem[];
      notes?: string;
      note?: string;
    }
  ) => void;
  onUnlock: (invoiceId: string, reason: string) => void;
  onChangeStatus: (invoiceId: string, status: InvoiceStatus, note?: string) => void;
  onSendReminder: (invoiceId: string) => void;
}

export function InvoiceDrawer({
  invoice,
  onClose,
  onUpdate,
  onUnlock,
  onChangeStatus,
  onSendReminder,
}: InvoiceDrawerProps) {
  const { formatDisplayMoney, displayCurrency } = useDisplayCurrency();
  const { formatDateTime } = useTimezone();
  const { tenants } = usePlatformTenants();

  const [editing, setEditing] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [issueDate, setIssueDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("USD");
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([]);
  const [notes, setNotes] = useState("");
  const [editNote, setEditNote] = useState("");

  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockReason, setUnlockReason] = useState("");
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const [confirmStatus, setConfirmStatus] = useState<"paid" | "void" | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (invoice) {
      setEditing(false);
      setIssueDate(invoice.issueDate || "");
      setDueDate(invoice.dueDate || "");
      setCurrency(invoice.currency || "USD");
      setLineItems(
        Array.isArray(invoice.lineItems) ? invoice.lineItems.map((l) => ({ ...l })) : []
      );
      setNotes(invoice.notes || "");
      setEditNote("");
      setUnlockOpen(false);
      setUnlockReason("");
      setUnlockError(null);
      setConfirmStatus(null);
    }
  }, [invoice]);

  if (!invoice) return null;

  const badge = getInvoiceStatusBadgeProps(invoice.status);
  const liveTotals = computeInvoiceTotals(lineItems, currency);

  const handleSaveEdit = () => {
    onUpdate(invoice.id, {
      issueDate,
      dueDate,
      currency,
      lineItems,
      notes,
      note: editNote,
    });
    setEditing(false);
  };

  const handleConfirmUnlock = () => {
    if (unlockReason.trim().length < 3) {
      setUnlockError("Reason is required to unlock a paid invoice.");
      return;
    }
    onUnlock(invoice.id, unlockReason);
    setUnlockOpen(false);
    setEditing(true);
  };

  const tenantInfo = resolveTenantDisplay(invoice.tenantId, tenants, invoice.tenantName);

  return (
    <>
      <Drawer
        isOpen={Boolean(invoice)}
        onClose={onClose}
        title={invoice.id}
        description={`${tenantInfo.name} · Period ${invoice.period}`}
        size="xl"
      >
        <div className="space-y-5">
          {/* Header Status & Tenant Link */}
          <div className="p-4 rounded-card bg-sunken/60 border border-border flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <Lozenge appearance="subtle" variant={badge.variant} size="sm">
                {badge.label}
              </Lozenge>
              <Lozenge
                appearance="subtle"
                variant={invoice.source === "manual" ? "discovery" : "neutral"}
                size="sm"
              >
                {invoice.source}
              </Lozenge>
              {invoice.locked && (
                <Lozenge appearance="subtle" variant="neutral" size="sm">
                  <Lock className="w-3 h-3 mr-1 inline" />
                  Locked
                </Lozenge>
              )}
            </div>

            {tenantInfo.exists ? (
              <Link
                href={`/platform/tenants/${tenantInfo.id}`}
                onClick={onClose}
                className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1"
              >
                {tenantInfo.name}
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <span className="text-xs font-semibold text-default">
                {tenantInfo.name}
              </span>
            )}
          </div>

          {/* Action Bar */}
          {invoice.status !== "void" && (
            <div className="flex flex-wrap items-center gap-2">
              {invoice.locked ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<Unlock className="w-3.5 h-3.5" />}
                  onClick={() => {
                    setUnlockError(null);
                    setUnlockReason("");
                    setUnlockOpen(true);
                  }}
                >
                  Unlock for edit
                </Button>
              ) : !editing ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                  onClick={() => setEditing(true)}
                >
                  Edit invoice
                </Button>
              ) : null}

              {invoice.status === "draft" && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => onChangeStatus(invoice.id, "open", "Issued invoice")}
                >
                  Mark Open
                </Button>
              )}

              {invoice.status === "open" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    onChangeStatus(invoice.id, "past_due", "Marked past due")
                  }
                >
                  Mark Past Due
                </Button>
              )}

              {(invoice.status === "open" || invoice.status === "past_due") && (
                <>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                    onClick={() => setConfirmStatus("paid")}
                  >
                    Mark Paid
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<Send className="w-3.5 h-3.5" />}
                    onClick={() => onSendReminder(invoice.id)}
                  >
                    Send reminder
                  </Button>
                </>
              )}

              <Button
                type="button"
                variant="danger"
                size="sm"
                leftIcon={<Ban className="w-3.5 h-3.5" />}
                onClick={() => setConfirmStatus("void")}
              >
                Void
              </Button>
            </div>
          )}

          {/* Edit Mode or Read-only Line Items */}
          {editing ? (
            <div className="p-4 rounded-card bg-surface border border-primary/40 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Input
                  label="Issue Date"
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                />
                <Input
                  label="Due Date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
                <Select
                  label="Currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-default">Line Items</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<Plus className="w-3 h-3" />}
                    onClick={() =>
                      setLineItems((prev) => [
                        ...prev,
                        {
                          id: `li-${Date.now()}`,
                          kind: "one_off",
                          description: "Adjustment",
                          quantity: 1,
                          unitPrice: 0,
                          recurring: false,
                        },
                      ])
                    }
                  >
                    Add row
                  </Button>
                </div>

                {lineItems.map((item) => (
                  <div
                    key={item.id}
                    className="grid grid-cols-12 gap-2 items-center text-xs"
                  >
                    <div className="col-span-3">
                      <Select
                        value={item.kind}
                        onChange={(e) =>
                          setLineItems((prev) =>
                            prev.map((l) =>
                              l.id === item.id
                                ? { ...l, kind: e.target.value as InvoiceLineKind }
                                : l
                            )
                          )
                        }
                      >
                        <option value="plan">Plan</option>
                        <option value="addon">Add-on</option>
                        <option value="one_off">One-off</option>
                        <option value="discount">Discount</option>
                      </Select>
                    </div>
                    <div className="col-span-4">
                      <Input
                        value={item.description}
                        onChange={(e) =>
                          setLineItems((prev) =>
                            prev.map((l) =>
                              l.id === item.id ? { ...l, description: e.target.value } : l
                            )
                          )
                        }
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        type="number"
                        min={1}
                        value={item.quantity}
                        onChange={(e) =>
                          setLineItems((prev) =>
                            prev.map((l) =>
                              l.id === item.id
                                ? { ...l, quantity: Math.max(1, Number(e.target.value) || 1) }
                                : l
                            )
                          )
                        }
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        type="number"
                        min={0}
                        value={item.unitPrice}
                        onChange={(e) =>
                          setLineItems((prev) =>
                            prev.map((l) =>
                              l.id === item.id
                                ? { ...l, unitPrice: Math.max(0, Number(e.target.value) || 0) }
                                : l
                            )
                          )
                        }
                      />
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <button
                        type="button"
                        disabled={lineItems.length <= 1}
                        onClick={() =>
                          setLineItems((prev) => prev.filter((l) => l.id !== item.id))
                        }
                        className="p-1 text-muted hover:text-danger disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Invoice notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional customer-facing notes..."
                />
                <Input
                  label="Edit audit note"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Reason for adjustment..."
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-border text-xs">
                <span className="font-mono font-bold text-default tabular-nums">
                  New Total: {formatMoney(liveTotals.total, currency)}
                  {currency === "INR" && " (incl. 18% GST)"}
                </span>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    leftIcon={<Check className="w-3.5 h-3.5" />}
                    onClick={handleSaveEdit}
                  >
                    Save Changes
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-card border border-border bg-surface overflow-hidden">
              <div className="px-4 py-2.5 bg-sunken/60 border-b border-border flex items-center justify-between text-xs">
                <span className="font-semibold text-default">Line Items</span>
                <span className="font-mono text-muted tabular-nums">
                  Issue: {invoice.issueDate} · Due: {invoice.dueDate}
                  {invoice.paidDate ? ` · Paid: ${invoice.paidDate}` : ""}
                </span>
              </div>
              <div className="divide-y divide-border/60">
                {(Array.isArray(invoice.lineItems) ? invoice.lineItems : []).map((item) => (
                  <div
                    key={item.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-medium text-default">{item.description}</p>
                      <p className="text-[11px] text-muted">
                        {item.kind} · qty {item.quantity} ×{" "}
                        {formatMoney(item.unitPrice, invoice.currency)}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-default tabular-nums">
                      {formatMoney(computeLineAmount(item), invoice.currency)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="px-4 py-3 bg-sunken/40 border-t border-border space-y-1 text-xs">
                <div className="flex justify-between text-secondary">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(Number(invoice.subtotal) || 0, invoice.currency || "USD")}
                  </span>
                </div>
                <div className="flex justify-between text-secondary">
                  <span>GST {invoice.currency === "INR" ? "(18%)" : "(0%)"}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(Number(invoice.tax) || 0, invoice.currency || "USD")}
                  </span>
                </div>
                <div className="pt-1 border-t border-border flex justify-between font-bold text-sm text-default">
                  <span>Total ({invoice.currency || "USD"})</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(getInvoiceTotal(invoice), invoice.currency || "USD")}
                    {(invoice.currency || "USD") !== displayCurrency && (
                      <span className="ml-2 text-xs font-normal text-muted">
                        ({formatDisplayMoney(getInvoiceTotal(invoice), invoice.currency || "USD").formatted})
                      </span>
                    )}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Notes (if any) */}
          {!editing && invoice.notes && (
            <div className="p-3.5 rounded-card bg-sunken/40 border border-border text-xs space-y-1">
              <p className="font-semibold text-default">Notes</p>
              <p className="text-secondary leading-relaxed">{invoice.notes}</p>
            </div>
          )}

          {/* Full History Log */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              Invoice History ({(Array.isArray(invoice.history) ? invoice.history : []).length})
            </h3>
            <div className="divide-y divide-border/60 border border-border rounded-card bg-surface">
              {(Array.isArray(invoice.history) ? invoice.history : []).map((h, idx) => (
                <div
                  key={`${h.at}-${idx}`}
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <div>
                    <p className="font-semibold text-default">
                      {h.action} · <span className="font-normal text-secondary">{h.actor}</span>
                    </p>
                    {(h.from || h.to || h.note) && (
                      <p className="text-[11px] text-muted">
                        {h.from && h.to ? `${h.from} → ${h.to} · ` : ""}
                        {h.note}
                      </p>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-muted tabular-nums shrink-0">
                    {mounted ? formatDateTime(h.at) : h.at}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Drawer>

      {/* Unlock Paid Invoice Modal */}
      <Modal isOpen={unlockOpen} onClose={() => setUnlockOpen(false)} size="sm">
        <ModalHeader
          title="Unlock paid invoice for edit?"
          subtitle={`${invoice.id} · Logged in invoice history & platform audit`}
          onClose={() => setUnlockOpen(false)}
        />
        <ModalBody className="space-y-2.5">
          {unlockError && <p className="text-xs text-danger">{unlockError}</p>}
          <Input
            label="Reason for unlocking (required)"
            value={unlockReason}
            onChange={(e) => setUnlockReason(e.target.value)}
            placeholder="e.g. Correcting billing tax ID or credit note"
          />
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setUnlockOpen(false)}>
            Cancel
          </Button>
          <Button type="button" variant="danger" onClick={handleConfirmUnlock}>
            Unlock Invoice
          </Button>
        </ModalFooter>
      </Modal>

      {/* Status Confirm Modal (Paid / Void) */}
      <Modal
        isOpen={Boolean(confirmStatus)}
        onClose={() => setConfirmStatus(null)}
        size="sm"
      >
        <ModalHeader
          title={
            confirmStatus === "void"
              ? `Void invoice ${invoice.id}?`
              : `Mark ${invoice.id} as Paid?`
          }
          subtitle={`${tenantInfo.name} · ${formatMoney(getInvoiceTotal(invoice), invoice.currency)}`}
          onClose={() => setConfirmStatus(null)}
        />
        <ModalBody className="text-xs text-secondary">
          {confirmStatus === "void"
            ? "Voiding permanently cancels this invoice and cannot be undone."
            : "Marking an invoice as Paid locks it against further edits."}
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setConfirmStatus(null)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant={confirmStatus === "void" ? "danger" : "primary"}
            onClick={() => {
              if (!confirmStatus) return;
              onChangeStatus(
                invoice.id,
                confirmStatus,
                confirmStatus === "void" ? "Voided by Platform Admin" : "Payment settled"
              );
              setConfirmStatus(null);
            }}
          >
            Confirm
          </Button>
        </ModalFooter>
      </Modal>
    </>
  );
}
