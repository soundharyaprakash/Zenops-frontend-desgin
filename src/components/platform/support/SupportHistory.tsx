"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, History } from "lucide-react";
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
import { useTimezone } from "@/lib/timezone/timezone-context";
import { resolveTenantDisplay } from "@/lib/platform/tenant-resolve";
import type { SupportRequest, SupportSession } from "@/lib/platform/support-types";
import type { Tenant } from "@/lib/platform/types";

interface SupportHistoryProps {
  requests: SupportRequest[];
  sessions: SupportSession[];
  tenants: Tenant[];
  onExportSuccess: (count: number) => void;
}

interface HistoryRow {
  id: string;
  kind: "Request" | "Session";
  tenantId: string;
  tenantName: string;
  tenantExists: boolean;
  actor: string;
  scope: string;
  status: string;
  summary: string;
  timestamp: string;
}

export function SupportHistory({
  requests,
  sessions,
  tenants,
  onExportSuccess,
}: SupportHistoryProps) {
  const { formatDateTime } = useTimezone();
  const [tenantFilter, setTenantFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");

  const rows = useMemo<HistoryRow[]>(() => {
    const reqRows: HistoryRow[] = requests
      .filter((r) => r.status !== "pending")
      .map((r) => {
        const tenantInfo = resolveTenantDisplay(r.tenantId, tenants);
        return {
          id: r.id,
          kind: "Request",
          tenantId: tenantInfo.id,
          tenantName: tenantInfo.name,
          tenantExists: tenantInfo.exists,
          actor: r.decidedBy || r.requesterName,
          scope: r.scope,
          status: r.status,
          summary: r.decisionNote || r.reason,
          timestamp: r.decidedAt || r.createdAt,
        };
      });

    const sesRows: HistoryRow[] = sessions.map((s) => {
      const tenantInfo = resolveTenantDisplay(s.tenantId, tenants);
      return {
        id: s.id,
        kind: "Session",
        tenantId: tenantInfo.id,
        tenantName: tenantInfo.name,
        tenantExists: tenantInfo.exists,
        actor: s.startedBy,
        scope: s.scope,
        status: s.status,
        summary: s.reason,
        timestamp: s.endedAt || s.startedAt,
      };
    });

    return [...reqRows, ...sesRows].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [requests, sessions, tenants]);

  const filtered = useMemo(
    () =>
      rows.filter((row) => {
        if (tenantFilter !== "all" && row.tenantId !== tenantFilter) return false;
        if (statusFilter !== "all" && row.status !== statusFilter) return false;
        if (dateFilter && !row.timestamp.startsWith(dateFilter)) return false;
        return true;
      }),
    [rows, tenantFilter, statusFilter, dateFilter]
  );

  const handleExportCsv = () => {
    const headers = ["ID", "Kind", "Tenant", "Actor", "Scope", "Status", "Summary", "Timestamp"];
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csvRows = filtered.map((r) =>
      [r.id, r.kind, r.tenantName, r.actor, r.scope, r.status, r.summary, r.timestamp]
        .map(esc)
        .join(",")
    );
    const csv = [headers.join(","), ...csvRows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "zenops-support-history.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onExportSuccess(filtered.length);
  };

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-card bg-surface border border-border shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-48">
            <Select
              value={tenantFilter}
              onChange={(e) => setTenantFilter(e.target.value)}
              aria-label="Filter history by tenant"
            >
              <option value="all">All tenants</option>
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="w-36">
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter history by status"
            >
              <option value="all">All statuses</option>
              <option value="approved">Approved</option>
              <option value="denied">Denied</option>
              <option value="active">Active</option>
              <option value="ended">Ended</option>
              <option value="expired">Expired</option>
            </Select>
          </div>

          <div className="w-40">
            <Input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter history by date"
            />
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
          icon={<History className="w-5 h-5" />}
          title="No matching support history"
          description="Try adjusting tenant, status, or date filters."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="px-4 py-2.5">ID / Type</TableHead>
              <TableHead className="px-4 py-2.5">Tenant</TableHead>
              <TableHead className="px-4 py-2.5">Actor</TableHead>
              <TableHead className="px-4 py-2.5">Status</TableHead>
              <TableHead className="px-4 py-2.5">Summary</TableHead>
              <TableHead className="px-4 py-2.5 text-right">Timestamp</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((row) => (
              <TableRow key={`${row.kind}-${row.id}`}>
                <TableCell className="px-4 py-2.5 whitespace-nowrap">
                  <span className="font-mono text-xs text-default">{row.id}</span>
                  <p className="text-[11px] text-muted">{row.kind}</p>
                </TableCell>
                <TableCell className="px-4 py-2.5 font-semibold text-default">
                  {row.tenantExists ? (
                    <Link
                      href={`/platform/tenants/${row.tenantId}`}
                      className="text-primary hover:underline"
                    >
                      {row.tenantName}
                    </Link>
                  ) : (
                    row.tenantName
                  )}
                </TableCell>
                <TableCell className="px-4 py-2.5 text-secondary">{row.actor}</TableCell>
                <TableCell className="px-4 py-2.5">
                  <Lozenge
                    appearance="subtle"
                    variant={
                      row.status === "approved" || row.status === "active"
                        ? "success"
                        : row.status === "denied"
                        ? "danger"
                        : row.status === "expired"
                        ? "warning"
                        : "neutral"
                    }
                    size="sm"
                  >
                    {row.status}
                  </Lozenge>
                </TableCell>
                <TableCell className="px-4 py-2.5 text-xs text-secondary max-w-xs truncate">
                  {row.summary}
                </TableCell>
                <TableCell className="px-4 py-2.5 text-right font-mono text-[11px] text-muted tabular-nums whitespace-nowrap">
                  {formatDateTime(row.timestamp)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
