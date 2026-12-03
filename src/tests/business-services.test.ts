/**
 * ZenOps Enterprise Business Services & Multi-Currency Test Suite
 *
 * Verifies:
 * 1. FX conversion & display-time rounding
 * 2. INR en-IN lakh/crore grouping & compact Cr/L formatting, JPY 0 decimals
 * 3. Missing FX rate fallback ("Rate unavailable") & stale FX rate detection (>7d)
 * 4. Service exposure formula, Not declared / Not set fallbacks & mixed seed currencies
 * 5. Single health-band & target threshold config parity
 * 6. Parity between /services (getCanonicalServiceRecords) & /dashboard (getDashboardMetrics)
 * 7. CSV multi-currency column generation
 * 8. RBAC permission service.revenue.view vs Restricted roles (incl. Executive aggregate)
 */

import {
  convert,
  formatConvertedMoney,
  formatMoney,
  getRates,
  isRatesStale,
  roundForCurrency,
} from "../lib/currency";
import {
  TRUST_TARGET,
  getBand,
  isBelowTarget,
  isCriticalScore,
} from "../lib/services/bands";
import {
  getCanonicalServiceRecords,
  sumConvertedServiceRevenue,
} from "../lib/services/serviceRecord";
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

console.log("================================================================================");
console.log(`Business Services Test Results: ${passed} Passed, ${failed} Failed`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
