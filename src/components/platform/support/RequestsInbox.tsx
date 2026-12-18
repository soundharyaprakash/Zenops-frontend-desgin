"use client";

import React, { useMemo, useState } from "react";
import { Inbox, Search } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Lozenge } from "@/components/ui/Lozenge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { resolveTenantDisplay } from "@/lib/platform/tenant-resolve";
import type {
  SupportRequest,
  SupportRequestStatus,
  SupportRequestType,
} from "@/lib/platform/support-types";
import type { Tenant } from "@/lib/platform/types";
import {
  formatDurationOption,
  getRequestStatusBadgeProps,
  getRequestTypeBadgeProps,
  getScopeBadgeProps,
} from "./supportDisplay";
import { cn } from "@/lib/utils";

interface RequestsInboxProps {
  requests: SupportRequest[];
  tenants: Tenant[];
  onSelectRequest: (req: SupportRequest) => void;
}

const STATUS_PILLS: Array<{ value: "all" | SupportRequestStatus; label: string }> = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "denied", label: "Denied" },
  { value: "expired", label: "Expired" },
];

export function RequestsInbox({
  requests,
  tenants,
  onSelectRequest,
}: RequestsInboxProps) {
  const { formatDateTime } = useTimezone();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | SupportRequestStatus>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | SupportRequestType>("all");

  const getTenantName = (tenantId: string) =>
    resolveTenantDisplay(tenantId, tenants).name;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (typeFilter !== "all" && r.type !== typeFilter) return false;
      if (q) {
        const tName = getTenantName(r.tenantId);
        const hay = `${r.id} ${tName} ${r.requesterName} ${r.requesterEmail} ${r.reason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, tenants, search, statusFilter, typeFilter]);

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-card bg-surface border border-border shadow-card flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="w-full sm:w-72">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tenant, requester, reason..."
              leftIcon={<Search className="w-4 h-4" />}
              aria-label="Search support requests"
            />
          </div>

          <div
            className="inline-flex items-center p-1 rounded-button-sm bg-sunken border border-border overflow-x-auto"
            role="group"
            aria-label="Filter by request status"
          >
            {STATUS_PILLS.map((pill) => {
              const active = statusFilter === pill.value;
              return (
                <button
                  key={pill.value}
                  type="button"
                  onClick={() => setStatusFilter(pill.value)}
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

        <div className="w-full sm:w-44">
          <Select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as "all" | SupportRequestType)}
            aria-label="Filter by request type"
          >
            <option value="all">All request types</option>
            <option value="access">Support access</option>
            <option value="role_escalation">Role escalation</option>
          </Select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Inbox className="w-5 h-5" />}
          title="No matching support requests"
          description="Adjust your filters or start an ad-hoc support session."
        />
      ) : (
        <div className="divide-y divide-border/60 border border-border rounded-card bg-surface shadow-card overflow-hidden">
          {filtered.map((req) => {
            const typeBadge = getRequestTypeBadgeProps(req.type);
            const scopeBadge = getScopeBadgeProps(req.scope);
            const statusBadge = getRequestStatusBadgeProps(req.status);
            const tenantName = getTenantName(req.tenantId);

            return (
              <button
                key={req.id}
                type="button"
                onClick={() => onSelectRequest(req)}
                className="w-full text-left px-4 py-3.5 hover:bg-sunken/50 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11px] text-muted">{req.id}</span>
                    <span className="text-sm font-semibold text-default">{tenantName}</span>
                    <Lozenge appearance="subtle" variant={typeBadge.variant} size="sm">
                      {typeBadge.label}
                    </Lozenge>
                    <Lozenge appearance="subtle" variant={scopeBadge.variant} size="sm">
                      {scopeBadge.label}
                    </Lozenge>
                    <Lozenge appearance="subtle" variant={statusBadge.variant} size="sm">
                      {statusBadge.label}
                    </Lozenge>
                  </div>
                  <p className="text-xs text-secondary line-clamp-1">{req.reason}</p>
                  <p className="text-[11px] text-muted">
                    Requester: <strong className="text-default">{req.requesterName}</strong>{" "}
                    (<span className="font-mono">{req.requesterEmail}</span>) · Duration:{" "}
                    <span className="font-mono">{formatDurationOption(req.requestedDuration)}</span>
                  </p>
                </div>

                <span className="text-[11px] font-mono text-muted tabular-nums shrink-0">
                  {formatDateTime(req.createdAt)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
