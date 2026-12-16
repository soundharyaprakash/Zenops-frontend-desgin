"use client";

import React from "react";
import { Flame, RotateCcw } from "lucide-react";
import type { SimulatedImpactResult } from "@/lib/cmdb/graphLayout";
import { useDisplayCurrency } from "@/lib/currency/currency-context";

export interface ImpactSummaryProps {
  rootCiName: string;
  impact: SimulatedImpactResult;
  onReset: () => void;
}

export function ImpactSummary({ rootCiName, impact, onReset }: ImpactSummaryProps) {
  const { formatDisplayMoney } = useDisplayCurrency();
  const formattedExposure =
    impact.estimatedRevenueExposure > 0
      ? formatDisplayMoney(impact.estimatedRevenueExposure).formatted
      : formatDisplayMoney(0).formatted;

  return (
    <div
      role="status"
      className="px-3.5 py-2 rounded-lg bg-danger/10 ring-1 ring-danger/30 flex flex-wrap items-center justify-between gap-2 text-xs"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Flame className="w-4 h-4 text-danger shrink-0" />
        <span className="font-semibold text-default">
          Failure Simulation ({rootCiName}):
        </span>
        <span className="font-mono font-medium tabular-nums text-danger">
          {impact.impactedCount} CIs impacted &middot; {impact.businessServicesCount} Business Services &middot; Est. revenue exposure {formattedExposure}/hr
        </span>
      </div>
      <button
        type="button"
        onClick={onReset}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface text-default ring-1 ring-border hover:text-primary text-[11px] font-medium transition-colors"
      >
        <RotateCcw className="w-3 h-3" />
        Reset
      </button>
    </div>
  );
}
