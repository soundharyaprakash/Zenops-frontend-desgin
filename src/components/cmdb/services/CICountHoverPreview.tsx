"use client";

import React from "react";
import * as HoverCard from "@radix-ui/react-hover-card";
import { ServiceRecord } from "@/lib/services/serviceRecord";
import { useDisplayCurrency } from "@/lib/currency/currency-context";

const CLASS_COLORS: Record<string, string> = {
  "Server/VM": "#2563EB",
  Database: "#10B981",
  Application: "#8B5CF6",
  "Container/Pod": "#06B6D4",
  "Network Device": "#F59E0B",
  "Security Devices": "#EF4444",
  Storage: "#EC4899",
  "Cloud Resource": "#0EA5E9",
  "Business Service": "#6366F1",
};

interface CICountHoverPreviewProps {
  service: ServiceRecord;
  canViewRevenue?: boolean;
  children: React.ReactNode;
}

export function CICountHoverPreview({
  service,
  canViewRevenue = true,
  children,
}: CICountHoverPreviewProps) {
  const { formatDisplayMoney } = useDisplayCurrency();
  const entries = Object.entries(service.ciCountByClass).sort((a, b) => b[1] - a[1]);
  const total = Math.max(1, service.ciCount);
  const revConv =
    canViewRevenue && service.revenueRisk.isKnown
      ? formatDisplayMoney(service.revenueRisk.sourceAmount, service.revenueRisk.sourceCurrency, {
          unit: "hr",
        })
      : null;

  return (
    <HoverCard.Root openDelay={200} closeDelay={100}>
      <HoverCard.Trigger asChild>{children}</HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content
          side="top"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-64 rounded-card border border-border bg-surface text-default shadow-dropdown p-3 text-xs space-y-2 animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="flex items-center justify-between border-b border-border/60 pb-1.5">
            <span className="font-bold text-text-default truncate">{service.canonicalName}</span>
            <span className="font-mono text-[11px] font-semibold text-primary">
              {service.ciCount} CIs
            </span>
          </div>

          {entries.length === 0 ? (
            <p className="text-[11px] text-text-muted">No downstream dependencies mapped yet.</p>
          ) : (
            <>
              {/* Mini proportional class-distribution bar */}
              <div
                className="w-full h-2.5 rounded-full overflow-hidden flex bg-sunken border border-border/60"
                role="img"
                aria-label="Blast radius distribution by CI class"
              >
                {entries.map(([cls, count]) => (
                  <div
                    key={cls}
                    style={{
                      width: `${(count / total) * 100}%`,
                      backgroundColor: CLASS_COLORS[cls] || "#64748B",
                    }}
                    title={`${cls}: ${count}`}
                  />
                ))}
              </div>

              <div className="space-y-1">
                {entries.map(([cls, count]) => (
                  <div key={cls} className="flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-text-secondary truncate">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: CLASS_COLORS[cls] || "#64748B" }}
                      />
                      {cls}
                    </span>
                    <span className="font-mono font-semibold text-text-default tabular-nums">{count}</span>
                  </div>
                ))}
              </div>
            </>
          )}
          <div className="pt-1.5 border-t border-border/60 flex items-center justify-between text-[11px]">
            <span className="text-text-muted">Exposure</span>
            <span className="font-mono font-semibold text-warning tabular-nums">
              {!canViewRevenue ? "Restricted" : revConv ? revConv.formatted : "Not declared"}
            </span>
          </div>
          <HoverCard.Arrow className="fill-border" />
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}
