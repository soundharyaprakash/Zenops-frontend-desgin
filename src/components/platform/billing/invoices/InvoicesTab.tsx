"use client";

import React, { useState } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { useCMDB } from "@/context/cmdb-context";
import { useInvoices } from "@/lib/platform/invoices-store";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import { InvoicesTable } from "./InvoicesTable";
import { CreateInvoiceDialog } from "./CreateInvoiceDialog";
import { InvoiceDrawer } from "./InvoiceDrawer";

export function InvoicesTab() {
  const { showToast } = useCMDB();
  const { tenants } = usePlatformTenants();
  const {
    invoices,
    hydrated,
    createInvoice,
    updateInvoice,
    unlockInvoice,
    changeInvoiceStatus,
    sendInvoiceReminder,
    resetMockData,
  } = useInvoices();

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);

  const selectedInvoice =
    invoices.find((inv) => inv.id === selectedInvoiceId) || null;

  if (!hydrated) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-14 rounded-card" />
        <Skeleton className="h-64 rounded-card" />
      </div>
    );
  }

  return (
    <>
      <InvoicesTable
        invoices={invoices}
        tenants={tenants}
        onSelectInvoice={(inv) => setSelectedInvoiceId(inv.id)}
        onOpenCreate={() => setCreateOpen(true)}
        onRestoreMock={() => {
          resetMockData();
          showToast("info", "Mock invoices restored", "Rebuilt auto-generated invoice ledger.");
        }}
        onExportSuccess={(count) =>
          showToast("success", "Invoices exported", `${count} invoices exported to CSV.`)
        }
      />

      <CreateInvoiceDialog
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        tenants={tenants}
        existingInvoices={invoices}
        onCreate={(input) => {
          const created = createInvoice(input);
          showToast(
            "success",
            "Invoice created",
            `${created.id} for ${created.tenantName} (${created.currency}).`
          );
        }}
      />

      <InvoiceDrawer
        invoice={selectedInvoice}
        onClose={() => setSelectedInvoiceId(null)}
        onUpdate={(id, patch) => {
          updateInvoice(id, patch);
          showToast("success", "Invoice updated", `Saved changes to ${id}.`);
        }}
        onUnlock={(id, reason) => {
          unlockInvoice(id, reason);
          showToast("warning", "Invoice unlocked", `${id} unlocked for editing.`);
        }}
        onChangeStatus={(id, status, note) => {
          changeInvoiceStatus(id, status, note);
          showToast("success", "Invoice status updated", `${id} marked as ${status}.`);
        }}
        onSendReminder={(id) => {
          sendInvoiceReminder(id);
          showToast("success", "Reminder sent", `Sent payment reminder for ${id}.`);
        }}
      />
    </>
  );
}
