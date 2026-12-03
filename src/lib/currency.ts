/**
 * Global Multi-Currency Engine & FX Provider
 *
 * All rates are quoted relative to USD (1 USD = rate[currency]).
 * Conversion is strictly display-only; source CI amounts and source currencies
 * are never mutated.
 */

export const SUPPORTED_CURRENCIES = [
  "USD",
  "INR",
  "EUR",
  "GBP",
  "AED",
  "SGD",
  "AUD",
  "JPY",
] as const;

export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

export interface CurrencyMetadata {
  code: CurrencyCode;
  symbol: string;
  name: string;
  locale: string;
  decimals: number;
}

export const CURRENCY_METADATA: Record<CurrencyCode, CurrencyMetadata> = {
  USD: { code: "USD", symbol: "$", name: "US Dollar", locale: "en-US", decimals: 2 },
  INR: { code: "INR", symbol: "₹", name: "Indian Rupee", locale: "en-IN", decimals: 2 },
  EUR: { code: "EUR", symbol: "€", name: "Euro", locale: "de-DE", decimals: 2 },
  GBP: { code: "GBP", symbol: "£", name: "British Pound", locale: "en-GB", decimals: 2 },
  AED: { code: "AED", symbol: "AED", name: "UAE Dirham", locale: "en-AE", decimals: 2 },
  SGD: { code: "SGD", symbol: "S$", name: "Singapore Dollar", locale: "en-SG", decimals: 2 },
  AUD: { code: "AUD", symbol: "A$", name: "Australian Dollar", locale: "en-AU", decimals: 2 },
  JPY: { code: "JPY", symbol: "¥", name: "Japanese Yen", locale: "ja-JP", decimals: 0 },
};

export interface FxRateTable {
  base: "USD";
  asOf: string;
  label: string;
  rates: Partial<Record<string, number>>;
}

export interface FxRatesProvider {
  getRates(): FxRateTable;
}

export const DEFAULT_FX_AS_OF = "2026-12-01T09:00:00Z";
export const STALE_RATES_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Indicative FX rates relative to 1 USD.
 */
export const MOCK_FX_RATES: Record<CurrencyCode, number> = {
  USD: 1.0,
  INR: 83.2,
  EUR: 0.92,
  GBP: 0.79,
  AED: 3.6725,
  SGD: 1.34,
  AUD: 1.54,
  JPY: 151.4,
};

let activeProvider: FxRatesProvider = {
  getRates(): FxRateTable {
    return {
      base: "USD",
      asOf: DEFAULT_FX_AS_OF,
      label: "Indicative rates",
      rates: { ...MOCK_FX_RATES },
    };
  },
};

export function setFxRatesProvider(provider: FxRatesProvider): void {
  activeProvider = provider;
}

export function getRates(): FxRateTable {
  return activeProvider.getRates();
}

export function isSupportedCurrency(code: string | undefined | null): code is CurrencyCode {
  if (!code) return false;
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(code.trim().toUpperCase());
}

export function getCurrencyMeta(code: string | undefined | null): CurrencyMetadata {
  const upper = (code || "USD").trim().toUpperCase();
  if (isSupportedCurrency(upper)) {
    return CURRENCY_METADATA[upper];
  }
  return {
    code: upper as CurrencyCode,
    symbol: upper,
    name: upper,
    locale: "en-US",
    decimals: 2,
  };
}

export function isRatesStale(asOf: string, nowMs: number = Date.now()): boolean {
  const ts = Date.parse(asOf);
  if (Number.isNaN(ts)) return true;
  return nowMs - ts > STALE_RATES_MAX_AGE_MS;
}

export function roundForCurrency(amount: number, currency: string): number {
  const meta = getCurrencyMeta(currency);
  const factor = Math.pow(10, meta.decimals);
  return Math.round((amount + Number.EPSILON) * factor) / factor;
}

/**
 * Compute exchange rate between two currencies (`1 from = rate to`).
 * Returns null if either currency lacks a valid positive rate.
 */
export function getFxRate(
  from: string,
  to: string,
  rateTable: FxRateTable = getRates()
): number | null {
  const fromCode = from.trim().toUpperCase();
  const toCode = to.trim().toUpperCase();
  if (fromCode === toCode) return 1;

  const fromRate = rateTable.rates[fromCode];
  const toRate = rateTable.rates[toCode];
  if (
    typeof fromRate !== "number" ||
    typeof toRate !== "number" ||
    !Number.isFinite(fromRate) ||
    !Number.isFinite(toRate) ||
    fromRate <= 0 ||
    toRate <= 0
  ) {
    return null;
  }

  return toRate / fromRate;
}

export interface ConvertResult {
  amount: number | null;
  from: string;
  to: string;
  rate: number | null;
  asOf: string;
  rateAvailable: boolean;
  isStale: boolean;
}

/**
 * Convert `amount` from `from` currency into `to` currency.
 * Converts in full floating-point precision (callers/display round once).
 */
export function convert(
  amount: number,
  from: string,
  to: string,
  rateTable: FxRateTable = getRates(),
  nowMs: number = Date.now()
): number | null {
  if (!Number.isFinite(amount)) return null;
  const rate = getFxRate(from, to, rateTable);
  if (rate === null) return null;
  return amount * rate;
}

export function convertDetailed(
  amount: number,
  from: string,
  to: string,
  rateTable: FxRateTable = getRates(),
  nowMs: number = Date.now()
): ConvertResult {
  const fromCode = from.trim().toUpperCase();
  const toCode = to.trim().toUpperCase();
  const rate = getFxRate(fromCode, toCode, rateTable);
  const stale = isRatesStale(rateTable.asOf, nowMs);

  if (rate === null || !Number.isFinite(amount)) {
    return {
      amount: null,
      from: fromCode,
      to: toCode,
      rate: null,
      asOf: rateTable.asOf,
      rateAvailable: false,
      isStale: stale,
    };
  }

  return {
    amount: amount * rate,
    from: fromCode,
    to: toCode,
    rate,
    asOf: rateTable.asOf,
    rateAvailable: true,
    isStale: stale,
  };
}

export interface FormatMoneyOptions {
  compact?: boolean;
  unit?: string; // e.g. "hr" -> " / hr"
  showDecimals?: boolean;
}

function formatCompactINR(amount: number, symbol: string): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  const trim = (val: number) => Number(val.toFixed(2)).toString();
  if (abs >= 1e7) {
    return `${sign}${symbol}${trim(abs / 1e7)} Cr`;
  }
  if (abs >= 1e5) {
    return `${sign}${symbol}${trim(abs / 1e5)} L`;
  }
  if (abs >= 1e3) {
    return `${sign}${symbol}${trim(abs / 1e3)} K`;
  }
  return `${sign}${symbol}${Math.round(abs)}`;
}

function formatCompactStandard(amount: number, symbol: string, decimals: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  const trim = (val: number) => Number(val.toFixed(2)).toString();
  if (abs >= 1e9) {
    return `${sign}${symbol}${trim(abs / 1e9)}B`;
  }
  if (abs >= 1e6) {
    return `${sign}${symbol}${trim(abs / 1e6)}M`;
  }
  if (abs >= 1e3) {
    return `${sign}${symbol}${trim(abs / 1e3)}K`;
  }
  const rounded = decimals === 0 ? Math.round(abs) : Number(abs.toFixed(decimals));
  return `${sign}${symbol}${rounded}`;
}

/**
 * Format money using locale-aware Intl.NumberFormat (lakh/crore grouping in en-IN,
 * JPY 0 decimals) and deterministic compact suffixes ("₹2.85 Cr / hr", "$285K / hr").
 * Never renders a bare number without symbol/code.
 */
export function formatMoney(
  amount: number,
  currency: string = "USD",
  options: FormatMoneyOptions = {}
): string {
  const { compact = false, unit, showDecimals = false } = options;
  const code = (currency || "USD").trim().toUpperCase();
  const meta = getCurrencyMeta(code);
  const rounded = roundForCurrency(amount, code);

  let core: string;
  if (compact) {
    core =
      code === "INR"
        ? formatCompactINR(rounded, meta.symbol)
        : formatCompactStandard(rounded, meta.symbol, meta.decimals);
  } else if (isSupportedCurrency(code)) {
    const isWhole = Math.abs(rounded - Math.round(rounded)) < 1e-6;
    const minFrac = showDecimals ? meta.decimals : 0;
    const maxFrac = meta.decimals === 0 ? 0 : isWhole && !showDecimals ? 0 : meta.decimals;
    core = new Intl.NumberFormat(meta.locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: minFrac,
      maximumFractionDigits: maxFrac,
    }).format(meta.decimals === 0 ? Math.round(rounded) : rounded);
  } else {
    core = `${code} ${rounded.toLocaleString("en-US", {
      maximumFractionDigits: meta.decimals,
    })}`;
  }

  return unit ? `${core} / ${unit}` : core;
}

export interface DisplayConversionSummary {
  formatted: string;
  displayAmount: number;
  displayCurrency: string;
  sourceAmount: number;
  sourceCurrency: string;
  sourceFormatted: string;
  rate: number | null;
  asOf: string;
  rateAvailable: boolean;
  isStale: boolean;
  isConverted: boolean;
  caption: string | null;
}

/**
 * Convert + format a service revenue/exposure value from its stored source currency
 * into the selected display currency, rounding once at display time.
 * Falls back cleanly to source currency + "Rate unavailable" when FX rate is missing.
 */
export function formatConvertedMoney(
  sourceAmount: number,
  sourceCurrency: string = "USD",
  displayCurrency: string = "USD",
  options: FormatMoneyOptions & { rateTable?: FxRateTable; nowMs?: number } = {}
): DisplayConversionSummary {
  const { rateTable = getRates(), nowMs = Date.now(), ...fmtOpts } = options;
  const srcCode = (sourceCurrency || "USD").trim().toUpperCase();
  const dstCode = (displayCurrency || "USD").trim().toUpperCase();
  const res = convertDetailed(sourceAmount, srcCode, dstCode, rateTable, nowMs);
  const sourceFormatted = formatMoney(sourceAmount, srcCode, fmtOpts);

  if (!res.rateAvailable || res.amount === null || res.rate === null) {
    return {
      formatted: sourceFormatted,
      displayAmount: roundForCurrency(sourceAmount, srcCode),
      displayCurrency: srcCode,
      sourceAmount,
      sourceCurrency: srcCode,
      sourceFormatted,
      rate: null,
      asOf: res.asOf,
      rateAvailable: false,
      isStale: res.isStale,
      isConverted: false,
      caption: `Rate unavailable for ${srcCode} → ${dstCode}; showing source amount`,
    };
  }

  const displayRounded = roundForCurrency(res.amount, dstCode);
  const formatted = formatMoney(res.amount, dstCode, fmtOpts);
  const isConverted = srcCode !== dstCode;
  const dateLabel = res.asOf.slice(0, 10);
  const srcFull = formatMoney(sourceAmount, srcCode, { compact: false, unit: fmtOpts.unit });
  const rateDigits = res.rate >= 10 ? 2 : 4;
  const formattedRate = Number(res.rate.toFixed(rateDigits)).toString();
  const caption = isConverted
    ? `Source: ${srcCode} ${srcFull.replace(/^[^\d-]+/, "")} - 1 ${srcCode} = ${formattedRate} ${dstCode} (as of ${dateLabel})`
    : null;

  return {
    formatted,
    displayAmount: displayRounded,
    displayCurrency: dstCode,
    sourceAmount,
    sourceCurrency: srcCode,
    sourceFormatted,
    rate: res.rate,
    asOf: res.asOf,
    rateAvailable: true,
    isStale: res.isStale,
    isConverted,
    caption,
  };
}
