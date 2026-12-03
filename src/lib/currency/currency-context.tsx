"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useCMDB } from "@/context/cmdb-context";
import {
  CurrencyCode,
  CURRENCY_METADATA,
  DEFAULT_FX_AS_OF,
  FxRateTable,
  SUPPORTED_CURRENCIES,
  convertDetailed,
  formatConvertedMoney,
  formatMoney,
  getRates,
  isRatesStale,
  isSupportedCurrency,
  type DisplayConversionSummary,
  type FormatMoneyOptions,
} from "@/lib/currency";

export const DISPLAY_CURRENCY_STORAGE_KEY = "zenops_display_currency";
export const COMPACT_NUMBER_STORAGE_KEY = "zenops_currency_compact";

interface CurrencyContextValue {
  displayCurrency: CurrencyCode;
  hydrated: boolean;
  setDisplayCurrency: (code: CurrencyCode) => void;
  resetToTenantDefault: () => void;
  tenantDefaultCurrency: CurrencyCode;
  compactNumbers: boolean;
  setCompactNumbers: (compact: boolean) => void;
  ratesTable: FxRateTable;
  ratesStale: boolean;
  formatDisplayMoney: (
    sourceAmount: number,
    sourceCurrency?: string,
    options?: FormatMoneyOptions
  ) => DisplayConversionSummary;
  formatExactMoney: (amount: number, currency?: string, options?: FormatMoneyOptions) => string;
  convertAmount: (amount: number, from?: string, to?: string) => number | null;
}

const CurrencyContext = createContext<CurrencyContextValue | undefined>(undefined);

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const { tenantDefaultCurrency } = useCMDB();

  const [userOverrideCurrency, setUserOverrideCurrency] = useState<CurrencyCode | null>(null);
  const [compactNumbers, setCompactNumbersState] = useState<boolean>(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DISPLAY_CURRENCY_STORAGE_KEY);
      if (saved && isSupportedCurrency(saved)) {
        setUserOverrideCurrency(saved);
      }
      const savedCompact = localStorage.getItem(COMPACT_NUMBER_STORAGE_KEY);
      if (savedCompact === "true") {
        setCompactNumbersState(true);
      }
    } catch {
      // ignore storage errors
    }
    setHydrated(true);
  }, []);

  const displayCurrency: CurrencyCode = useMemo(() => {
    if (userOverrideCurrency && isSupportedCurrency(userOverrideCurrency)) {
      return userOverrideCurrency;
    }
    if (tenantDefaultCurrency && isSupportedCurrency(tenantDefaultCurrency)) {
      return tenantDefaultCurrency;
    }
    return "USD";
  }, [userOverrideCurrency, tenantDefaultCurrency]);

  const setDisplayCurrency = (code: CurrencyCode) => {
    if (!isSupportedCurrency(code)) return;
    setUserOverrideCurrency(code);
    try {
      localStorage.setItem(DISPLAY_CURRENCY_STORAGE_KEY, code);
    } catch {
      // ignore storage errors
    }
  };

  const resetToTenantDefault = () => {
    setUserOverrideCurrency(null);
    try {
      localStorage.removeItem(DISPLAY_CURRENCY_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const setCompactNumbers = (compact: boolean) => {
    setCompactNumbersState(compact);
    try {
      localStorage.setItem(COMPACT_NUMBER_STORAGE_KEY, String(compact));
    } catch {
      // ignore
    }
  };

  const ratesTable = useMemo(() => getRates(), []);
  const ratesStale = useMemo(
    () => isRatesStale(ratesTable.asOf || DEFAULT_FX_AS_OF),
    [ratesTable.asOf]
  );

  const value: CurrencyContextValue = useMemo(
    () => ({
      displayCurrency: hydrated
        ? displayCurrency
        : isSupportedCurrency(tenantDefaultCurrency)
        ? tenantDefaultCurrency
        : "USD",
      hydrated,
      setDisplayCurrency,
      resetToTenantDefault,
      tenantDefaultCurrency: isSupportedCurrency(tenantDefaultCurrency)
        ? tenantDefaultCurrency
        : "USD",
      compactNumbers,
      setCompactNumbers,
      ratesTable,
      ratesStale,
      formatDisplayMoney: (
        sourceAmount: number,
        sourceCurrency: string = "USD",
        options: FormatMoneyOptions = {}
      ) =>
        formatConvertedMoney(sourceAmount, sourceCurrency, displayCurrency, {
          compact: options.compact ?? compactNumbers,
          unit: options.unit,
          showDecimals: options.showDecimals,
          rateTable: ratesTable,
        }),
      formatExactMoney: (
        amount: number,
        currency: string = displayCurrency,
        options: FormatMoneyOptions = {}
      ) =>
        formatMoney(amount, currency, {
          compact: options.compact ?? compactNumbers,
          unit: options.unit,
          showDecimals: options.showDecimals,
        }),
      convertAmount: (amount: number, from: string = "USD", to: string = displayCurrency) =>
        convertDetailed(amount, from, to, ratesTable).amount,
    }),
    [
      hydrated,
      displayCurrency,
      tenantDefaultCurrency,
      compactNumbers,
      ratesTable,
      ratesStale,
    ]
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useDisplayCurrency(): CurrencyContextValue {
  const ctx = useContext(CurrencyContext);
  if (!ctx) {
    // Graceful fallback for isolated unit tests
    const ratesTable = getRates();
    return {
      displayCurrency: "USD",
      hydrated: true,
      setDisplayCurrency: () => {},
      resetToTenantDefault: () => {},
      tenantDefaultCurrency: "USD",
      compactNumbers: false,
      setCompactNumbers: () => {},
      ratesTable,
      ratesStale: isRatesStale(ratesTable.asOf),
      formatDisplayMoney: (amt, src = "USD", opts = {}) =>
        formatConvertedMoney(amt, src, "USD", { ...opts, rateTable: ratesTable }),
      formatExactMoney: (amt, cur = "USD", opts = {}) => formatMoney(amt, cur, opts),
      convertAmount: (amt, from = "USD", to = "USD") =>
        convertDetailed(amt, from, to, ratesTable).amount,
    };
  }
  return ctx;
}

export { CURRENCY_METADATA, SUPPORTED_CURRENCIES, type CurrencyCode };
