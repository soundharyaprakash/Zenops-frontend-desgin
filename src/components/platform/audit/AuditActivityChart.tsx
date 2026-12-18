"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Card } from "@/components/ui/Card";
import type {
  AuditAnalyticsSummary,
  AuditChartView,
  AuditDayBucket,
  AuditRangeDays,
} from "@/lib/platform/audit-analytics";
import { cn } from "@/lib/utils";

interface AuditActivityChartProps {
  summary: AuditAnalyticsSummary;
  rangeDays: AuditRangeDays;
  onRangeChange: (r: AuditRangeDays) => void;
  chartView: AuditChartView;
  onChartViewChange: (v: AuditChartView) => void;
  selectedDayKey: string | null;
  onSelectDayKey: (dayKey: string | null) => void;
}

const SEVERITY_SEGMENTS: Array<{
  key: keyof AuditDayBucket["bySeverity"];
  label: string;
  color: string;
}> = [
  { key: "info", label: "Info", color: "var(--info)" },
  { key: "change", label: "Change", color: "var(--primary)" },
  { key: "notice", label: "Notice", color: "var(--success)" },
  { key: "sensitive", label: "Sensitive", color: "var(--warning)" },
  { key: "critical", label: "Critical", color: "var(--danger)" },
];

const MODULE_SEGMENTS: Array<{
  key: keyof AuditDayBucket["byModule"];
  label: string;
  color: string;
}> = [
  { key: "tenants", label: "Tenants", color: "var(--chart-1)" },
  { key: "plans", label: "Plans", color: "var(--chart-2)" },
  { key: "support", label: "Support", color: "var(--chart-3)" },
  { key: "billing", label: "Billing", color: "var(--chart-4)" },
  { key: "auth", label: "Auth", color: "var(--info)" },
  { key: "system", label: "System", color: "var(--neutral)" },
];

export function AuditActivityChart({
  summary,
  rangeDays,
  onRangeChange,
  chartView,
  onChartViewChange,
  selectedDayKey,
  onSelectDayKey,
}: AuditActivityChartProps) {
  const uid = useId().replace(/:/g, "");
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [chartWidth, setChartWidth] = useState(720);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [portalMounted, setPortalMounted] = useState(false);
  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    setPortalMounted(true);
    const el = wrapperRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setChartWidth(Math.max(320, Math.round(w)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const buckets = summary.buckets;
  const maxTotal = useMemo(() => {
    const raw = Math.max(4, ...buckets.map((b) => b.total));
    return Math.ceil(raw * 1.25);
  }, [buckets]);

  const svgH = 210;
  const padL = 36;
  const padR = 16;
  const padT = 26;
  const padB = 34;
  const plotW = Math.max(200, chartWidth - padL - padR);
  const plotH = svgH - padT - padB;
  const slotW = buckets.length > 0 ? plotW / buckets.length : plotW;
  const barW = Math.max(6, Math.min(28, slotW * 0.62));

  const yForValue = (v: number) =>
    padT + plotH - (Math.max(0, v) / Math.max(1, maxTotal)) * plotH;

  const avgY = yForValue(summary.dailyAverage);
  const peakKey = summary.peakDay?.dayKey;
  const barGradId = `audit-bar-grad-${uid}`;

  const updateTooltipAnchor = (idx: number, el: Element | null) => {
    setHoveredIdx(idx);
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const tw = 228;
    const th = 190;
    let left = rect.right + 10;
    if (left + tw > window.innerWidth - 12) {
      left = Math.max(12, rect.left - tw - 10);
    }
    let top = rect.top;
    if (top + th > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - th - 12);
    }
    setTooltipPos({ left, top });
  };

  const handleBarKeyDown = (e: React.KeyboardEvent, idx: number, dayKey: string) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = Math.min(buckets.length - 1, idx + 1);
      const nextEl = wrapperRef.current?.querySelector(`[data-audit-bar="${next}"]`);
      updateTooltipAnchor(next, nextEl || null);
      (nextEl as HTMLElement | null)?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = Math.max(0, idx - 1);
      const prevEl = wrapperRef.current?.querySelector(`[data-audit-bar="${prev}"]`);
      updateTooltipAnchor(prev, prevEl || null);
      (prevEl as HTMLElement | null)?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      const firstEl = wrapperRef.current?.querySelector(`[data-audit-bar="0"]`);
      updateTooltipAnchor(0, firstEl || null);
      (firstEl as HTMLElement | null)?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      const last = buckets.length - 1;
      const lastEl = wrapperRef.current?.querySelector(`[data-audit-bar="${last}"]`);
      updateTooltipAnchor(last, lastEl || null);
      (lastEl as HTMLElement | null)?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelectDayKey(selectedDayKey === dayKey ? null : dayKey);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onSelectDayKey(null);
      setHoveredIdx(null);
      setTooltipPos(null);
    }
  };

  const hoveredBucket = hoveredIdx !== null ? buckets[hoveredIdx] : null;
  const labelStride = rangeDays === 30 ? 5 : rangeDays === 14 ? 2 : 1;

  return (
    <Card className="p-5 bg-surface border border-border rounded-card shadow-card space-y-4">
      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-default">Activity Track</h2>
          <p className="text-xs text-secondary mt-0.5">
            Click any day bar to filter the audit feed below · Use Left/Right + Enter
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Toggle */}
          <div
            className="inline-flex items-center p-0.5 rounded-button-sm bg-sunken border border-border"
            role="group"
            aria-label="Chart breakdown view"
          >
            {(
              [
                { id: "events", label: "Events" },
                { id: "severity", label: "Severity" },
                { id: "module", label: "Module" },
              ] as const
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => onChartViewChange(v.id)}
                className={cn(
                  "px-2.5 py-1 rounded-[7px] text-xs font-medium transition-colors",
                  chartView === v.id
                    ? "bg-surface text-default shadow-subtle font-semibold"
                    : "text-secondary hover:text-default"
                )}
              >
                {v.label}
              </button>
            ))}
          </div>

          {/* Range Toggle */}
          <div
            className="inline-flex items-center p-0.5 rounded-button-sm bg-sunken border border-border"
            role="group"
            aria-label="Date range"
          >
            {([7, 14, 30] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onRangeChange(d)}
                className={cn(
                  "px-2.5 py-1 rounded-[7px] text-xs font-mono font-medium transition-colors",
                  rangeDays === d
                    ? "bg-surface text-primary shadow-subtle font-semibold"
                    : "text-secondary hover:text-default"
                )}
              >
                {d}D
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Legend */}
      {chartView !== "events" && (
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-secondary">
          {(chartView === "severity" ? SEVERITY_SEGMENTS : MODULE_SEGMENTS).map((seg) => (
            <span key={seg.key} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: seg.color }}
              />
              {seg.label}
            </span>
          ))}
        </div>
      )}

      {/* Responsive SVG */}
      <div ref={wrapperRef} className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${chartWidth} ${svgH}`}
          className="w-full h-[210px] select-none"
          role="img"
          aria-label={`Audit activity over last ${rangeDays} days`}
        >
          <defs>
            <linearGradient id={barGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.92" />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.32" />
            </linearGradient>
          </defs>

          {/* Gridlines */}
          {[0, Math.round(maxTotal / 2), maxTotal].map((tick) => {
            const y = yForValue(tick);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  x2={chartWidth - padR}
                  y1={y}
                  y2={y}
                  stroke="var(--border)"
                  strokeDasharray={tick === 0 ? undefined : "4 4"}
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  fill="var(--text-muted)"
                  fontSize="10"
                  fontFamily="Geist Mono, monospace"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Dashed Average Line */}
          {summary.dailyAverage > 0 && (
            <g>
              <line
                x1={padL}
                x2={chartWidth - padR}
                y1={avgY}
                y2={avgY}
                stroke="var(--text-muted)"
                strokeDasharray="5 4"
                strokeWidth="1.2"
                strokeOpacity="0.7"
              />
              <text
                x={chartWidth - padR}
                y={avgY - 4}
                textAnchor="end"
                fill="var(--text-muted)"
                fontSize="9.5"
                fontFamily="Geist Mono, monospace"
              >
                avg {summary.dailyAverage}
              </text>
            </g>
          )}

          {/* Bars */}
          {buckets.map((bucket, idx) => {
            const cx = padL + slotW * idx + slotW / 2;
            const bx = cx - barW / 2;
            const isSelected = selectedDayKey === bucket.dayKey;
            const isDimmed = Boolean(selectedDayKey && !isSelected);
            const isPeak = peakKey === bucket.dayKey && bucket.total > 0;
            const showXLabel = idx % labelStride === 0 || idx === buckets.length - 1;

            return (
              <g
                key={bucket.dayKey}
                opacity={isDimmed ? 0.42 : 1}
                className="transition-opacity duration-150 motion-reduce:transition-none"
              >
                {/* Weekend subtle band */}
                {bucket.isWeekend && (
                  <rect
                    x={padL + slotW * idx}
                    y={padT}
                    width={slotW}
                    height={plotH}
                    fill="var(--sunken)"
                    fillOpacity="0.45"
                  />
                )}

                {/* Zero-event stub or Bar */}
                {bucket.total === 0 ? (
                  <rect
                    x={bx}
                    y={padT + plotH - 2}
                    width={barW}
                    height={2}
                    rx={1}
                    fill="var(--text-muted)"
                    fillOpacity="0.3"
                  />
                ) : chartView === "events" ? (
                  <rect
                    x={bx}
                    y={yForValue(bucket.total)}
                    width={barW}
                    height={Math.max(2, padT + plotH - yForValue(bucket.total))}
                    rx={3}
                    fill={isSelected ? "var(--primary)" : `url(#${barGradId})`}
                    stroke={isSelected ? "var(--primary)" : "none"}
                    strokeWidth={isSelected ? 2 : 0}
                  />
                ) : (
                  (() => {
                    let running = 0;
                    const segs =
                      chartView === "severity" ? SEVERITY_SEGMENTS : MODULE_SEGMENTS;
                    return segs.map((seg) => {
                      const val =
                        chartView === "severity"
                          ? bucket.bySeverity[seg.key as keyof AuditDayBucket["bySeverity"]]
                          : bucket.byModule[seg.key as keyof AuditDayBucket["byModule"]];
                      const yBot = yForValue(running);
                      running += val;
                      const yTop = yForValue(running);
                      const h = Math.max(0, yBot - yTop);
                      if (h <= 0) return null;
                      return (
                        <rect
                          key={seg.key}
                          x={bx}
                          y={yTop}
                          width={barW}
                          height={h}
                          rx={1.5}
                          fill={seg.color}
                        />
                      );
                    });
                  })()
                )}

                {/* Peak Pill */}
                {isPeak && (
                  <g>
                    <rect
                      x={cx - 19}
                      y={Math.max(2, yForValue(bucket.total) - 18)}
                      width={38}
                      height={14}
                      rx={7}
                      fill="var(--warning-bg)"
                      stroke="var(--warning)"
                      strokeWidth="0.8"
                    />
                    <text
                      x={cx}
                      y={Math.max(12, yForValue(bucket.total) - 8)}
                      textAnchor="middle"
                      fill="var(--warning)"
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="Geist Mono, monospace"
                    >
                      Peak {bucket.total}
                    </text>
                  </g>
                )}

                {/* X-axis label */}
                {showXLabel && (
                  <text
                    x={cx}
                    y={svgH - 10}
                    textAnchor="middle"
                    fill={
                      isSelected
                        ? "var(--primary)"
                        : bucket.isWeekend
                        ? "var(--text-muted)"
                        : "var(--text-secondary)"
                    }
                    fontSize="10"
                    fontWeight={isSelected ? "700" : "500"}
                    fontFamily="Inter, sans-serif"
                  >
                    {bucket.weekdayShort} {bucket.shortLabel}
                  </text>
                )}

                {/* Interactive Hit Target */}
                <rect
                  data-audit-bar={idx}
                  tabIndex={0}
                  role="button"
                  aria-label={`${bucket.fullLabel}: ${bucket.total} events`}
                  aria-pressed={isSelected}
                  x={padL + slotW * idx}
                  y={padT}
                  width={slotW}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer focus:outline-none"
                  onClick={() => onSelectDayKey(isSelected ? null : bucket.dayKey)}
                  onMouseEnter={(e) => updateTooltipAnchor(idx, e.currentTarget)}
                  onMouseLeave={() => {
                    setHoveredIdx(null);
                    setTooltipPos(null);
                  }}
                  onFocus={(e) => updateTooltipAnchor(idx, e.currentTarget)}
                  onBlur={() => {
                    setHoveredIdx(null);
                    setTooltipPos(null);
                  }}
                  onKeyDown={(e) => handleBarKeyDown(e, idx, bucket.dayKey)}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Portal Tooltip */}
      {portalMounted &&
        hoveredBucket &&
        tooltipPos &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: "fixed",
              left: tooltipPos.left,
              top: tooltipPos.top,
              zIndex: 120,
              width: 228,
            }}
            className="pointer-events-none rounded-card bg-surface border border-border shadow-dropdown p-3 text-xs space-y-2"
          >
            <div className="flex items-center justify-between border-b border-border pb-1.5">
              <span className="font-bold text-default">{hoveredBucket.fullLabel}</span>
              <span className="font-mono font-bold text-primary tabular-nums">
                {hoveredBucket.total}
              </span>
            </div>

            <div className="space-y-1 text-[11px]">
              {(chartView === "module" ? MODULE_SEGMENTS : SEVERITY_SEGMENTS).map((seg) => {
                const count =
                  chartView === "module"
                    ? hoveredBucket.byModule[seg.key as keyof AuditDayBucket["byModule"]]
                    : hoveredBucket.bySeverity[seg.key as keyof AuditDayBucket["bySeverity"]];
                if (count === 0) return null;
                return (
                  <div key={seg.key} className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-secondary">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: seg.color }}
                      />
                      {seg.label}
                    </span>
                    <span className="font-mono font-semibold text-default tabular-nums">
                      {count}
                    </span>
                  </div>
                );
              })}
              {hoveredBucket.total === 0 && (
                <p className="text-muted">No audit events recorded</p>
              )}
            </div>

            <p className="text-[10px] text-muted pt-1 border-t border-border/60">
              Click bar to filter feed
            </p>
          </div>,
          document.body
        )}
    </Card>
  );
}
