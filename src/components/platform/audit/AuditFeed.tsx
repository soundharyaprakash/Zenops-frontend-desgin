"use client";

import React, { useEffect, useMemo, useState } from "react";
import { FileSearch } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import { resolveTenantDisplay } from "@/lib/platform/tenant-resolve";
import {
  formatDayHeaderInTimeZone,
  getDayKeyInTimeZone,
} from "@/lib/platform/audit-analytics";
import type {
  PlatformAuditEvent,
  PlatformAuditSeverity,
} from "@/lib/platform/platform-audit-store";

interface AuditFeedProps {
  events: PlatformAuditEvent[];
  totalUnfilteredCount: number;
  onSelectEvent: (evt: PlatformAuditEvent) => void;
  onClearFilters: () => void;
}

const PAGE_STEP = 20;

export function getSeverityBadgeProps(severity: PlatformAuditSeverity): {
  label: string;
  variant: "info" | "success" | "warning" | "danger" | "neutral";
} {
  switch (severity) {
    case "critical":
      return { label: "Critical", variant: "danger" };
    case "sensitive":
      return { label: "Sensitive", variant: "warning" };
    case "notice":
      return { label: "Notice", variant: "success" };
    case "change":
      return { label: "Change", variant: "info" };
    case "info":
    default:
      return { label: "Info", variant: "neutral" };
  }
}

export function AuditFeed({
  events,
  totalUnfilteredCount,
  onSelectEvent,
  onClearFilters,
}: AuditFeedProps) {
  const { timezone, formatDateTime } = useTimezone();
  const { tenants } = usePlatformTenants();
  const [visibleLimit, setVisibleLimit] = useState(PAGE_STEP);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const visibleEvents = useMemo(
    () => events.slice(0, visibleLimit),
    [events, visibleLimit]
  );

  const groupedByDay = useMemo(() => {
    const groups: Array<{ dayKey: string; label: string; items: PlatformAuditEvent[] }> = [];
    const map = new Map<string, PlatformAuditEvent[]>();

    visibleEvents.forEach((evt) => {
      const key = getDayKeyInTimeZone(evt.timestamp, timezone) || "unknown";
      const existing = map.get(key);
      if (existing) {
        existing.push(evt);
      } else {
        const arr = [evt];
        map.set(key, arr);
        groups.push({
          dayKey: key,
          label: formatDayHeaderInTimeZone(key, timezone),
          items: arr,
        });
      }
    });
    return groups;
  }, [visibleEvents, timezone]);

  if (totalUnfilteredCount === 0) {
    return (
      <EmptyState
        icon={<FileSearch className="w-5 h-5" />}
        title="No audit events yet"
        description="Administrative actions across Tenants, Plans, Support, and Billing appear here."
      />
    );
  }

  if (events.length === 0) {
    return (
      <EmptyState
        icon={<FileSearch className="w-5 h-5" />}
        title="No matching audit events"
        description="Clear search, severity, module, or date filters to view events."
        action={
          <Button type="button" variant="outline" size="sm" onClick={onClearFilters}>
            Clear filters
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {groupedByDay.map((group) => (
        <div
          key={group.dayKey}
          className="rounded-card border border-border bg-surface shadow-card overflow-hidden"
        >
          <div className="px-4 py-2 bg-sunken/70 border-b border-border flex items-center justify-between text-xs">
            <span className="font-bold text-default">{group.label}</span>
            <span className="font-mono text-muted tabular-nums">
              {group.items.length} events
            </span>
          </div>

          <div className="divide-y divide-border/60">
            {group.items.map((evt) => {
              const sevBadge = getSeverityBadgeProps(evt.severity);
              return (
                <button
                  key={evt.id}
                  type="button"
                  onClick={() => onSelectEvent(evt)}
                  className="w-full text-left px-4 py-3 hover:bg-sunken/50 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Lozenge appearance="subtle" variant={sevBadge.variant} size="sm">
                        {sevBadge.label}
                      </Lozenge>
                      <span className="px-1.5 py-0.5 rounded bg-sunken border border-border text-[10px] font-mono uppercase text-secondary">
                        {evt.module}
                      </span>
                      <span className="text-xs font-semibold text-default">
                        {evt.summary}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted">
                      <span>
                        Actor: <strong className="text-secondary">{evt.actor}</strong>
                      </span>
                      <span className="font-mono">{evt.action}</span>
                      {(evt.tenantId || evt.tenantName || evt.target) && (
                        <span>
                          ·{" "}
                          {evt.tenantId
                            ? resolveTenantDisplay(evt.tenantId, tenants, evt.tenantName).name
                            : evt.tenantName || evt.target}
                        </span>
                      )}
                    </div>
                  </div>

                  <time
                    dateTime={evt.timestamp}
                    className="font-mono text-[11px] text-muted tabular-nums shrink-0"
                  >
                    {mounted ? formatDateTime(evt.timestamp) : "—"}
                  </time>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {visibleEvents.length < events.length && (
        <div className="flex justify-center pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setVisibleLimit((n) => n + PAGE_STEP)}
          >
            Load more ({events.length - visibleEvents.length} remaining)
          </Button>
        </div>
      )}
    </div>
  );
}
