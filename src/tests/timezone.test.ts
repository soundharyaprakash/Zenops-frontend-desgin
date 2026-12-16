/**
 * ZenOps Enterprise Timezone & Date Formatting Test Suite
 */

import {
  formatDateTime,
  getUtcOffsetString,
  isValidTimeZone,
  isWithinBusinessHours,
  normalizeTimeZone,
  resolveEffectiveTimezone,
  searchTimezones,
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
  dateOnly: true,
});
const isoDate = formatDateTime(utcWinter, {
  timeZone: "UTC",
  dateFormat: "YYYY-MM-DD",
  dateOnly: true,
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

// 6. Preference hierarchy: User > Tenant Default > Device > UTC
const p1 = resolveEffectiveTimezone({
  userTimezone: "Asia/Tokyo",
  tenantDefaultTimezone: "Europe/London",
  deviceTimezone: "America/New_York",
});
const p2 = resolveEffectiveTimezone({
  userTimezone: null,
  tenantDefaultTimezone: "Europe/London",
  deviceTimezone: "America/New_York",
});
const p3 = resolveEffectiveTimezone({
  userTimezone: "Bad/Zone",
  tenantDefaultTimezone: null,
  deviceTimezone: "America/New_York",
});
const p4 = resolveEffectiveTimezone({
  userTimezone: null,
  tenantDefaultTimezone: null,
  deviceTimezone: "Invalid/Device",
});
assert(
  p1 === "Asia/Tokyo" &&
    p2 === "Europe/London" &&
    p3 === "America/New_York" &&
    p4 === "UTC",
  "6. Preference hierarchy: User > Tenant > Device > UTC fallback",
  { p1, p2, p3, p4 }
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
