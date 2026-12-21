/**
 * ZenOps Enterprise Timezone & Date Formatting Test Suite
 */

import fs from "node:fs";
import path from "node:path";
import {
  addDaysDateOnly,
  endOfDateInTimeZoneMs,
  formatDateOnly,
  formatDateTime,
  getUtcOffsetString,
  isValidTimeZone,
  isWithinBusinessHours,
  normalizeStoredTimezonePrefs,
  normalizeTimeZone,
  resolveEffectiveTimezone,
  searchTimezones,
  zonedTimeToUtc,
} from "../lib/timezone/timezone";

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, details?: unknown) {
  if (cond) {
    passed++;
    console.log(`[✓ PASS] ${name}`);
    if (details) console.log(`       Details: ${JSON.stringify(details)}`);
  } else {
    failed++;
    console.error(`[✗ FAIL] ${name}`);
    if (details) console.error(`       Details: ${JSON.stringify(details)}`);
  }
}

console.log("================================================================================");
console.log("      ZenOps Enterprise Timezone & Date Formatting Verification Suite");
console.log("================================================================================");

// 1. Half-hour offset (India: Asia/Kolkata UTC+05:30)
const utcWinter = "2026-01-15T10:00:00Z";
const indiaStr = formatDateTime(utcWinter, {
  timeZone: "Asia/Kolkata",
  dateFormat: "DD MMM YYYY",
  hour12: true,
  includeAbbreviation: true,
});
const indiaOffset = getUtcOffsetString(new Date(utcWinter), "Asia/Kolkata");
assert(
  indiaStr.includes("15 Jan 2026") &&
    indiaStr.includes("03:30 PM") &&
    indiaStr.includes("IST") &&
    indiaOffset === "UTC+05:30",
  "1. Half-hour offset (Asia/Kolkata): formats 15 Jan 2026, 03:30 PM IST (UTC+05:30)",
  { indiaStr, indiaOffset }
);

// 2. 45-minute offset (Nepal: Asia/Kathmandu UTC+05:45)
const nepalStr = formatDateTime(utcWinter, {
  timeZone: "Asia/Kathmandu",
  dateFormat: "DD MMM YYYY",
  hour12: false,
});
const nepalOffset = getUtcOffsetString(new Date(utcWinter), "Asia/Kathmandu");
assert(
  nepalStr.includes("15:45") && nepalOffset === "UTC+05:45",
  "2. 45-minute offset (Asia/Kathmandu): formats 15:45 and UTC+05:45",
  { nepalStr, nepalOffset }
);

// 3. DST edge cases (America/New_York winter EST -05:00 vs summer EDT -04:00)
const winterNy = formatDateTime("2026-01-15T17:00:00Z", {
  timeZone: "America/New_York",
  hour12: false,
  includeAbbreviation: true,
});
const winterNyOffset = getUtcOffsetString(new Date("2026-01-15T17:00:00Z"), "America/New_York");
const summerNy = formatDateTime("2026-07-15T17:00:00Z", {
  timeZone: "America/New_York",
  hour12: false,
  includeAbbreviation: true,
});
const summerNyOffset = getUtcOffsetString(new Date("2026-07-15T17:00:00Z"), "America/New_York");
assert(
  winterNy.includes("12:00") &&
    winterNyOffset === "UTC-05:00" &&
    summerNy.includes("13:00") &&
    summerNyOffset === "UTC-04:00",
  "3. DST automatic handling (America/New_York): winter UTC-05:00 vs summer UTC-04:00",
  { winterNy, winterNyOffset, summerNy, summerNyOffset }
);

// 4. Date formats (DD MMM YYYY, MM/DD/YYYY, YYYY-MM-DD) & includeUtc
const mmdd = formatDateTime(utcWinter, {
  timeZone: "UTC",
  dateFormat: "MM/DD/YYYY",
  style: "date",
});
const isoDate = formatDateTime(utcWinter, {
  timeZone: "UTC",
  dateFormat: "YYYY-MM-DD",
  style: "date",
});
const withUtc = formatDateTime(utcWinter, {
  timeZone: "Asia/Kolkata",
  dateFormat: "DD MMM YYYY",
  hour12: true,
  includeAbbreviation: true,
  includeUtc: true,
});
assert(
  mmdd === "01/15/2026" &&
    isoDate === "2026-01-15" &&
    withUtc.includes("IST") &&
    withUtc.includes("10:00 UTC"),
  "4. Date format options (MM/DD/YYYY, YYYY-MM-DD) and includeUtc work cleanly",
  { mmdd, isoDate, withUtc }
);

// 5. Invalid timezone fallback to UTC
const invalidOk = !isValidTimeZone("Invalid/Mars_City") && normalizeTimeZone("Invalid/Mars_City") === "UTC";
const invalidFormatted = formatDateTime(utcWinter, {
  timeZone: "Invalid/Mars_City",
  hour12: false,
  includeAbbreviation: true,
});
assert(
  invalidOk && invalidFormatted.includes("10:00") && invalidFormatted.includes("UTC"),
  "5. Invalid timezone IDs fall back gracefully to UTC",
  { invalidFormatted }
);

// 6. Preference hierarchy: custom > organisation > device > tenantDefault (fallback) > UTC
const p1 = resolveEffectiveTimezone({
  mode: "custom",
  userTimezone: "Asia/Tokyo",
  tenantDefaultTimezone: "Europe/London",
  deviceTimezone: "America/New_York",
});
const p2 = resolveEffectiveTimezone({
  mode: "device",
  userTimezone: null,
  tenantDefaultTimezone: "Europe/London",
  deviceTimezone: "America/New_York",
});
const p3 = resolveEffectiveTimezone({
  mode: "organisation",
  userTimezone: null,
  tenantDefaultTimezone: "Europe/London",
  deviceTimezone: "America/New_York",
});
const p4 = resolveEffectiveTimezone({
  mode: "custom",
  userTimezone: "Bad/Zone",
  tenantDefaultTimezone: null,
  deviceTimezone: "America/New_York",
});
const p5 = resolveEffectiveTimezone({
  mode: "device",
  userTimezone: null,
  tenantDefaultTimezone: "Europe/London",
  deviceTimezone: "Invalid/Device",
});
const p6 = resolveEffectiveTimezone({
  mode: "device",
  userTimezone: null,
  tenantDefaultTimezone: null,
  deviceTimezone: "Invalid/Device",
});
assert(
  p1 === "Asia/Tokyo" &&
    p2 === "America/New_York" &&
    p3 === "Europe/London" &&
    p4 === "America/New_York" &&
    p5 === "Europe/London" &&
    p6 === "UTC",
  "6. Preference hierarchy: custom > organisation > device > tenant fallback > UTC",
  { p1, p2, p3, p4, p5, p6 }
);

// 6b. Multi-country conversion of 2026-12-21T05:45:00Z
const sampleIso = "2026-12-21T05:45:00Z";
const inKolkata = formatDateTime(sampleIso, { timeZone: "Asia/Kolkata", hour12: false });
const inKL = formatDateTime(sampleIso, { timeZone: "Asia/Kuala_Lumpur", hour12: false });
const inDubai = formatDateTime(sampleIso, { timeZone: "Asia/Dubai", hour12: false });
const inLA = formatDateTime(sampleIso, { timeZone: "America/Los_Angeles", hour12: false });
assert(
  inKolkata.includes("21 Dec 2026") &&
    inKolkata.includes("11:15") &&
    inKL.includes("21 Dec 2026") &&
    inKL.includes("13:45") &&
    inDubai.includes("21 Dec 2026") &&
    inDubai.includes("09:45") &&
    inLA.includes("20 Dec 2026") &&
    inLA.includes("21:45"),
  "6b. 2026-12-21T05:45:00Z converts accurately across Kolkata, KL, Dubai, and LA",
  { inKolkata, inKL, inDubai, inLA }
);

// 6c. 2026 DST boundary transitions for America/New_York
const springBefore = formatDateTime("2026-03-08T06:59:59Z", {
  timeZone: "America/New_York",
  hour12: false,
  includeSeconds: true,
  includeAbbreviation: true,
});
const springAfter = formatDateTime("2026-03-08T07:00:00Z", {
  timeZone: "America/New_York",
  hour12: false,
  includeSeconds: true,
  includeAbbreviation: true,
});
const fallBefore = formatDateTime("2026-11-01T05:59:59Z", {
  timeZone: "America/New_York",
  hour12: false,
  includeSeconds: true,
  includeAbbreviation: true,
});
const fallAfter = formatDateTime("2026-11-01T06:00:00Z", {
  timeZone: "America/New_York",
  hour12: false,
  includeSeconds: true,
  includeAbbreviation: true,
});
assert(
  springBefore.includes("01:59:59") &&
    springBefore.includes("EST") &&
    springAfter.includes("03:00:00") &&
    springAfter.includes("EDT") &&
    fallBefore.includes("01:59:59") &&
    fallBefore.includes("EDT") &&
    fallAfter.includes("01:00:00") &&
    fallAfter.includes("EST"),
  "6c. America/New_York 2026 DST spring-forward and fall-back transitions",
  { springBefore, springAfter, fallBefore, fallAfter }
);

// 6d. Date-only fields (2026-12-25 and 2026-12-25T23:59:59Z) never shift across timezones
const dUtc = formatDateOnly("2026-12-25", { dateFormat: "DD MMM YYYY" });
const dIso = formatDateOnly("2026-12-25T23:59:59Z", { dateFormat: "DD MMM YYYY" });
const dIsoOffset = formatDateOnly("2026-12-25T01:00:00-08:00", { dateFormat: "MM/DD/YYYY" });
const dLeap = addDaysDateOnly("2028-02-28", 1);
const dMonthEnd = addDaysDateOnly("2026-01-31", 1);
const dYearEnd = addDaysDateOnly("2026-12-31", 1);
assert(
  dUtc === "25 Dec 2026" &&
    dIso === "25 Dec 2026" &&
    dIsoOffset === "12/25/2026" &&
    dLeap === "2028-02-29" &&
    dMonthEnd === "2026-02-01" &&
    dYearEnd === "2027-01-01",
  "6d. Date-only formatting accepts YYYY-MM-DD and YYYY-MM-DDT...Z, and addDaysDateOnly handles leap, month, and year boundaries",
  { dUtc, dIso, dIsoOffset, dLeap, dMonthEnd, dYearEnd }
);

// 6f. Organisation mode with no tenant default falls back to device; Platform forbids organisation mode
const orgNoTenant = resolveEffectiveTimezone({
  mode: "organisation",
  userTimezone: null,
  tenantDefaultTimezone: null,
  deviceTimezone: "Asia/Singapore",
  allowOrganisationMode: true,
});
const platformRejectsOrg = resolveEffectiveTimezone({
  mode: "organisation",
  userTimezone: null,
  tenantDefaultTimezone: "Europe/London",
  deviceTimezone: "America/Chicago",
  allowOrganisationMode: false,
});
const normalizedPlatformPrefs = normalizeStoredTimezonePrefs(
  { mode: "organisation", userTimezone: "Invalid/Zone" },
  false
);
assert(
  orgNoTenant === "Asia/Singapore" &&
    platformRejectsOrg === "America/Chicago" &&
    normalizedPlatformPrefs.mode === "device",
  "6f. Organisation fallback & Customer/Platform isolation enforced",
  { orgNoTenant, platformRejectsOrg, normalizedPlatformPrefs }
);

// 6g. End-of-day SLA deadline in organisation timezone (including 2026 DST spring/fall days)
const kolkataEnd = endOfDateInTimeZoneMs("2026-12-25", "Asia/Kolkata");
const nySpringEnd = endOfDateInTimeZoneMs("2026-03-08", "America/New_York");
const nyFallEnd = endOfDateInTimeZoneMs("2026-11-01", "America/New_York");
assert(
  kolkataEnd === Date.parse("2026-12-25T18:29:59.999Z") &&
    nySpringEnd === Date.parse("2026-03-09T03:59:59.999Z") &&
    nyFallEnd === Date.parse("2026-11-02T04:59:59.999Z"),
  "6g. endOfDateInTimeZoneMs computes exact UTC deadlines across normal and DST transition days",
  {
    kolkataEnd: new Date(kolkataEnd).toISOString(),
    nySpringEnd: new Date(nySpringEnd).toISOString(),
    nyFallEnd: new Date(nyFallEnd).toISOString(),
  }
);

// 6h. zonedTimeToUtc round-trips including America/New_York DST gap and overlap
const zWinter = zonedTimeToUtc("2026-01-15T09:30", "America/New_York");
const zSummer = zonedTimeToUtc("2026-07-15T09:30", "America/New_York");
const zGap = zonedTimeToUtc("2026-03-08T02:30", "America/New_York");
const zOverlap = zonedTimeToUtc("2026-11-01T01:30", "America/New_York");
const zKolkata = zonedTimeToUtc("2026-12-21T11:15", "Asia/Kolkata");
assert(
  zWinter === "2026-01-15T14:30:00.000Z" &&
    zSummer === "2026-07-15T13:30:00.000Z" &&
    zGap.endsWith("Z") &&
    zOverlap.endsWith("Z") &&
    zKolkata === "2026-12-21T05:45:00.000Z",
  "6h. zonedTimeToUtc converts local wall-clock times (including DST gap/overlap) to UTC Z",
  { zWinter, zSummer, zGap, zOverlap, zKolkata }
);

// 6i. Memoized graph components subscribe to useTimezone() and hydration-gated formatting returns placeholder
const memoFiles = [
  "src/components/cmdb/graph/CustomCIEdge.tsx",
  "src/components/cmdb/graph/CustomCINode.tsx",
  "src/components/cmdb/graph/RuleImpactNodes.tsx",
];
const allMemoUseTz = memoFiles.every((rel) =>
  fs.readFileSync(path.join(process.cwd(), rel), "utf8").includes("useTimezone()")
);
const tzCtxSrc = fs.readFileSync(
  path.join(process.cwd(), "src/lib/timezone/timezone-context.tsx"),
  "utf8"
);
const readyGuardPresent =
  tzCtxSrc.includes("ready: hydrated") &&
  tzCtxSrc.includes('if (!hydrated) return "—";');
assert(
  allMemoUseTz && readyGuardPresent,
  "6i. Memoized components subscribe to useTimezone() and ready===false returns placeholder '—'",
  { allMemoUseTz, readyGuardPresent }
);

// 6e. Seed data must not contain Z-less datetime strings
const seedFiles = [
  path.join(process.cwd(), "src/data/tenants/CMP_1001_ZENDEV.json"),
  path.join(process.cwd(), "src/data/tenants/CMP_1009_CHOOSECY.json"),
  path.join(process.cwd(), "src/data/tenants/CMP_1015_SPACEZEN.json"),
  path.join(process.cwd(), "src/data/mock/platform-mock-data.ts"),
];
const dtRegex = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?/g;
const zLessMatches: string[] = [];
for (const file of seedFiles) {
  if (!fs.existsSync(file)) continue;
  const content = fs.readFileSync(file, "utf8");
  const found = (content.match(dtRegex) || []).filter((m) => !/(?:Z|[+-]\d{2}:\d{2})$/.test(m));
  if (found.length > 0) {
    zLessMatches.push(`${path.basename(file)}: ${found.join(", ")}`);
  }
}
assert(
  zLessMatches.length === 0,
  "6e. Seed data files contain zero Z-less datetime strings",
  { zLessMatches }
);

// 7. Search by country, city, IANA zone, abbreviation & Business hours
const istSearch = searchTimezones("IST");
const indiaSearch = searchTimezones("India");
const usSearch = searchTimezones("United States");
const bizIn = isWithinBusinessHours(new Date("2026-01-15T06:00:00Z"), "Asia/Kolkata"); // 11:30 IST
const bizOut = isWithinBusinessHours(new Date("2026-01-15T15:00:00Z"), "Asia/Kolkata"); // 20:30 IST
assert(
  istSearch.some((t) => t.id === "Asia/Kolkata") &&
    indiaSearch.some((t) => t.id === "Asia/Kolkata") &&
    usSearch.length >= 5 &&
    bizIn === true &&
    bizOut === false,
  "7. Search supports country/city/IANA/abbreviation and business hours (9:00-18:00)",
  { istCount: istSearch.length, usCount: usSearch.length, bizIn, bizOut }
);

console.log("================================================================================");
console.log(`Timezone Test Results: ${passed} Passed, ${failed} Failed`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
