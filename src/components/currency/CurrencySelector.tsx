"use client";

import React, { useMemo, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronDown, Search, AlertTriangle, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CURRENCY_METADATA,
  CurrencyCode,
  useDisplayCurrency,
} from "@/lib/currency/currency-context";
import { formatFxRateLabel, getGroupedCurrencies } from "@/lib/currency";
import { useTimezone } from "@/lib/timezone/timezone-context";

interface CurrencySelectorProps {
  className?: string;
  compactTrigger?: boolean;
  showFullLabel?: boolean;
  align?: "start" | "center" | "end";
  triggerTestId?: string;
}

export function CurrencySelector({
  className,
  compactTrigger = false,
  showFullLabel = false,
  align = "end",
  triggerTestId,
}: CurrencySelectorProps) {
  const {
    displayCurrency,
    setDisplayCurrency,
    resetToTenantDefault,
    tenantDefaultCurrency,
    ratesTable,
    ratesStale,
  } = useDisplayCurrency();
  const { formatDateTime } = useTimezone();

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const activeMeta = CURRENCY_METADATA[displayCurrency] || CURRENCY_METADATA.USD;
  const isOverridden = displayCurrency !== tenantDefaultCurrency;

  const grouped = useMemo(() => getGroupedCurrencies(search), [search]);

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
          data-testid={triggerTestId || (compactTrigger ? "header-currency-trigger" : "currency-selector-trigger")}
          aria-label={`Display currency: ${activeMeta.symbol} ${activeMeta.code} - ${activeMeta.name}`}
          title={`Display currency: ${activeMeta.symbol} ${activeMeta.code} - ${activeMeta.name}. ${ratesTable.label} as of ${formatDateTime(ratesTable.asOf, { style: "date" })}`}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-button border border-border/80 bg-surface hover:bg-sunken text-xs font-semibold text-default transition-colors focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer tabular-nums",
            compactTrigger ? "px-2 py-1.5" : "px-2.5 py-1.5",
            className
          )}
        >
          <span className="font-mono text-primary font-bold">{activeMeta.symbol}</span>{" "}
          <span className="font-mono">{activeMeta.code}</span>
          {showFullLabel && (
            <span className="text-text-secondary font-normal truncate max-w-[140px]">
              {" "}
              - {activeMeta.name}
            </span>
          )}
          {ratesStale && (
            <AlertTriangle
              className="w-3 h-3 text-warning flex-shrink-0"
              aria-label="Stale FX rates"
            />
          )}
          <ChevronDown className="w-3 h-3 text-muted flex-shrink-0" />
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align={align}
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-72 rounded-card border border-border bg-surface text-default shadow-dropdown p-2 animate-in fade-in zoom-in-95 duration-100"
        >
          <div className="px-2 pb-2 border-b border-border/70">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Display Currency
              </span>
              {isOverridden && (
                <button
                  type="button"
                  onClick={() => {
                    resetToTenantDefault();
                    setOpen(false);
                  }}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline"
                  title={`Reset to tenant default (${tenantDefaultCurrency})`}
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  Default ({tenantDefaultCurrency})
                </button>
              )}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search currency, country (SAR, Gulf)..."
                aria-label="Search currencies"
                className="w-full pl-8 pr-2.5 py-1.5 rounded-input bg-sunken border border-border text-xs text-default placeholder:text-muted focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto py-1 space-y-2" role="listbox">
            {grouped.length === 0 ? (
              <p className="text-xs text-muted text-center py-3">No matching currencies</p>
            ) : (
              grouped.map((group) => (
                <div key={group.id} className="space-y-0.5" role="group" aria-label={group.label}>
                  <div className="px-2.5 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                    {group.label}
                  </div>
                  {group.currencies.map((code) => {
                    const meta = CURRENCY_METADATA[code];
                    const isSelected = code === displayCurrency;
                    const rateVal = ratesTable.rates[code];
                    return (
                      <button
                        key={code}
                        type="button"
                        role="option"
                        data-currency-option={code}
                        aria-selected={isSelected}
                        onClick={() => {
                          setDisplayCurrency(code as CurrencyCode);
                          setOpen(false);
                        }}
                        className={cn(
                          "w-full px-2.5 py-1.5 rounded-md flex items-center justify-between text-xs transition-colors text-left tabular-nums",
                          isSelected
                            ? "bg-selected text-primary font-semibold"
                            : "hover:bg-sunken text-default"
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-8 text-center font-mono font-bold text-primary flex-shrink-0">
                            {meta.symbol}
                          </span>
                          <div className="min-w-0 truncate">
                            <span className="font-mono font-semibold">{meta.code}</span>
                            <span className="text-muted ml-1">- {meta.name}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {typeof rateVal === "number" && (
                            <span className="text-[10px] font-mono text-muted">
                              {formatFxRateLabel(code, rateVal)}
                            </span>
                          )}
                          {isSelected && <Check className="w-3.5 h-3.5 text-primary" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <div className="pt-2 mt-1 border-t border-border/70 px-2 flex items-center justify-between gap-2 text-[10px] text-muted">
            <span>
              {ratesTable.label} &middot; as of {formatDateTime(ratesTable.asOf, { style: "date" })}
            </span>
            {ratesStale && (
              <span className="inline-flex items-center gap-1 font-semibold text-warning">
                <AlertTriangle className="w-3 h-3" />
                Stale rates
              </span>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
