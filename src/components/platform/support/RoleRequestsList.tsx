"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, UserCheck } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { resolveTenantDisplay } from "@/lib/platform/tenant-resolve";
import type { SupportRequest } from "@/lib/platform/support-types";
import type { Tenant } from "@/lib/platform/types";
import { getRequestStatusBadgeProps } from "./supportDisplay";

interface RoleRequestsListProps {
  requests: SupportRequest[];
  tenants: Tenant[];
  onSelectRequest: (req: SupportRequest) => void;
}

export function RoleRequestsList({
  requests,
  tenants,
  onSelectRequest,
}: RoleRequestsListProps) {
  const { formatDateTime } = useTimezone();
  const roleRequests = requests.filter((r) => r.type === "role_escalation");

  if (roleRequests.length === 0) {
    return (
      <EmptyState
        icon={<UserCheck className="w-5 h-5" />}
        title="No role-escalation requests"
        description="Temporary privilege elevation requests from customer admins appear here."
      />
    );
  }

  return (
    <div className="space-y-3">
      {roleRequests.map((req) => {
        const tenantInfo = resolveTenantDisplay(req.tenantId, tenants);
        const tenantName = tenantInfo.name;
        const statusBadge = getRequestStatusBadgeProps(req.status);

        return (
          <Card
            key={req.id}
            className="p-4 bg-surface border border-border rounded-card shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4"
          >
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-default">{req.requesterName}</span>
                <span className="text-xs font-mono text-muted">{req.requesterEmail}</span>
                <Lozenge appearance="subtle" variant={statusBadge.variant} size="sm">
                  {statusBadge.label}
                </Lozenge>
              </div>

              <div className="flex items-center gap-2 text-xs">
                {tenantInfo.exists ? (
                  <Link
                    href={`/platform/tenants/${tenantInfo.id}`}
                    className="font-semibold text-primary hover:underline"
                  >
                    {tenantName}
                  </Link>
                ) : (
                  <span className="font-semibold text-secondary">{tenantName}</span>
                )}
                <span className="text-muted">·</span>
                <span className="px-2 py-0.5 rounded bg-sunken border border-border text-[11px]">
                  {req.currentRole || "Current Role"}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-primary" />
                <span className="px-2 py-0.5 rounded bg-primary/10 border border-primary/30 text-[11px] font-semibold text-primary">
                  {req.requestedRole || "Elevated Role"}
                </span>
              </div>

              <p className="text-xs text-secondary">{req.reason}</p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="text-[11px] font-mono text-muted tabular-nums">
                {formatDateTime(req.createdAt, { dateOnly: true })}
              </span>
              <Button
                type="button"
                variant={req.status === "pending" ? "primary" : "outline"}
                size="sm"
                onClick={() => onSelectRequest(req)}
              >
                {req.status === "pending" ? "Review & Decide" : "View"}
              </Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
