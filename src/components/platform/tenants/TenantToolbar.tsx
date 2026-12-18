"use client";

import React from "react";
import { Download, LayoutGrid, List, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import type { TenantPlan, TenantStatus } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

export type TenantSortOption = "created_desc" | "name_asc" | "usage_desc" | "ci_used_desc";
export type TenantViewMode = "grid" | "list";

interface TenantToolbarProps {
  search: string;
  onSearchChange: (val: string) => void;
  statusFilter: "all" | TenantStatus;
  onStatusFilterChange: (val: "all" | TenantStatus) => void;
  planFilter: "all" | TenantPlan;
  onPlanFilterChange: (val: "all" | TenantPlan) => void;
  sortBy: TenantSortOption;
  onSortByChange: (val: TenantSortOption) => void;
  viewMode: TenantViewMode;
  onViewModeChange: (val: TenantViewMode) => void;
  onExportCsv: () => void;
  onOpenAddWizard: () => void;
}

const STATUS_PILLS: Array<{ value: "all" | TenantStatus; label: string }> = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "trial", label: "Trial" },
  { value: "suspended", label: "Suspended" },
];

export function TenantToolbar({
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  planFilter,
  onPlanFilterChange,
  sortBy,
  onSortByChange,
  viewMode,
  onViewModeChange,
  onExportCsv,
  onOpenAddWizard,
}: TenantToolbarProps) {
  return (
    <div className="p-3.5 rounded-card bg-surface border border-border shadow-card space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Search + Status Pills */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
          <div className="w-full sm:w-72">
            <Input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search name, subdomain, admin, ID..."
              leftIcon={<Search className="w-4 h-4" />}
              aria-label="Search tenants"
            />
          </div>

          <div
            className="inline-flex items-center p-1 rounded-button-sm bg-sunken border border-border overflow-x-auto"
            role="group"
            aria-label="Filter by status"
          >
            {STATUS_PILLS.map((pill) => {
              const active = statusFilter === pill.value;
              return (
                <button
                  key={pill.value}
                  type="button"
                  onClick={() => onStatusFilterChange(pill.value)}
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

        {/* Plan, Sort, View Toggle, Export, Add */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-36">
            <Select
              value={planFilter}
              onChange={(e) => onPlanFilterChange(e.target.value as "all" | TenantPlan)}
              aria-label="Filter by plan"
            >
              <option value="all">All plans</option>
              <option value="small">Small Scale</option>
              <option value="mid">Mid-Level</option>
              <option value="enterprise">Enterprise</option>
            </Select>
          </div>

          <div className="w-40">
            <Select
              value={sortBy}
              onChange={(e) => onSortByChange(e.target.value as TenantSortOption)}
              aria-label="Sort organizations"
            >
              <option value="created_desc">Newest first</option>
              <option value="name_asc">Name (A-Z)</option>
              <option value="usage_desc">Highest quota %</option>
              <option value="ci_used_desc">Most CIs</option>
            </Select>
          </div>

          <div
            className="inline-flex items-center p-0.5 rounded-button-sm bg-sunken border border-border"
            role="group"
            aria-label="View mode"
          >
            <button
              type="button"
              onClick={() => onViewModeChange("grid")}
              className={cn(
                "p-1.5 rounded-[7px] transition-colors",
                viewMode === "grid"
                  ? "bg-surface text-primary shadow-subtle"
                  : "text-muted hover:text-default"
              )}
              aria-label="Grid view"
              title="Grid view"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange("list")}
              className={cn(
                "p-1.5 rounded-[7px] transition-colors",
                viewMode === "list"
                  ? "bg-surface text-primary shadow-subtle"
                  : "text-muted hover:text-default"
              )}
              aria-label="List view"
              title="List view"
            >
              <List className="w-4 h-4" />
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            leftIcon={<Download className="w-3.5 h-3.5" />}
            onClick={onExportCsv}
          >
            Export CSV
          </Button>

          <Button
            type="button"
            variant="primary"
            size="sm"
            leftIcon={<Plus className="w-3.5 h-3.5" />}
            onClick={onOpenAddWizard}
          >
            + Add Organization
          </Button>
        </div>
      </div>
    </div>
  );
}
