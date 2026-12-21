/**
 * Enterprise Timezone & Date Formatting Engine
 *
 * Uses built-in Intl.DateTimeFormat and IANA timezone IDs (automatic DST,
 * half-hour offsets like Asia/Kolkata +05:30, 45-minute offsets like Asia/Kathmandu +05:45).
 * Timestamps are stored in UTC internally and converted only for display.
 */

export type TimezoneDateFormat = "DD MMM YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";
export type TimezoneHourFormat = "12h" | "24h";
export type TimezoneMode = "device" | "organisation" | "custom";

export interface UserTimezonePreferences {
  mode: TimezoneMode;
  userTimezone: string | null;
  recentTimezones: string[];
  pinnedTimezones: string[];
  hourFormat: TimezoneHourFormat;
  dateFormat: TimezoneDateFormat;
}

export const DEFAULT_TIMEZONE_PREFS: UserTimezonePreferences = {
  mode: "device",
  userTimezone: null,
  recentTimezones: [],
  pinnedTimezones: [],
  hourFormat: "12h",
  dateFormat: "DD MMM YYYY",
};

export function normalizeStoredTimezonePrefs(
  raw: Record<string, unknown> | null | undefined,
  allowOrganisationMode = true
): UserTimezonePreferences {
  if (!raw || typeof raw !== "object") return DEFAULT_TIMEZONE_PREFS;
  const rawMode = raw.mode;
  let mode: TimezoneMode = "device";
  if (rawMode === "custom") mode = "custom";
  else if (rawMode === "organisation" && allowOrganisationMode) mode = "organisation";
  else if (rawMode === "auto" || rawMode === "device") mode = "device";

  const userTimezone =
    mode === "custom" && isValidTimeZone(raw.userTimezone as string | null | undefined)
      ? (raw.userTimezone as string).trim()
      : null;
  if (mode === "custom" && !userTimezone) {
    mode = "device";
  }

  return {
    mode,
    userTimezone,
    recentTimezones: Array.isArray(raw.recentTimezones)
      ? raw.recentTimezones.filter((t): t is string => isValidTimeZone(t as string)).slice(0, 5)
      : [],
    pinnedTimezones: Array.isArray(raw.pinnedTimezones)
      ? raw.pinnedTimezones.filter((t): t is string => isValidTimeZone(t as string)).slice(0, 3)
      : [],
    hourFormat: raw.hourFormat === "24h" ? "24h" : "12h",
    dateFormat:
      raw.dateFormat === "MM/DD/YYYY" || raw.dateFormat === "YYYY-MM-DD"
        ? raw.dateFormat
        : "DD MMM YYYY",
  };
}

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
  style?: "date" | "time" | "datetime";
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
  { id: "Asia/Kuala_Lumpur", country: "Malaysia", countryCode: "MY", flag: "🇲🇾", city: "Kuala Lumpur", abbreviations: ["MYT"] },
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

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getCachedFormatter(
  locale: string,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let fmt = formatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, options);
    formatterCache.set(key, fmt);
  }
  return fmt;
}

export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz || typeof tz !== "string" || !tz.trim()) return false;
  try {
    getCachedFormatter("en-US", { timeZone: tz.trim() });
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
  mode?: TimezoneMode;
  userTimezone?: string | null;
  tenantDefaultTimezone?: string | null;
  deviceTimezone?: string | null;
  allowOrganisationMode?: boolean;
}): string {
  const allowOrg = params.allowOrganisationMode !== false;
  const mode = params.mode;

  if (mode === "custom") {
    if (isValidTimeZone(params.userTimezone)) {
      return params.userTimezone.trim();
    }
  } else if (mode === "organisation") {
    if (allowOrg && isValidTimeZone(params.tenantDefaultTimezone)) {
      return params.tenantDefaultTimezone.trim();
    }
  } else if (!mode && isValidTimeZone(params.userTimezone)) {
    return params.userTimezone.trim();
  }

  if (isValidTimeZone(params.deviceTimezone)) {
    return params.deviceTimezone.trim();
  }
  if (allowOrg && isValidTimeZone(params.tenantDefaultTimezone)) {
    return params.tenantDefaultTimezone.trim();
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
    const parts = getCachedFormatter("en-US", {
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
    const parts = getCachedFormatter("en-US", {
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
    const parts = getCachedFormatter("en-GB", {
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

function formatDatePart(date: Date, timeZone: string, dateFormat: TimezoneDateFormat): string {
  const parts = getCachedFormatter("en-GB", {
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

  const numParts = getCachedFormatter("en-US", {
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
  return getCachedFormatter("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    ...(includeSeconds ? { second: "2-digit" } : {}),
    hour12,
  }).format(date);
}

const MONTH_SHORT_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/**
 * Formats a calendar date-only value (e.g. "2026-12-25") without timezone shifting.
 */
export function formatDateOnly(
  input: Date | string | number | null | undefined,
  options: { dateFormat?: TimezoneDateFormat } = {}
): string {
  if (input === null || input === undefined || input === "") return "—";
  const dateFormat = options.dateFormat ?? "DD MMM YYYY";

  if (typeof input === "string") {
    const match = input.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      const [, yyyy, mm, dd] = match;
      const monthIdx = Number(mm) - 1;
      if (monthIdx >= 0 && monthIdx < 12) {
        if (dateFormat === "YYYY-MM-DD") return `${yyyy}-${mm}-${dd}`;
        if (dateFormat === "MM/DD/YYYY") return `${mm}/${dd}/${yyyy}`;
        return `${dd} ${MONTH_SHORT_NAMES[monthIdx]} ${yyyy}`;
      }
    }
  }

  const date = toDate(input);
  if (!date) return typeof input === "string" ? input : "—";
  return formatDatePart(date, "UTC", dateFormat);
}

/**
 * Adds `days` calendar days to a YYYY-MM-DD (or ISO) date-only string without timezone drift.
 */
export function addDaysDateOnly(input: string, days: number): string {
  const match = input.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return input;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Computes the UTC epoch ms for the end of calendar day (23:59:59.999) in an IANA timezone.
 */
export function endOfDateInTimeZoneMs(dateStr: string, timeZone: string): number {
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    const parsed = Date.parse(dateStr);
    return Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed;
  }
  const yyyy = Number(match[1]);
  const mm = Number(match[2]);
  const dd = Number(match[3]);
  const tz = normalizeTimeZone(timeZone);
  const targetUtcWallMs = Date.UTC(yyyy, mm - 1, dd, 23, 59, 59, 999);

  let guess = targetUtcWallMs;
  for (let i = 0; i < 2; i++) {
    const parts = getCachedFormatter("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(new Date(guess));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
    let h = get("hour");
    if (h === 24) h = 0;
    const wallMs = Date.UTC(get("year"), get("month") - 1, get("day"), h, get("minute"), get("second"), 999);
    guess += targetUtcWallMs - wallMs;
  }
  return guess;
}

/**
 * Returns the YYYY-MM-DD calendar date of a Date instant in the given IANA timezone.
 */
export function formatDateKeyInTimeZone(date: Date, timeZone: string): string {
  return formatDatePart(date, normalizeTimeZone(timeZone), "YYYY-MM-DD");
}

/**
 * Formats weekdayShort, shortLabel (day of month), and fullLabel for a calendar date in an IANA timezone.
 */
export function formatDayMetaInTimeZone(
  date: Date,
  timeZone: string
): { weekdayShort: string; shortLabel: string; fullLabel: string } {
  const tz = normalizeTimeZone(timeZone);
  const weekdayShort = getCachedFormatter("en-US", { timeZone: tz, weekday: "short" }).format(date);
  const shortLabel = getCachedFormatter("en-US", { timeZone: tz, day: "numeric" }).format(date);
  const fullLabel = getCachedFormatter("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
  return { weekdayShort, shortLabel, fullLabel };
}

/**
 * Converts a local wall-clock string ("YYYY-MM-DDTHH:mm" or "YYYY-MM-DDTHH:mm:ss")
 * in the given IANA timezone to a UTC ISO-8601 string ending with "Z".
 */
export function zonedTimeToUtc(localString: string, ianaZone: string): string {
  const match = localString
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) {
    const parsed = toDate(localString);
    return parsed ? parsed.toISOString() : "";
  }
  const yyyy = Number(match[1]);
  const mm = Number(match[2]);
  const dd = Number(match[3]);
  const hh = Number(match[4]);
  const min = Number(match[5]);
  const ss = Number(match[6] || 0);
  const tz = normalizeTimeZone(ianaZone);
  const targetWallMs = Date.UTC(yyyy, mm - 1, dd, hh, min, ss, 0);

  let guess = targetWallMs;
  for (let i = 0; i < 3; i++) {
    const parts = getCachedFormatter("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(new Date(guess));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
    let h = get("hour");
    if (h === 24) h = 0;
    const wallMs = Date.UTC(get("year"), get("month") - 1, get("day"), h, get("minute"), get("second"), 0);
    const diff = targetWallMs - wallMs;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess).toISOString();
}

/**
 * Pure timestamp formatter: converts UTC ISO/Date/epoch into the explicit IANA timezone.
 * Defaults to "UTC" if no timeZone is supplied.
 */
export function formatDateTime(
  input: Date | string | number | null | undefined,
  options: FormatDateTimeOptions = {}
): string {
  if (input === null || input === undefined || input === "") return "—";
  const dateFormat = options.dateFormat ?? "DD MMM YYYY";
  const style = options.style ?? "datetime";

  const date = toDate(input);
  if (!date) return typeof input === "string" ? input : "—";

  const tz = normalizeTimeZone(options.timeZone ?? "UTC");
  const hour12 = options.hour12 ?? true;

  if (style === "time") {
    const timeStr = formatTimePart(date, tz, hour12, options.includeSeconds);
    const abbr = options.includeAbbreviation ? ` ${getTimeZoneAbbreviation(date, tz)}` : "";
    const offset = options.includeOffset ? ` (${getUtcOffsetString(date, tz)})` : "";
    return `${timeStr}${abbr}${offset}`;
  }

  const dateStr = formatDatePart(date, tz, dateFormat);
  if (style === "date") {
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
