import type { PlatformAuditEvent } from "./platform-audit-store";

export type AuditRangeDays = 7 | 14 | 30;
export type AuditChartView = "events" | "severity" | "module";

export interface AuditDayBucket {
  dayKey: string; // YYYY-MM-DD in selected timezone
  shortLabel: string; // e.g. "18" or "Dec 18"
  weekdayShort: string; // e.g. "Fri"
  fullLabel: string; // e.g. "Fri, 18 Dec 2026"
  isWeekend: boolean;
  total: number;
  bySeverity: {
    info: number;
    change: number;
    notice: number;
    sensitive: number;
    critical: number;
  };
  byModule: {
    tenants: number;
    plans: number;
    support: number;
    billing: number;
    auth: number;
    system: number;
  };
}

export interface AuditAnalyticsSummary {
  totalEvents: number;
  previousPeriodEvents: number;
  trendPct: number | null;
  dailyAverage: number;
  peakDay: AuditDayBucket | null;
  sensitiveCount: number;
  buckets: AuditDayBucket[];
}

export function getDayKeyInTimeZone(isoOrDate: string | Date, timeZone: string): string {
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return "";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback to UTC
  }
  return date.toISOString().slice(0, 10);
}

export function formatDayHeaderInTimeZone(dayKey: string, timeZone: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  if (!y || !m || !d) return dayKey;
  const noonUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(noonUtc);
  } catch {
    return dayKey;
  }
}

export function computeAuditAnalytics(
  events: PlatformAuditEvent[],
  rangeDays: AuditRangeDays,
  timeZone: string,
  anchorNowMs: number
): AuditAnalyticsSummary {
  const dayBuckets: AuditDayBucket[] = [];
  const bucketMap = new Map<string, AuditDayBucket>();

  for (let offset = rangeDays - 1; offset >= 0; offset--) {
    const date = new Date(anchorNowMs - offset * 86400000);
    const dayKey = getDayKeyInTimeZone(date, timeZone);
    let weekdayShort = "";
    let shortLabel = dayKey.slice(8);
    let fullLabel = dayKey;
    try {
      weekdayShort = new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "short",
      }).format(date);
      shortLabel = new Intl.DateTimeFormat("en-US", {
        timeZone,
        day: "numeric",
      }).format(date);
      fullLabel = new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(date);
    } catch {
      // fallback
    }

    const isWeekend = weekdayShort === "Sat" || weekdayShort === "Sun";
    const bucket: AuditDayBucket = {
      dayKey,
      shortLabel,
      weekdayShort,
      fullLabel,
      isWeekend,
      total: 0,
      bySeverity: { info: 0, change: 0, notice: 0, sensitive: 0, critical: 0 },
      byModule: { tenants: 0, plans: 0, support: 0, billing: 0, auth: 0, system: 0 },
    };
    dayBuckets.push(bucket);
    bucketMap.set(dayKey, bucket);
  }

  // Previous period keys for trend comparison
  const prevKeys = new Set<string>();
  for (let offset = rangeDays * 2 - 1; offset >= rangeDays; offset--) {
    const date = new Date(anchorNowMs - offset * 86400000);
    prevKeys.add(getDayKeyInTimeZone(date, timeZone));
  }

  let totalEvents = 0;
  let previousPeriodEvents = 0;
  let sensitiveCount = 0;

  events.forEach((evt) => {
    const key = getDayKeyInTimeZone(evt.timestamp, timeZone);
    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.total += 1;
      bucket.bySeverity[evt.severity] = (bucket.bySeverity[evt.severity] || 0) + 1;
      bucket.byModule[evt.module] = (bucket.byModule[evt.module] || 0) + 1;
      totalEvents += 1;
      if (evt.severity === "sensitive" || evt.severity === "critical") {
        sensitiveCount += 1;
      }
    } else if (prevKeys.has(key)) {
      previousPeriodEvents += 1;
    }
  });

  const trendPct =
    previousPeriodEvents > 0
      ? Math.round(((totalEvents - previousPeriodEvents) / previousPeriodEvents) * 100)
      : null;

  const dailyAverage =
    rangeDays > 0 ? Math.round((totalEvents / rangeDays) * 10) / 10 : 0;

  const peakDay = dayBuckets.reduce<AuditDayBucket | null>((best, curr) => {
    if (!best || curr.total > best.total) return curr;
    return best;
  }, null);

  return {
    totalEvents,
    previousPeriodEvents,
    trendPct,
    dailyAverage,
    peakDay: peakDay && peakDay.total > 0 ? peakDay : null,
    sensitiveCount,
    buckets: dayBuckets,
  };
}
