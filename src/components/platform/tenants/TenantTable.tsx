"use client";

import React from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import { Lozenge } from "@/components/ui/Lozenge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { useTimezone } from "@/lib/timezone/timezone-context";
import {
  getPlanBadgeProps,
  getQuotaStats,
  getStatusBadgeProps,
  getTenantInitials,
} from "./tenantDisplay";
import type { Tenant } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

interface TenantTableProps {
  tenants: Tenant[];
  onSelectTenant: (tenant: Tenant) => void;
}

export function TenantTable({ tenants, onSelectTenant }: TenantTableProps) {
  const { formatDateTime } = useTimezone();

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="px-4 py-3">Organization</TableHead>
          <TableHead className="px-4 py-3">Plan</TableHead>
          <TableHead className="px-4 py-3">Status</TableHead>
          <TableHead className="px-4 py-3 min-w-[200px]">CI Usage</TableHead>
          <TableHead className="px-4 py-3">Admin</TableHead>
          <TableHead className="px-4 py-3 text-right">Created</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {tenants.map((tenant) => {
          const statusBadge = getStatusBadgeProps(tenant.status);
          const planBadge = getPlanBadgeProps(tenant.plan);
          const quota = getQuotaStats(tenant.ciUsed, tenant.ciLimit);

          return (
            <TableRow
              key={tenant.id}
              onClick={() => onSelectTenant(tenant)}
              className="cursor-pointer hover:bg-sunken/50 transition-colors"
            >
              <TableCell className="px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-8 h-8 rounded-button-sm flex items-center justify-center text-white text-xs font-bold shrink-0"
                    style={{ backgroundColor: tenant.logoColor }}
                    aria-hidden="true"
                  >
                    {getTenantInitials(tenant.name)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-default truncate">
                      {tenant.name}
                    </p>
                    <p className="text-xs font-mono text-muted truncate">
                      {tenant.subdomain}.zenops.io · {tenant.id}
                    </p>
                  </div>
                </div>
              </TableCell>

              <TableCell className="px-4 py-3 whitespace-nowrap">
                <Lozenge appearance="subtle" variant={planBadge.variant} size="sm">
                  {planBadge.label}
                </Lozenge>
              </TableCell>

              <TableCell className="px-4 py-3 whitespace-nowrap">
                <Lozenge appearance="subtle" variant={statusBadge.variant} size="sm">
                  {statusBadge.label}
                </Lozenge>
              </TableCell>

              <TableCell className="px-4 py-3">
                <div className="space-y-1 max-w-[220px]">
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                    <span
                      className={cn(
                        "font-semibold",
                        quota.isOverQuota
                          ? "text-danger"
                          : quota.isNearLimit
                          ? "text-warning"
                          : "text-default"
                      )}
                    >
                      {tenant.ciUsed.toLocaleString()} / {tenant.ciLimit.toLocaleString()}
                    </span>
                    <span className="text-muted">{quota.pct}%</span>
                  </div>
                  <ProgressBar
                    value={Math.min(tenant.ciUsed, tenant.ciLimit)}
                    max={Math.max(1, tenant.ciLimit)}
                    variant={quota.variant}
                    size="xs"
                  />
                </div>
              </TableCell>

              <TableCell className="px-4 py-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-default truncate">
                    {tenant.adminName}
                  </p>
                  <p className="text-[11px] font-mono text-muted truncate">
                    {tenant.adminEmail}
                  </p>
                </div>
              </TableCell>

              <TableCell className="px-4 py-3 text-right text-xs text-muted tabular-nums whitespace-nowrap">
                {formatDateTime(tenant.createdAt, { dateOnly: true })}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
