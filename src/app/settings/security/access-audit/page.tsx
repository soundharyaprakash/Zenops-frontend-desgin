"use client";

import React, { useState, useEffect, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  ChevronLeft,
  ChevronRight,
  Clock,
  X,
} from "lucide-react";
import { Lozenge } from "@/components/ui/Lozenge";
import { Button } from "@/components/ui/Button";
import {
  AccessAuditService,
  AccessAuditEntry,
  AccessAlert,
  isBreakGlassAlertOverdue,
  resolveEffectiveRoles,
  UserContext,
} from "@/lib/rbac";
import { useCMDB } from "@/context/cmdb-context";
import { resolveTenantId } from "@/lib/attestation/selectors";
import { useTimezone } from "@/lib/timezone/timezone-context";

const PAGE_SIZE = 20;

function AccessAuditContent() {
  const searchParams = useSearchParams();
  const searchParamQuery = searchParams?.get("search") || "";
  const { session, userRole, activeTenant } = useCMDB();
  const { formatDateTime } = useTimezone();

  const [alerts, setAlerts] = useState<AccessAlert[]>([]);
  const [searchQuery, setSearchQuery] = useState(searchParamQuery);
  const [userFilter, setUserFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [filterAllowed, setFilterAllowed] = useState<"all" | "allowed" | "denied">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  // Alert resolution modal state
  const [resolvingAlert, setResolvingAlert] = useState<AccessAlert | null>(null);
  const [resolutionNote, setResolutionNote] = useState("");
  const [resolveError, setResolveError] = useState<string | null>(null);

  const viewerContext: UserContext = useMemo(
    () => ({
      id: session?.userId || "USR-DEMO",
      name: session?.name || "Demo User",
      email: session?.email || "demo@zenops.local",
      role: userRole || session?.role || "CMDB Administrator",
      tenantId: resolveTenantId(activeTenant || session?.tenantId || "CMP_1001_ZENDEV"),
      groups: session?.groups || [],
      services: session?.services || [],
    }),
    [session, userRole, activeTenant]
  );

  const viewerRoles = useMemo(
    () => resolveEffectiveRoles(viewerContext).map((r) => r.key),
    [viewerContext]
  );

  useEffect(() => {
    setAlerts(AccessAuditService.getAlerts());
  }, [refreshTick]);

  useEffect(() => {
    if (searchParamQuery) {
      setSearchQuery(searchParamQuery);
      setPage(1);
    }
  }, [searchParamQuery]);

  const queryResult = useMemo(
    () =>
      AccessAuditService.queryLog({
        page,
        pageSize: PAGE_SIZE,
        search: searchQuery,
        user: userFilter,
        role: roleFilter,
        decision: filterAllowed,
        from: dateFrom || undefined,
        to: dateTo || undefined,
        viewer: viewerContext,
        viewerRoles,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [page, searchQuery, userFilter, roleFilter, filterAllowed, dateFrom, dateTo, viewerContext, viewerRoles, refreshTick]
  );

  const openAlertsCount = alerts.filter((a) => a.status !== "resolved").length;

  const handleResolveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingAlert) return;
    setResolveError(null);
    const res = AccessAuditService.resolveAlert(
      resolvingAlert.id,
      viewerContext.email || viewerContext.name,
      resolutionNote
    );
    if (!res.success) {
      setResolveError(res.error || "Failed to resolve alert.");
      return;
    }
    setResolvingAlert(null);
    setResolutionNote("");
    setRefreshTick((t) => t + 1);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-lg font-bold text-default">Access Audit &amp; Security Alerts</h2>
        <p className="text-xs text-secondary">
          Append-only, uncapped policy audit stream with scoped visibility (`audit.view`), pagination, and 24-hour Break-Glass SLA review workflows.
        </p>
      </div>

      {/* Security Alerts Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
            Open Security Alerts ({openAlertsCount})
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {alerts.map((alert) => {
            const overdue = isBreakGlassAlertOverdue(alert);
            return (
              <div
                key={alert.id}
                className="p-4 bg-surface border border-border rounded-xl space-y-2 shadow-xs text-left flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Lozenge
                        variant={
                          alert.severity === "critical"
                            ? "danger"
                            : alert.severity === "high"
                            ? "warning"
                            : "info"
                        }
                        size="xs"
                      >
                        {alert.severity.toUpperCase()}
                      </Lozenge>
                      {alert.status === "pending_review" && (
                        <Lozenge variant="warning" size="xs">
                          PENDING REVIEW
                        </Lozenge>
                      )}
                      {alert.status === "resolved" && (
                        <Lozenge variant="success" size="xs">
                          RESOLVED
                        </Lozenge>
                      )}
                      {overdue && (
                        <Lozenge variant="danger" size="xs">
                          24H SLA OVERDUE
                        </Lozenge>
                      )}
                    </div>
                    <span className="text-[10px] text-muted font-mono">
                      {formatDateTime(alert.timestamp, { style: "time" })}
                    </span>
                  </div>

                  <h4 className="text-xs font-bold text-default">{alert.title}</h4>
                  <p className="text-[11px] text-secondary line-clamp-2 leading-relaxed">
                    {alert.description}
                  </p>
                  <p className="text-[10px] text-muted font-mono">Actor: {alert.actor}</p>
                  {alert.resolver && (
                    <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                      Resolved by {alert.resolver}: {alert.resolutionNote}
                    </p>
                  )}
                </div>

                {alert.status !== "resolved" && (
                  <div className="pt-2 border-t border-border/60 flex justify-end">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setResolvingAlert(alert);
                        setResolveError(null);
                        setResolutionNote("");
                      }}
                    >
                      {alert.type === "break_glass_used" ? "Review & Resolve SLA" : "Resolve Alert"}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Audit Log Table Header & Server-Style Filters */}
      <div className="space-y-3 pt-2">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
              Policy Decisions Stream ({queryResult.total} matching)
            </h3>
            {searchQuery && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono bg-primary/10 text-primary border border-primary/20">
                Filtered: &quot;{searchQuery}&quot;
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setPage(1);
                  }}
                  className="hover:text-default"
                  title="Clear filter"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search Audit ID, flag, CI..."
                className="bg-surface border border-border rounded-md pl-8 pr-3 py-1 text-xs text-default placeholder:text-muted focus:outline-none w-48"
              />
            </div>

            <input
              type="text"
              value={userFilter}
              onChange={(e) => {
                setUserFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Filter user..."
              className="bg-surface border border-border rounded-md px-2 py-1 text-xs text-default placeholder:text-muted focus:outline-none w-32"
            />

            <input
              type="text"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Filter role..."
              className="bg-surface border border-border rounded-md px-2 py-1 text-xs text-default placeholder:text-muted focus:outline-none w-32"
            />

            <select
              value={filterAllowed}
              onChange={(e) => {
                setFilterAllowed(e.target.value as "all" | "allowed" | "denied");
                setPage(1);
              }}
              className="bg-surface border border-border rounded-md px-2 py-1 text-xs text-default focus:outline-none"
            >
              <option value="all">All Decisions</option>
              <option value="allowed">Allowed Only</option>
              <option value="denied">Denied Only</option>
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              aria-label="Filter from date"
              className="bg-surface border border-border rounded-md px-2 py-1 text-xs text-default focus:outline-none"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              aria-label="Filter to date"
              className="bg-surface border border-border rounded-md px-2 py-1 text-xs text-default focus:outline-none"
            />
          </div>
        </div>

        {/* Audit Log Table */}
        <div className="bg-surface border border-border rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto max-h-[500px]">
            <table className="w-full text-left text-xs">
              <thead className="bg-sunken border-b border-border text-[11px] uppercase tracking-wider text-muted font-bold sticky top-0 z-10">
                <tr>
                  <th className="px-4 py-3">Audit ID</th>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Decision</th>
                  <th className="px-4 py-3">Actor &amp; Role</th>
                  <th className="px-4 py-3">Permission / Rule</th>
                  <th className="px-4 py-3">Target Resource</th>
                  <th className="px-4 py-3">Policy Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {queryResult.items.length > 0 ? (
                  queryResult.items.map((log: AccessAuditEntry) => (
                    <tr key={log.id} className="hover:bg-sunken/40 transition-colors">
                      <td className="px-4 py-3 font-mono text-[11px] font-bold text-primary whitespace-nowrap">
                        {log.id}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-muted whitespace-nowrap">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Lozenge variant={log.allowed ? "success" : "danger"} size="xs">
                          {log.allowed ? "Allowed" : "Denied"}
                        </Lozenge>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div>
                          <p className="font-semibold text-default text-[11px]">{log.actorName}</p>
                          <p className="text-[10px] text-muted font-mono">{log.actorRole}</p>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] whitespace-nowrap">
                        <span className="font-bold text-primary block">{log.permission}</span>
                        {log.ruleId && <span className="text-[10px] text-muted">{log.ruleId}</span>}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-secondary max-w-[150px] truncate">
                        {log.resourceName || log.resourceId || "Platform Global"}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-secondary max-w-md truncate">
                        {log.reason}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-xs text-muted">
                      No matching audit records found within your scoped audit permissions.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Bar */}
          <div className="px-4 py-2.5 border-t border-border bg-sunken/40 flex items-center justify-between text-xs">
            <span className="text-muted">
              Page {queryResult.page} of {queryResult.totalPages} ({queryResult.total} entries)
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={queryResult.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                leftIcon={<ChevronLeft className="w-3.5 h-3.5" />}
              >
                Prev
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={queryResult.page >= queryResult.totalPages}
                onClick={() => setPage((p) => Math.min(queryResult.totalPages, p + 1))}
                rightIcon={<ChevronRight className="w-3.5 h-3.5" />}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Resolve Alert Modal */}
      {resolvingAlert && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleResolveSubmit}
            className="bg-surface border border-border rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <h3 className="text-sm font-bold text-default">
              Resolve Alert: {resolvingAlert.id}
            </h3>
            <p className="text-xs text-secondary">{resolvingAlert.title}</p>
            {resolvingAlert.type === "break_glass_used" && (
              <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300">
                Break-Glass SLA Policy: Reviewer ({viewerContext.email}) must be distinct from actor ({resolvingAlert.actor}).
              </div>
            )}
            {resolveError && (
              <div className="p-2.5 rounded-lg bg-danger/10 border border-danger/30 text-xs text-danger">
                {resolveError}
              </div>
            )}
            <textarea
              required
              rows={3}
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder="Document investigation findings and post-incident sign-off..."
              className="w-full bg-surface border border-border rounded-md p-2.5 text-xs text-default"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setResolvingAlert(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Mark Resolved
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function AccessAuditPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-muted">Loading audit log stream...</div>}>
      <AccessAuditContent />
    </Suspense>
  );
}
