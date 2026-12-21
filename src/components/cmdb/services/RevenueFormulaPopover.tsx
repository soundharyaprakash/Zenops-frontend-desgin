"use client";

import React, { useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Info, Calculator, ShieldCheck, X } from "lucide-react";
import { Lozenge } from "@/components/ui/Lozenge";
import { cn } from "@/lib/utils";
import { ServiceRecord } from "@/lib/services/serviceRecord";
import { TRUST_TARGET } from "@/lib/services/bands";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { useTimezone } from "@/lib/timezone/timezone-context";

interface RevenueFormulaPopoverProps {
  service?: ServiceRecord;
  summaryTotalFormatted?: string;
  summaryBelowTargetFormatted?: string;
  belowTargetCount?: number;
  className?: string;
  triggerLabel?: string;
}

export function getRevenueConfidenceMeta(
  source: ServiceRecord["revenueRisk"]["source"]
): { label: string; variant: "success" | "info" | "warning" } {
  if (source === "Finance validated") {
    return { label: "High · Finance validated", variant: "success" };
  }
  if (source === "Declared by owner") {
    return { label: "Medium · Owner declared", variant: "info" };
  }
  return { label: "Low · Estimated", variant: "warning" };
}

export function RevenueFormulaPopover({
  service,
  summaryTotalFormatted,
  summaryBelowTargetFormatted,
  belowTargetCount = 0,
  className,
  triggerLabel = "How is this calculated?",
}: RevenueFormulaPopoverProps) {
  const [open, setOpen] = useState(false);
  const { formatDisplayMoney, displayCurrency, ratesTable } = useDisplayCurrency();
  const { formatDateTime } = useTimezone();

  const revConv =
    service && service.revenueRisk.isKnown
      ? formatDisplayMoney(service.revenueRisk.sourceAmount, service.revenueRisk.sourceCurrency, {
          compact: false,
          unit: "hr",
        })
      : null;

  const rtoConv =
    service && service.revenueRisk.isKnown && service.rtoExposure !== null
      ? formatDisplayMoney(service.rtoExposure, service.revenueRisk.sourceCurrency, {
          compact: false,
        })
      : null;

  const confidenceMeta = service
    ? getRevenueConfidenceMeta(service.revenueRisk.source)
    : null;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          aria-label={triggerLabel}
          title={triggerLabel}
          className={cn(
            "inline-flex items-center justify-center rounded-full text-text-muted hover:text-primary hover:bg-sunken transition-colors p-0.5 focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer",
            className
          )}
        >
          <Info className="w-3.5 h-3.5" />
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          onClick={(e) => e.stopPropagation()}
          className="z-50 w-80 sm:w-96 rounded-card border border-border bg-surface text-default shadow-dropdown p-3.5 text-xs space-y-2.5 animate-in fade-in zoom-in-95 duration-100"
        >
          <div className="flex items-start justify-between gap-2 border-b border-border/60 pb-2">
            <div className="flex items-center gap-1.5">
              <Calculator className="w-3.5 h-3.5 text-primary" />
              <span className="font-bold text-text-default">How is this calculated?</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close formula popover"
              className="text-text-muted hover:text-text-default p-0.5 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1.5 text-[11px] text-text-secondary leading-relaxed">
            <p>
              <strong className="text-text-default">Revenue per hour</strong> = declared business
              value of the service (field <code className="font-mono">revenuePerHour</code> on the
              Business Service CI), entered by the service owner or finance.
            </p>
            <p>
              <strong className="text-text-default">RTO exposure</strong> = Revenue per hour &times;
              (RTO minutes &divide; 60).
            </p>
            <p>
              <strong className="text-text-default">Revenue at risk (summary)</strong> = sum of
              revenue per hour of services below the trust target (&lt;{TRUST_TARGET}%).
            </p>
          </div>

          {service ? (
            <div className="p-2.5 rounded-md bg-sunken border border-border/70 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-text-default truncate">
                  Example: {service.canonicalName}
                </span>
                {confidenceMeta && (
                  <Lozenge appearance="subtle" variant={confidenceMeta.variant} size="xs">
                    {confidenceMeta.label}
                  </Lozenge>
                )}
              </div>

              {revConv ? (
                <div className="font-mono text-[11px] text-text-default space-y-0.5">
                  <div>
                    Rate: <strong>{revConv.formatted}</strong>
                  </div>
                  <div>
                    RTO window:{" "}
                    <strong>
                      {service.rtoMinutes !== null ? `${service.rtoMinutes} min` : "Not set"}
                    </strong>
                  </div>
                  {rtoConv && service.rtoMinutes !== null && (
                    <div className="text-warning font-semibold">
                      {revConv.formatted.replace(" / hr", "")} &times; ({service.rtoMinutes} / 60) ={" "}
                      {rtoConv.formatted}
                    </div>
                  )}
                  {revConv.caption && (
                    <div className="text-[10px] text-text-muted pt-0.5">{revConv.caption}</div>
                  )}
                </div>
              ) : (
                <p className="text-text-muted italic">
                  Hourly revenue value is Not declared on this Business Service CI.
                </p>
              )}

              <div className="pt-1.5 border-t border-border/50 flex items-center gap-1.5 text-[10px] text-text-muted">
                <ShieldCheck className="w-3 h-3 text-primary shrink-0" />
                <span>
                  Declared by <strong className="text-text-default">{service.revenueRisk.declaredBy}</strong>{" "}
                  on <span className="font-mono">{formatDateTime(service.revenueRisk.declaredAt, { style: "date" })}</span> (valid from{" "}
                  <span className="font-mono">{formatDateTime(service.revenueRisk.validFrom, { style: "date" })}</span>)
                </span>
              </div>
            </div>
          ) : (
            <div className="p-2.5 rounded-md bg-sunken border border-border/70 space-y-1 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-text-muted">Total catalog ({displayCurrency}):</span>
                <span className="font-mono font-bold text-text-default">
                  {summaryTotalFormatted || "—"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-text-muted">
                  Below-target (&lt;{TRUST_TARGET}%, {belowTargetCount} services):
                </span>
                <span className="font-mono font-bold text-danger">
                  {summaryBelowTargetFormatted || "—"}
                </span>
              </div>
              <div className="text-[10px] text-text-muted pt-1 border-t border-border/50">
                FX table: {ratesTable.label} (as of {formatDateTime(ratesTable.asOf, { style: "date" })})
              </div>
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
