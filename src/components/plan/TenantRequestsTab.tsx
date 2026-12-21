"use client";

import React, { useMemo, useState } from "react";
import { Inbox, Plus, Search } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Lozenge } from "@/components/ui/Lozenge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import type {
  CustomerRequest,
  CustomerRequestStatus,
} from "@/lib/plan/requests-store";
import { getRequestStatusBadge } from "./RequestDetailDrawer";
import { cn } from "@/lib/utils";

interface TenantRequestsTabProps {
  requests: CustomerRequest[];
  hydrated: boolean;
  onNewRequest: () => void;
  onSelectRequest: (req: CustomerRequest) => void;
}

const STATUS_FILTERS: Array<{
  value: "all" | CustomerRequestStatus;
  label: string;
}> = [
  { value: "all", label: "All" },
  { value: "submitted", label: "Submitted" },
  { value: "in_review", label: "In review" },
  { value: "quoted", label: "Quoted" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "declined", label: "Declined" },
];

export function TenantRequestsTab({
  requests,
  hydrated,
  onNewRequest,
  onSelectRequest,
}: TenantRequestsTabProps) {
  const { formatDateTime } = useTimezone();
  const { formatDisplayMoney } = useDisplayCurrency();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | CustomerRequestStatus>("all");

  const counts = useMemo(() => {
    const open = requests.filter((r) =>
      ["submitted", "in_review", "approved"].includes(r.status)
    ).length;
    const quoted = requests.filter((r) => r.status === "quoted").length;
    const completed = requests.filter((r) => r.status === "completed").length;
    return { open, quoted, completed };
  }, [requests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (q) {
        const hay = `${r.id} ${r.title} ${r.message} ${r.type} ${r.featureKey || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, search, statusFilter]);

  if (!hydrated) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-4">
          <Skeleton className="h-20 rounded-card" />
          <Skeleton className="h-20 rounded-card" />
          <Skeleton className="h-20 rounded-card" />
        </div>
        <Skeleton className="h-44 rounded-card" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Summary Strip + Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-3 gap-3 flex-1 max-w-xl">
          <Card className="p-3 bg-surface border border-border rounded-card shadow-card">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Open</p>
            <p className="text-xl font-bold text-default tabular-nums mt-0.5">{counts.open}</p>
          </Card>
          <Card className="p-3 bg-surface border border-border rounded-card shadow-card">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Quoted</p>
            <p className="text-xl font-bold text-primary tabular-nums mt-0.5">{counts.quoted}</p>
          </Card>
          <Card className="p-3 bg-surface border border-border rounded-card shadow-card">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Completed</p>
            <p className="text-xl font-bold text-success tabular-nums mt-0.5">{counts.completed}</p>
          </Card>
        </div>

        <Button
          variant="primary"
          size="sm"
          leftIcon={<Plus className="w-3.5 h-3.5" />}
          onClick={onNewRequest}
        >
          Request a feature or customization
        </Button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="w-full md:w-72">
          <Input
            placeholder="Search by ID, title, or feature..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="w-3.5 h-3.5" />}
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {STATUS_FILTERS.map((pill) => (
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

      {/* Empty / Filtered-empty / List */}
      {requests.length === 0 ? (
        <EmptyState
          icon={<Inbox className="w-6 h-6" />}
          title="No requests yet"
          description="Request custom connectors, plan upgrades, or new CMDB capabilities for your workspace."
          action={
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              onClick={onNewRequest}
            >
              Submit first request
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="w-6 h-6" />}
          title="No matching requests"
          description="Try clearing your search or selecting a different status filter."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch("");
                setStatusFilter("all");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="divide-y divide-border/70 border border-border rounded-card bg-surface shadow-card overflow-hidden">
          {filtered.map((req) => {
            const badge = getRequestStatusBadge(req.status);
            const latestHistory = req.history[0];
            return (
              <button
                key={req.id}
                type="button"
                onClick={() => onSelectRequest(req)}
                className="w-full text-left px-4 py-3.5 hover:bg-sunken/50 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-muted">
                      {req.id}
                    </span>
                    <span className="text-sm font-bold text-default">{req.title}</span>
                    <Lozenge appearance="subtle" variant="neutral" size="sm">
                      {req.type.replace(/_/g, " ")}
                    </Lozenge>
                    <Lozenge appearance="subtle" variant={badge.variant} size="sm">
                      {badge.label}
                    </Lozenge>
                    {req.priority === "urgent" && (
                      <Lozenge appearance="subtle" variant="danger" size="sm">
                        Urgent
                      </Lozenge>
                    )}
                  </div>

                  <p className="text-xs text-secondary line-clamp-1">{req.message}</p>

                  {latestHistory && (
                    <p className="text-[11px] text-muted">
                      Latest: <span className="text-default">{latestHistory.action}</span>
                      {latestHistory.note ? ` · ${latestHistory.note}` : ""}
                    </p>
                  )}
                </div>

                <div className="flex flex-col md:items-end gap-1 shrink-0 text-xs">
                  {req.quote && (
                    <span className="font-mono font-bold text-primary tabular-nums">
                      {formatDisplayMoney(req.quote.amount, req.quote.currency).formatted}
                      {req.quote.billing === "monthly" ? "/mo" : ""}
                    </span>
                  )}
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    {formatDateTime(req.createdAt)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
