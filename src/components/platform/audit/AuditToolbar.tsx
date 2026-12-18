"use client";

import React from "react";
import { Download, Radio, Search, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import type {
  PlatformAuditModule,
  PlatformAuditSeverity,
} from "@/lib/platform/platform-audit-store";
import { cn } from "@/lib/utils";

interface AuditToolbarProps {
  search: string;
  onSearchChange: (val: string) => void;
  severityFilter: "all" | PlatformAuditSeverity;
  onSeverityChange: (val: "all" | PlatformAuditSeverity) => void;
  moduleFilter: "all" | PlatformAuditModule;
  onModuleChange: (val: "all" | PlatformAuditModule) => void;
  selectedDayKey: string | null;
  onClearDayKey: () => void;
  liveEnabled: boolean;
  onToggleLive: () => void;
  onExportCsv: () => void;
  resultCount: number;
  totalCount: number;
}

const SEVERITY_PILLS: Array<{ value: "all" | PlatformAuditSeverity; label: string }> = [
  { value: "all", label: "All" },
  { value: "info", label: "Info" },
  { value: "change", label: "Change" },
  { value: "notice", label: "Notice" },
  { value: "sensitive", label: "Sensitive" },
  { value: "critical", label: "Critical" },
];

export function AuditToolbar({
  search,
  onSearchChange,
  severityFilter,
  onSeverityChange,
  moduleFilter,
  onModuleChange,
  selectedDayKey,
  onClearDayKey,
  liveEnabled,
  onToggleLive,
  onExportCsv,
  resultCount,
  totalCount,
}: AuditToolbarProps) {
  return (
    <div className="p-3.5 rounded-card bg-surface border border-border shadow-card space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="w-full sm:w-64">
            <Input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search actor, action, tenant, target..."
              leftIcon={<Search className="w-4 h-4" />}
              aria-label="Search audit events"
            />
          </div>

          <div
            className="inline-flex items-center p-1 rounded-button-sm bg-sunken border border-border overflow-x-auto"
            role="group"
            aria-label="Filter by severity"
          >
            {SEVERITY_PILLS.map((pill) => {
              const active = severityFilter === pill.value;
              return (
                <button
                  key={pill.value}
                  type="button"
                  onClick={() => onSeverityChange(pill.value)}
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-36">
            <Select
              value={moduleFilter}
              onChange={(e) =>
                onModuleChange(e.target.value as "all" | PlatformAuditModule)
              }
              aria-label="Filter by module"
            >
              <option value="all">All modules</option>
              <option value="tenants">Tenants</option>
              <option value="plans">Plans</option>
              <option value="support">Support</option>
              <option value="billing">Billing</option>
              <option value="auth">Auth</option>
              <option value="system">System</option>
            </Select>
          </div>

          <button
            type="button"
            onClick={onToggleLive}
            aria-pressed={liveEnabled}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-button-sm border text-xs font-medium transition-colors",
              liveEnabled
                ? "bg-success-bg/70 border-success/40 text-success"
                : "bg-surface border-border text-secondary hover:text-default"
            )}
          >
            <Radio className={cn("w-3.5 h-3.5", liveEnabled && "animate-pulse")} />
            Live - 15s
          </button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            leftIcon={<Download className="w-3.5 h-3.5" />}
            onClick={onExportCsv}
          >
            Export CSV
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="tabular-nums">
            Showing <strong className="text-default">{resultCount}</strong> of{" "}
            <strong className="text-default">{totalCount}</strong> events
          </span>
          {selectedDayKey && (
            <button
              type="button"
              onClick={onClearDayKey}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 border border-primary/30 text-[11px] font-mono font-semibold text-primary hover:bg-primary/15"
            >
              Date: {selectedDayKey}
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
