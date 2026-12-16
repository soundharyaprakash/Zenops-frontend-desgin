/**
 * Enterprise Timezone & Date Formatting Engine
 *
 * Uses built-in Intl.DateTimeFormat and IANA timezone IDs (automatic DST,
 * half-hour offsets like Asia/Kolkata +05:30, 45-minute offsets like Asia/Kathmandu +05:45).
 * Timestamps are stored in UTC internally and converted only for display.
 */

export type TimezoneDateFormat = "DD MMM YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";
export type TimezoneHourFormat = "12h" | "24h";

export interface TimezoneOption {
  id: string; // IANA timezone ID
  country: string;
  countryCode: string;
  flag: string;
  city: string;
  abbreviations: readonly string[];
}

export interface FormatDateTimeOptions {
  timeZone?: string;
  hour12?: boolean;
  dateFormat?: TimezoneDateFormat;
  includeSeconds?: boolean;
  includeAbbreviation?: boolean;
  includeOffset?: boolean;
  includeUtc?: boolean;
  dateOnly?: boolean;
}

export const TIMEZONE_CATALOG: readonly TimezoneOption[] = [
  // Popular / Global
  { id: "UTC", country: "Coordinated Universal Time", countryCode: "UN", flag: "🌐", city: "UTC", abbreviations: ["UTC", "GMT", "Z"] },
  { id: "Asia/Kolkata", country: "India", countryCode: "IN", flag: "🇮🇳", city: "Kolkata / Mumbai / Delhi", abbreviations: ["IST"] },
  { id: "Asia/Kathmandu", country: "Nepal", countryCode: "NP", flag: "🇳🇵", city: "Kathmandu", abbreviations: ["NPT"] },
  { id: "Europe/London", country: "United Kingdom", countryCode: "GB", flag: "🇬🇧", city: "London", abbreviations: ["GMT", "BST"] },
  { id: "Europe/Berlin", country: "Germany", countryCode: "DE", flag: "🇩🇪", city: "Berlin / Frankfurt", abbreviations: ["CET", "CEST"] },
  { id: "Europe/Paris", country: "France", countryCode: "FR", flag: "🇫🇷", city: "Paris", abbreviations: ["CET", "CEST"] },
  { id: "Europe/Amsterdam", country: "Netherlands", countryCode: "NL", flag: "🇳🇱", city: "Amsterdam", abbreviations: ["CET", "CEST"] },
  { id: "Europe/Zurich", country: "Switzerland", countryCode: "CH", flag: "🇨🇭", city: "Zurich", abbreviations: ["CET", "CEST"] },
  { id: "Europe/Dublin", country: "Ireland", countryCode: "IE", flag: "🇮🇪", city: "Dublin", abbreviations: ["GMT", "IST"] },

  // United States (multi-zone)
  { id: "America/New_York", country: "United States", countryCode: "US", flag: "🇺🇸", city: "New York (Eastern)", abbreviations: ["EST", "EDT", "ET"] },
  { id: "America/Chicago", country: "United States", countryCode: "US", flag: "🇺🇸", city: "Chicago (Central)", abbreviations: ["CST", "CDT", "CT"] },
  { id: "America/Denver", country: "United States", countryCode: "US", flag: "🇺🇸", city: "Denver (Mountain)", abbreviations: ["MST", "MDT", "MT"] },
  { id: "America/Phoenix", country: "United States", countryCode: "US", flag: "🇺🇸", city: "Phoenix (Arizona)", abbreviations: ["MST"] },
  { id: "America/Los_Angeles", country: "United States", countryCode: "US", flag: "🇺🇸", city: "Los Angeles (Pacific)", abbreviations: ["PST", "PDT", "PT"] },
  { id: "America/Anchorage", country: "United States", countryCode: "US", flag: "🇺🇸", city: "Anchorage (Alaska)", abbreviations: ["AKST", "AKDT"] },
  { id: "Pacific/Honolulu", country: "United States", countryCode: "US", flag: "🇺🇸", city: "Honolulu (Hawaii)", abbreviations: ["HST"] },

  // Canada (multi-zone)
  { id: "America/Toronto", country: "Canada", countryCode: "CA", flag: "🇨🇦", city: "Toronto (Eastern)", abbreviations: ["EST", "EDT"] },
  { id: "America/Vancouver", country: "Canada", countryCode: "CA", flag: "🇨🇦", city: "Vancouver (Pacific)", abbreviations: ["PST", "PDT"] },
  { id: "America/Edmonton", country: "Canada", countryCode: "CA", flag: "🇨🇦", city: "Edmonton / Calgary", abbreviations: ["MST", "MDT"] },
  { id: "America/Winnipeg", country: "Canada", countryCode: "CA", flag: "🇨🇦", city: "Winnipeg (Central)", abbreviations: ["CST", "CDT"] },
  { id: "America/Halifax", country: "Canada", countryCode: "CA", flag: "🇨🇦", city: "Halifax (Atlantic)", abbreviations: ["AST", "ADT"] },
  { id: "America/St_Johns", country: "Canada", countryCode: "CA", flag: "🇨🇦", city: "St. John's (Newfoundland)", abbreviations: ["NST", "NDT"] },

  // Brazil (multi-zone)
  { id: "America/Sao_Paulo", country: "Brazil", countryCode: "BR", flag: "🇧🇷", city: "São Paulo", abbreviations: ["BRT"] },
  { id: "America/Manaus", country: "Brazil", countryCode: "BR", flag: "🇧🇷", city: "Manaus (Amazon)", abbreviations: ["AMT"] },
  { id: "America/Rio_Branco", country: "Brazil", countryCode: "BR", flag: "🇧🇷", city: "Rio Branco (Acre)", abbreviations: ["ACT"] },

  // Middle East / Gulf
  { id: "Asia/Dubai", country: "United Arab Emirates", countryCode: "AE", flag: "🇦🇪", city: "Dubai / Abu Dhabi", abbreviations: ["GST"] },
  { id: "Asia/Riyadh", country: "Saudi Arabia", countryCode: "SA", flag: "🇸🇦", city: "Riyadh", abbreviations: ["AST"] },
  { id: "Asia/Qatar", country: "Qatar", countryCode: "QA", flag: "🇶🇦", city: "Doha", abbreviations: ["AST"] },
  { id: "Asia/Muscat", country: "Oman", countryCode: "OM", flag: "🇴🇲", city: "Muscat", abbreviations: ["GST"] },
  { id: "Asia/Kuwait", country: "Kuwait", countryCode: "KW", flag: "🇰🇼", city: "Kuwait City", abbreviations: ["AST"] },
  { id: "Asia/Bahrain", country: "Bahrain", countryCode: "BH", flag: "🇧🇭", city: "Manama", abbreviations: ["AST"] },

  // Asia-Pacific
  { id: "Asia/Singapore", country: "Singapore", countryCode: "SG", flag: "🇸🇬", city: "Singapore", abbreviations: ["SGT"] },
  { id: "Asia/Tokyo", country: "Japan", countryCode: "JP", flag: "🇯🇵", city: "Tokyo", abbreviations: ["JST"] },
  { id: "Asia/Seoul", country: "South Korea", countryCode: "KR", flag: "🇰🇷", city: "Seoul", abbreviations: ["KST"] },
  { id: "Asia/Shanghai", country: "China", countryCode: "CN", flag: "🇨🇳", city: "Shanghai / Beijing", abbreviations: ["CST"] },
  { id: "Asia/Hong_Kong", country: "Hong Kong", countryCode: "HK", flag: "🇭🇰", city: "Hong Kong", abbreviations: ["HKT"] },

  // Australia (multi-zone)
  { id: "Australia/Sydney", country: "Australia", countryCode: "AU", flag: "🇦🇺", city: "Sydney / Melbourne", abbreviations: ["AEST", "AEDT"] },
  { id: "Australia/Brisbane", country: "Australia", countryCode: "AU", flag: "🇦🇺", city: "Brisbane", abbreviations: ["AEST"] },
  { id: "Australia/Adelaide", country: "Australia", countryCode: "AU", flag: "🇦🇺", city: "Adelaide", abbreviations: ["ACST", "ACDT"] },
  { id: "Australia/Perth", country: "Australia", countryCode: "AU", flag: "🇦🇺", city: "Perth", abbreviations: ["AWST"] },
  { id: "Pacific/Auckland", country: "New Zealand", countryCode: "NZ", flag: "🇳🇿", city: "Auckland", abbreviations: ["NZST", "NZDT"] },

  // Russia (multi-zone)
  { id: "Europe/Moscow", country: "Russia", countryCode: "RU", flag: "🇷🇺", city: "Moscow", abbreviations: ["MSK"] },
  { id: "Asia/Yekaterinburg", country: "Russia", countryCode: "RU", flag: "🇷🇺", city: "Yekaterinburg", abbreviations: ["YEKT"] },
  { id: "Asia/Novosibirsk", country: "Russia", countryCode: "RU", flag: "🇷🇺", city: "Novosibirsk", abbreviations: ["NOVT"] },
  { id: "Asia/Vladivostok", country: "Russia", countryCode: "RU", flag: "🇷🇺", city: "Vladivostok", abbreviations: ["VLAT"] },
];

export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz || typeof tz !== "string" || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimeZone(tz: string | null | undefined): string {
  if (isValidTimeZone(tz)) return tz.trim();
  return "UTC";
}

export function getDeviceTimeZone(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(resolved) ? resolved : "UTC";
  } catch {
    return "UTC";
  }
}

export function resolveEffectiveTimezone(params: {
  userTimezone?: string | null;
  tenantDefaultTimezone?: string | null;
  deviceTimezone?: string | null;
}): string {
  if (isValidTimeZone(params.userTimezone)) {
    return params.userTimezone.trim();
  }
  if (isValidTimeZone(params.tenantDefaultTimezone)) {
    return params.tenantDefaultTimezone.trim();
  }
  if (isValidTimeZone(params.deviceTimezone)) {
    return params.deviceTimezone.trim();
  }
  return "UTC";
}

export function findTimezoneOption(tz: string): TimezoneOption | undefined {
  return TIMEZONE_CATALOG.find((item) => item.id.toLowerCase() === tz.trim().toLowerCase());
}

export function searchTimezones(query: string): TimezoneOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...TIMEZONE_CATALOG];
  return TIMEZONE_CATALOG.filter((opt) => {
    return (
      opt.country.toLowerCase().includes(q) ||
      opt.city.toLowerCase().includes(q) ||
      opt.id.toLowerCase().includes(q) ||
      opt.countryCode.toLowerCase() === q ||
      opt.abbreviations.some((abbr) => abbr.toLowerCase().includes(q))
    );
  });
}

function toDate(input: Date | string | number): Date | null {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  if (typeof input === "number") {
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return null;
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Returns the UTC offset string for a given Date in an IANA timezone, e.g. "UTC+05:30", "UTC+05:45", "UTC-04:00".
 */
export function getUtcOffsetString(date: Date, timeZone: string): string {
  const tz = normalizeTimeZone(timeZone);
  if (tz === "UTC") return "UTC+00:00";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "longOffset",
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(date);
    const tzPart = parts.find((p) => p.type === "timeZoneName")?.value || "";
    if (tzPart === "GMT" || tzPart === "UTC") return "UTC+00:00";
    if (tzPart.startsWith("GMT")) {
      return `UTC${tzPart.slice(3)}`;
    }
    if (tzPart.startsWith("UTC")) {
      return tzPart;
    }
  } catch {
    // Fallback below
  }
  return "UTC+00:00";
}

/**
 * Returns the short timezone abbreviation (e.g. "IST", "EDT", "PST", "UTC").
 */
export function getTimeZoneAbbreviation(date: Date, timeZone: string): string {
  const tz = normalizeTimeZone(timeZone);
  if (tz === "UTC") return "UTC";
  if (tz === "Asia/Kolkata") return "IST";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "short",
    }).formatToParts(date);
    const val = parts.find((p) => p.type === "timeZoneName")?.value;
    if (val) return val;
  } catch {
    // Fallback
  }
  const opt = findTimezoneOption(tz);
  return opt?.abbreviations[0] || tz;
}

/**
 * Returns true if the local hour in `timeZone` is within 09:00–17:59 (9:00-18:00 business hours).
 */
export function isWithinBusinessHours(date: Date, timeZone: string): boolean {
  const tz = normalizeTimeZone(timeZone);
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      hour: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const hourStr = parts.find((p) => p.type === "hour")?.value;
    const hour = Number(hourStr);
    return Number.isFinite(hour) && hour >= 9 && hour < 18;
  } catch {
    return false;
  }
}

// Module-level active display preferences synchronized by TimezoneProvider
let activeDisplayPrefs: {
  timeZone: string;
  hourFormat: TimezoneHourFormat;
  dateFormat: TimezoneDateFormat;
} = {
  timeZone: "UTC",
  hourFormat: "12h",
  dateFormat: "DD MMM YYYY",
};

export function setActiveDisplayTimezonePrefs(prefs: {
  timeZone: string;
  hourFormat: TimezoneHourFormat;
  dateFormat: TimezoneDateFormat;
}): void {
  activeDisplayPrefs = {
    timeZone: normalizeTimeZone(prefs.timeZone),
    hourFormat: prefs.hourFormat,
    dateFormat: prefs.dateFormat,
  };
}

export function getActiveDisplayTimezonePrefs() {
  return activeDisplayPrefs;
}

function formatDatePart(date: Date, timeZone: string, dateFormat: TimezoneDateFormat): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).formatToParts(date);

  const day = parts.find((p) => p.type === "day")?.value || "01";
  const monthShort = parts.find((p) => p.type === "month")?.value || "Jan";
  const year = parts.find((p) => p.type === "year")?.value || "2026";

  if (dateFormat === "DD MMM YYYY") {
    return `${day} ${monthShort} ${year}`;
  }

  const numParts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(date);

  const mm = numParts.find((p) => p.type === "month")?.value || "01";
  const dd = numParts.find((p) => p.type === "day")?.value || "01";
  const yyyy = numParts.find((p) => p.type === "year")?.value || year;

  if (dateFormat === "MM/DD/YYYY") {
    return `${mm}/${dd}/${yyyy}`;
  }
  return `${yyyy}-${mm}-${dd}`;
}

export function formatTimePart(
  date: Date,
  timeZone: string,
  hour12: boolean,
  includeSeconds: boolean = false
): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    ...(includeSeconds ? { second: "2-digit" } : {}),
    hour12,
  }).format(date);
}

/**
 * Formats an ISO string, timestamp, or Date into the configured timezone & format.
 * Falls back gracefully to "—" on empty input or UTC on invalid timezone IDs.
 */
export function formatDateTime(
  input: Date | string | number | null | undefined,
  options: FormatDateTimeOptions = {}
): string {
  if (input === null || input === undefined || input === "") return "—";
  const date = toDate(input);
  if (!date) return typeof input === "string" ? input : "—";

  const tz = normalizeTimeZone(options.timeZone ?? activeDisplayPrefs.timeZone);
  const hour12 = options.hour12 ?? activeDisplayPrefs.hourFormat === "12h";
  const dateFormat = options.dateFormat ?? activeDisplayPrefs.dateFormat;

  const dateStr = formatDatePart(date, tz, dateFormat);
  if (options.dateOnly) {
    return dateStr;
  }

  const timeStr = formatTimePart(date, tz, hour12, options.includeSeconds);
  const abbr = options.includeAbbreviation ? ` ${getTimeZoneAbbreviation(date, tz)}` : "";
  const offset = options.includeOffset ? ` (${getUtcOffsetString(date, tz)})` : "";
  const main = `${dateStr}, ${timeStr}${abbr}${offset}`;

  if (options.includeUtc && tz !== "UTC") {
    const utcStr = `${formatDatePart(date, "UTC", "YYYY-MM-DD")} ${formatTimePart(
      date,
      "UTC",
      false,
      options.includeSeconds
    )} UTC`;
    return `${main} (${utcStr})`;
  }

  return main;
}

export function formatUtcIsoCompact(input: Date | string | number | null | undefined): string {
  if (input === null || input === undefined || input === "") return "—";
  const date = toDate(input);
  if (!date) return typeof input === "string" ? input : "—";
  return `${formatDatePart(date, "UTC", "YYYY-MM-DD")} ${formatTimePart(date, "UTC", false, true)} UTC`;
}
