"use client";

import React, { useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  Check,
  ChevronDown,
  ChevronRight,
  MapPin,
  Search,
  X,
} from "lucide-react";
import { CILocation } from "@/types/cmdb";
import { useCMDB } from "@/context/cmdb-context";
import {
  buildMasterLocationTree,
  MasterLocationNode,
} from "@/lib/cmdb/locations";
import { getLocationTypeIcon } from "@/components/cmdb/LocationFilterDropdown";
import { cn } from "@/lib/utils";

interface LocationPickerProps {
  value: string | null | undefined;
  onChange: (nextLocationId: string | null) => void;
  locations?: CILocation[];
  label?: string;
  placeholder?: string;
  allowUnassigned?: boolean;
  disabled?: boolean;
  excludeIds?: Set<string>;
  error?: string;
}

function filterNodesForPicker(
  nodes: MasterLocationNode[],
  query: string,
  excludeIds?: Set<string>
): MasterLocationNode[] {
  const result: MasterLocationNode[] = [];
  for (const node of nodes) {
    if (excludeIds?.has(node.location.id)) continue;
    const loc = node.location;
    const filteredChildren = filterNodesForPicker(node.children, query, excludeIds);

    const selfMatches =
      !query ||
      loc.name.toLowerCase().includes(query) ||
      (loc.code || "").toLowerCase().includes(query) ||
      loc.type.toLowerCase().includes(query) ||
      (loc.path || "").toLowerCase().includes(query);

    if (selfMatches || filteredChildren.length > 0) {
      result.push({
        ...node,
        children: selfMatches && !query ? filteredChildren : filteredChildren.length > 0 ? filteredChildren : node.children,
      });
    }
  }
  return result;
}

export function LocationPicker({
  value,
  onChange,
  locations: locationsProp,
  label,
  placeholder = "Select master location...",
  allowUnassigned = true,
  disabled = false,
  excludeIds,
  error,
}: LocationPickerProps) {
  const { locations: contextLocations, cis } = useCMDB();
  const locations = locationsProp || contextLocations;

  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const masterTree = useMemo(
    () => buildMasterLocationTree(locations, cis),
    [locations, cis]
  );

  const selectedLoc = value ? masterTree.byId.get(value) : undefined;
  const q = searchQuery.trim().toLowerCase();

  const visibleRoots = useMemo(
    () => filterNodesForPicker(masterTree.roots, q, excludeIds),
    [masterTree.roots, q, excludeIds]
  );

  const navItems = useMemo(() => {
    const list: Array<{ id: string | null; isInactive: boolean; hasChildren: boolean }> = [];
    if (allowUnassigned && (!q || "unassigned".includes(q))) {
      list.push({ id: null, isInactive: false, hasChildren: false });
    }
    const walk = (node: MasterLocationNode, depth: number) => {
      const hasChildren = node.children.length > 0;
      const isExpanded = q !== "" || (expanded[node.location.id] ?? depth < 4);
      list.push({
        id: node.location.id,
        isInactive: (node.location.status || "Active") === "Inactive",
        hasChildren,
      });
      if (hasChildren && isExpanded) {
        node.children.forEach((child) => walk(child, depth + 1));
      }
    };
    visibleRoots.forEach((r) => walk(r, 0));
    return list;
  }, [allowUnassigned, q, visibleRoots, expanded]);

  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpanded((prev) => ({
      ...prev,
      [id]: prev[id] === false ? true : !(prev[id] ?? true),
    }));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (navItems.length === 0) return;
      const next = Math.min(navItems.length - 1, focusedIndex + 1);
      setFocusedIndex(next);
      itemRefs.current[next]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (focusedIndex <= 0) {
        setFocusedIndex(-1);
        searchInputRef.current?.focus();
      } else {
        const next = focusedIndex - 1;
        setFocusedIndex(next);
        itemRefs.current[next]?.focus();
      }
    } else if ((e.key === " " || e.key === "Enter") && focusedIndex >= 0 && focusedIndex < navItems.length) {
      const item = navItems[focusedIndex];
      if (!item.isInactive) {
        e.preventDefault();
        onChange(item.id);
        setOpen(false);
      }
    } else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && focusedIndex >= 0 && focusedIndex < navItems.length) {
      const item = navItems[focusedIndex];
      if (item.id && item.hasChildren) {
        e.preventDefault();
        setExpanded((prev) => ({ ...prev, [item.id!]: e.key === "ArrowRight" }));
      }
    }
  };

  let navCursor = allowUnassigned && (!q || "unassigned".includes(q)) ? 0 : -1;

  const renderNode = (node: MasterLocationNode, depth: number) => {
    const loc = node.location;
    const hasChildren = node.children.length > 0;
    const isExpanded = q !== "" || (expanded[loc.id] ?? depth < 4);
    const isInactive = (loc.status || "Active") === "Inactive";
    const isSelected = value === loc.id;
    const rowIdx = ++navCursor;

    return (
      <div key={loc.id} className="space-y-0.5">
        <div
          className={cn(
            "flex items-center gap-1 rounded px-1 py-1 text-xs transition-colors",
            isInactive
              ? "opacity-55 cursor-not-allowed"
              : isSelected
              ? "bg-primary/10 text-primary font-semibold"
              : "hover:bg-sunken text-text-default"
          )}
          style={{ paddingLeft: `${Math.min(depth * 14 + 4, 72)}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={(e) => toggleExpand(loc.id, e)}
              className="p-0.5 text-text-muted hover:text-text-default rounded flex-shrink-0"
              aria-label={`Toggle ${loc.name}`}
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
              itemRefs.current[rowIdx] = el;
            }}
            role="treeitem"
            aria-selected={isSelected}
            type="button"
            disabled={isInactive}
            onFocus={() => setFocusedIndex(rowIdx)}
            onClick={() => {
              if (isInactive) return;
              onChange(loc.id);
              setOpen(false);
            }}
            className="flex-1 flex items-center justify-between gap-2 text-left min-w-0 py-0.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded"
            title={
              isInactive
                ? `${loc.path || loc.name} (Inactive — cannot be assigned)`
                : loc.path || loc.name
            }
          >
            <span className="flex items-center gap-1.5 min-w-0">
              {getLocationTypeIcon(loc.type)}
              <span className="truncate">{loc.name}</span>
              <span className="text-[10px] text-text-muted flex-shrink-0">
                ({loc.type})
              </span>
              {isInactive && (
                <span className="text-[9.5px] uppercase px-1 rounded bg-sunken text-text-muted border border-border flex-shrink-0">
                  Inactive
                </span>
              )}
            </span>
            {isSelected && <Check className="w-3.5 h-3.5 text-primary flex-shrink-0" />}
          </button>
        </div>

        {hasChildren && isExpanded && (
          <div className="space-y-0.5">
            {node.children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-full space-y-1">
      {label && (
        <label className="text-xs font-semibold uppercase tracking-wider text-text-muted block">
          {label}
        </label>
      )}

      <Popover.Root
        open={open}
        onOpenChange={(v) => {
          if (disabled) return;
          if (v) setFocusedIndex(-1);
          setOpen(v);
        }}
      >
        <Popover.Trigger asChild>
          <button
            type="button"
            disabled={disabled}
            title={selectedLoc ? selectedLoc.path || selectedLoc.name : placeholder}
            className={cn(
              "w-full flex items-center justify-between gap-2 bg-surface text-text-default text-sm rounded-input border px-3 py-2 text-left transition-colors",
              "focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary",
              disabled ? "opacity-60 cursor-not-allowed bg-sunken" : "hover:border-border-strong cursor-pointer",
              error ? "border-danger" : "border-border"
            )}
          >
            <span className="flex items-center gap-2 min-w-0 truncate">
              <MapPin className="w-3.5 h-3.5 text-primary flex-shrink-0" />
              {selectedLoc ? (
                <span className="truncate flex items-center gap-1.5">
                  <span className="font-medium truncate">{selectedLoc.name}</span>
                  {(selectedLoc.status || "Active") === "Inactive" && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-warning-bg text-warning border border-warning/30 flex-shrink-0">
                      Inactive
                    </span>
                  )}
                  <span className="text-xs text-text-muted truncate hidden sm:inline">
                    — {selectedLoc.path || selectedLoc.type}
                  </span>
                </span>
              ) : (
                <span className="text-text-muted truncate">{placeholder}</span>
              )}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-text-muted flex-shrink-0" />
          </button>
        </Popover.Trigger>

        <Popover.Portal>
          <Popover.Content
            side="bottom"
            align="start"
            sideOffset={4}
            collisionPadding={16}
            onKeyDown={handleKeyDown}
            className="z-[150] w-[360px] max-w-[calc(100vw-24px)] rounded-[var(--radius-md)] border border-border dark:border-white/10 bg-[var(--overlay)] text-text-default shadow-dropdown"
          >
            <div className="p-2 border-b border-border/70">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search master location or code..."
                  className="w-full pl-8 pr-7 py-1.5 text-xs bg-surface dark:bg-sunken border border-border rounded-[var(--radius-sm)] text-text-default placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-default"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div role="tree" className="max-h-[280px] overflow-y-auto p-1.5 space-y-0.5">
              {allowUnassigned && (!q || "unassigned".includes(q)) && (
                <button
                  ref={(el) => {
                    itemRefs.current[0] = el;
                  }}
                  role="treeitem"
                  aria-selected={!value}
                  type="button"
                  onFocus={() => setFocusedIndex(0)}
                  onClick={() => {
                    onChange(null);
                    setOpen(false);
                  }}
                  className={cn(
                    "w-full flex items-center justify-between px-2 py-1.5 rounded text-xs transition-colors",
                    !value
                      ? "bg-primary/10 text-primary font-semibold"
                      : "hover:bg-sunken text-text-muted"
                  )}
                >
                  <span>Unassigned (No Location)</span>
                  {!value && <Check className="w-3.5 h-3.5 text-primary" />}
                </button>
              )}

              {visibleRoots.length === 0 ? (
                <p className="py-5 text-center text-xs text-text-muted">
                  No matching active locations.
                </p>
              ) : (
                visibleRoots.map((root) => renderNode(root, 0))
              )}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>

      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
