"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Flame,
  Gauge,
  CheckCircle2,
  Lock,
  Sparkles,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { cn } from "@/lib/utils";
import { ServiceRecord, sumConvertedServiceRevenue } from "@/lib/services/serviceRecord";
import { HEALTH_BANDS, TRUST_TARGET, isBelowTarget } from "@/lib/services/bands";
import { useDisplayCurrency } from "@/lib/currency/currency-context";

interface ServiceInsightsBarProps {
  allServices: ServiceRecord[];
  canViewRevenue: boolean;
  activeTierFilter: string;
  activeBandFilter: string;
  onSelectHeatmapCell: (tier: string, bandLabel: string) => void;
  onInspectService: (svc: ServiceRecord) => void;
  onRequestRevenue: (svc: ServiceRecord) => void;
}

function formatOutageDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hrs} hr` : `${hrs} hr ${rem} min`;
}

export function ServiceInsightsBar({
  allServices,
  canViewRevenue,
  activeTierFilter,
  activeBandFilter,
  onSelectHeatmapCell,
  onInspectService,
  onRequestRevenue,
}: ServiceInsightsBarProps) {
  const { displayCurrency, compactNumbers, convertAmount, formatDisplayMoney, ratesTable } =
    useDisplayCurrency();

  const [heatmapOpen, setHeatmapOpen] = useState(false);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [simServiceId, setSimServiceId] = useState<string>("");
  const [outageMinutes, setOutageMinutes] = useState<number>(60);

  // 1. Needs Attention Strip: Top 3 services ranked by (score gap * revenue per hour)
  const needsAttention = useMemo(() => {
    return allServices
      .filter((s) => isBelowTarget(s.trustScore) || s.staleCount > 0 || s.unassignedCount > 0)
      .map((s) => {
        const gap = Math.max(1, TRUST_TARGET - s.trustScore);
        const rev =
          canViewRevenue && s.revenueRisk.isKnown
            ? convertAmount(s.revenueRisk.sourceAmount, s.revenueRisk.sourceCurrency) ?? 0
            : 0;
        const priorityScore = gap * (rev > 0 ? rev : 1);
        return { service: s, priorityScore };
      })
      .sort((a, b) => b.priorityScore - a.priorityScore)
      .slice(0, 3);
  }, [allServices, canViewRevenue, convertAmount]);

  // 2. Risk Heatmap: Tier (0..3) x Band (Critical, At risk, Healthy)
  const bandCols = [HEALTH_BANDS.CRITICAL, HEALTH_BANDS.AT_RISK, HEALTH_BANDS.HEALTHY] as const;
  const tiers = [0, 1, 2, 3] as const;

  const heatmapMatrix = useMemo(() => {
    return tiers.map((tier) => ({
      tier,
      cells: bandCols.map((band) => {
        const matching = allServices.filter(
          (s) => s.tier === tier && s.band.key === band.key
        );
        const revSum = canViewRevenue
          ? sumConvertedServiceRevenue(matching, displayCurrency, {
              compact: compactNumbers,
              unit: "hr",
              rateTable: ratesTable,
            })
          : null;
        return {
          tier,
          band,
          count: matching.length,
          revenueFormatted: revSum?.formatted ?? "Restricted",
        };
      }),
    }));
  }, [allServices, canViewRevenue, displayCurrency, compactNumbers, ratesTable]);

  // 3. Outage Impact Simulator
  const effectiveSimService = useMemo(() => {
    if (allServices.length === 0) return null;
    return allServices.find((s) => s.id === simServiceId) || allServices[0];
  }, [allServices, simServiceId]);

  const simEstimate = useMemo(() => {
    if (!effectiveSimService || !canViewRevenue || !effectiveSimService.revenueRisk.isKnown) {
      return null;
    }
    const rawLoss = effectiveSimService.revenueRisk.sourceAmount * (outageMinutes / 60);
    const rateFormatted = formatDisplayMoney(
      effectiveSimService.revenueRisk.sourceAmount,
      effectiveSimService.revenueRisk.sourceCurrency,
      { unit: "hr" }
    );
    const lossFormatted = formatDisplayMoney(
      rawLoss,
      effectiveSimService.revenueRisk.sourceCurrency
    );
    return { rateFormatted, lossFormatted };
  }, [effectiveSimService, canViewRevenue, outageMinutes, formatDisplayMoney]);

  return (
    <div className="space-y-3">
      {/* 1. Needs Attention Strip */}
      <Card className="p-3 sm:p-3.5 bg-surface border-border shadow-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-warning" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-default">
              Needs Attention
            </h2>
            <span className="text-[11px] text-text-muted">
              Ranked by score gap &times; hourly revenue exposure
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHeatmapOpen((v) => !v)}
              aria-expanded={heatmapOpen}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border bg-sunken hover:bg-border/40 text-[11px] font-semibold text-text-default"
            >
              <span>Risk Heatmap</span>
              {heatmapOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={() => setSimulatorOpen((v) => !v)}
              aria-expanded={simulatorOpen}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border bg-sunken hover:bg-border/40 text-[11px] font-semibold text-text-default"
            >
              <Gauge className="w-3 h-3 text-primary" />
              <span>Outage Simulator</span>
              {simulatorOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>
        </div>

        {needsAttention.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-success font-medium py-1">
            <CheckCircle2 className="w-4 h-4" />
            <span>All services satisfy the &ge;{TRUST_TARGET}% target with healthy dependencies.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
            {needsAttention.map(({ service: s }) => {
              const revConv =
                canViewRevenue && s.revenueRisk.isKnown
                  ? formatDisplayMoney(s.revenueRisk.sourceAmount, s.revenueRisk.sourceCurrency, {
                      unit: "hr",
                    })
                  : null;
              const rtoConv =
                canViewRevenue && s.revenueRisk.isKnown && s.rtoExposure !== null
                  ? formatDisplayMoney(s.rtoExposure, s.revenueRisk.sourceCurrency)
                  : null;
              const reasonParts = [
                `Score ${s.trustScore}`,
                s.staleCount > 0 ? `${s.staleCount} stale CI${s.staleCount > 1 ? "s" : ""}` : null,
                s.unassignedCount > 0 ? `${s.unassignedCount} without owner` : null,
                !canViewRevenue
                  ? "exposure Restricted"
                  : revConv
                  ? `${revConv.formatted}${rtoConv ? ` · ${rtoConv.formatted} over RTO` : ""}`
                  : null,
              ].filter(Boolean);

              return (
                <div
                  key={s.id}
                  data-testid={`needs-attention-card-${s.id}`}
                  className="p-2.5 rounded-md bg-sunken/70 border border-border/80 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-text-default truncate">{s.canonicalName}</span>
                      <Lozenge appearance="bold" variant={s.band.lozengeVariant} size="xs">
                        {s.band.label}
                      </Lozenge>
                    </div>
                    <p className="text-[11px] text-text-secondary truncate mt-0.5 tabular-nums">
                      {reasonParts.join(" · ")}
                    </p>
                    {canViewRevenue && revConv?.caption && (
                      <p
                        className="text-[10px] font-mono text-text-muted truncate tabular-nums"
                        title={revConv.caption}
                      >
                        {revConv.caption}
                      </p>
                    )}
                  </div>
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => onInspectService(s)}
                    className="shrink-0 border border-border"
                  >
                    Inspect
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* 2. Collapsible Tier x Band Risk Heatmap */}
      {heatmapOpen && (
        <Card className="p-3.5 bg-surface border-border shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-default">
                Tier &times; Health Band Risk Heatmap
              </h3>
              <p className="text-[11px] text-text-muted">
                Click any populated cell to filter the catalog below.
              </p>
            </div>
            {(activeTierFilter !== "All" || activeBandFilter !== "All") && (
              <button
                type="button"
                onClick={() => onSelectHeatmapCell("All", "All")}
                className="text-[11px] font-semibold text-primary hover:underline"
              >
                Clear heatmap filter
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-text-muted">
                  <th className="text-left p-2 border border-border/60 bg-sunken">Tier</th>
                  {bandCols.map((band) => (
                    <th key={band.key} className="text-left p-2 border border-border/60 bg-sunken">
                      {band.label} ({band.rangeLabel})
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heatmapMatrix.map((row) => (
                  <tr key={row.tier}>
                    <td className="p-2 border border-border/60 font-semibold text-text-default bg-sunken/40">
                      Tier {row.tier}
                    </td>
                    {row.cells.map((cell) => {
                      const isActive =
                        activeTierFilter === String(cell.tier) &&
                        activeBandFilter === cell.band.label;
                      const isEmpty = cell.count === 0;
                      return (
                        <td key={cell.band.key} className="p-1 border border-border/60">
                          <button
                            type="button"
                            disabled={isEmpty}
                            onClick={() =>
                              onSelectHeatmapCell(
                                isActive ? "All" : String(cell.tier),
                                isActive ? "All" : cell.band.label
                              )
                            }
                            className={cn(
                              "w-full text-left p-2 rounded transition-colors",
                              isEmpty
                                ? "opacity-40 cursor-default bg-sunken/20"
                                : isActive
                                ? "bg-primary/15 ring-1 ring-primary"
                                : "hover:bg-sunken cursor-pointer"
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-bold text-text-default">
                                {cell.count} svc{cell.count === 1 ? "" : "s"}
                              </span>
                              {!isEmpty && (
                                <span className="font-mono text-[11px] text-warning font-semibold tabular-nums">
                                  {cell.revenueFormatted}
                                </span>
                              )}
                            </div>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* 3. Collapsible Outage Impact Simulator */}
      {simulatorOpen && effectiveSimService && (
        <Card className="p-3.5 bg-surface border-border shadow-xs space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gauge className="w-4 h-4 text-primary" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-default">
                Outage Impact Simulator
              </h3>
              <Lozenge appearance="subtle" variant="neutral" size="xs">
                Estimate, not a forecast
              </Lozenge>
            </div>
            <span className="text-[11px] text-text-muted font-mono">
              Display: {displayCurrency}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <div>
              <label
                htmlFor="sim-service-select"
                className="block text-[11px] font-semibold text-text-muted mb-1"
              >
                Business Service
              </label>
              <select
                id="sim-service-select"
                value={effectiveSimService.id}
                onChange={(e) => setSimServiceId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-sunken border border-border text-xs text-text-default"
              >
                {allServices.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.canonicalName} ({s.tierLabel})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="font-semibold text-text-muted">Outage Duration</span>
                <span className="font-mono font-bold text-primary">
                  {formatOutageDuration(outageMinutes)}
                </span>
              </div>
              <input
                type="range"
                aria-label="Simulated outage duration in minutes"
                min={5}
                max={1440}
                step={5}
                value={outageMinutes}
                onChange={(e) => setOutageMinutes(Number(e.target.value))}
                className="w-full accent-primary cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-text-muted font-mono">
                <span>5 min</span>
                <span>12 hr</span>
                <span>24 hr</span>
              </div>
            </div>

            <div className="p-2.5 rounded-md bg-sunken border border-border/70">
              {!canViewRevenue ? (
                <div className="flex items-center gap-1.5 text-text-muted">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Restricted (requires service.revenue.view)</span>
                </div>
              ) : simEstimate ? (
                <div className="space-y-0.5">
                  <span className="text-[10px] text-text-muted uppercase block">
                    Estimated Loss ({displayCurrency})
                  </span>
                  <span className="text-lg font-bold font-mono text-danger block tabular-nums">
                    {simEstimate.lossFormatted.formatted}
                  </span>
                  <span className="text-[10px] font-mono text-text-muted block tabular-nums">
                    Formula: {simEstimate.rateFormatted.formatted.replace(" / hr", "")} &times; (
                    {outageMinutes} min &divide; 60)
                  </span>
                  {simEstimate.rateFormatted.caption && (
                    <span className="text-[10px] font-mono text-text-muted block tabular-nums">
                      {simEstimate.rateFormatted.caption}
                    </span>
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  <span className="text-text-muted block">Revenue Not declared</span>
                  <button
                    type="button"
                    onClick={() => onRequestRevenue(effectiveSimService)}
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    Request value from owner
                  </button>
                </div>
              )}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
