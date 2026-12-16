"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import * as Popover from "@radix-ui/react-popover";
import { MapPin, Search, X } from "lucide-react";
import { MasterLocationTree } from "@/lib/cmdb/locations";
import {
  buildLocationMapData,
  buildLocationPickerGroups,
  flattenPickerRows,
  formatLocationPickerTrigger,
  getInitialTabForSelection,
  LocationPickerTab,
  PickerRow,
} from "@/lib/locations/pickerModel";
import { usePermission } from "@/components/rbac/usePermission";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { cn } from "@/lib/utils";

const LocationMiniMap = dynamic(
  () => import("@/components/location/LocationMiniMap").then((m) => m.LocationMiniMap),
  { ssr: false }
);

export interface LocationPickerProps {
  tree: MasterLocationTree;
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  variant?: "header" | "filter";
  canManage?: boolean;
  showCounts?: boolean;
  showSearch?: boolean;
}

const ALL_LOCATIONS_ROW_ID = "__all__";

export function LocationPicker({
  tree,
  selectedIds,
  onChange,
  variant = "filter",
  canManage: canManageProp,
  showCounts = true,
  showSearch = true,
}: LocationPickerProps) {
  const { allowed: hasManagePermission } = usePermission(PERMISSIONS.LOCATION_MANAGE);
  const canManage = canManageProp !== undefined ? canManageProp : hasManagePermission;

  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<LocationPickerTab>("sites");
  const [searchQuery, setSearchQuery] = useState("");
  const [hideEmpty, setHideEmpty] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [hoveredLocationId, setHoveredLocationId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listContainerRef = useRef<HTMLDivElement | null>(null);

  const isHeader = variant === "header";
  const isActive = selectedIds.length > 0;
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const { label: triggerLabel, tooltip: triggerTooltip } = useMemo(
    () => formatLocationPickerTrigger(selectedIds, tree),
    [selectedIds, tree]
  );

  const groups = useMemo(
    () =>
      buildLocationPickerGroups(tree, {
        tab: activeTab,
        searchQuery,
        hideEmpty: activeTab === "sites" ? hideEmpty : false,
      }),
    [tree, activeTab, searchQuery, hideEmpty]
  );

  const flatRows = useMemo(() => flattenPickerRows(groups), [groups]);

  const mapData = useMemo(
    () =>
      isHeader
        ? buildLocationMapData(tree, {
            tab: activeTab,
            searchQuery,
            hideEmpty: activeTab === "sites" ? hideEmpty : false,
          })
        : null,
    [isHeader, tree, activeTab, searchQuery, hideEmpty]
  );

  const handleMapHover = (id: string | null) => {
    setHoveredLocationId(id);
    if (id && listContainerRef.current) {
      const targetEl = listContainerRef.current.querySelector(
        `[data-location-id="${CSS.escape(id)}"]`
      );
      if (targetEl && "scrollIntoView" in targetEl) {
        (targetEl as HTMLElement).scrollIntoView({ block: "nearest" });
      }
    }
  };

  const handleMapSelect = (id: string) => {
    if (selectedIdSet.has(id)) {
      onChange([]);
    } else {
      onChange([id]);
    }
    setOpen(false);
  };

  const q = searchQuery.trim().toLowerCase();
  const showAllRow = !q || "all locations".includes(q);

  const navTargets = useMemo(() => {
    const items: Array<{ id: string; isAll?: boolean }> = [];
    if (showAllRow) {
      items.push({ id: ALL_LOCATIONS_ROW_ID, isAll: true });
    }
    flatRows.forEach((row) => items.push({ id: row.id }));
    return items;
  }, [showAllRow, flatRows]);

  const hasOptionalHiddenOption = useMemo(() => {
    let found = false;
    tree.byId.forEach((loc) => {
      if (loc.isOptional) found = true;
    });
    return found;
  }, [tree.byId]);

  useEffect(() => {
    setFocusedIndex(-1);
  }, [activeTab, searchQuery, hideEmpty]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setActiveTab(getInitialTabForSelection(selectedIds, tree));
      setSearchQuery("");
      setFocusedIndex(-1);
    }
    setOpen(nextOpen);
  };

  const handleSelectRow = (rowId: string, isAll?: boolean) => {
    if (isAll || rowId === ALL_LOCATIONS_ROW_ID) {
      onChange([]);
    } else {
      onChange([rowId]);
    }
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (navTargets.length === 0) return;
      const next = Math.min(navTargets.length - 1, focusedIndex + 1);
      setFocusedIndex(next);
      rowRefs.current[next]?.focus();
      rowRefs.current[next]?.scrollIntoView({ block: "nearest" });
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (focusedIndex <= 0) {
        setFocusedIndex(-1);
        searchInputRef.current?.focus();
      } else {
        const next = focusedIndex - 1;
        setFocusedIndex(next);
        rowRefs.current[next]?.focus();
        rowRefs.current[next]?.scrollIntoView({ block: "nearest" });
      }
      return;
    }

    if (e.key === "Enter") {
      if (focusedIndex >= 0 && focusedIndex < navTargets.length) {
        e.preventDefault();
        const target = navTargets[focusedIndex];
        handleSelectRow(target.id, target.isAll);
      } else if (
        document.activeElement === searchInputRef.current &&
        navTargets.length > 0
      ) {
        e.preventDefault();
        const target = navTargets[0];
        handleSelectRow(target.id, target.isAll);
      }
      return;
    }

    // Typing any printable character outside an input focuses the search input
    if (
      showSearch &&
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      document.activeElement !== searchInputRef.current &&
      searchInputRef.current &&
      searchInputRef.current.offsetParent !== null
    ) {
      searchInputRef.current.focus();
    }
  };

  let navCursor = -1;

  const renderSelectableRow = (
    row: PickerRow,
    isLastInSection: boolean
  ) => {
    const idx = ++navCursor;
    const isSelected = selectedIdSet.has(row.id);

    return (
      <button
        key={row.id}
        ref={(el) => {
          rowRefs.current[idx] = el;
        }}
        type="button"
        role="option"
        aria-selected={isSelected}
        data-location-id={row.id}
        onFocus={() => setFocusedIndex(idx)}
        onMouseEnter={() => isHeader && setHoveredLocationId(row.id)}
        onMouseLeave={() => isHeader && setHoveredLocationId((prev) => (prev === row.id ? null : prev))}
        onClick={() => handleSelectRow(row.id)}
        className={cn(
          "w-full flex items-center justify-between gap-3 text-left transition-colors",
          "focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#1F6BFF]",
          "hover:bg-slate-100/80 dark:hover:bg-white/[0.05]",
          isHeader && hoveredLocationId === row.id && "bg-slate-100/90 dark:bg-white/[0.08]",
          !isLastInSection && "border-b border-slate-100 dark:border-[#1E293B]",
          row.indentLevel === 0 && "pl-5 pr-3 py-2 text-[13px]",
          row.indentLevel === 1 && "pl-8 pr-3 py-1.5 text-[12px]",
          row.indentLevel === 2 && "pl-11 pr-3 py-1.5 text-[11.5px]"
        )}
      >
        <span
          className={cn(
            "truncate min-w-0",
            isSelected
              ? "text-[#1F6BFF] dark:text-[#4B8AFF] font-semibold"
              : row.isCity
              ? "text-slate-900 dark:text-slate-100 font-medium"
              : "text-slate-700 dark:text-slate-200"
          )}
        >
          {row.name}
        </span>

        <span className="flex items-center gap-2 shrink-0">
          {showCounts && row.ciCount > 0 && (
            <span
              className={cn(
                "font-mono text-[10px] px-1.5 py-0.5 rounded tabular-nums",
                isSelected
                  ? "bg-[#1F6BFF]/10 text-[#1F6BFF] dark:text-[#4B8AFF]"
                  : "bg-slate-100 dark:bg-[#1E293B] text-slate-500 dark:text-slate-400"
              )}
            >
              {row.ciCount}
            </span>
          )}
          {row.code && (
            <span
              className={cn(
                "font-mono text-[11.5px] tabular-nums",
                isSelected
                  ? "text-[#1F6BFF] dark:text-[#4B8AFF] font-semibold"
                  : "text-slate-500 dark:text-slate-400"
              )}
            >
              {row.code}
            </span>
          )}
        </span>
      </button>
    );
  };

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger asChild>
        {isHeader ? (
          <button
            type="button"
            aria-label={`Location switcher (${triggerLabel})`}
            aria-expanded={open}
            title={triggerTooltip}
            data-testid="header-location-trigger"
            className={cn(
              "inline-flex items-center gap-1.5 px-2 py-1.5 rounded-button text-sm font-bold transition-colors",
              "text-brand-500 dark:text-brand-400 hover:bg-sunken/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            )}
          >
            <span className="truncate max-w-[130px] sm:max-w-[220px]">
              {triggerLabel}
            </span>
            <span
              aria-hidden="true"
              className="text-[9px] leading-none shrink-0 translate-y-[0.5px]"
            >
              {open ? "▲" : "▼"}
            </span>
          </button>
        ) : (
          <button
            type="button"
            aria-label="Filter by Location"
            aria-expanded={open}
            title={triggerTooltip}
            data-testid="filter-location-trigger"
            className={cn(
              "w-full relative flex items-center justify-between gap-2 bg-surface text-default text-sm rounded-input border px-3 py-2 transition-colors",
              "focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 shadow-subtle dark:shadow-none cursor-pointer",
              isActive
                ? "border-primary/60 text-text-default font-medium"
                : "border-border hover:border-border-strong"
            )}
          >
            <span className="flex items-center gap-1.5 min-w-0 truncate">
              <MapPin
                className={cn(
                  "w-3.5 h-3.5 flex-shrink-0",
                  isActive ? "text-primary" : "text-muted"
                )}
              />
              <span className="truncate">{triggerLabel}</span>
            </span>
            <span
              aria-hidden="true"
              className="text-[9px] leading-none text-muted shrink-0"
            >
              {open ? "▲" : "▼"}
            </span>
          </button>
        )}
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={6}
          collisionPadding={isHeader ? { top: 0, bottom: 8, left: 0, right: 0 } : 8}
          onKeyDown={handleKeyDown}
          data-testid="location-picker-panel"
          className={cn(
            "z-[120] flex flex-col overflow-hidden shadow-xl",
            isHeader
              ? "w-screen rounded-b-xl sm:w-[350px] sm:rounded-lg max-h-[calc(100dvh-96px)]"
              : "w-[calc(100vw-16px)] rounded-lg sm:w-[350px] max-h-[calc(100dvh-96px)]",
            "bg-white border border-slate-200 text-slate-900",
            "dark:bg-[#111726] dark:border-[#1E293B] dark:text-slate-100",
            "animate-in fade-in-0 zoom-in-95 duration-150 origin-top-right"
          )}
        >
          {/* Top Segmented Pill Tabs */}
          <div className="px-3 pt-3 pb-2 shrink-0">
            <div
              role="tablist"
              aria-label="Location scope"
              className="grid grid-cols-2 rounded-full border border-slate-200 dark:border-[#1E293B] bg-slate-100/80 dark:bg-[#0B0F19] p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "sites"}
                onClick={() => setActiveTab("sites")}
                className={cn(
                  "px-3 py-1 rounded-full text-xs transition-colors focus:outline-none",
                  activeTab === "sites"
                    ? "bg-[#4B8AFF] text-[#070A12] font-semibold shadow-2xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium"
                )}
              >
                Sites
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "cloud"}
                onClick={() => setActiveTab("cloud")}
                className={cn(
                  "px-3 py-1 rounded-full text-xs transition-colors focus:outline-none",
                  activeTab === "cloud"
                    ? "bg-[#4B8AFF] text-[#070A12] font-semibold shadow-2xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium"
                )}
              >
                Cloud Regions
              </button>
            </div>
          </div>

          {/* Search & Optional Hide-Empty Controls */}
          {showSearch && (
            <div className="px-3 pb-2 space-y-1.5 shrink-0 [@media(max-height:480px)]:hidden">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeTab === "cloud"
                      ? "Search cloud region or code..."
                      : "Search site, city, code, or country..."
                  }
                  aria-label="Search locations"
                  className={cn(
                    "w-full pl-8 pr-7 py-1.5 text-xs rounded-md border transition-colors",
                    "bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400",
                    "dark:bg-[#0B0F19] dark:border-[#1E293B] dark:text-slate-100 dark:placeholder:text-slate-500",
                    "focus:outline-none focus:border-[#1F6BFF] focus:ring-1 focus:ring-[#1F6BFF]"
                  )}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {activeTab === "sites" && hasOptionalHiddenOption && (
                <div className="flex items-center justify-end">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={hideEmpty}
                      onChange={(e) => setHideEmpty(e.target.checked)}
                      className="w-3.5 h-3.5 rounded accent-[#1F6BFF] dark:accent-[#4B8AFF] border-slate-300 dark:border-[#1E293B] bg-white dark:bg-[#0B0F19]"
                    />
                    <span>Hide empty</span>
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Compact Mini Map (Header Variant Only, Lazy-Loaded) */}
          {isHeader && mapData && (
            <LocationMiniMap
              tab={activeTab}
              markers={mapData.markers}
              unmappedChips={mapData.unmappedChips}
              selectedIds={selectedIds}
              hoveredLocationId={hoveredLocationId}
              searchQuery={searchQuery}
              onSelectLocation={handleMapSelect}
              onHoverLocation={handleMapHover}
            />
          )}

          {/* Scrollable List Area */}
          <div
            ref={listContainerRef}
            role="listbox"
            aria-label={activeTab === "cloud" ? "Cloud Regions" : "Sites"}
            className="flex-1 min-h-[140px] overflow-y-auto aws-location-scrollbar"
          >
            {/* First row: All locations */}
            {showAllRow && (
              (() => {
                const allIdx = ++navCursor;
                const isAllSelected = selectedIds.length === 0;
                return (
                  <button
                    ref={(el) => {
                      rowRefs.current[allIdx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isAllSelected}
                    data-location-id={ALL_LOCATIONS_ROW_ID}
                    onFocus={() => setFocusedIndex(allIdx)}
                    onClick={() => handleSelectRow(ALL_LOCATIONS_ROW_ID, true)}
                    className={cn(
                      "w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-[13px] transition-colors",
                      "border-b border-slate-100 dark:border-[#1E293B]",
                      "hover:bg-slate-100/80 dark:hover:bg-white/[0.05]",
                      "focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#1F6BFF]"
                    )}
                  >
                    <span
                      className={cn(
                        isAllSelected
                          ? "text-[#1F6BFF] dark:text-[#4B8AFF] font-semibold"
                          : "text-slate-800 dark:text-slate-100 font-medium"
                      )}
                    >
                      All locations
                    </span>
                  </button>
                );
              })()
            )}

            {groups.length === 0 && !showAllRow ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No locations found
              </div>
            ) : groups.length === 0 && showAllRow && q ? (
              <div className="py-6 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No locations found
              </div>
            ) : (
              groups.map((group) => (
                <div key={group.id}>
                  {/* Group Header: plain light text, no indent, not clickable, no divider */}
                  <div className="px-3 pt-3 pb-1 text-xs font-medium text-slate-500 dark:text-slate-300 select-none">
                    {group.label}
                  </div>

                  {group.subSections.map((section) => (
                    <div key={section.id}>
                      {section.subLabel && (
                        <div className="px-4 pt-1.5 pb-0.5 text-[11px] font-medium text-slate-400 dark:text-slate-400 select-none">
                          {section.subLabel}
                        </div>
                      )}

                      {section.rows.map((row, rIdx) =>
                        renderSelectableRow(row, rIdx === section.rows.length - 1)
                      )}
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>

          {/* Sticky RBAC-Gated Footer */}
          {canManage && (
            <div className="shrink-0 sticky bottom-0 border-t border-slate-200 dark:border-[#1E293B] bg-white/95 dark:bg-[#111726]/95 px-3 py-2.5 flex items-center justify-center gap-3 text-xs">
              <Link
                href="/settings/locations"
                onClick={() => setOpen(false)}
                className="text-[#1F6BFF] dark:text-[#4B8AFF] hover:underline font-medium"
              >
                Manage Locations
              </Link>
              <span
                aria-hidden="true"
                className="h-3.5 w-px bg-slate-200 dark:bg-[#1E293B]"
              />
              <Link
                href="/settings/locations?tab=cloud"
                onClick={() => setOpen(false)}
                className="text-[#1F6BFF] dark:text-[#4B8AFF] hover:underline font-medium"
              >
                Manage Cloud Regions
              </Link>
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
