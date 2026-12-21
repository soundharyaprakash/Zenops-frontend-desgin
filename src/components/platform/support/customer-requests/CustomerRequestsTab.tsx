"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, Inbox, Search } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Lozenge } from "@/components/ui/Lozenge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { useCMDB } from "@/context/cmdb-context";
import { formatDateKeyInTimeZone } from "@/lib/timezone/timezone";
import { resolveTenantDisplay } from "@/lib/platform/tenant-resolve";
import type { Tenant } from "@/lib/platform/types";
import {
  useAllCustomerRequests,
  type CustomerRequest,
  type CustomerRequestPriority,
  type CustomerRequestStatus,
  type CustomerRequestType,
} from "@/lib/plan/requests-store";
import { getRequestStatusBadge } from "@/components/plan/RequestDetailDrawer";
import { CustomerRequestDrawer } from "./CustomerRequestDrawer";
import { cn } from "@/lib/utils";

interface CustomerRequestsTabProps {
  tenants: Tenant[];
}

const STATUS_PILLS: Array<{ value: "all" | CustomerRequestStatus; label: string }> = [
  { value: "all", label: "All" },
  { value: "submitted", label: "New" },
  { value: "in_review", label: "In review" },
  { value: "quoted", label: "Quoted" },
  { value: "approved", label: "Approved" },
  { value: "completed", label: "Completed" },
  { value: "declined", label: "Declined" },
  { value: "cancelled", label: "Cancelled" },
];

export function CustomerRequestsTab({ tenants }: CustomerRequestsTabProps) {
  const { formatDateTime } = useTimezone();
  const { showToast } = useCMDB();
  const {
    requests,
    hydrated,
    moveToReview,
    sendQuote,
    approveFree,
    declineRequest,
  } = useAllCustomerRequests();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | CustomerRequestStatus>("all");
  const [tenantFilter, setTenantFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState<"all" | CustomerRequestType>("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | CustomerRequestPriority>("all");
  const [sortBy, setSortBy] = useState<"newest" | "priority">("newest");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectedRequest = useMemo(
    () => requests.find((r) => r.id === selectedId) || null,
    [requests, selectedId]
  );

  const kpis = useMemo(() => {
    const ym = formatDateKeyInTimeZone(new Date(), "UTC").slice(0, 7);
    return {
      newCount: requests.filter((r) => r.status === "submitted").length,
      inReviewCount: requests.filter((r) => r.status === "in_review").length,
      quotedCount: requests.filter((r) => r.status === "quoted").length,
      completedMonth: requests.filter(
        (r) => r.status === "completed" && r.updatedAt.startsWith(ym)
      ).length,
    };
  }, [requests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = requests.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (tenantFilter !== "all" && r.tenantId !== tenantFilter) return false;
      if (typeFilter !== "all" && r.type !== typeFilter) return false;
      if (priorityFilter !== "all" && r.priority !== priorityFilter) return false;
      if (q) {
        const tenantName = resolveTenantDisplay(r.tenantId, tenants, r.tenantName).name;
        const hay = `${r.id} ${r.title} ${tenantName} ${r.message}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "priority") {
        if (a.priority !== b.priority) return a.priority === "urgent" ? -1 : 1;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [requests, tenants, search, statusFilter, tenantFilter, typeFilter, priorityFilter, sortBy]);

  const handleExportCsv = () => {
    const header = ["ID", "Tenant", "Title", "Type", "Priority", "Status", "Created", "Updated"];
    const lines = filtered.map((r) => {
      const tName = resolveTenantDisplay(r.tenantId, tenants, r.tenantName).name;
      return [r.id, tName, r.title, r.type, r.priority, r.status, r.createdAt, r.updatedAt]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(",");
    });
    const csv = [header.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "customer-plan-requests.csv";
    a.click();
    URL.revokeObjectURL(url);
    showToast("success", "Requests exported", `${filtered.length} rows exported to CSV.`);
  };

  if (!hydrated) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 rounded-card" />
          ))}
        </div>
        <Skeleton className="h-60 rounded-card" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Mini KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5 bg-surface border border-border rounded-card shadow-card">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">New</p>
          <p className="text-2xl font-bold text-primary tabular-nums mt-0.5">{kpis.newCount}</p>
        </Card>
        <Card className="p-3.5 bg-surface border border-border rounded-card shadow-card">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">In review</p>
          <p className="text-2xl font-bold text-warning tabular-nums mt-0.5">{kpis.inReviewCount}</p>
        </Card>
        <Card className="p-3.5 bg-surface border border-border rounded-card shadow-card">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Quoted</p>
          <p className="text-2xl font-bold text-default tabular-nums mt-0.5">{kpis.quotedCount}</p>
        </Card>
        <Card className="p-3.5 bg-surface border border-border rounded-card shadow-card">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Completed this month</p>
          <p className="text-2xl font-bold text-success tabular-nums mt-0.5">{kpis.completedMonth}</p>
        </Card>
      </div>

      {/* Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-full sm:w-64">
            <Input
              placeholder="Search ID, title, or tenant..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="w-3.5 h-3.5" />}
            />
          </div>

          <div className="w-44">
            <Select value={tenantFilter} onChange={(e) => setTenantFilter(e.target.value)}>
              <option value="all">All tenants</option>
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="w-40">
            <Select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as "all" | CustomerRequestType)}
            >
              <option value="all">All types</option>
              <option value="add_feature">Add feature</option>
              <option value="upgrade_plan">Upgrade plan</option>
              <option value="custom_development">Custom dev</option>
              <option value="other">Other</option>
            </Select>
          </div>

          <div className="w-36">
            <Select
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as "all" | CustomerRequestPriority)
              }
            >
              <option value="all">All priorities</option>
              <option value="urgent">Urgent only</option>
              <option value="normal">Normal only</option>
            </Select>
          </div>

          <div className="w-36">
            <Select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "newest" | "priority")}
            >
              <option value="newest">Sort: Newest</option>
              <option value="priority">Sort: Priority</option>
            </Select>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ml-auto"
            leftIcon={<Download className="w-3.5 h-3.5" />}
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
          >
            Export CSV
          </Button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {STATUS_PILLS.map((pill) => (
            <button
              key={pill.value}
              type="button"
              onClick={() => setStatusFilter(pill.value)}
              className={cn(
                "px-2.5 py-1 rounded-full text-xs font-medium border transition-colors",
                statusFilter === pill.value
                  ? "bg-selected border-primary text-primary font-semibold"
                  : "bg-surface border-border text-secondary hover:text-default"
              )}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table / Empty */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Inbox className="w-6 h-6" />}
          title="No customer requests"
          description="Feature, upgrade, and custom development requests submitted from customer workspaces appear here."
        />
      ) : (
        <Card className="bg-surface border border-border rounded-card shadow-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Tenant</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Updated</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((req) => {
                const badge = getRequestStatusBadge(req.status);
                const tenantInfo = resolveTenantDisplay(req.tenantId, tenants, req.tenantName);
                return (
                  <TableRow
                    key={req.id}
                    onClick={() => setSelectedId(req.id)}
                    className="cursor-pointer hover:bg-sunken/50 transition-colors"
                  >
                    <TableCell className="font-mono font-semibold text-default whitespace-nowrap">
                      {req.id}
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      {tenantInfo.exists ? (
                        <Link
                          href={`/platform/tenants/${tenantInfo.id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {tenantInfo.name}
                        </Link>
                      ) : (
                        <span className="font-medium text-default">{tenantInfo.name}</span>
                      )}
                    </TableCell>
                    <TableCell className="font-medium text-default max-w-[260px] truncate">
                      {req.title}
                    </TableCell>
                    <TableCell>
                      <Lozenge appearance="subtle" variant="neutral" size="sm">
                        {req.type.replace(/_/g, " ")}
                      </Lozenge>
                    </TableCell>
                    <TableCell>
                      <Lozenge
                        appearance="subtle"
                        variant={req.priority === "urgent" ? "danger" : "neutral"}
                        size="sm"
                      >
                        {req.priority}
                      </Lozenge>
                    </TableCell>
                    <TableCell>
                      <Lozenge appearance="subtle" variant={badge.variant} size="sm">
                        {badge.label}
                      </Lozenge>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted tabular-nums whitespace-nowrap">
                      {formatDateTime(req.updatedAt)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      <CustomerRequestDrawer
        request={selectedRequest}
        tenants={tenants}
        onClose={() => setSelectedId(null)}
        onMoveToReview={moveToReview}
        onSendQuote={sendQuote}
        onApproveFree={approveFree}
        onDecline={declineRequest}
      />
    </div>
  );
}
