"use client";

import React from "react";
import { Search, RotateCcw } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { CI_CLASSES, SPEC_LIFECYCLE_STATUSES, ENVIRONMENTS, OPERATIONAL_STATUSES, BUSINESS_CRITICALITIES } from "@/lib/constants";
import { MasterLocationTree } from "@/lib/cmdb/locations";
import { LocationPicker } from "@/components/locations/LocationPicker";

export interface CIFilterState {
  search: string;
  ciClass: string;
  environment: string;
  operationalStatus: string;
  lifecycleStatus?: string;
  criticality: string;
  trustScoreMin: string;
  qualityFlag?: string;
}

interface CIFiltersProps {
  filters: CIFilterState;
  locationTree: MasterLocationTree;
  selectedLocations: string[];
  onLocationsChange: (nextIds: string[]) => void;
  onChange: (filters: CIFilterState) => void;
  onReset: () => void;
  totalFiltered: number;
  totalAll: number;
}

export function CIFilters({
  filters,
  locationTree,
  selectedLocations,
  onLocationsChange,
  onChange,
  onReset,
  totalFiltered,
  totalAll,
}: CIFiltersProps) {
  const handleChange = <K extends keyof CIFilterState>(key: K, value: CIFilterState[K]) => {
    onChange({ ...filters, [key]: value });
  };

  const isFiltered =
    filters.search !== "" ||
    filters.ciClass !== "" ||
    filters.environment !== "" ||
    filters.operationalStatus !== "" ||
    Boolean(filters.lifecycleStatus) ||
    filters.criticality !== "" ||
    filters.trustScoreMin !== "" ||
    Boolean(filters.qualityFlag) ||
    selectedLocations.length > 0;

  return (
    <div className="bg-surface rounded-lg border border-border p-3.5 shadow-subtle space-y-2.5 text-foreground">
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 xl:grid-cols-7 gap-2.5 items-center">
        {/* Search Input */}
        <div className="sm:col-span-2 md:col-span-3 lg:col-span-2 xl:col-span-2">
          <Input
            placeholder="Filter by ID, Name, IP, Owner, Location..."
            value={filters.search}
            onChange={(e) => handleChange("search", e.target.value)}
            leftIcon={<Search className="w-3.5 h-3.5 text-muted" />}
          />
        </div>

        {/* CI Class Filter */}
        <div>
          <Select
            value={filters.ciClass}
            onChange={(e) => handleChange("ciClass", e.target.value)}
          >
            <option value="">All CI Classes</option>
            {CI_CLASSES.map((cls) => (
              <option key={cls} value={cls}>
                {cls}
              </option>
            ))}
          </Select>
        </div>

        {/* Environment Filter */}
        <div>
          <Select
            value={filters.environment}
            onChange={(e) => handleChange("environment", e.target.value)}
          >
            <option value="">All Environments</option>
            {ENVIRONMENTS.map((env) => (
              <option key={env} value={env}>
                {env}
              </option>
            ))}
          </Select>
        </div>

        {/* Operational Status Filter */}
        <div>
          <Select
            value={filters.operationalStatus}
            onChange={(e) => handleChange("operationalStatus", e.target.value)}
          >
            <option value="">All Operational Statuses</option>
            {OPERATIONAL_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </Select>
        </div>

        {/* Criticality Filter */}
        <div>
          <Select
            value={filters.criticality}
            onChange={(e) => handleChange("criticality", e.target.value)}
          >
            <option value="">All Criticalities</option>
            {BUSINESS_CRITICALITIES.map((crit) => (
              <option key={crit} value={crit}>
                {crit.split(" - ")[0]}
              </option>
            ))}
          </Select>
        </div>

        {/* Lifecycle Status Filter */}
        <div>
          <Select
            value={filters.lifecycleStatus || ""}
            onChange={(e) => handleChange("lifecycleStatus", e.target.value)}
          >
            <option value="">All Lifecycle Statuses</option>
            {SPEC_LIFECYCLE_STATUSES.map((life) => (
              <option key={life} value={life}>
                {life}
              </option>
            ))}
          </Select>
        </div>

        {/* Quality Flag Filter */}
        <div>
          <Select
            value={filters.qualityFlag || ""}
            onChange={(e) => handleChange("qualityFlag", e.target.value)}
          >
            <option value="">All Quality Flags</option>
            <option value="Stale">Stale</option>
            <option value="Duplicate">Duplicate Suspect</option>
            <option value="Conflict">Conflict</option>
            <option value="Orphan">Orphan</option>
            <option value="Missing">Missing Owner</option>
          </Select>
        </div>

        {/* Tenant-Scoped Hierarchical Location Filter (synced with global LocationProvider) */}
        <div>
          <LocationPicker
            variant="filter"
            tree={locationTree}
            selectedIds={selectedLocations}
            onChange={onLocationsChange}
          />
        </div>
      </div>

      {/* Filter Status Bar */}
      <div className="flex items-center justify-between pt-1 border-t border-border/50 text-[11px] text-muted">
        <span>
          Showing <strong className="text-foreground">{totalFiltered}</strong> of{" "}
          <strong className="text-foreground">{totalAll}</strong> Configuration Items
        </span>

        {isFiltered && (
          <Button
            variant="ghost"
            size="xs"
            onClick={onReset}
            leftIcon={<RotateCcw className="w-3 h-3" />}
          >
            Reset Filters
          </Button>
        )}
      </div>
    </div>
  );
}
