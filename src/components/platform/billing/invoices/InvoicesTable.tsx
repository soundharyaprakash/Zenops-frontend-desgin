"use client";

import React, { useMemo, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Lozenge } from "@/components/ui/Lozenge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { getInvoiceTotal } from "@/lib/platform/invoice-helpers";
import { resolveTenantDisplay } from "@/lib/platform/tenant-resolve";
import type { Invoice, InvoiceStatus } from "@/lib/platform/invoice-types";
import type { Tenant } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

interface InvoicesTableProps {
  invoices: Invoice[];
  tenants: Tenant[];
  onSelectInvoice: (invoice: Invoice) => void;
  onOpenCreate: () => void;
  onRestoreMock: () => void;
  onExportSuccess: (count: number) => void;
}

const STATUS_PILLS: Array<{ value: "all" | InvoiceStatus; label: string }> = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "paid", label: "Paid" },
  { value: "past_due", label: "Past due" },
  { value: "draft", label: "Draft" },
  { value: "void", label: "Void" },
];

type SortKey = "id" | "period" | "dueDate" | "total";

const PAGE_SIZE = 10;

export function getInvoiceStatusBadgeProps(status: InvoiceStatus): {
  label: string;
  variant: "neutral" | "info" | "success" | "danger";
} {
  switch (status) {
    case "draft":
      return { label: "Draft", variant: "neutral" };
    case "open":
      return { label: "Open", variant: "info" };
    case "paid":
      return { label: "Paid", variant: "success" };
    case "past_due":
      return { label: "Past due", variant: "danger" };
    case "void":
      return { label: "Void", variant: "neutral" };
    default:
      return { label: String(status || "Open"), variant: "neutral" };
  }
}

export function InvoicesTable({
  invoices,
  tenants,
  onSelectInvoice,
  onOpenCreate,
  onRestoreMock,
  onExportSuccess,
}: InvoicesTableProps) {
  const { formatDisplayMoney } = useDisplayCurrency();
  const { formatDateTime } = useTimezone();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | InvoiceStatus>("all");
  const [tenantFilter, setTenantFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("period");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);

  const periods = useMemo(() => {
    const set = new Set<string>();
    invoices.forEach((inv) => set.add(inv.period));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [invoices]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = invoices.filter((inv) => {
      if (statusFilter !== "all" && inv.status !== statusFilter) return false;
      if (tenantFilter !== "all" && inv.tenantId !== tenantFilter) return false;
      if (periodFilter !== "all" && inv.period !== periodFilter) return false;
      if (q) {
        const tenantName = resolveTenantDisplay(inv.tenantId, tenants, inv.tenantName).name;
        const hay = `${inv.id} ${tenantName} ${inv.period} ${inv.source}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "id") cmp = (a.id || "").localeCompare(b.id || "");
      else if (sortKey === "period") cmp = (a.period || "").localeCompare(b.period || "");
      else if (sortKey === "dueDate") cmp = (a.dueDate || "").localeCompare(b.dueDate || "");
      else cmp = getInvoiceTotal(a) - getInvoiceTotal(b);
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [invoices, search, statusFilter, tenantFilter, periodFilter, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleExportCsv = () => {
    const headers = [
      "Invoice No",
      "Tenant",
      "Period",
      "Issue Date",
      "Due Date",
      "Currency",
      "Subtotal",
      "Tax",
      "Total",
      "Status",
      "Source",
    ];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = filtered.map((inv) =>
      [
        inv.id,
        inv.tenantName,
        inv.period,
        inv.issueDate,
        inv.dueDate,
        inv.currency,
        inv.subtotal ?? 0,
        inv.tax ?? 0,
        getInvoiceTotal(inv),
        inv.status,
        inv.source,
      ]
        .map(esc)
        .join(",")
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "zenops-platform-invoices.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onExportSuccess(filtered.length);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="p-3.5 rounded-card bg-surface border border-border shadow-card space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
            <div className="w-full sm:w-64">
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search invoice no, tenant..."
                leftIcon={<Search className="w-4 h-4" />}
                aria-label="Search invoices"
              />
            </div>

            <div
              className="inline-flex items-center p-1 rounded-button-sm bg-sunken border border-border overflow-x-auto"
              role="group"
              aria-label="Filter invoices by status"
            >
              {STATUS_PILLS.map((pill) => {
                const active = statusFilter === pill.value;
                return (
                  <button
                    key={pill.value}
                    type="button"
                    onClick={() => {
                      setStatusFilter(pill.value);
                      setPage(1);
                    }}
                    className={cn(
                      "px-2.5 py-1 rounded-[7px] text-xs font-medium transition-colors whitespace-nowrap",
                      active
                        ? "bg-surface text-default shadow-subtle font-semibold"
                        : "text-secondary hover:text-default"
                    )}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="w-44">
              <Select
                value={tenantFilter}
                onChange={(e) => {
                  setTenantFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter invoices by tenant"
              >
                <option value="all">All tenants</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="w-32">
              <Select
                value={periodFilter}
                onChange={(e) => {
                  setPeriodFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter invoices by period"
              >
                <option value="all">All periods</option>
                {periods.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Download className="w-3.5 h-3.5" />}
              onClick={handleExportCsv}
            >
              Export CSV
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              onClick={onOpenCreate}
            >
              Create invoice
            </Button>

            <Popover.Root>
              <Popover.Trigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Invoice table options"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="end"
                  sideOffset={4}
                  className="z-50 w-48 rounded-card bg-surface border border-border shadow-dropdown p-1.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => setRestoreConfirmOpen(true)}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-button-sm text-secondary hover:text-default hover:bg-sunken transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore mock data
                  </button>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          </div>
        </div>
      </div>

      {/* Empty / Filtered-Empty / Table */}
      {invoices.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-5 h-5" />}
          title="No invoices generated yet"
          description="Create a manual invoice or restore mock invoices for active tenants."
          action={
            <Button type="button" variant="primary" size="sm" onClick={onOpenCreate}>
              Create invoice
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-5 h-5" />}
          title="No invoices match your filters"
          description="Clear search, status, tenant, or period filters."
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch("");
                setStatusFilter("all");
                setTenantFilter("all");
                setPeriodFilter("all");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort("id")}
                    className="inline-flex items-center gap-1 hover:text-default"
                  >
                    Invoice No <ArrowUpDown className="w-3 h-3" />
                  </button>
                </TableHead>
                <TableHead className="px-4 py-2.5">Tenant</TableHead>
                <TableHead className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort("period")}
                    className="inline-flex items-center gap-1 hover:text-default"
                  >
                    Period <ArrowUpDown className="w-3 h-3" />
                  </button>
                </TableHead>
                <TableHead className="px-4 py-2.5">Issue Date</TableHead>
                <TableHead className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort("dueDate")}
                    className="inline-flex items-center gap-1 hover:text-default"
                  >
                    Due Date <ArrowUpDown className="w-3 h-3" />
                  </button>
                </TableHead>
                <TableHead className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort("total")}
                    className="inline-flex items-center gap-1 hover:text-default"
                  >
                    Amount <ArrowUpDown className="w-3 h-3" />
                  </button>
                </TableHead>
                <TableHead className="px-4 py-2.5">Status</TableHead>
                <TableHead className="px-4 py-2.5 text-right">Source</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paged.map((inv) => {
                const badge = getInvoiceStatusBadgeProps(inv.status);
                const safeTotal = getInvoiceTotal(inv);
                const safeCurrency = inv.currency || "USD";
                const money = formatDisplayMoney(safeTotal, safeCurrency);
                return (
                  <TableRow
                    key={inv.id}
                    onClick={() => onSelectInvoice(inv)}
                    className="cursor-pointer hover:bg-sunken/50 transition-colors"
                  >
                    <TableCell className="px-4 py-3 font-mono font-semibold text-default whitespace-nowrap">
                      {inv.id}
                    </TableCell>
                    <TableCell className="px-4 py-3 font-medium text-default">
                      {resolveTenantDisplay(inv.tenantId, tenants, inv.tenantName).name}
                    </TableCell>
                    <TableCell className="px-4 py-3 font-mono text-secondary whitespace-nowrap">
                      {inv.period}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-xs text-secondary tabular-nums whitespace-nowrap">
                      {inv.issueDate
                        ? formatDateTime(`${inv.issueDate}T00:00:00Z`, { dateOnly: true })
                        : "—"}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-xs text-secondary tabular-nums whitespace-nowrap">
                      {inv.dueDate
                        ? formatDateTime(`${inv.dueDate}T00:00:00Z`, { dateOnly: true })
                        : "—"}
                    </TableCell>
                    <TableCell className="px-4 py-3 font-mono font-semibold text-default tabular-nums whitespace-nowrap">
                      {money.formatted}
                      {safeCurrency !== "USD" && (
                        <span className="block text-[10px] font-normal text-muted">
                          {safeTotal.toLocaleString()} {safeCurrency}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="px-4 py-3 whitespace-nowrap">
                      <Lozenge appearance="subtle" variant={badge.variant} size="sm">
                        {badge.label}
                      </Lozenge>
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right whitespace-nowrap">
                      <Lozenge
                        appearance="subtle"
                        variant={inv.source === "manual" ? "discovery" : "neutral"}
                        size="sm"
                      >
                        {inv.source}
                      </Lozenge>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          {/* Pagination */}
          <div className="flex items-center justify-between text-xs text-muted">
            <span className="tabular-nums">
              Showing {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length} invoices
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                leftIcon={<ChevronLeft className="w-3.5 h-3.5" />}
              >
                Prev
              </Button>
              <span className="px-2 font-mono tabular-nums">
                {safePage} / {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                rightIcon={<ChevronRight className="w-3.5 h-3.5" />}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Restore Mock Data Confirmation */}
      <Modal
        isOpen={restoreConfirmOpen}
        onClose={() => setRestoreConfirmOpen(false)}
        size="sm"
      >
        <ModalHeader
          title="Restore mock invoices?"
          subtitle="Rebuilds auto-generated invoices and removes manual test invoices."
          onClose={() => setRestoreConfirmOpen(false)}
        />
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setRestoreConfirmOpen(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              setRestoreConfirmOpen(false);
              onRestoreMock();
            }}
          >
            Restore Mock Data
          </Button>
        </ModalFooter>
      </Modal>
    </div>
  );
}
