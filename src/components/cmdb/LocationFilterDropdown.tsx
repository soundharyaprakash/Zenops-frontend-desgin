"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Globe,
  Building2,
  MapPin,
  Minus,
  Search,
  Server,
  X,
} from "lucide-react";
import { CILocationType } from "@/types/cmdb";
import { TenantLocationTree } from "@/lib/cmdb/locations";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

interface LocationFilterDropdownProps {
  tree: TenantLocationTree;
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
}

interface TreeNavItem {
  key: string;
  kind: "country" | "city" | "site" | "unassigned";
  leafIds: string[];
  groupId?: string;
}

function getSiteIcon(type: CILocationType) {
  switch (type) {
    case "Cloud Region":
      return <Cloud className="w-3.5 h-3.5 text-brand-blue flex-shrink-0" />;
    case "Data Center":
      return <Server className="w-3.5 h-3.5 text-primary flex-shrink-0" />;
    case "Office":
      return <Building2 className="w-3.5 h-3.5 text-success flex-shrink-0" />;
    default:
      return <MapPin className="w-3.5 h-3.5 text-text-muted flex-shrink-0" />;
  }
}

function CheckboxIndicator({
  checked,
  indeterminate,
}: {
  checked: boolean;
  indeterminate?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "w-4 h-4 rounded-[4px] flex items-center justify-center border transition-colors flex-shrink-0",
        checked || indeterminate
          ? "bg-primary border-primary text-white"
          : "bg-surface border-border-strong dark:border-white/25"
      )}
    >
      {checked ? (
        <Check className="w-3 h-3 stroke-[2.5]" />
      ) : indeterminate ? (
        <Minus className="w-3 h-3 stroke-[2.5]" />
      ) : null}
    </span>
  );
}

export function LocationFilterDropdown({
  tree,
  selectedIds,
  onChange,
}: LocationFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [draftIds, setDraftIds] = useState<string[]>(selectedIds);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const rowRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Sync draft selection when popover opens or parent selection resets (e.g. tenant switch)
  useEffect(() => {
    setDraftIds(selectedIds);
  }, [selectedIds]);

  // Expand all countries/cities by default when tree changes
  useEffect(() => {
    const initialExpanded: Record<string, boolean> = {};
    tree.countries.forEach((country) => {
      initialExpanded[country.id] = true;
      country.cities.forEach((city) => {
        initialExpanded[city.id] = true;
      });
    });
    setExpandedGroups(initialExpanded);
  }, [tree.countries]);

  const draftSet = useMemo(() => new Set(draftIds), [draftIds]);
  const q = searchQuery.trim().toLowerCase();

  const filteredCountries = useMemo(() => {
    if (!q) return tree.countries;
    return tree.countries
      .map((country) => {
        const countryMatches = country.name.toLowerCase().includes(q);
        const matchingCities = country.cities
          .map((city) => {
            const cityMatches = city.name.toLowerCase().includes(q);
            const matchingSites = city.sites.filter(
              (site) =>
                countryMatches ||
                cityMatches ||
                site.name.toLowerCase().includes(q) ||
                site.type.toLowerCase().includes(q) ||
                site.fullPath.toLowerCase().includes(q)
            );
            if (matchingSites.length === 0) return null;
            return {
              ...city,
              sites: matchingSites,
            };
          })
          .filter((c): c is NonNullable<typeof c> => c !== null);

        if (matchingCities.length === 0) return null;
        return {
          ...country,
          cities: matchingCities,
        };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);
  }, [tree.countries, q]);

  const showUnassigned =
    tree.unassignedCount > 0 || (q !== "" && "unassigned".includes(q));

  // Flattened visible navigable items for ArrowUp / ArrowDown / Space keyboard nav
  const visibleNavItems = useMemo<TreeNavItem[]>(() => {
    const items: TreeNavItem[] = [];
    filteredCountries.forEach((country) => {
      items.push({
        key: country.id,
        kind: "country",
        leafIds: country.leafIds,
        groupId: country.id,
      });
      const countryOpen = q !== "" || expandedGroups[country.id] !== false;
      if (countryOpen) {
        country.cities.forEach((city) => {
          items.push({
            key: city.id,
            kind: "city",
            leafIds: city.leafIds,
            groupId: city.id,
          });
          const cityOpen = q !== "" || expandedGroups[city.id] !== false;
          if (cityOpen) {
            city.sites.forEach((site) => {
              items.push({
                key: site.id,
                kind: "site",
                leafIds: [site.id],
              });
            });
          }
        });
      }
    });
    if (showUnassigned) {
      items.push({
        key: "unassigned",
        kind: "unassigned",
        leafIds: ["unassigned"],
      });
    }
    return items;
  }, [filteredCountries, expandedGroups, q, showUnassigned]);

  const toggleLeafSet = (leafIds: string[]) => {
    if (leafIds.length === 0) return;
    setDraftIds((prev) => {
      const next = new Set(prev);
      const allSelected = leafIds.every((id) => next.has(id));
      if (allSelected) {
        leafIds.forEach((id) => next.delete(id));
      } else {
        leafIds.forEach((id) => next.add(id));
      }
      return Array.from(next);
    });
  };

  const toggleGroupExpand = (groupId: string) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [groupId]: prev[groupId] === false,
    }));
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setDraftIds(selectedIds);
      setSearchQuery("");
      setFocusedIndex(-1);
    }
    setOpen(nextOpen);
  };

  const handleClear = () => {
    setDraftIds([]);
  };

  const handleApply = () => {
    onChange(draftIds);
    setOpen(false);
  };

  const handleTreeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (visibleNavItems.length === 0) return;
      const next = Math.min(visibleNavItems.length - 1, focusedIndex + 1);
      setFocusedIndex(next);
      rowRefs.current[next]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (focusedIndex <= 0) {
        setFocusedIndex(-1);
        searchInputRef.current?.focus();
      } else {
        const next = focusedIndex - 1;
        setFocusedIndex(next);
        rowRefs.current[next]?.focus();
      }
    } else if (e.key === " " && focusedIndex >= 0 && focusedIndex < visibleNavItems.length) {
      e.preventDefault();
      toggleLeafSet(visibleNavItems[focusedIndex].leafIds);
    } else if (
      (e.key === "ArrowRight" || e.key === "ArrowLeft") &&
      focusedIndex >= 0 &&
      focusedIndex < visibleNavItems.length
    ) {
      const item = visibleNavItems[focusedIndex];
      if (item.groupId) {
        e.preventDefault();
        setExpandedGroups((prev) => ({
          ...prev,
          [item.groupId!]: e.key === "ArrowRight",
        }));
      }
    }
  };

  // Trigger label formatting
  const triggerLabel = useMemo(() => {
    if (selectedIds.length === 0) return "All Locations";
    if (selectedIds.length === 1) {
      const onlyId = selectedIds[0];
      if (onlyId === "unassigned") return "Unassigned";
      return tree.leavesById.get(onlyId)?.name || onlyId;
    }
    return `${selectedIds.length} Locations`;
  }, [selectedIds, tree.leavesById]);

  let navCursor = -1;

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label="Filter by Location"
          aria-expanded={open}
          className={cn(
            "w-full relative flex items-center justify-between gap-2 bg-surface text-default text-sm rounded-input border px-3 py-2 transition-colors",
            "focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 shadow-subtle dark:shadow-none cursor-pointer",
            selectedIds.length > 0
              ? "border-primary/60 text-text-default font-medium"
              : "border-border hover:border-border-strong"
          )}
        >
          <span className="flex items-center gap-1.5 min-w-0 truncate">
            <MapPin
              className={cn(
                "w-3.5 h-3.5 flex-shrink-0",
                selectedIds.length > 0 ? "text-primary" : "text-muted"
              )}
            />
            <span className="truncate">{triggerLabel}</span>
          </span>
          <ChevronDown
            className={cn(
              "w-3.5 h-3.5 text-muted flex-shrink-0 transition-transform duration-150",
              open && "rotate-180"
            )}
          />
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={16}
          onKeyDown={handleTreeKeyDown}
          className={cn(
            "z-[70] w-[320px] max-w-[calc(100vw-24px)] rounded-lg bg-[var(--overlay)] text-text-default",
            "border border-border-strong dark:ring-1 dark:ring-white/10 shadow-dropdown",
            "focus:outline-none overflow-hidden"
          )}
        >
          {/* Search box */}
          <div className="p-2.5 border-b border-border/70 dark:border-white/10">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setFocusedIndex(-1);
                }}
                placeholder="Search locations..."
                aria-label="Search locations"
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-surface border border-border hover:border-border-strong dark:border-white/15 rounded-input text-text-default placeholder:text-text-muted focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear location search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-default"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Hierarchical Tree */}
          <div
            role="tree"
            aria-label="Tenant CI Locations"
            className="max-h-72 overflow-y-auto p-1.5 space-y-0.5 text-xs"
          >
            {filteredCountries.length === 0 && !showUnassigned ? (
              <div className="py-6 text-center text-xs text-text-muted">
                No matching locations in this tenant
              </div>
            ) : (
              <>
                {filteredCountries.map((country) => {
                  const countryIdx = ++navCursor;
                  const countryChecked =
                    country.leafIds.length > 0 &&
                    country.leafIds.every((id) => draftSet.has(id));
                  const countrySome =
                    !countryChecked && country.leafIds.some((id) => draftSet.has(id));
                  const isCountryExpanded =
                    q !== "" || expandedGroups[country.id] !== false;

                  return (
                    <div key={country.id} role="treeitem" aria-expanded={isCountryExpanded}>
                      {/* Country Row */}
                      <div className="flex items-center gap-1 rounded hover:bg-sunken/80 transition-colors pr-1.5">
                        <button
                          type="button"
                          onClick={() => toggleGroupExpand(country.id)}
                          aria-label={`${isCountryExpanded ? "Collapse" : "Expand"} ${country.name}`}
                          className="p-1 text-text-muted hover:text-text-default rounded"
                        >
                          {isCountryExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          ref={(el) => {
                            rowRefs.current[countryIdx] = el;
                          }}
                          type="button"
                          onFocus={() => setFocusedIndex(countryIdx)}
                          onClick={() => toggleLeafSet(country.leafIds)}
                          className="flex-1 flex items-center justify-between gap-2 py-1.5 text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded"
                        >
                          <span className="flex items-center gap-2 min-w-0 font-semibold text-text-default">
                            <CheckboxIndicator
                              checked={countryChecked}
                              indeterminate={countrySome}
                            />
                            <Globe className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                            <span className="truncate">{country.name}</span>
                          </span>
                          <span className="font-mono text-[10.5px] text-text-muted bg-sunken px-1.5 py-0.5 rounded flex-shrink-0">
                            {country.count}
                          </span>
                        </button>
                      </div>

                      {/* Cities / Regions */}
                      {isCountryExpanded && (
                        <div className="pl-4 space-y-0.5 mt-0.5">
                          {country.cities.map((city) => {
                            const cityIdx = ++navCursor;
                            const cityChecked =
                              city.leafIds.length > 0 &&
                              city.leafIds.every((id) => draftSet.has(id));
                            const citySome =
                              !cityChecked &&
                              city.leafIds.some((id) => draftSet.has(id));
                            const isCityExpanded =
                              q !== "" || expandedGroups[city.id] !== false;

                            return (
                              <div key={city.id} role="treeitem" aria-expanded={isCityExpanded}>
                                <div className="flex items-center gap-1 rounded hover:bg-sunken/80 transition-colors pr-1.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleGroupExpand(city.id)}
                                    aria-label={`${isCityExpanded ? "Collapse" : "Expand"} ${city.name}`}
                                    className="p-1 text-text-muted hover:text-text-default rounded"
                                  >
                                    {isCityExpanded ? (
                                      <ChevronDown className="w-3 h-3" />
                                    ) : (
                                      <ChevronRight className="w-3 h-3" />
                                    )}
                                  </button>
                                  <button
                                    ref={(el) => {
                                      rowRefs.current[cityIdx] = el;
                                    }}
                                    type="button"
                                    onFocus={() => setFocusedIndex(cityIdx)}
                                    onClick={() => toggleLeafSet(city.leafIds)}
                                    className="flex-1 flex items-center justify-between gap-2 py-1 text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded"
                                  >
                                    <span className="flex items-center gap-2 min-w-0 font-medium text-text-secondary">
                                      <CheckboxIndicator
                                        checked={cityChecked}
                                        indeterminate={citySome}
                                      />
                                      <span className="truncate">{city.name}</span>
                                    </span>
                                    <span className="font-mono text-[10.5px] text-text-muted bg-sunken px-1.5 py-0.5 rounded flex-shrink-0">
                                      {city.count}
                                    </span>
                                  </button>
                                </div>

                                {/* Sites / DCs / Offices / Cloud Regions */}
                                {isCityExpanded && (
                                  <div className="pl-5 space-y-0.5 mt-0.5">
                                    {city.sites.map((site) => {
                                      const siteIdx = ++navCursor;
                                      const isChecked = draftSet.has(site.id);
                                      return (
                                        <button
                                          key={site.id}
                                          ref={(el) => {
                                            rowRefs.current[siteIdx] = el;
                                          }}
                                          role="treeitem"
                                          aria-selected={isChecked}
                                          type="button"
                                          onFocus={() => setFocusedIndex(siteIdx)}
                                          onClick={() => toggleLeafSet([site.id])}
                                          className={cn(
                                            "w-full flex items-center justify-between gap-2 px-1.5 py-1.5 rounded text-left transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-primary",
                                            isChecked
                                              ? "bg-selected-bg/60 dark:bg-primary/15 text-text-default"
                                              : "hover:bg-sunken/80 text-text-secondary"
                                          )}
                                        >
                                          <span className="flex items-center gap-2 min-w-0">
                                            <CheckboxIndicator checked={isChecked} />
                                            {getSiteIcon(site.type)}
                                            <span className="truncate font-medium">
                                              {site.name}
                                            </span>
                                          </span>
                                          <span className="font-mono text-[10.5px] text-text-muted bg-sunken px-1.5 py-0.5 rounded flex-shrink-0">
                                            {site.count}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Unassigned option at bottom */}
                {showUnassigned && (
                  <div className="pt-1 mt-1 border-t border-border/60 dark:border-white/10">
                    {(() => {
                      const unIdx = ++navCursor;
                      const isUnChecked = draftSet.has("unassigned");
                      return (
                        <button
                          ref={(el) => {
                            rowRefs.current[unIdx] = el;
                          }}
                          role="treeitem"
                          aria-selected={isUnChecked}
                          type="button"
                          onFocus={() => setFocusedIndex(unIdx)}
                          onClick={() => toggleLeafSet(["unassigned"])}
                          className={cn(
                            "w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-primary",
                            isUnChecked
                              ? "bg-selected-bg/60 dark:bg-primary/15 text-text-default"
                              : "hover:bg-sunken/80 text-text-muted"
                          )}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <CheckboxIndicator checked={isUnChecked} />
                            <span className="truncate font-medium">Unassigned</span>
                          </span>
                          <span className="font-mono text-[10.5px] text-text-muted bg-sunken px-1.5 py-0.5 rounded flex-shrink-0">
                            {tree.unassignedCount}
                          </span>
                        </button>
                      );
                    })()}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer actions */}
          <div className="p-2.5 border-t border-border/70 dark:border-white/10 bg-sunken/40 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={handleClear}
              disabled={draftIds.length === 0}
            >
              Clear
            </Button>
            <div className="flex items-center gap-2">
              {draftIds.length > 0 && (
                <span className="text-[11px] font-mono text-text-muted">
                  {draftIds.length} selected
                </span>
              )}
              <Button type="button" variant="primary" size="xs" onClick={handleApply}>
                Apply
              </Button>
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
