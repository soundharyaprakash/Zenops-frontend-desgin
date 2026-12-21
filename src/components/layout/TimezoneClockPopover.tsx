"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronDown, Clock, Globe, Laptop, Search, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTimezone } from "@/lib/timezone/timezone-context";
import {
  findTimezoneOption,
  formatDateTime,
  formatTimePart,
  getTimeZoneAbbreviation,
  getUtcOffsetString,
  isWithinBusinessHours,
  searchTimezones,
  type TimezoneDateFormat,
  type TimezoneOption,
} from "@/lib/timezone/timezone";

type QuickActionItem =
  | { kind: "auto"; id: "__auto__"; label: string }
  | { kind: "org"; id: "__org__"; label: string }
  | { kind: "tz"; id: string; option?: TimezoneOption };

export function TimezoneClockPopover() {
  const {
    timezone,
    mode,
    deviceTimezone,
    tenantDefaultTimezone,
    isAutoDetect,
    hydrated,
    pinnedTimezones,
    recentTimezones,
    hourFormat,
    dateFormat,
    setUserTimezone,
    useAutoTimezone: selectDeviceTimezone,
    selectOrganisationTimezone,
    togglePinTimezone,
    setHourFormat,
    setDateFormat,
  } = useTimezone();

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [mounted, setMounted] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Live 1-second clock tick with clean interval disposal
  useEffect(() => {
    setMounted(true);
    setNow(new Date());
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (open) {
      setHighlightedIndex(0);
      const t = setTimeout(() => searchInputRef.current?.focus(), 20);
      return () => clearTimeout(t);
    }
  }, [open]);

  const filteredOptions = useMemo(() => searchTimezones(search), [search]);

  // Flat keyboard-navigable list: Auto-detect + Organisation (if configured) + UTC + filtered options
  const navigableItems = useMemo<QuickActionItem[]>(() => {
    const items: QuickActionItem[] = [];
    const q = search.trim().toLowerCase();
    if (!q || "auto device detect".includes(q)) {
      items.push({ kind: "auto", id: "__auto__", label: "Use my device timezone (auto-detect)" });
    }
    if (tenantDefaultTimezone && (!q || "organisation organization tenant org".includes(q) || tenantDefaultTimezone.toLowerCase().includes(q))) {
      items.push({ kind: "org", id: "__org__", label: `Use organisation timezone (${tenantDefaultTimezone})` });
    }
    filteredOptions.forEach((opt) => {
      items.push({ kind: "tz", id: opt.id, option: opt });
    });
    return items;
  }, [filteredOptions, search, tenantDefaultTimezone]);

  const handleSelectItem = (item: QuickActionItem) => {
    if (item.kind === "auto") {
      selectDeviceTimezone();
    } else if (item.kind === "org") {
      selectOrganisationTimezone();
    } else {
      setUserTimezone(item.id);
    }
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        navigableItems.length === 0 ? 0 : (prev + 1) % navigableItems.length
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        navigableItems.length === 0
          ? 0
          : (prev - 1 + navigableItems.length) % navigableItems.length
      );
    } else if (e.key === "Enter" && navigableItems[highlightedIndex]) {
      e.preventDefault();
      handleSelectItem(navigableItems[highlightedIndex]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  };

  const displayTz = hydrated ? timezone : "UTC";
  const formattedClock = formatDateTime(now, {
    timeZone: displayTz,
    hour12: hourFormat === "12h",
    dateFormat,
    includeSeconds: false,
    includeAbbreviation: true,
  });
  const utcOffset = getUtcOffsetString(now, displayTz);
  const utcHover = formatDateTime(now, {
    timeZone: "UTC",
    hour12: hourFormat === "12h",
    dateFormat,
    includeSeconds: true,
    includeAbbreviation: true,
  });
  const deviceHover = formatDateTime(now, {
    timeZone: deviceTimezone,
    hour12: hourFormat === "12h",
    dateFormat,
    includeSeconds: true,
    includeAbbreviation: true,
  });
  const hoverTooltip = `UTC: ${utcHover}\nDevice (${deviceTimezone}): ${deviceHover}`;

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          data-testid="breadcrumb-timezone-trigger"
          title={mounted ? hoverTooltip : undefined}
          aria-label={
            mounted
              ? `Current time: ${formattedClock} (${utcOffset}). Click to change timezone.`
              : "Change display timezone"
          }
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-button border border-border/70 bg-surface/80 hover:bg-sunken text-[11px] font-medium text-text-secondary hover:text-default transition-colors focus:outline-none focus:ring-1 focus:ring-primary tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Clock className="w-3 h-3 text-primary shrink-0" />
          <span className="font-mono text-default" suppressHydrationWarning>
            {mounted ? formattedClock : "--:--"}
          </span>
          <span className="hidden md:inline text-[10px] font-mono text-muted" suppressHydrationWarning>
            ({mounted ? utcOffset : "UTC"})
          </span>
          <ChevronDown className="w-3 h-3 text-muted shrink-0" />
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          onKeyDown={handleKeyDown}
          className="z-50 w-[calc(100vw-1.5rem)] sm:w-96 rounded-card border border-border bg-surface text-default shadow-dropdown p-2.5 animate-in fade-in zoom-in-95 duration-100"
        >
          {/* Header & Format Controls */}
          <div className="pb-2 border-b border-border/70 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-primary" />
                Display Timezone
              </span>
              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded-md border border-border bg-sunken p-0.5 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setHourFormat("12h")}
                    className={cn(
                      "px-1.5 py-0.5 rounded transition-colors",
                      hourFormat === "12h" ? "bg-surface text-primary shadow-xs" : "text-muted hover:text-default"
                    )}
                  >
                    12h
                  </button>
                  <button
                    type="button"
                    onClick={() => setHourFormat("24h")}
                    className={cn(
                      "px-1.5 py-0.5 rounded transition-colors",
                      hourFormat === "24h" ? "bg-surface text-primary shadow-xs" : "text-muted hover:text-default"
                    )}
                  >
                    24h
                  </button>
                </div>
                <select
                  aria-label="Date format"
                  value={dateFormat}
                  onChange={(e) => setDateFormat(e.target.value as TimezoneDateFormat)}
                  className="px-1.5 py-0.5 rounded border border-border bg-sunken text-[10px] font-mono text-default focus:outline-none focus:border-primary"
                >
                  <option value="DD MMM YYYY">DD MMM YYYY</option>
                  <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                </select>
              </div>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setHighlightedIndex(0);
                }}
                placeholder="Search country, city, IANA zone, IST/PST..."
                aria-label="Search timezones"
                className="w-full pl-8 pr-2.5 py-1.5 rounded-input bg-sunken border border-border text-xs text-default placeholder:text-muted focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          {/* Pinned World Clocks (up to 3) */}
          {pinnedTimezones.length > 0 && !search.trim() && (
            <div className="py-1.5 border-b border-border/70">
              <div className="px-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                Pinned World Clocks ({pinnedTimezones.length}/3)
              </div>
              <div className="grid grid-cols-1 gap-1">
                {pinnedTimezones.map((tz) => {
                  const opt = findTimezoneOption(tz);
                  const biz = isWithinBusinessHours(now, tz);
                  const localTime = formatTimePart(now, tz, hourFormat === "12h", false);
                  const abbr = getTimeZoneAbbreviation(now, tz);
                  return (
                    <div
                      key={tz}
                      onClick={() => {
                        setUserTimezone(tz);
                        setOpen(false);
                      }}
                      className="flex items-center justify-between px-2 py-1 rounded bg-sunken/60 hover:bg-sunken text-[11px] cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          title={biz ? "Business hours (09:00–18:00)" : "Outside business hours"}
                          className={cn(
                            "w-2 h-2 rounded-full shrink-0",
                            biz ? "bg-emerald-500" : "bg-slate-400"
                          )}
                        />
                        <span>{opt?.flag || "🌐"}</span>
                        <span className="font-medium truncate">{opt?.city || tz}</span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono text-[10.5px] shrink-0">
                        <span>{localTime}</span>
                        <span className="text-muted">{abbr}</span>
                        <button
                          type="button"
                          aria-label={`Unpin ${tz}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePinTimezone(tz);
                          }}
                          className="text-amber-500 hover:text-amber-400"
                        >
                          <Star className="w-3 h-3 fill-current" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Recent Timezones */}
          {recentTimezones.length > 0 && !search.trim() && (
            <div className="py-1 border-b border-border/70 flex items-center gap-1 flex-wrap px-1">
              <span className="text-[10px] text-muted mr-1">Recent:</span>
              {recentTimezones.slice(0, 3).map((tz) => (
                <button
                  key={tz}
                  type="button"
                  onClick={() => {
                    setUserTimezone(tz);
                    setOpen(false);
                  }}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-sunken hover:bg-selected text-default font-mono transition-colors"
                >
                  {tz.split("/").pop()?.replace(/_/g, " ") || tz}
                </button>
              ))}
            </div>
          )}

          {/* Scrollable Combobox List */}
          <div
            role="listbox"
            aria-label="Timezone options"
            className="max-h-60 overflow-y-auto py-1 space-y-0.5"
          >
            {navigableItems.length === 0 ? (
              <p className="text-xs text-muted text-center py-4">No matching timezones</p>
            ) : (
              navigableItems.map((item, idx) => {
                const isHighlighted = idx === highlightedIndex;
                if (item.kind === "auto") {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isAutoDetect}
                      onClick={() => handleSelectItem(item)}
                      className={cn(
                        "w-full px-2 py-1.5 rounded-md flex items-center justify-between text-xs text-left transition-colors",
                        isAutoDetect
                          ? "bg-selected text-primary font-semibold"
                          : isHighlighted
                          ? "bg-sunken text-default"
                          : "hover:bg-sunken/70 text-default"
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Laptop className="w-3.5 h-3.5 text-primary shrink-0" />
                        <div className="min-w-0">
                          <p className="truncate">{item.label}</p>
                          <p className="text-[10px] text-muted font-mono truncate">
                            Detected: {deviceTimezone}
                          </p>
                        </div>
                      </div>
                      {isAutoDetect && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                    </button>
                  );
                }
                if (item.kind === "org") {
                  const isOrgSelected = mode === "organisation";
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isOrgSelected}
                      onClick={() => handleSelectItem(item)}
                      className={cn(
                        "w-full px-2 py-1.5 rounded-md flex items-center justify-between text-xs text-left transition-colors",
                        isOrgSelected
                          ? "bg-selected text-primary font-semibold"
                          : isHighlighted
                          ? "bg-sunken text-default"
                          : "hover:bg-sunken/70 text-default"
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Globe className="w-3.5 h-3.5 text-primary shrink-0" />
                        <div className="min-w-0">
                          <p className="truncate">{item.label}</p>
                          <p className="text-[10px] text-muted font-mono truncate">
                            Organisation default
                          </p>
                        </div>
                      </div>
                      {isOrgSelected && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                    </button>
                  );
                }

                const opt = item.option!;
                const isSelected = mode === "custom" && timezone === opt.id;
                const isPinned = pinnedTimezones.includes(opt.id);
                const localTime = formatTimePart(now, opt.id, hourFormat === "12h", false);
                const offset = getUtcOffsetString(now, opt.id);

                return (
                  <div
                    key={opt.id}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectItem(item)}
                    className={cn(
                      "w-full px-2 py-1.5 rounded-md flex items-center justify-between text-xs cursor-pointer transition-colors",
                      isSelected
                        ? "bg-selected text-primary font-semibold"
                        : isHighlighted
                        ? "bg-sunken text-default"
                        : "hover:bg-sunken text-default"
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm shrink-0">{opt.flag}</span>
                      <div className="min-w-0 truncate">
                        <div className="truncate">
                          <span className="font-medium">{opt.country}</span>
                          <span className="text-muted"> — {opt.city}</span>
                        </div>
                        <div className="text-[10px] font-mono text-muted truncate">
                          {opt.id} &middot; {offset}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                      <span className="font-mono text-[11px] text-default tabular-nums">
                        {localTime}
                      </span>
                      <button
                        type="button"
                        aria-label={isPinned ? `Unpin ${opt.id}` : `Pin ${opt.id}`}
                        title={
                          isPinned
                            ? "Unpin favorite"
                            : pinnedTimezones.length >= 3
                            ? "Replaces oldest pinned (max 3)"
                            : "Pin to world clocks"
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePinTimezone(opt.id);
                        }}
                        className={cn(
                          "p-0.5 rounded transition-colors",
                          isPinned
                            ? "text-amber-500 hover:text-amber-400"
                            : "text-muted hover:text-amber-500"
                        )}
                      >
                        <Star className={cn("w-3 h-3", isPinned && "fill-current")} />
                      </button>
                      {isSelected && <Check className="w-3.5 h-3.5 text-primary" />}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer: UTC & Business Hours Legend */}
          <div className="pt-1.5 mt-1 border-t border-border/70 px-1 flex items-center justify-between text-[10px] text-muted">
            <span className="font-mono truncate" suppressHydrationWarning>
              UTC: {utcHover}
            </span>
            <span className="inline-flex items-center gap-1 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              9–18h
            </span>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
