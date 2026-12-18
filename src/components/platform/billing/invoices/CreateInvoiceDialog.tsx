"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { formatMoney, SUPPORTED_CURRENCIES, type CurrencyCode } from "@/lib/currency";
import { computeInvoiceTotals, computeLineAmount } from "@/lib/platform/invoice-helpers";
import type { CreateInvoiceInput } from "@/lib/platform/invoices-store";
import type { Invoice, InvoiceLineItem, InvoiceLineKind } from "@/lib/platform/invoice-types";
import type { Tenant } from "@/lib/platform/types";

interface CreateInvoiceDialogProps {
  isOpen: boolean;
  onClose: () => void;
  tenants: Tenant[];
  existingInvoices: Invoice[];
  onCreate: (input: CreateInvoiceInput) => void;
}

function makeEmptyLine(idx: number): InvoiceLineItem {
  return {
    id: `line-${Date.now()}-${idx}`,
    kind: "one_off",
    description: "",
    quantity: 1,
    unitPrice: 0,
    recurring: false,
  };
}

export function CreateInvoiceDialog({
  isOpen,
  onClose,
  tenants,
  existingInvoices,
  onCreate,
}: CreateInvoiceDialogProps) {
  const [tenantId, setTenantId] = useState("");
  const [period, setPeriod] = useState("2026-12");
  const [issueDate, setIssueDate] = useState("2026-12-18");
  const [dueDate, setDueDate] = useState("2027-01-02");
  const [currency, setCurrency] = useState<CurrencyCode>("USD");
  const [status, setStatus] = useState<"draft" | "open">("open");
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([makeEmptyLine(1)]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const now = new Date();
    const yr = now.getFullYear();
    const mo = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const due = new Date(now.getTime() + 15 * 86400000);
    const dueStr = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(
      due.getDate()
    ).padStart(2, "0")}`;

    setTenantId(tenants[0]?.id || "");
    setPeriod(`${yr}-${mo}`);
    setIssueDate(`${yr}-${mo}-${dd}`);
    setDueDate(dueStr);
    setCurrency("USD");
    setStatus("open");
    setLineItems([makeEmptyLine(1)]);
    setNote("");
    setError(null);
    setConfirmDuplicate(false);
  }, [isOpen, tenants]);

  const selectedTenant = tenants.find((t) => t.id === tenantId) || null;
  const hasDuplicate = useMemo(
    () =>
      Boolean(
        tenantId &&
          period &&
          existingInvoices.some(
            (inv) =>
              inv.tenantId === tenantId &&
              inv.period === period &&
              inv.status !== "void"
          )
      ),
    [existingInvoices, tenantId, period]
  );

  const totals = useMemo(
    () => computeInvoiceTotals(lineItems, currency),
    [lineItems, currency]
  );

  const updateLine = (id: string, patch: Partial<InvoiceLineItem>) => {
    setLineItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const removeLine = (id: string) => {
    setLineItems((prev) => (prev.length <= 1 ? prev : prev.filter((i) => i.id !== id)));
  };

  const submitFinal = (targetStatus: "draft" | "open" = status) => {
    if (!selectedTenant) return;
    onCreate({
      tenantId: selectedTenant.id,
      tenantName: selectedTenant.name,
      period,
      issueDate,
      dueDate,
      currency,
      status: targetStatus,
      lineItems,
      note,
    });
    setConfirmDuplicate(false);
    onClose();
  };

  const handleSubmit = (
    e: React.FormEvent,
    targetStatus: "draft" | "open" = status
  ) => {
    e.preventDefault();
    setError(null);
    setStatus(targetStatus);
    if (!selectedTenant) {
      setError("Please select a tenant.");
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(period)) {
      setError("Period must be in YYYY-MM format.");
      return;
    }
    if (!issueDate || !dueDate || dueDate < issueDate) {
      setError("Due date must be on or after the issue date.");
      return;
    }
    if (lineItems.some((l) => !l.description.trim())) {
      setError("Every line item requires a description.");
      return;
    }
    if (lineItems.some((l) => !Number.isFinite(l.quantity) || l.quantity <= 0)) {
      setError("Quantity must be greater than 0.");
      return;
    }
    if (totals.subtotal < 0 || totals.total < 0) {
      setError("Invoice total cannot be negative.");
      return;
    }

    if (hasDuplicate) {
      setConfirmDuplicate(true);
      return;
    }
    submitFinal(targetStatus);
  };

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} size="2xl">
        <ModalHeader
          title="Create Manual Invoice"
          subtitle="Generate a custom or one-off invoice with automatic INR GST calculation."
          onClose={onClose}
        />

        <form onSubmit={handleSubmit}>
          <ModalBody className="space-y-4">
            {error && (
              <div className="p-3 rounded-input bg-danger-bg border border-danger/30 text-xs text-danger flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {hasDuplicate && (
              <div className="p-3 rounded-input bg-warning-bg/60 border border-warning/40 text-xs text-default flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
                <span>
                  An invoice already exists for <strong>{selectedTenant?.name}</strong> in{" "}
                  <strong className="font-mono">{period}</strong>. Creating another will require
                  confirmation.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Select
                label="Tenant"
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>

              <Input
                label="Billing Period (YYYY-MM)"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                placeholder="2026-12"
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
                label="Initial Status"
                value={status}
                onChange={(e) => setStatus(e.target.value as "draft" | "open")}
              >
                <option value="open">Open (Issued)</option>
                <option value="draft">Draft</option>
              </Select>
            </div>

            {/* Dynamic Line Items Editor */}
            <div className="space-y-2.5 pt-2 border-t border-border">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted">
                  Line Items
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<Plus className="w-3.5 h-3.5" />}
                  onClick={() =>
                    setLineItems((prev) => [...prev, makeEmptyLine(prev.length + 1)])
                  }
                >
                  Add line
                </Button>
              </div>

              <div className="space-y-2">
                {lineItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-card bg-sunken/50 border border-border grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                  >
                    <div className="sm:col-span-2">
                      <Select
                        value={item.kind}
                        onChange={(e) =>
                          updateLine(item.id, { kind: e.target.value as InvoiceLineKind })
                        }
                        aria-label="Line item kind"
                      >
                        <option value="plan">Plan</option>
                        <option value="addon">Add-on</option>
                        <option value="one_off">One-off</option>
                        <option value="discount">Discount (-)</option>
                      </Select>
                    </div>

                    <div className="sm:col-span-4">
                      <Input
                        value={item.description}
                        onChange={(e) => updateLine(item.id, { description: e.target.value })}
                        placeholder="Line description..."
                        aria-label="Line item description"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        min={1}
                        value={item.quantity}
                        onChange={(e) =>
                          updateLine(item.id, { quantity: Math.max(1, Number(e.target.value) || 1) })
                        }
                        aria-label="Quantity"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={item.unitPrice}
                        onChange={(e) =>
                          updateLine(item.id, {
                            unitPrice: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        aria-label="Unit price"
                      />
                    </div>

                    <div className="sm:col-span-2 flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1 text-[11px] text-secondary cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.recurring}
                          onChange={(e) =>
                            updateLine(item.id, { recurring: e.target.checked })
                          }
                          className="rounded border-border-strong"
                        />
                        Rec
                      </label>
                      <span className="font-mono text-xs font-semibold text-default tabular-nums">
                        {formatMoney(computeLineAmount(item), currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeLine(item.id)}
                        disabled={lineItems.length <= 1}
                        className="p-1 text-muted hover:text-danger disabled:opacity-40"
                        aria-label="Remove line"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Totals + Note */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border items-start">
              <Input
                label="Internal Note (optional)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Custom enterprise onboarding fee"
              />

              <div className="p-3.5 rounded-card bg-sunken/60 border border-border space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-secondary">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(totals.subtotal, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-secondary">
                  <span>GST {currency === "INR" ? "(18%)" : "(0% — non-INR)"}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(totals.tax, currency)}
                  </span>
                </div>
                <div className="pt-1.5 border-t border-border flex items-center justify-between text-sm font-bold text-default">
                  <span>Total ({currency})</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(totals.total, currency)}
                  </span>
                </div>
              </div>
            </div>
          </ModalBody>

          <ModalFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={(e) => handleSubmit(e, "draft")}
            >
              Save as Draft
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={(e) => handleSubmit(e, "open")}
            >
              Create as Open
            </Button>
          </ModalFooter>
        </form>
      </Modal>

      {/* Duplicate tenant+period Confirm */}
      <Modal
        isOpen={confirmDuplicate}
        onClose={() => setConfirmDuplicate(false)}
        size="sm"
      >
        <ModalHeader
          title="Duplicate tenant & period"
          subtitle={`${selectedTenant?.name} already has an invoice for ${period}.`}
          onClose={() => setConfirmDuplicate(false)}
        />
        <ModalBody className="text-xs text-secondary">
          Proceed to create an additional manual invoice for this billing period?
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setConfirmDuplicate(false)}>
            Cancel
          </Button>
          <Button type="button" variant="primary" onClick={() => submitFinal(status)}>
            Create Anyway
          </Button>
        </ModalFooter>
      </Modal>
    </>
  );
}
