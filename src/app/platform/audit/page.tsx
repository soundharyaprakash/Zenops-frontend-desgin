"use client";

import React, { useEffect, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { useCMDB } from "@/context/cmdb-context";
import { useTimezone } from "@/lib/timezone/timezone-context";
import {
  usePlatformAudit,
  type PlatformAuditModule,
  type PlatformAuditSeverity,
} from "@/lib/platform/platform-audit-store";
import {
  computeAuditAnalytics,
  getDayKeyInTimeZone,
  type AuditChartView,
  type AuditRangeDays,
} from "@/lib/platform/audit-analytics";
import { AuditInsightStrip } from "@/components/platform/audit/AuditInsightStrip";
import { AuditActivityChart } from "@/components/platform/audit/AuditActivityChart";
import { AuditToolbar } from "@/components/platform/audit/AuditToolbar";
import { AuditFeed } from "@/components/platform/audit/AuditFeed";
import { AuditDetailDrawer } from "@/components/platform/audit/AuditDetailDrawer";

export default function PlatformAuditPage() {
  const { showToast } = useCMDB();
  const { timezone, formatDateTime } = useTimezone();
  const { events, hydrated, refresh, resetAuditData } = usePlatformAudit();

  const [rangeDays, setRangeDays] = useState<AuditRangeDays>(14);
  const [chartView, setChartView] = useState<AuditChartView>("events");
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState<"all" | PlatformAuditSeverity>("all");
  const [moduleFilter, setModuleFilter] = useState<"all" | PlatformAuditModule>("all");
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [liveEnabled, setLiveEnabled] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [anchorNowMs, setAnchorNowMs] = useState<number | null>(null);

  useEffect(() => {
    setAnchorNowMs(Date.now());
  }, [events.length]);

  // Live 15s auto-refresh interval (cleaned up on toggle/unmount)
  useEffect(() => {
    if (!liveEnabled) return;
    const timer = setInterval(() => {
      refresh();
      setAnchorNowMs(Date.now());
    }, 15000);
    return () => clearInterval(timer);
  }, [liveEnabled, refresh]);

  const analytics = useMemo(
    () =>
      computeAuditAnalytics(
        events,
        rangeDays,
        timezone,
        anchorNowMs ?? Date.UTC(2026, 11, 18, 12, 0, 0)
      ),
    [events, rangeDays, timezone, anchorNowMs]
  );

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((evt) => {
      if (severityFilter !== "all" && evt.severity !== severityFilter) return false;
      if (moduleFilter !== "all" && evt.module !== moduleFilter) return false;
      if (selectedDayKey) {
        const key = getDayKeyInTimeZone(evt.timestamp, timezone);
        if (key !== selectedDayKey) return false;
      }
      if (q) {
        const hay = `${evt.id} ${evt.actor} ${evt.action} ${evt.summary} ${evt.target} ${
          evt.tenantName || ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, severityFilter, moduleFilter, selectedDayKey, timezone, search]);

  const selectedEvent =
    events.find((e) => e.id === selectedEventId) || null;

  const handleClearFilters = () => {
    setSearch("");
    setSeverityFilter("all");
    setModuleFilter("all");
    setSelectedDayKey(null);
  };

  const handleExportCsv = () => {
    const headers = [
      "ID",
      "Timestamp (Local)",
      "Timestamp (UTC)",
      "Module",
      "Severity",
      "Actor",
      "Action",
      "Target",
      "Tenant",
      "Summary",
      "Before",
      "After",
    ];
    const esc = (v: string | undefined) =>
      `"${String(v ?? "").replace(/"/g, '""')}"`;

    const rows = filteredEvents.map((e) =>
      [
        e.id,
        formatDateTime(e.timestamp),
        e.timestamp,
        e.module,
        e.severity,
        e.actor,
        e.action,
        e.target,
        e.tenantName || e.tenantId || "",
        e.summary,
        e.beforeValue,
        e.afterValue,
      ]
        .map(esc)
        .join(",")
    );

    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "zenops-platform-audit.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("success", "Audit log exported", `${filteredEvents.length} events exported to CSV.`);
  };

  if (!hydrated) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-card" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-card" />
        <Skeleton className="h-14 rounded-card" />
        <Skeleton className="h-72 rounded-card" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-default">
            Platform audit
          </h1>
          <p className="text-xs text-secondary mt-1">
            Immutable control-plane activity stream across Tenants, Plans, Support, and Billing.
          </p>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
          onClick={() => {
            resetAuditData();
            handleClearFilters();
            showToast("info", "Audit seed restored", "Restored 30-day platform audit dataset.");
          }}
        >
          Reset demo data
        </Button>
      </div>

      {/* Insight Strip */}
      <AuditInsightStrip summary={analytics} rangeDays={rangeDays} />

      {/* Activity Chart */}
      <AuditActivityChart
        summary={analytics}
        rangeDays={rangeDays}
        onRangeChange={setRangeDays}
        chartView={chartView}
        onChartViewChange={setChartView}
        selectedDayKey={selectedDayKey}
        onSelectDayKey={setSelectedDayKey}
      />

      {/* Toolbar */}
      <AuditToolbar
        search={search}
        onSearchChange={setSearch}
        severityFilter={severityFilter}
        onSeverityChange={setSeverityFilter}
        moduleFilter={moduleFilter}
        onModuleChange={setModuleFilter}
        selectedDayKey={selectedDayKey}
        onClearDayKey={() => setSelectedDayKey(null)}
        liveEnabled={liveEnabled}
        onToggleLive={() => {
          setLiveEnabled((prev) => {
            const next = !prev;
            showToast(
              "info",
              next ? "Live refresh enabled" : "Live refresh paused",
              next ? "Polling control-plane audit store every 15s." : "Manual refresh active."
            );
            return next;
          });
        }}
        onExportCsv={handleExportCsv}
        resultCount={filteredEvents.length}
        totalCount={events.length}
      />

      {/* Feed */}
      <AuditFeed
        events={filteredEvents}
        totalUnfilteredCount={events.length}
        onSelectEvent={(evt) => setSelectedEventId(evt.id)}
        onClearFilters={handleClearFilters}
      />

      {/* Detail Drawer */}
      <AuditDetailDrawer
        event={selectedEvent}
        onClose={() => setSelectedEventId(null)}
      />
    </div>
  );
}
