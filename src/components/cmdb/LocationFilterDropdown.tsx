"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  DoorClosed,
  Globe,
  HardDrive,
  Layers,
  MapPin,
  Minus,
  Search,
  Server,
  X,
} from "lucide-react";
import { CILocationType } from "@/types/cmdb";
import {
  MasterLocationNode,
  MasterLocationTree,
} from "@/lib/cmdb/locations";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

interface LocationFilterDropdownProps {
  tree: MasterLocationTree;
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  variant?: "filter" | "header";
}

interface TreeNavItem {
  key: string;
  toggleIds: string[];
  hasChildren: boolean;
  groupId?: string;
}

export function getLocationTypeIcon(type: CILocationType) {
  switch (type) {
    case "Region":
      return <Globe className="w-3.5 h-3.5 text-primary flex-shrink-0" />;
    case "Country":
    case "Zone":
      return <Globe className="w-3.5 h-3.5 text-brand-blue flex-shrink-0" />;
    case "City":
      return <MapPin className="w-3.5 h-3.5 text-text-secondary flex-shrink-0" />;
    case "Cloud Region":
    case "Remote":
      return <Cloud className="w-3.5 h-3.5 text-brand-blue flex-shrink-0" />;
    case "Data Center":
    case "Colo":
      return <Server className="w-3.5 h-3.5 text-primary flex-shrink-0" />;
    case "Office":
    case "Site":
    case "Building":
      return <Building2 className="w-3.5 h-3.5 text-success flex-shrink-0" />;
    case "Floor":
      return <Layers className="w-3.5 h-3.5 text-text-muted flex-shrink-0" />;
    case "Room":
      return <DoorClosed className="w-3.5 h-3.5 text-text-muted flex-shrink-0" />;
    case "Rack":
      return <HardDrive className="w-3.5 h-3.5 text-warning flex-shrink-0" />;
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

function filterMasterNodes(
  nodes: MasterLocationNode[],
  query: string
): MasterLocationNode[] {
  if (!query) return nodes;
  const matched: MasterLocationNode[] = [];

  for (const node of nodes) {
    const loc = node.location;
    const selfMatches =
      loc.name.toLowerCase().includes(query) ||
      (loc.code || "").toLowerCase().includes(query) ||
      loc.type.toLowerCase().includes(query) ||
      (loc.path || "").toLowerCase().includes(query) ||
      (loc.city || "").toLowerCase().includes(query) ||
      (loc.country || "").toLowerCase().includes(query) ||
      (loc.regionCode || "").toLowerCase().includes(query);

    if (selfMatches) {
      matched.push(node);
    } else {
      const filteredChildren = filterMasterNodes(node.children, query);
      if (filteredChildren.length > 0) {
        matched.push({
          ...node,
          children: filteredChildren,
        });
      }
    }
  }
  return matched;
}

export function LocationFilterDropdown({
  tree,
  selectedIds,
  onChange,
  variant = "filter",
}: LocationFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [draftIds, setDraftIds] = useState<string[]>(selectedIds);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const rowRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraftIds(selectedIds);
  }, [selectedIds]);

  // Expand Regions, Countries, Zones, and Cities cleanly by default; keep sub-site Buildings/Floors collapsed unless searched
  useEffect(() => {
    const initialExpanded: Record<string, boolean> = {};
    tree.nodesById.forEach((node) => {
      initialExpanded[node.location.id] = node.depth < 4;
    });
    setExpandedGroups(initialExpanded);
  }, [tree.nodesById]);

  const draftSet = useMemo(() => new Set(draftIds), [draftIds]);
  const q = searchQuery.trim().toLowerCase();

  const filteredRoots = useMemo(
    () => filterMasterNodes(tree.roots, q),
    [tree.roots, q]
  );

  const showUnassigned =
    tree.unassignedCount > 0 || (q !== "" && "unassigned".includes(q));

  // Flattened visible navigable items for ArrowUp / ArrowDown / Space keyboard nav
  const visibleNavItems = useMemo<TreeNavItem[]>(() => {
    const items: TreeNavItem[] = [];
    const walk = (node: MasterLocationNode) => {
      const hasChildren = node.children.length > 0;
      const toggleIds = [node.location.id, ...node.descendantIds];
      items.push({
        key: node.location.id,
        toggleIds,
        hasChildren,
        groupId: hasChildren ? node.location.id : undefined,
      });
      const isExpanded = q !== "" || expandedGroups[node.location.id] !== false;
      if (hasChildren && isExpanded) {
        node.children.forEach(walk);
      }
    };
    filteredRoots.forEach(walk);
    if (showUnassigned) {
      items.push({
        key: "unassigned",
        toggleIds: ["unassigned"],
        hasChildren: false,
      });
    }
    return items;
  }, [filteredRoots, expandedGroups, q, showUnassigned]);

  const toggleSubtreeIds = (ids: string[]) => {
    if (ids.length === 0) return;
    setDraftIds((prev) => {
      const next = new Set(prev);
      const allSelected = ids.every((id) => next.has(id));
      if (allSelected) {
        ids.forEach((id) => next.delete(id));
      } else {
        ids.forEach((id) => next.add(id));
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
      toggleSubtreeIds(visibleNavItems[focusedIndex].toggleIds);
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

  // Trigger label + full path tooltip formatting from Master List
  const { triggerLabel, triggerTooltip } = useMemo(() => {
    if (selectedIds.length === 0) {
      return {
        triggerLabel: "All Locations",
        triggerTooltip: "Filter workspace by CI Location",
      };
    }
    if (selectedIds.length === 1) {
      const onlyId = selectedIds[0];
      if (onlyId === "unassigned") {
        return { triggerLabel: "Unassigned", triggerTooltip: "Unassigned location" };
      }
      const loc = tree.byId.get(onlyId);
      return {
        triggerLabel: loc?.name || onlyId,
        triggerTooltip: loc?.path || loc?.name || onlyId,
      };
    }
    const paths = selectedIds
      .map((id) =>
        id === "unassigned"
          ? "Unassigned"
          : tree.byId.get(id)?.path || tree.byId.get(id)?.name || id
      )
      .slice(0, 5)
      .join(", ");
    return {
      triggerLabel: `${selectedIds.length} Locations`,
      triggerTooltip: selectedIds.length > 5 ? `${paths} (+${selectedIds.length - 5} more)` : paths,
    };
  }, [selectedIds, tree.byId]);

  let navCursor = -1;
  const isHeader = variant === "header";
  const isActive = selectedIds.length > 0;

  const renderNode = (node: MasterLocationNode, level: number) => {
    const loc = node.location;
    const hasChildren = node.children.length > 0;
    const isExpanded = q !== "" || expandedGroups[loc.id] !== false;
    const subtreeIds = [loc.id, ...node.descendantIds];
    const selectedInSubtree = subtreeIds.filter((id) => draftSet.has(id)).length;
    const isSelfSelected = draftSet.has(loc.id);
    const isChecked =
      selectedInSubtree === subtreeIds.length || (isSelfSelected && !hasChildren);
    const isIndeterminate = !isChecked && (selectedInSubtree > 0 || isSelfSelected);
    const rowIdx = ++navCursor;
    const isInactive = (loc.status || "Active") === "Inactive";

    return (
      <div key={loc.id} className="space-y-0.5">
        <div
          className={cn(
            "flex items-center gap-1 rounded px-1 py-1 hover:bg-sunken/80 transition-colors",
            isChecked && "bg-selected-bg/50 dark:bg-primary/10"
          )}
          style={{ paddingLeft: `${Math.min(level * 12 + 4, 64)}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleGroupExpand(loc.id)}
              aria-label={`${isExpanded ? "Collapse" : "Expand"} ${loc.name}`}
              className="p-0.5 text-text-muted hover:text-text-default rounded flex-shrink-0"
            >
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <span className="w-4 flex-shrink-0" />
          )}

          <button
            ref={(el) => {
              rowRefs.current[rowIdx] = el;
            }}
            type="button"
            role="treeitem"
            aria-selected={isChecked}
            onFocus={() => setFocusedIndex(rowIdx)}
            onClick={() => toggleSubtreeIds(subtreeIds)}
            className="flex-1 flex items-center justify-between gap-2 py-0.5 text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded min-w-0"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <CheckboxIndicator checked={isChecked} indeterminate={isIndeterminate} />
              {getLocationTypeIcon(loc.type)}
              <span
                className={cn(
                  "truncate",
                  level === 0
                    ? "font-semibold text-text-default"
                    : level <= 2
                    ? "font-medium text-text-default"
                    : "text-text-secondary"
                )}
                title={loc.path || loc.name}
              >
                {loc.name}
              </span>
              {isInactive && (
                <span className="text-[9.5px] uppercase tracking-wide px-1 py-0.2 rounded bg-sunken text-text-muted border border-border flex-shrink-0">
                  Inactive
                </span>
              )}
            </span>

            <span className="font-mono text-[10.5px] text-text-muted bg-sunken px-1.5 py-0.5 rounded flex-shrink-0">
              {node.totalCount}
            </span>
          </button>
        </div>

        {hasChildren && isExpanded && (
          <div className="space-y-0.5">
            {node.children.map((child) => renderNode(child, level + 1))}
          </div>
        )}
      </div>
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
            className={cn(
              "relative flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-button text-sm font-semibold transition-colors border",
              isActive
                ? "bg-primary/10 text-primary border-primary/30 hover:bg-primary/15"
                : "text-secondary hover:text-default hover:bg-sunken border-transparent hover:border-border"
            )}
          >
            <span className="relative flex items-center">
              <MapPin className="w-4 h-4 text-primary shrink-0" />
              {isActive && (
                <span
                  aria-hidden="true"
                  className="hidden md:block absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-primary ring-2 ring-[var(--surface)]"
                />
              )}
              {isActive && (
                <span className="md:hidden ml-1 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-primary text-white text-[10px] font-bold leading-none">
                  {selectedIds.length}
                </span>
              )}
            </span>
            <span className="hidden md:inline truncate max-w-[130px]">{triggerLabel}</span>
            <ChevronDown
              className={cn(
                "hidden md:inline w-3.5 h-3.5 text-muted shrink-0 transition-transform duration-150",
                open && "rotate-180"
              )}
            />
          </button>
        ) : (
          <button
            type="button"
            aria-label="Filter by Location"
            aria-expanded={open}
            title={triggerTooltip}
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
            <ChevronDown
              className={cn(
                "w-3.5 h-3.5 text-muted flex-shrink-0 transition-transform duration-150",
                open && "rotate-180"
              )}
            />
          </button>
        )}
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align={isHeader ? "end" : "start"}
          sideOffset={6}
          collisionPadding={16}
          onKeyDown={handleTreeKeyDown}
          className={cn(
            "z-[120] w-[320px] max-w-[calc(100vw-24px)] rounded-[var(--radius-md)] border border-border dark:border-white/10",
            "bg-[var(--overlay)] text-text-default shadow-dropdown",
            "animate-in fade-in-0 zoom-in-95 duration-150 origin-top"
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
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Find location, code, city, or region..."
                aria-label="Search locations"
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-surface dark:bg-sunken border border-border rounded-[var(--radius-sm)] text-text-default placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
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
            aria-label="Tenant location hierarchy"
            className="max-h-[300px] overflow-y-auto p-1.5 space-y-0.5 text-xs"
          >
            {filteredRoots.length === 0 && !showUnassigned ? (
              <div className="py-6 text-center text-text-muted">
                No matching locations in this tenant.
              </div>
            ) : (
              <>
                {filteredRoots.map((root) => renderNode(root, 0))}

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
                          onClick={() => toggleSubtreeIds(["unassigned"])}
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
