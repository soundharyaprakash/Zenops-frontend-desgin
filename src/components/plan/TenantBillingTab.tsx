"use client";

import React, { useEffect, useState } from "react";
import { Download, Receipt } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import {
  INVOICES_STORAGE_KEY,
  INVOICES_SYNC_EVENT,
} from "@/lib/platform/invoices-store";
import { getInvoiceTotal } from "@/lib/platform/invoice-helpers";
import type { Invoice } from "@/lib/platform/invoice-types";
import { formatMoney } from "@/lib/currency";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { openPrintableInvoice, readTenantInvoices } from "@/lib/plan/purchase-service";

interface TenantBillingTabProps {
  tenantId: string;
  tenantName: string;
}

export function TenantBillingTab({ tenantId, tenantName }: TenantBillingTabProps) {
  const { formatDateTime } = useTimezone();
  const [tenantInvoices, setTenantInvoices] = useState<Invoice[]>([]);

  useEffect(() => {
    const refresh = () => setTenantInvoices(readTenantInvoices(tenantId));
    refresh();
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === INVOICES_STORAGE_KEY) refresh();
    };
    window.addEventListener(INVOICES_SYNC_EVENT, refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(INVOICES_SYNC_EVENT, refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, [tenantId]);

  if (tenantInvoices.length === 0) {
    return (
      <EmptyState
        icon={<Receipt className="w-6 h-6" />}
        title="No invoices yet"
        description={`Invoices generated from plan upgrades or add-on purchases for ${tenantName} will appear here.`}
      />
    );
  }

  return (
    <Card className="bg-surface border border-border rounded-card shadow-card overflow-hidden">
      <div className="px-4 py-3 border-b border-border flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-default">Invoices</h3>
          <p className="text-xs text-muted">
            Billing ledger for {tenantName} ({tenantInvoices.length})
          </p>
        </div>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Invoice</TableHead>
            <TableHead>Period</TableHead>
            <TableHead>Issued</TableHead>
            <TableHead>Items</TableHead>
            <TableHead>Total</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tenantInvoices.map((inv) => {
            const total = getInvoiceTotal(inv);
            const variant =
              inv.status === "paid"
                ? "success"
                : inv.status === "past_due"
                  ? "danger"
                  : inv.status === "open"
                    ? "info"
                    : "neutral";
            return (
              <TableRow key={inv.id}>
                <TableCell className="font-mono font-semibold text-default">
                  {inv.id}
                </TableCell>
                <TableCell className="font-mono text-secondary">{inv.period}</TableCell>
                <TableCell className="text-xs text-secondary tabular-nums">
                  {inv.issueDate
                    ? formatDateTime(`${inv.issueDate}T00:00:00Z`, { dateOnly: true })
                    : "—"}
                </TableCell>
                <TableCell className="text-xs text-secondary">
                  {Array.isArray(inv.lineItems) ? inv.lineItems.length : 0}
                </TableCell>
                <TableCell className="font-mono font-semibold text-default tabular-nums">
                  {formatMoney(total, inv.currency)}
                </TableCell>
                <TableCell>
                  <Lozenge appearance="subtle" variant={variant} size="sm">
                    {inv.status}
                  </Lozenge>
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    leftIcon={<Download className="w-3.5 h-3.5" />}
                    onClick={() => openPrintableInvoice(inv)}
                  >
                    Download invoice
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}
