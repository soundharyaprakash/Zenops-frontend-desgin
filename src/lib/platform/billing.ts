import type { PlatformPlanConfig } from "./plans-store";
import type { Tenant, TenantPlan } from "./types";
import {
  MOCK_BILLING_ADDONS_BY_TENANT,
  MOCK_BILLING_PAYMENT_META,
} from "@/data/mock/platform-mock-data";

export type PaymentStatus = "paid" | "due" | "past_due";

export interface BillingAddon {
  id: string;
  label: string;
  monthlyUsd: number;
}

export interface TenantBillingRecord {
  tenant: Tenant;
  planName: string;
  isBillable: boolean;
  basePlanUsd: number;
  addons: BillingAddon[];
  addonsUsd: number;
  monthlyTotalUsd: number;
  paymentStatus: PaymentStatus;
  daysDelta: number; // positive = days overdue (past_due) or days until due (due)
  nextRenewalDate: string;
}

export interface MonthlyMrrPoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g. "Jul"
  fullLabel: string; // e.g. "Jul 2026"
  smallUsd: number;
  midUsd: number;
  enterpriseUsd: number;
  addonsUsd: number;
  totalUsd: number;
  tenantCount: number;
  arrRunRateUsd: number;
  momPct: number | null;
  source: "estimated" | "invoices";
}

export interface PlanRevenueSlice {
  planId: TenantPlan;
  label: string;
  amountUsd: number;
  pct: number;
  tenantCount: number;
}

export interface BillingSummary {
  mrrUsd: number;
  arrUsd: number;
  mrrMomPct: number | null;
  billableOrgCount: number;
  totalOrgCount: number;
  pastDueCount: number;
  pastDueAmountUsd: number;
  dueSoonCount: number;
  dueSoonAmountUsd: number;
  records: TenantBillingRecord[];
  history: MonthlyMrrPoint[];
  sixMonthAvgUsd: number;
  revenueByPlan: PlanRevenueSlice[];
}

const SEED_ADDONS_BY_ID = MOCK_BILLING_ADDONS_BY_TENANT;
const SEED_PAYMENT_META = MOCK_BILLING_PAYMENT_META;

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function getDeterministicAddons(tenant: Tenant): BillingAddon[] {
  if (SEED_ADDONS_BY_ID[tenant.id]) return SEED_ADDONS_BY_ID[tenant.id];
  if (tenant.ciUsed > tenant.ciLimit) {
    return [{ id: "add-overage", label: "Auto CI Pack", monthlyUsd: 150 }];
  }
  return [];
}

function getDeterministicPaymentMeta(tenant: Tenant): {
  status: PaymentStatus;
  daysDelta: number;
  renewalDay: number;
} {
  if (SEED_PAYMENT_META[tenant.id]) return SEED_PAYMENT_META[tenant.id];
  if (tenant.status !== "active") {
    return { status: "paid", daysDelta: 0, renewalDay: 15 };
  }
  const hash = tenant.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const statuses: PaymentStatus[] = ["paid", "paid", "due", "paid"];
  const status = statuses[hash % statuses.length];
  return {
    status,
    daysDelta: (hash % 12) + 2,
    renewalDay: ((hash % 26) + 1),
  };
}

function formatIsoDay(year: number, monthIndex: number, day: number): string {
  const safeDay = Math.min(28, Math.max(1, day));
  const mm = String(monthIndex + 1).padStart(2, "0");
  const dd = String(safeDay).padStart(2, "0");
  return `${year}-${mm}-${dd}T00:00:00Z`;
}

export function deriveBillingSummary(
  tenants: Tenant[],
  plans: Record<TenantPlan, PlatformPlanConfig>,
  referenceYear = 2026,
  referenceMonthIndex = 11 // Dec 2026
): BillingSummary {
  const records: TenantBillingRecord[] = tenants.map((tenant) => {
    const planCfg = plans[tenant.plan];
    const isBillable = tenant.status === "active";
    const basePlanUsd = isBillable ? planCfg.priceMonthlyUsd : 0;
    const addons = isBillable ? getDeterministicAddons(tenant) : [];
    const addonsUsd = addons.reduce((sum, a) => sum + a.monthlyUsd, 0);
    const monthlyTotalUsd = basePlanUsd + addonsUsd;
    const payMeta = getDeterministicPaymentMeta(tenant);

    // Next renewal in current or next month
    const nextMonthIdx = (referenceMonthIndex + 1) % 12;
    const nextYear = referenceMonthIndex === 11 ? referenceYear + 1 : referenceYear;

    return {
      tenant,
      planName: planCfg.name,
      isBillable,
      basePlanUsd,
      addons,
      addonsUsd,
      monthlyTotalUsd,
      paymentStatus: isBillable ? payMeta.status : "paid",
      daysDelta: payMeta.daysDelta,
      nextRenewalDate: formatIsoDay(nextYear, nextMonthIdx, payMeta.renewalDay),
    };
  });

  const billableRecords = records.filter((r) => r.isBillable);
  const mrrUsd = billableRecords.reduce((sum, r) => sum + r.monthlyTotalUsd, 0);
  const arrUsd = mrrUsd * 12;

  const pastDueRecords = billableRecords.filter((r) => r.paymentStatus === "past_due");
  const pastDueAmountUsd = pastDueRecords.reduce((sum, r) => sum + r.monthlyTotalUsd, 0);

  const dueSoonRecords = billableRecords.filter((r) => r.paymentStatus === "due");
  const dueSoonAmountUsd = dueSoonRecords.reduce((sum, r) => sum + r.monthlyTotalUsd, 0);

  // Build 6-month MRR history ending at referenceYear/referenceMonthIndex
  const rawHistory: Omit<MonthlyMrrPoint, "momPct">[] = [];
  for (let offset = 5; offset >= 0; offset--) {
    let mIdx = referenceMonthIndex - offset;
    let yr = referenceYear;
    while (mIdx < 0) {
      mIdx += 12;
      yr -= 1;
    }
    const monthEndMs = Date.UTC(yr, mIdx + 1, 0, 23, 59, 59);
    const monthKey = `${yr}-${String(mIdx + 1).padStart(2, "0")}`;

    let smallUsd = 0;
    let midUsd = 0;
    let enterpriseUsd = 0;
    let addonsUsd = 0;
    let activeCount = 0;

    billableRecords.forEach((rec) => {
      const createdMs = new Date(rec.tenant.createdAt).getTime();
      if (createdMs <= monthEndMs) {
        activeCount += 1;
        if (rec.tenant.plan === "small") smallUsd += rec.basePlanUsd;
        else if (rec.tenant.plan === "mid") midUsd += rec.basePlanUsd;
        else enterpriseUsd += rec.basePlanUsd;
        addonsUsd += rec.addonsUsd;
      }
    });

    const totalUsd = smallUsd + midUsd + enterpriseUsd + addonsUsd;
    rawHistory.push({
      monthKey,
      label: SHORT_MONTHS[mIdx],
      fullLabel: `${SHORT_MONTHS[mIdx]} ${yr}`,
      smallUsd,
      midUsd,
      enterpriseUsd,
      addonsUsd,
      totalUsd,
      tenantCount: activeCount,
      arrRunRateUsd: totalUsd * 12,
      source: "estimated",
    });
  }

  const history: MonthlyMrrPoint[] = rawHistory.map((pt, idx) => {
    if (idx === 0 || rawHistory[idx - 1].totalUsd === 0) {
      return { ...pt, momPct: null };
    }
    const prev = rawHistory[idx - 1].totalUsd;
    const momPct = Math.round(((pt.totalUsd - prev) / prev) * 1000) / 10;
    return { ...pt, momPct };
  });

  const mrrMomPct = history.length > 0 ? history[history.length - 1].momPct : null;
  const sixMonthAvgUsd =
    history.length > 0
      ? Math.round(history.reduce((s, p) => s + p.totalUsd, 0) / history.length)
      : 0;

  const planBuckets: TenantPlan[] = ["enterprise", "mid", "small"];
  const totalBasePlusAddons = Math.max(1, mrrUsd);
  const revenueByPlan: PlanRevenueSlice[] = planBuckets.map((planId) => {
    const matching = billableRecords.filter((r) => r.tenant.plan === planId);
    const amountUsd = matching.reduce((s, r) => s + r.monthlyTotalUsd, 0);
    return {
      planId,
      label: plans[planId].name,
      amountUsd,
      pct: Math.round((amountUsd / totalBasePlusAddons) * 100),
      tenantCount: matching.length,
    };
  });

  return {
    mrrUsd,
    arrUsd,
    mrrMomPct,
    billableOrgCount: billableRecords.length,
    totalOrgCount: tenants.length,
    pastDueCount: pastDueRecords.length,
    pastDueAmountUsd,
    dueSoonCount: dueSoonRecords.length,
    dueSoonAmountUsd,
    records,
    history,
    sixMonthAvgUsd,
    revenueByPlan,
  };
}
