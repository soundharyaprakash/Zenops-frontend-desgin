"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import type { MonthlyMrrPoint } from "@/lib/platform/billing";
import { cn } from "@/lib/utils";

type SeriesKey = "small" | "mid" | "enterprise" | "addons";

interface SeriesMeta {
  key: SeriesKey;
  label: string;
  colorVar: string;
  field: "smallUsd" | "midUsd" | "enterpriseUsd" | "addonsUsd";
}

const SERIES_LIST: SeriesMeta[] = [
  { key: "small", label: "Small Scale", colorVar: "var(--chart-1)", field: "smallUsd" },
  { key: "mid", label: "Mid-Level", colorVar: "var(--chart-2)", field: "midUsd" },
  { key: "enterprise", label: "Enterprise", colorVar: "var(--chart-3)", field: "enterpriseUsd" },
  { key: "addons", label: "Add-ons", colorVar: "var(--chart-4)", field: "addonsUsd" },
];

interface MrrTrendChartProps {
  history: MonthlyMrrPoint[];
  sixMonthAvgUsd: number;
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function MrrTrendChart({ history }: MrrTrendChartProps) {
  const uid = useId().replace(/:/g, "");
  const { formatDisplayMoney } = useDisplayCurrency();
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [visibleSeries, setVisibleSeries] = useState<Record<SeriesKey, boolean>>({
    small: true,
    mid: true,
    enterprise: true,
    addons: true,
  });
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(640);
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

  const toggleSeries = (key: SeriesKey) => {
    setVisibleSeries((prev) => {
      const activeCount = Object.values(prev).filter(Boolean).length;
      if (prev[key] && activeCount <= 1) return prev; // Keep at least one visible
      return { ...prev, [key]: !prev[key] };
    });
  };

  const activeSeriesList = useMemo(
    () => SERIES_LIST.filter((s) => visibleSeries[s.key]),
    [visibleSeries]
  );

  const totalsPerMonth = useMemo(
    () =>
      history.map((pt) =>
        activeSeriesList.reduce((sum, s) => sum + pt[s.field], 0)
      ),
    [history, activeSeriesList]
  );

  const avgVisibleUsd = useMemo(() => {
    if (totalsPerMonth.length === 0) return 0;
    return totalsPerMonth.reduce((a, b) => a + b, 0) / totalsPerMonth.length;
  }, [totalsPerMonth]);

  const maxTotal = useMemo(() => {
    const rawMax = Math.max(100, ...totalsPerMonth, avgVisibleUsd);
    return Math.ceil((rawMax * 1.18) / 500) * 500;
  }, [totalsPerMonth, avgVisibleUsd]);

  const svgH = 230;
  const padL = 56;
  const padR = 20;
  const padT = 26;
  const padB = 34;
  const plotW = Math.max(200, chartWidth - padL - padR);
  const plotH = svgH - padT - padB;
  const slotW = history.length > 0 ? plotW / history.length : plotW;
  const barW = Math.min(44, Math.max(20, slotW * 0.52));

  const yForValue = (val: number) =>
    padT + plotH - (Math.max(0, val) / Math.max(1, maxTotal)) * plotH;

  const linePoints = history.map((_, idx) => ({
    x: padL + slotW * idx + slotW / 2,
    y: yForValue(totalsPerMonth[idx] || 0),
  }));

  const linePath = buildSmoothPath(linePoints);
  const areaPath =
    linePoints.length > 0
      ? `${linePath} L ${linePoints[linePoints.length - 1].x} ${padT + plotH} L ${linePoints[0].x} ${padT + plotH} Z`
      : "";

  const avgY = yForValue(avgVisibleUsd);
  const areaGradId = `mrr-area-${uid}`;

  const updateTooltipAnchor = (index: number, anchorEl: Element | null) => {
    setActiveIndex(index);
    if (!anchorEl || typeof window === "undefined") return;
    const rect = anchorEl.getBoundingClientRect();
    const tooltipW = 248;
    const tooltipH = 205;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = rect.right + 10;
    if (left + tooltipW > vw - 12) {
      left = Math.max(12, rect.left - tooltipW - 10);
    }
    let top = rect.top;
    if (top + tooltipH > vh - 12) {
      top = Math.max(12, vh - tooltipH - 12);
    }
    setTooltipPos({ left, top });
  };

  const handleBarKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = Math.min(history.length - 1, idx + 1);
      const nextBtn = wrapperRef.current?.querySelector(`[data-bar-idx="${next}"]`);
      updateTooltipAnchor(next, nextBtn || null);
      (nextBtn as HTMLElement | null)?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = Math.max(0, idx - 1);
      const prevBtn = wrapperRef.current?.querySelector(`[data-bar-idx="${prev}"]`);
      updateTooltipAnchor(prev, prevBtn || null);
      (prevBtn as HTMLElement | null)?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      const firstBtn = wrapperRef.current?.querySelector(`[data-bar-idx="0"]`);
      updateTooltipAnchor(0, firstBtn || null);
      (firstBtn as HTMLElement | null)?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      const last = history.length - 1;
      const lastBtn = wrapperRef.current?.querySelector(`[data-bar-idx="${last}"]`);
      updateTooltipAnchor(last, lastBtn || null);
      (lastBtn as HTMLElement | null)?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      setActiveIndex(null);
      setTooltipPos(null);
    }
  };

  const activePoint = activeIndex !== null ? history[activeIndex] : null;
  const activeTotal = activeIndex !== null ? totalsPerMonth[activeIndex] : 0;

  return (
    <div ref={wrapperRef} className="space-y-3">
      {/* Clickable Series Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Toggle MRR series">
          {SERIES_LIST.map((s) => {
            const on = visibleSeries[s.key];
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => toggleSeries(s.key)}
                aria-pressed={on}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-all",
                  on
                    ? "bg-surface border-border text-default shadow-subtle"
                    : "bg-sunken/50 border-border/50 text-muted opacity-55"
                )}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: s.colorVar }}
                />
                {s.label}
              </button>
            );
          })}
        </div>

        <span className="text-[11px] font-mono text-muted tabular-nums">
          6-mo avg: {formatDisplayMoney(Math.round(avgVisibleUsd)).formatted}
        </span>
      </div>

      {/* Responsive Custom SVG Chart */}
      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${chartWidth} ${svgH}`}
          className="w-full h-[230px] select-none"
          role="img"
          aria-label="6-month stacked Monthly Recurring Revenue trend chart"
        >
          <defs>
            <linearGradient id={areaGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Horizontal Y-axis Gridlines */}
          {[0, 0.5, 1].map((ratio) => {
            const val = Math.round(maxTotal * ratio);
            const y = yForValue(val);
            return (
              <g key={ratio}>
                <line
                  x1={padL}
                  x2={chartWidth - padR}
                  y1={y}
                  y2={y}
                  stroke="var(--border)"
                  strokeDasharray={ratio === 0 ? undefined : "4 4"}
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
                  {formatDisplayMoney(val, "USD", { compact: true }).formatted}
                </text>
              </g>
            );
          })}

          {/* Soft Area Under Trend Line */}
          {areaPath && <path d={areaPath} fill={`url(#${areaGradId})`} />}

          {/* Dashed 6-month Average Line */}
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

          {/* Stacked Bars */}
          {history.map((pt, idx) => {
            const cx = padL + slotW * idx + slotW / 2;
            const bx = cx - barW / 2;
            let runningVal = 0;
            const isActive = activeIndex === idx;
            const totalForLabel = totalsPerMonth[idx] || 0;

            return (
              <g key={pt.monthKey}>
                {activeSeriesList.map((series) => {
                  const val = pt[series.field];
                  const yBottom = yForValue(runningVal);
                  runningVal += val;
                  const yTop = yForValue(runningVal);
                  const h = Math.max(0, yBottom - yTop);
                  if (h <= 0) return null;

                  return (
                    <rect
                      key={series.key}
                      x={bx}
                      y={yTop}
                      width={barW}
                      height={h}
                      rx={2}
                      fill={series.colorVar}
                      fillOpacity={activeIndex === null || isActive ? 0.92 : 0.45}
                      className="transition-opacity duration-150 motion-reduce:transition-none"
                    />
                  );
                })}

                {/* MoM Badge above bar */}
                {pt.momPct !== null && (
                  <text
                    x={cx}
                    y={Math.max(12, yForValue(totalForLabel) - 8)}
                    textAnchor="middle"
                    fill={pt.momPct >= 0 ? "var(--success)" : "var(--danger)"}
                    fontSize="9.5"
                    fontWeight="600"
                    fontFamily="Geist Mono, monospace"
                  >
                    {pt.momPct >= 0 ? `+${pt.momPct}%` : `${pt.momPct}%`}
                  </text>
                )}

                {/* X-axis Month Label */}
                <text
                  x={cx}
                  y={svgH - 10}
                  textAnchor="middle"
                  fill={isActive ? "var(--text-default)" : "var(--text-muted)"}
                  fontSize="11"
                  fontWeight={isActive ? "700" : "500"}
                  fontFamily="Inter, sans-serif"
                >
                  {pt.label}
                </text>

                {/* Accessible Interactive Hit Target */}
                <rect
                  data-bar-idx={idx}
                  tabIndex={0}
                  role="button"
                  aria-label={`${pt.fullLabel}: ${formatDisplayMoney(totalForLabel).formatted}, ${pt.tenantCount} tenants`}
                  x={padL + slotW * idx}
                  y={padT}
                  width={slotW}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer focus:outline-none"
                  onMouseEnter={(e) => updateTooltipAnchor(idx, e.currentTarget)}
                  onMouseLeave={() => {
                    setActiveIndex(null);
                    setTooltipPos(null);
                  }}
                  onFocus={(e) => updateTooltipAnchor(idx, e.currentTarget)}
                  onBlur={() => {
                    setActiveIndex(null);
                    setTooltipPos(null);
                  }}
                  onKeyDown={(e) => handleBarKeyDown(e, idx)}
                />
              </g>
            );
          })}

          {/* Smooth Trend Line */}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="var(--text-default)"
              strokeOpacity="0.55"
              strokeWidth="1.75"
              strokeLinecap="round"
              pointerEvents="none"
            />
          )}
          {linePoints.map((p, idx) => (
            <circle
              key={idx}
              cx={p.x}
              cy={p.y}
              r={activeIndex === idx ? 4 : 2.5}
              fill="var(--surface)"
              stroke="var(--primary)"
              strokeWidth="2"
              pointerEvents="none"
            />
          ))}
        </svg>
      </div>

      {/* Portal Floating Tooltip (never clipped) */}
      {portalMounted &&
        activePoint &&
        tooltipPos &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: "fixed",
              left: tooltipPos.left,
              top: tooltipPos.top,
              zIndex: 120,
              width: 248,
            }}
            className="pointer-events-none rounded-card bg-surface border border-border shadow-dropdown p-3 text-xs space-y-2"
          >
            <div className="flex items-center justify-between border-b border-border pb-1.5">
              <span className="font-bold text-default">{activePoint.fullLabel}</span>
              <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-sunken text-muted">
                {activePoint.source}
              </span>
            </div>

            <div className="space-y-1">
              {activeSeriesList.map((s) => (
                <div key={s.key} className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-secondary">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: s.colorVar }}
                    />
                    {s.label}
                  </span>
                  <span className="font-mono font-medium text-default tabular-nums">
                    {formatDisplayMoney(activePoint[s.field]).formatted}
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-1.5 border-t border-border space-y-0.5 text-[11px]">
              <div className="flex items-center justify-between font-bold text-default">
                <span>Total MRR</span>
                <span className="font-mono tabular-nums">
                  {formatDisplayMoney(activeTotal).formatted}
                </span>
              </div>
              <div className="flex items-center justify-between text-muted">
                <span>ARR Run Rate</span>
                <span className="font-mono tabular-nums">
                  {formatDisplayMoney(activeTotal * 12).formatted}
                </span>
              </div>
              <div className="flex items-center justify-between text-muted">
                <span>Active Tenants</span>
                <span className="font-mono tabular-nums">{activePoint.tenantCount}</span>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
