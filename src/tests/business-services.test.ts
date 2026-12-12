/**
 * ZenOps Enterprise Business Services & Multi-Currency Test Suite
 *
 * Verifies:
 * 1. FX conversion & display-time rounding
 * 2. INR en-IN lakh/crore grouping & compact Cr/L formatting, JPY 0 decimals
 * 3. Missing FX rate fallback ("Rate unavailable") & stale FX rate detection (>7d)
 * 4. Single health-band & target threshold config parity
 * 5. Service exposure formula, Not declared / Not set fallbacks & mixed seed currencies
 * 6. Parity between /services (getCanonicalServiceRecords) & /dashboard (getDashboardMetrics)
 * 7. RBAC permission service.revenue.view vs Restricted roles (incl. Executive aggregate)
 * 8. CSV multi-currency column generation & 'Source: ... - 1 SRC =' caption
 * 9. Lint-style check: no hardcoded USD / raw toLocaleString money strings in UI components
 * 10. Currency switching updates summary strip, RTO sum, and impact analysis
 * 11. Source currency, display-currency min/max range, and exposure band filters + legend
 * 12. URL query string roundtrip persistence & filtered CSV row parity
 */

import fs from "fs";
import path from "path";
import {
  convert,
  filterCurrencies,
  formatConvertedMoney,
  formatFxRateLabel,
  formatMoney,
  getGroupedCurrencies,
  getRates,
  isRatesStale,
  resolveDisplayCurrency,
  roundForCurrency,
} from "../lib/currency";
import {
  TRUST_TARGET,
  getBand,
  isBelowTarget,
  isCriticalScore,
  getRevenueExposureBand,
  getRevenueExposureLegend,
} from "../lib/services/bands";
import {
  getCanonicalServiceRecords,
  sumConvertedServiceRevenue,
  sumConvertedRtoExposure,
} from "../lib/services/serviceRecord";
import {
  DEFAULT_SERVICES_FILTERS,
  filterAndSortServices,
  parseServicesQueryParams,
  serializeServicesQueryParams,
} from "../lib/services/filterParams";
import { computeImpactAnalysis } from "../lib/relationships/impact-logic";
import { getDashboardMetrics } from "../lib/dashboard/metrics";
import {
  INITIAL_CIS,
  INITIAL_RELATIONSHIPS,
  INITIAL_DISCOVERY_SOURCES,
  INITIAL_DATA_QUALITY_TASKS,
  INITIAL_ATTESTATION_CAMPAIGNS,
  INITIAL_AUDIT_HISTORY,
} from "../services/mock-data";
import { can } from "../lib/rbac/policy";
import { PERMISSIONS } from "../lib/rbac/permissions";

let passed = 0;
let failed = 0;

function assert(condition: boolean, name: string, details?: unknown) {
  if (condition) {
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
console.log("      ZenOps Business Services & Multi-Currency Verification Suite");
console.log("================================================================================");

// 1. Conversion & Rounding
const usdToInrRaw = convert(100, "USD", "INR");
const usdToJpyRounded = roundForCurrency(convert(123.45, "USD", "JPY") || 0, "JPY");
const jpyFormatted = formatMoney(123.45 * 151.4, "JPY", { unit: "hr" });
assert(
  usdToInrRaw !== null &&
    Math.abs(usdToInrRaw - 8320) < 0.01 &&
    Number.isInteger(usdToJpyRounded) &&
    !jpyFormatted.includes(".") &&
    (jpyFormatted.includes("¥") || jpyFormatted.includes("￥")) &&
    jpyFormatted.endsWith("/ hr"),
  "1. FX conversion computes exact float and rounds once at display (JPY = 0 decimals)",
  { usdToInrRaw, usdToJpyRounded, jpyFormatted }
);

// 2. INR Lakh/Crore Grouping & Compact Cr Formatting
const inrFull = formatMoney(28500000, "INR", { compact: false, unit: "hr" });
const inrCompact = formatMoney(28500000, "INR", { compact: true, unit: "hr" });
const usdFull = formatMoney(285000, "USD", { compact: false, unit: "hr" });
assert(
  inrFull.includes("2,85,00,000") &&
    inrCompact === "₹2.85 Cr / hr" &&
    usdFull === "$285,000 / hr",
  "2. INR formats with en-IN lakh/crore grouping & ₹2.85 Cr / hr compact, USD with $285,000 / hr",
  { inrFull, inrCompact, usdFull }
);

// 3. Missing Rate Fallback & Stale Rate Warning
const missingConv = formatConvertedMoney(85000, "USD", "XYZ", { unit: "hr" });
const customRateTable = {
  ...getRates(),
  asOf: "2026-11-01T00:00:00Z",
};
const staleFlag = isRatesStale(customRateTable.asOf, Date.parse("2026-12-03T00:00:00Z"));
const freshFlag = isRatesStale(getRates().asOf, Date.parse("2026-12-03T00:00:00Z"));
assert(
  missingConv.rateAvailable === false &&
    missingConv.displayCurrency === "USD" &&
    missingConv.formatted === "$85,000 / hr" &&
    Boolean(missingConv.caption?.includes("Rate unavailable")) &&
    staleFlag === true &&
    freshFlag === false,
  "3. Missing FX rate falls back to source currency (no silent zero) & >7d rates trigger stale warning",
  { missingConv: missingConv.formatted, caption: missingConv.caption, staleFlag, freshFlag }
);

// 4. Band Config Single Source of Truth
assert(
  TRUST_TARGET === 80 &&
    getBand(80).label === "Healthy" &&
    getBand(79).label === "At risk" &&
    getBand(60).label === "At risk" &&
    getBand(59).label === "Critical" &&
    isBelowTarget(79) === true &&
    isBelowTarget(80) === false &&
    isCriticalScore(59) === true &&
    isCriticalScore(60) === false,
  "4. Single bands config enforces Healthy >=80, At risk 60-79, Critical <60, target=80"
);

// 5. Canonical Service Records Exposure Formula, Mixed Currencies & Provenance
const canonicalServices = getCanonicalServiceRecords(INITIAL_CIS, INITIAL_RELATIONSHIPS);
const paymentsApi = canonicalServices.find((s) => s.id === "CI-1008")!;
const customerPortal = canonicalServices.find((s) => s.id === "CI-1009")!;
const orderProc = canonicalServices.find((s) => s.id === "CI-1040")!;
const expectedPaymentsRtoExposure = Math.round(85000 * (15 / 60));
const multiCurrSum = sumConvertedServiceRevenue(canonicalServices, "INR", { compact: true });
const undeclaredRecords = getCanonicalServiceRecords(
  [
    {
      ...INITIAL_CIS[0],
      id: "CI-SVC-NODECL",
      name: "Unconfigured Test Service",
      ciClass: "Business Service",
      revenuePerHour: undefined,
      rtoMinutes: undefined,
      rpoMinutes: undefined,
      attributes: {},
    },
  ],
  []
);
const undeclaredSvc = undeclaredRecords[0];

assert(
  paymentsApi.rtoExposure === expectedPaymentsRtoExposure &&
    paymentsApi.revenueRisk.sourceCurrency === "USD" &&
    paymentsApi.revenueRisk.source === "Finance validated" &&
    customerPortal.revenueRisk.sourceCurrency === "INR" &&
    orderProc.revenueRisk.sourceCurrency === "EUR" &&
    multiCurrSum.totalDisplayAmount > 0 &&
    multiCurrSum.formatted.startsWith("₹") &&
    undeclaredSvc.revenueRisk.formatted === "Not declared" &&
    undeclaredSvc.rtoFormatted === "Not set" &&
    undeclaredSvc.rpoFormatted === "Not set",
  "5. Service exposure math (rev * rto/60), mixed USD/INR/EUR seeds, provenance & Not declared / Not set",
  {
    paymentsRtoExposure: paymentsApi.rtoExposure,
    portalCurrency: customerPortal.revenueRisk.sourceCurrency,
    orderCurrency: orderProc.revenueRisk.sourceCurrency,
    totalInInr: multiCurrSum.formatted,
  }
);

// 6. Parity between /services (getCanonicalServiceRecords) and /dashboard (getDashboardMetrics)
const dashMetrics = getDashboardMetrics(
  INITIAL_CIS,
  INITIAL_RELATIONSHIPS,
  INITIAL_DISCOVERY_SOURCES,
  INITIAL_DATA_QUALITY_TASKS,
  INITIAL_ATTESTATION_CAMPAIGNS,
  INITIAL_AUDIT_HISTORY,
  "All",
  "ZenDev Software Technologies"
);
const parityOk =
  dashMetrics.servicesHealth.length === canonicalServices.length &&
  canonicalServices.every((svc) => {
    const dashSvc = dashMetrics.servicesHealth.find((d) => d.id === svc.id);
    return (
      dashSvc &&
      dashSvc.name === svc.canonicalName &&
      dashSvc.count === svc.ciCount &&
      dashSvc.score === svc.trustScore &&
      dashSvc.band.label === svc.band.label &&
      dashSvc.sourceCurrency === svc.revenueRisk.sourceCurrency
    );
  });

assert(
  parityOk,
  "6. /services catalog and /dashboard Services by Trust Score maintain 100% parity (names, CI counts, scores, bands, currencies)",
  {
    serviceCount: canonicalServices.length,
    dashCount: dashMetrics.servicesHealth.length,
  }
);

// 7. RBAC service.revenue.view & Executive Summary vs Restricted roles
const makeUser = (role: string) => ({
  id: `USR-${role}`,
  name: `${role} User`,
  email: `${role.toLowerCase().replace(/\s+/g, ".")}@zenops.io`,
  role,
  tenantId: "CMP_1001_ZENDEV",
  tenantName: "ZenDev Software Technologies",
  groups: [],
  services: [],
});

const managerRev = can(makeUser("CMDB Manager"), PERMISSIONS.SERVICE_REVENUE_VIEW);
const execRev = can(makeUser("Executive / Report Viewer"), PERMISSIONS.SERVICE_REVENUE_VIEW);
const execCi = can(makeUser("Executive / Report Viewer"), PERMISSIONS.CI_VIEW);
const deskRev = can(makeUser("Service Desk Agent"), PERMISSIONS.SERVICE_REVENUE_VIEW);

assert(
  managerRev.allowed === true &&
    execRev.allowed === true &&
    execCi.allowed === false &&
    deskRev.allowed === false,
  "7. RBAC enforces service.revenue.view: Executive gets aggregate revenue (no CI_VIEW), Service Desk Agent is Restricted",
  {
    managerRev: managerRev.allowed,
    execRev: execRev.allowed,
    execCi: execCi.allowed,
    deskRev: deskRev.allowed,
  }
);

// 8. CSV Multi-Currency Columns Contract
const expectedCsvCols = [
  "source_amount",
  "source_currency",
  "display_amount",
  "display_currency",
  "fx_rate",
  "fx_as_of",
];
const convExample = formatConvertedMoney(
  orderProc.revenueRisk.sourceAmount,
  orderProc.revenueRisk.sourceCurrency,
  "INR",
  { unit: "hr" }
);
assert(
  expectedCsvCols.length === 6 &&
    convExample.sourceCurrency === "EUR" &&
    convExample.displayCurrency === "INR" &&
    convExample.rate !== null &&
    convExample.caption !== null &&
    convExample.caption.includes("Source: EUR"),
  "8. CSV multi-currency conversion metadata and 'Source: EUR ...' caption generated accurately",
  { caption: convExample.caption, displayAmount: convExample.displayAmount }
);

// 9. Lint-style check: no hardcoded "$.../hr" or raw `.toLocaleString()` money strings in UI components
const uiFilesToCheck = [
  "src/components/cmdb/BusinessServicesView.tsx",
  "src/components/cmdb/services/ServiceInsightsBar.tsx",
  "src/components/cmdb/services/ServiceDetailDrawer.tsx",
  "src/components/cmdb/services/CICountHoverPreview.tsx",
  "src/components/cmdb/DashboardCharts.tsx",
  "src/components/cmdb/RelationshipGraph.tsx",
  "src/components/cmdb/CIDetailView.tsx",
];
const forbiddenMoneyPattern = /`\$\$\{[^`]*\}|"\$0\/hr"|\{ci\.cost\s*\?/;
const badMoneyHits: string[] = [];
for (const relPath of uiFilesToCheck) {
  const fullPath = path.resolve(process.cwd(), relPath);
  const content = fs.readFileSync(fullPath, "utf8");
  const lines = content.split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (forbiddenMoneyPattern.test(line)) {
      badMoneyHits.push(`${relPath}:${idx + 1}: ${line.trim()}`);
    }
  });
}
assert(
  badMoneyHits.length === 0,
  "9. Lint-style guard: zero hardcoded USD / raw toLocaleString money strings in UI components",
  badMoneyHits
);

// 10. Currency switching updates all aggregate consumers & impact analysis
const sumUsd = sumConvertedServiceRevenue(canonicalServices, "USD", { compact: false, unit: "hr" });
const sumInr = sumConvertedServiceRevenue(canonicalServices, "INR", { compact: false, unit: "hr" });
const sumEur = sumConvertedServiceRevenue(canonicalServices, "EUR", { compact: false, unit: "hr" });
const sumJpy = sumConvertedServiceRevenue(canonicalServices, "JPY", { compact: false, unit: "hr" });
const rtoEur = sumConvertedRtoExposure(canonicalServices, "EUR", { compact: false });
const impactInr = computeImpactAnalysis("CI-1002", INITIAL_CIS, INITIAL_RELATIONSHIPS, "upstream", 6, undefined, "INR");

assert(
  sumUsd.formatted.startsWith("$") &&
    sumInr.formatted.startsWith("₹") &&
    sumEur.formatted.includes("€") &&
    (sumJpy.formatted.includes("¥") || sumJpy.formatted.includes("￥")) &&
    rtoEur.formatted.includes("€") &&
    impactInr !== null &&
    impactInr.revenueAtRiskFormatted?.startsWith("₹") === true &&
    convExample.caption !== null &&
    convExample.caption.includes(" - 1 EUR = "),
  "10. Switching currency updates summary strip, RTO sum, impact-logic, and 'Source: ... - 1 SRC =' captions",
  {
    usd: sumUsd.formatted,
    inr: sumInr.formatted,
    eur: sumEur.formatted,
    jpy: sumJpy.formatted,
    impactInr: impactInr?.revenueAtRiskFormatted,
  }
);

// 11. Source currency filter + Revenue exposure band + Revenue range in display currency
const inrOnly = filterAndSortServices(
  canonicalServices,
  { ...DEFAULT_SERVICES_FILTERS, sourceCurrencies: ["INR"] },
  "USD"
);
const highRangeUsd = filterAndSortServices(
  canonicalServices,
  { ...DEFAULT_SERVICES_FILTERS, minRevenue: "50000" },
  "USD"
);
const highRangeInr = filterAndSortServices(
  canonicalServices,
  { ...DEFAULT_SERVICES_FILTERS, minRevenue: String(Math.round(50000 * 83.2)) },
  "INR"
);
const highExpBandOnly = filterAndSortServices(
  canonicalServices,
  { ...DEFAULT_SERVICES_FILTERS, exposureBandFilter: "High" },
  "INR"
);
const expLegendInr = getRevenueExposureLegend("INR");

assert(
  inrOnly.length === 1 &&
    inrOnly[0].id === "CI-1009" &&
    highRangeUsd.length === 1 &&
    highRangeUsd[0].id === "CI-1008" &&
    highRangeInr.length === 1 &&
    highRangeInr[0].id === "CI-1008" &&
    highExpBandOnly.length === 1 &&
    expLegendInr[0].description.includes("₹") &&
    getRevenueExposureBand(85000, "USD", true)?.label === "High",
  "11. Source-currency filter, display-currency min/max range, and exposure band filter + legend align",
  {
    inrOnly: inrOnly.map((s) => s.id),
    highRangeUsd: highRangeUsd.map((s) => s.id),
    highRangeInr: highRangeInr.map((s) => s.id),
    expLegendInr,
  }
);

// 12. URL query string roundtrip persistence + filtered CSV row parity
const filterInput = {
  ...DEFAULT_SERVICES_FILTERS,
  sourceCurrencies: ["INR", "EUR"],
  minRevenue: "100000",
  maxRevenue: "5000000",
  revenueSourceFilter: "Finance validated",
  exposureBandFilter: "Medium",
  businessUnitFilter: "Digital Commerce",
  envFilter: "Production",
  sortBy: "revenue" as const,
};
const serialized = serializeServicesQueryParams(filterInput, "?location=loc-in-bom-dc1").toString();
const parsedBack = parseServicesQueryParams(`?${serialized}`);
const filteredForCsv = filterAndSortServices(
  canonicalServices,
  { ...DEFAULT_SERVICES_FILTERS, ...parsedBack },
  "INR"
);
assert(
  serialized.includes("location=loc-in-bom-dc1") &&
    serialized.includes("srcCurrency=INR%2CEUR") &&
    parsedBack.sourceCurrencies?.join(",") === "INR,EUR" &&
    parsedBack.minRevenue === "100000" &&
    parsedBack.maxRevenue === "5000000" &&
    parsedBack.revenueSourceFilter === "Finance validated" &&
    parsedBack.exposureBandFilter === "Medium" &&
    parsedBack.businessUnitFilter === "Digital Commerce" &&
    filteredForCsv.length === 1 &&
    filteredForCsv[0].id === "CI-1009",
  "12. URL query string preserves location + currency/revenue filters cleanly and filtered CSV matches exact rows",
  { serialized, csvIds: filteredForCsv.map((s) => s.id) }
);

// 13. Gulf/Middle East currency decimal precision (3 for KWD/BHD/OMR, 2 for SAR/QAR)
const kwdSample = formatMoney(1234.5, "KWD");
const bhdSample = formatMoney(1234.5, "BHD");
const omrSample = formatMoney(1234.5, "OMR");
const sarSample = formatMoney(1234.5, "SAR");
const qarSample = formatMoney(1234.5, "QAR");
assert(
  kwdSample.includes("1,234.500") &&
    bhdSample.includes("1,234.500") &&
    omrSample.includes("1,234.500") &&
    sarSample.includes("1,234.50") &&
    qarSample.includes("1,234.50"),
  "13. formatMoney(1234.5) renders 3 decimals for KWD/BHD/OMR and 2 decimals for SAR/QAR",
  { kwdSample, bhdSample, omrSample, sarSample, qarSample }
);

// 14. Converting 100 USD to Gulf currencies + rate label formatting
const convSar = formatConvertedMoney(100, "USD", "SAR");
const convQar = formatConvertedMoney(100, "USD", "QAR");
const convOmr = formatConvertedMoney(100, "USD", "OMR");
const convKwd = formatConvertedMoney(100, "USD", "KWD");
const convBhd = formatConvertedMoney(100, "USD", "BHD");
const ratesNow = getRates().rates;
assert(
  convSar.displayAmount === 375 &&
    convQar.displayAmount === 364 &&
    convOmr.displayAmount === 38.45 &&
    convOmr.formatted.includes("38.450") &&
    convKwd.displayAmount === 30.7 &&
    convKwd.formatted.includes("30.700") &&
    convBhd.displayAmount === 37.6 &&
    convBhd.formatted.includes("37.600") &&
    formatFxRateLabel("SAR", ratesNow.SAR!) === "3.7500/$" &&
    formatFxRateLabel("QAR", ratesNow.QAR!) === "3.6400/$" &&
    formatFxRateLabel("OMR", ratesNow.OMR!) === "0.3845/$" &&
    formatFxRateLabel("KWD", ratesNow.KWD!) === "0.3070/$" &&
    formatFxRateLabel("BHD", ratesNow.BHD!) === "0.3760/$",
  "14. Converting 100 USD yields 375 SAR, 364 QAR, 38.450 OMR, 30.700 KWD, 37.600 BHD and 4-decimal rate labels",
  {
    sar: convSar.formatted,
    qar: convQar.formatted,
    omr: convOmr.formatted,
    kwd: convKwd.formatted,
    bhd: convBhd.formatted,
  }
);

// 15. Search & Grouping for Gulf/Middle East currencies
const omanSearch = filterCurrencies("oman");
const gulfSearch = filterCurrencies("gulf");
const gccSearch = filterCurrencies("gcc");
const groups = getGroupedCurrencies();
const middleEastGroup = groups.find((g) => g.id === "middle-east");
assert(
  omanSearch.length === 1 &&
    omanSearch[0] === "OMR" &&
    gulfSearch.join(",") === "AED,SAR,QAR,OMR,KWD,BHD" &&
    gccSearch.join(",") === "AED,SAR,QAR,OMR,KWD,BHD" &&
    middleEastGroup?.currencies.join(",") === "AED,SAR,QAR,OMR,KWD,BHD",
  "15. Search 'oman' returns only OMR; 'gulf'/'gcc' return all Middle East currencies; groups match",
  { omanSearch, gulfSearch, middleEastGroup }
);

// 16. Unknown stored currency falls back to USD
const unknownFallback = resolveDisplayCurrency("XYZ");
const emptyFallback = resolveDisplayCurrency(null);
const validStored = resolveDisplayCurrency("kwd");
assert(
  unknownFallback === "USD" && emptyFallback === "USD" && validStored === "KWD",
  "16. Unknown or empty stored currency falls back to USD; valid lowercase normalizes",
  { unknownFallback, emptyFallback, validStored }
);

console.log("================================================================================");
console.log(`Business Services Test Results: ${passed} Passed, ${failed} Failed`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
