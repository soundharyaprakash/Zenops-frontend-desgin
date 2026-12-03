import { convert, formatMoney } from "../currency";

/**
 * Single Source of Truth for Service & CMDB Health Bands and Trust Targets.
 *
 * Canonical thresholds:
 * - Healthy:  >= 80 ("Target met")
 * - At risk:  60–79 ("Below trust target")
 * - Critical: < 60  ("Below trust target")
 * - Trust target: 80%
 */

export const TRUST_TARGET = 80 as const;

export const BAND_THRESHOLDS = {
  HEALTHY_MIN: TRUST_TARGET,
  AT_RISK_MIN: 60,
  AT_RISK_MAX: TRUST_TARGET - 1,
  CRITICAL_MAX: 59,
} as const;

export const HEALTH_BANDS = {
  HEALTHY: {
    key: "HEALTHY" as const,
    min: BAND_THRESHOLDS.HEALTHY_MIN,
    max: 100,
    rangeLabel: `${BAND_THRESHOLDS.HEALTHY_MIN}–100`,
    label: "Healthy" as const,
    targetLabel: "Target met" as const,
    color: "#1F845A",
    textColor: "text-success",
    bgColor: "bg-success",
    lozengeVariant: "success" as const,
  },
  AT_RISK: {
    key: "AT_RISK" as const,
    min: BAND_THRESHOLDS.AT_RISK_MIN,
    max: BAND_THRESHOLDS.AT_RISK_MAX,
    rangeLabel: `${BAND_THRESHOLDS.AT_RISK_MIN}–${BAND_THRESHOLDS.AT_RISK_MAX}`,
    label: "At risk" as const,
    targetLabel: "Below trust target" as const,
    color: "#F5CD47",
    textColor: "text-warning",
    bgColor: "bg-warning",
    lozengeVariant: "warning" as const,
  },
  CRITICAL: {
    key: "CRITICAL" as const,
    min: 0,
    max: BAND_THRESHOLDS.CRITICAL_MAX,
    rangeLabel: `<${BAND_THRESHOLDS.AT_RISK_MIN}`,
    label: "Critical" as const,
    targetLabel: "Below trust target" as const,
    color: "#C9372C",
    textColor: "text-danger",
    bgColor: "bg-danger",
    lozengeVariant: "danger" as const,
  },
} as const;

export type ServiceBand = (typeof HEALTH_BANDS)[keyof typeof HEALTH_BANDS];
export type BandLabel = ServiceBand["label"];

/**
 * Resolve canonical health band for a 0–100 score.
 */
export function getBand(score: number): ServiceBand {
  const s = Math.round(score);
  if (s >= HEALTH_BANDS.HEALTHY.min) return HEALTH_BANDS.HEALTHY;
  if (s >= HEALTH_BANDS.AT_RISK.min) return HEALTH_BANDS.AT_RISK;
  return HEALTH_BANDS.CRITICAL;
}

/**
 * Alias retained for cross-module compatibility.
 */
export const getHealthBand = getBand;

/**
 * Whether a score falls strictly below the canonical trust target (80).
 */
export function isBelowTarget(score: number): boolean {
  return Math.round(score) < TRUST_TARGET;
}

/**
 * Whether a score falls into the Critical band (< 60).
 */
export function isCriticalScore(score: number): boolean {
  return Math.round(score) < HEALTH_BANDS.AT_RISK.min;
}

export function getTargetStatus(score: number): {
  label: "Target met" | "Below trust target";
  variant: "success" | "danger";
} {
  return isBelowTarget(score)
    ? { label: "Below trust target", variant: "danger" }
    : { label: "Target met", variant: "success" };
}

export const BAND_LEGEND_ITEMS = [
  {
    key: HEALTH_BANDS.HEALTHY.key,
    label: `${HEALTH_BANDS.HEALTHY.label} (≥${HEALTH_BANDS.HEALTHY.min})`,
    description: HEALTH_BANDS.HEALTHY.targetLabel,
    color: HEALTH_BANDS.HEALTHY.color,
    variant: HEALTH_BANDS.HEALTHY.lozengeVariant,
  },
  {
    key: HEALTH_BANDS.AT_RISK.key,
    label: `${HEALTH_BANDS.AT_RISK.label} (${HEALTH_BANDS.AT_RISK.min}–${HEALTH_BANDS.AT_RISK.max})`,
    description: HEALTH_BANDS.AT_RISK.targetLabel,
    color: HEALTH_BANDS.AT_RISK.color,
    variant: HEALTH_BANDS.AT_RISK.lozengeVariant,
  },
  {
    key: HEALTH_BANDS.CRITICAL.key,
    label: `${HEALTH_BANDS.CRITICAL.label} (<${HEALTH_BANDS.AT_RISK.min})`,
    description: HEALTH_BANDS.CRITICAL.targetLabel,
    color: HEALTH_BANDS.CRITICAL.color,
    variant: HEALTH_BANDS.CRITICAL.lozengeVariant,
  },
] as const;

/**
 * Single Source of Truth for Revenue Exposure Bands (USD-normalized base thresholds
 * so classification remains invariant across display currencies).
 * - High:   >= $50,000 / hr equivalent
 * - Medium: $10,000 – $49,999 / hr equivalent
 * - Low:    < $10,000 / hr equivalent
 */
export const REVENUE_EXPOSURE_THRESHOLDS_USD = {
  HIGH_MIN: 50000,
  MEDIUM_MIN: 10000,
} as const;

export const REVENUE_EXPOSURE_BANDS = {
  HIGH: {
    key: "High" as const,
    label: "High" as const,
    minUsd: REVENUE_EXPOSURE_THRESHOLDS_USD.HIGH_MIN,
    maxUsd: Infinity,
    color: "#C9372C",
    lozengeVariant: "danger" as const,
  },
  MEDIUM: {
    key: "Medium" as const,
    label: "Medium" as const,
    minUsd: REVENUE_EXPOSURE_THRESHOLDS_USD.MEDIUM_MIN,
    maxUsd: REVENUE_EXPOSURE_THRESHOLDS_USD.HIGH_MIN,
    color: "#F59E0B",
    lozengeVariant: "warning" as const,
  },
  LOW: {
    key: "Low" as const,
    label: "Low" as const,
    minUsd: 0,
    maxUsd: REVENUE_EXPOSURE_THRESHOLDS_USD.MEDIUM_MIN,
    color: "#1F845A",
    lozengeVariant: "success" as const,
  },
} as const;

export type RevenueExposureBandKey = "High" | "Medium" | "Low";

export function getRevenueExposureBand(
  sourceAmount: number,
  sourceCurrency: string = "USD",
  isKnown: boolean = true
): (typeof REVENUE_EXPOSURE_BANDS)[keyof typeof REVENUE_EXPOSURE_BANDS] | null {
  if (!isKnown || !Number.isFinite(sourceAmount)) return null;
  const usdEquivalent = convert(sourceAmount, sourceCurrency, "USD");
  const amt = usdEquivalent !== null ? usdEquivalent : sourceAmount;
  if (amt >= REVENUE_EXPOSURE_THRESHOLDS_USD.HIGH_MIN) return REVENUE_EXPOSURE_BANDS.HIGH;
  if (amt >= REVENUE_EXPOSURE_THRESHOLDS_USD.MEDIUM_MIN) return REVENUE_EXPOSURE_BANDS.MEDIUM;
  return REVENUE_EXPOSURE_BANDS.LOW;
}

export function getRevenueExposureLegend(displayCurrency: string = "USD") {
  const highConv = convert(REVENUE_EXPOSURE_THRESHOLDS_USD.HIGH_MIN, "USD", displayCurrency);
  const medConv = convert(REVENUE_EXPOSURE_THRESHOLDS_USD.MEDIUM_MIN, "USD", displayCurrency);
  const targetCur = highConv !== null && medConv !== null ? displayCurrency : "USD";
  const highAmt = highConv !== null ? highConv : REVENUE_EXPOSURE_THRESHOLDS_USD.HIGH_MIN;
  const medAmt = medConv !== null ? medConv : REVENUE_EXPOSURE_THRESHOLDS_USD.MEDIUM_MIN;
  const highFmt = formatMoney(highAmt, targetCur, { compact: true, unit: "hr" });
  const medFmt = formatMoney(medAmt, targetCur, { compact: true, unit: "hr" });

  return [
    {
      key: REVENUE_EXPOSURE_BANDS.HIGH.key,
      label: REVENUE_EXPOSURE_BANDS.HIGH.label,
      description: `>= ${highFmt}`,
      color: REVENUE_EXPOSURE_BANDS.HIGH.color,
      variant: REVENUE_EXPOSURE_BANDS.HIGH.lozengeVariant,
    },
    {
      key: REVENUE_EXPOSURE_BANDS.MEDIUM.key,
      label: REVENUE_EXPOSURE_BANDS.MEDIUM.label,
      description: `${medFmt} – <${highFmt}`,
      color: REVENUE_EXPOSURE_BANDS.MEDIUM.color,
      variant: REVENUE_EXPOSURE_BANDS.MEDIUM.lozengeVariant,
    },
    {
      key: REVENUE_EXPOSURE_BANDS.LOW.key,
      label: REVENUE_EXPOSURE_BANDS.LOW.label,
      description: `< ${medFmt}`,
      color: REVENUE_EXPOSURE_BANDS.LOW.color,
      variant: REVENUE_EXPOSURE_BANDS.LOW.lozengeVariant,
    },
  ];
}
