"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpDown, Download, Search } from "lucide-react";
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
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { formatDateOnly } from "@/lib/timezone/timezone";
import type { TenantBillingRecord } from "@/lib/platform/billing";
import type { TenantPlan, TenantStatus } from "@/lib/platform/types";

interface SubscriptionsTableProps {
  records: TenantBillingRecord[];
  onExportSuccess: (count: number) => void;
}

type SortKey = "tenant" | "amount" | "renewal";

export function SubscriptionsTable({
  records,
  onExportSuccess,
}: SubscriptionsTableProps) {
  const router = useRouter();
  const { formatDisplayMoney, displayCurrency } = useDisplayCurrency();
  const { formatDateOnly } = useTimezone();

  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState<"all" | TenantPlan>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | TenantStatus>("all");
  const [sortKey, setSortKey] = useState<SortKey>("amount");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "tenant" ? "asc" : "desc");
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = records.filter((r) => {
      if (planFilter !== "all" && r.tenant.plan !== planFilter) return false;
      if (statusFilter !== "all" && r.tenant.status !== statusFilter) return false;
      if (q) {
        const hay = `${r.tenant.name} ${r.tenant.subdomain} ${r.tenant.id} ${r.planName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "tenant") cmp = a.tenant.name.localeCompare(b.tenant.name);
      else if (sortKey === "amount") cmp = a.monthlyTotalUsd - b.monthlyTotalUsd;
      else cmp = new Date(a.nextRenewalDate).getTime() - new Date(b.nextRenewalDate).getTime();
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [records, search, planFilter, statusFilter, sortKey, sortDir]);

  const handleExportCsv = () => {
    const headers = [
      "Tenant ID",
      "Organization",
      "Plan",
      "Workspace Status",
      `Monthly Amount (${displayCurrency})`,
      "Monthly Amount (USD)",
      "Next Renewal",
      "Payment Status",
    ];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = filtered.map((r) =>
      [
        r.tenant.id,
        r.tenant.name,
        r.planName,
        r.tenant.status,
        formatDisplayMoney(r.monthlyTotalUsd).formatted,
        r.monthlyTotalUsd,
        formatDateOnly(r.nextRenewalDate, { dateFormat: "YYYY-MM-DD" }),
        r.isBillable ? r.paymentStatus : "non_billable",
      ]
        .map(esc)
        .join(",")
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "zenops-platform-subscriptions.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onExportSuccess(filtered.length);
  };

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-card bg-surface border border-border shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="w-full sm:w-64">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search organization or ID..."
              leftIcon={<Search className="w-4 h-4" />}
              aria-label="Search subscriptions"
            />
          </div>

          <div className="w-36">
            <Select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value as "all" | TenantPlan)}
              aria-label="Filter subscriptions by plan"
            >
              <option value="all">All plans</option>
              <option value="small">Small Scale</option>
              <option value="mid">Mid-Level</option>
              <option value="enterprise">Enterprise</option>
            </Select>
          </div>

          <div className="w-36">
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | TenantStatus)}
              aria-label="Filter subscriptions by status"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="trial">Trial</option>
              <option value="suspended">Suspended</option>
            </Select>
          </div>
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
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching subscriptions"
          description="Clear search or plan/status filters to view tenant subscriptions."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => toggleSort("tenant")}
                  className="inline-flex items-center gap-1 hover:text-default"
                >
                  Tenant <ArrowUpDown className="w-3 h-3" />
                </button>
              </TableHead>
              <TableHead className="px-4 py-2.5">Plan</TableHead>
              <TableHead className="px-4 py-2.5">Status</TableHead>
              <TableHead className="px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => toggleSort("amount")}
                  className="inline-flex items-center gap-1 hover:text-default"
                >
                  Monthly Amount <ArrowUpDown className="w-3 h-3" />
                </button>
              </TableHead>
              <TableHead className="px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => toggleSort("renewal")}
                  className="inline-flex items-center gap-1 hover:text-default"
                >
                  Next Renewal <ArrowUpDown className="w-3 h-3" />
                </button>
              </TableHead>
              <TableHead className="px-4 py-2.5 text-right">Payment</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {filtered.map((rec) => (
              <TableRow
                key={rec.tenant.id}
                onClick={() => router.push(`/platform/tenants/${rec.tenant.id}`)}
                className="cursor-pointer hover:bg-sunken/50 transition-colors"
              >
                <TableCell className="px-4 py-3">
                  <p className="font-semibold text-default">{rec.tenant.name}</p>
                  <p className="text-[11px] font-mono text-muted">
                    {rec.tenant.subdomain}.zenops.io · {rec.tenant.id}
                  </p>
                </TableCell>

                <TableCell className="px-4 py-3">
                  <Lozenge
                    appearance="subtle"
                    variant={
                      rec.tenant.plan === "enterprise"
                        ? "discovery"
                        : rec.tenant.plan === "mid"
                        ? "info"
                        : "neutral"
                    }
                    size="sm"
                  >
                    {rec.planName}
                  </Lozenge>
                </TableCell>

                <TableCell className="px-4 py-3">
                  <Lozenge
                    appearance="subtle"
                    variant={
                      rec.tenant.status === "active"
                        ? "success"
                        : rec.tenant.status === "trial"
                        ? "info"
                        : "danger"
                    }
                    size="sm"
                  >
                    {rec.tenant.status}
                  </Lozenge>
                </TableCell>

                <TableCell className="px-4 py-3 font-mono font-semibold text-default tabular-nums">
                  {rec.isBillable
                    ? formatDisplayMoney(rec.monthlyTotalUsd).formatted
                    : "—"}
                  {rec.addonsUsd > 0 && (
                    <span className="block text-[10px] font-normal text-muted">
                      incl. {formatDisplayMoney(rec.addonsUsd).formatted} add-ons
                    </span>
                  )}
                </TableCell>

                <TableCell className="px-4 py-3 text-xs text-secondary tabular-nums">
                  {rec.isBillable
                    ? formatDateOnly(rec.nextRenewalDate)
                    : "Non-billable"}
                </TableCell>

                <TableCell className="px-4 py-3 text-right">
                  {!rec.isBillable ? (
                    <Lozenge appearance="subtle" variant="neutral" size="sm">
                      Non-billable
                    </Lozenge>
                  ) : (
                    <Lozenge
                      appearance="subtle"
                      variant={
                        rec.paymentStatus === "paid"
                          ? "success"
                          : rec.paymentStatus === "due"
                          ? "warning"
                          : "danger"
                      }
                      size="sm"
                    >
                      {rec.paymentStatus === "past_due"
                        ? "Past due"
                        : rec.paymentStatus === "due"
                        ? "Due soon"
                        : "Paid"}
                    </Lozenge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
