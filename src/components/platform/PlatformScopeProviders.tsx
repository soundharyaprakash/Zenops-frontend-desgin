"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CurrencyContext,
} from "@/lib/currency/currency-context";
import {
  convertDetailed,
  formatConvertedMoney,
  formatMoney,
  getRates,
  isRatesStale,
  isSupportedCurrency,
  type CurrencyCode,
  type FormatMoneyOptions,
} from "@/lib/currency";
import {
  TimezoneContext,
  type UserTimezonePreferences,
} from "@/lib/timezone/timezone-context";
import {
  formatDateTime as formatTzDateTime,
  getDeviceTimeZone,
  isValidTimeZone,
  resolveEffectiveTimezone,
  type FormatDateTimeOptions,
  type TimezoneDateFormat,
  type TimezoneHourFormat,
} from "@/lib/timezone/timezone";
import { LocationContext } from "@/lib/location/location-context";
import {
  buildMasterLocationTree,
  getLocationFullPath,
  getSeedLocationsForTenant,
} from "@/lib/cmdb/locations";
import { safeGetItem, safeGetJson, safeRemoveItem, safeSetItem, safeSetJson } from "@/lib/storage";

const PLATFORM_CURRENCY_KEY = "zenops_platform_currency";
const PLATFORM_CURRENCY_COMPACT_KEY = "zenops_platform_currency_compact";
const PLATFORM_TIMEZONE_KEY = "zenops_platform_timezone_prefs_v1";
const PLATFORM_LOCATION_KEY = "zenops_platform_location_ids_v1";

const DEFAULT_PLATFORM_TZ_PREFS: UserTimezonePreferences = {
  mode: "auto",
  userTimezone: null,
  recentTimezones: [],
  pinnedTimezones: [],
  hourFormat: "12h",
  dateFormat: "DD MMM YYYY",
};

function PlatformCurrencyProvider({ children }: { children: React.ReactNode }) {
  const [displayCurrency, setDisplayCurrencyState] = useState<CurrencyCode>("USD");
  const [compactNumbers, setCompactNumbersState] = useState<boolean>(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const saved = safeGetItem(PLATFORM_CURRENCY_KEY);
    if (saved && isSupportedCurrency(saved)) {
      setDisplayCurrencyState(saved.trim().toUpperCase() as CurrencyCode);
    }
    const savedCompact = safeGetItem(PLATFORM_CURRENCY_COMPACT_KEY);
    if (savedCompact === "true") {
      setCompactNumbersState(true);
    }
    setHydrated(true);
  }, []);

  const ratesTable = useMemo(() => getRates(), []);
  const ratesStale = useMemo(
    () => isRatesStale(ratesTable.asOf),
    [ratesTable.asOf]
  );

  const value = useMemo(
    () => ({
      displayCurrency: hydrated ? displayCurrency : "USD",
      hydrated,
      setDisplayCurrency: (code: CurrencyCode) => {
        if (!isSupportedCurrency(code)) return;
        setDisplayCurrencyState(code);
        safeSetItem(PLATFORM_CURRENCY_KEY, code);
      },
      resetToTenantDefault: () => {
        setDisplayCurrencyState("USD");
        safeRemoveItem(PLATFORM_CURRENCY_KEY);
      },
      tenantDefaultCurrency: "USD" as CurrencyCode,
      compactNumbers,
      setCompactNumbers: (compact: boolean) => {
        setCompactNumbersState(compact);
        safeSetItem(PLATFORM_CURRENCY_COMPACT_KEY, String(compact));
      },
      ratesTable,
      ratesStale,
      formatDisplayMoney: (
        sourceAmount: number,
        sourceCurrency: string = "USD",
        options: FormatMoneyOptions = {}
      ) =>
        formatConvertedMoney(
          sourceAmount,
          sourceCurrency,
          hydrated ? displayCurrency : "USD",
          {
            compact: options.compact ?? compactNumbers,
            unit: options.unit,
            showDecimals: options.showDecimals,
            rateTable: ratesTable,
          }
        ),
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
      convertAmount: (
        amount: number,
        from: string = "USD",
        to: string = displayCurrency
      ) => convertDetailed(amount, from, to, ratesTable).amount,
    }),
    [hydrated, displayCurrency, compactNumbers, ratesTable, ratesStale]
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

function PlatformTimezoneProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<UserTimezonePreferences>(DEFAULT_PLATFORM_TZ_PREFS);
  const [deviceTimezone, setDeviceTimezone] = useState<string>("UTC");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setDeviceTimezone(getDeviceTimeZone());
    const stored = safeGetJson<Partial<UserTimezonePreferences> | null>(
      PLATFORM_TIMEZONE_KEY,
      null
    );
    if (stored && typeof stored === "object") {
      setPrefs({
        mode: stored.mode === "custom" ? "custom" : "auto",
        userTimezone: isValidTimeZone(stored.userTimezone) ? stored.userTimezone : null,
        recentTimezones: Array.isArray(stored.recentTimezones)
          ? stored.recentTimezones.filter((t) => isValidTimeZone(t)).slice(0, 5)
          : [],
        pinnedTimezones: Array.isArray(stored.pinnedTimezones)
          ? stored.pinnedTimezones.filter((t) => isValidTimeZone(t)).slice(0, 3)
          : [],
        hourFormat: stored.hourFormat === "24h" ? "24h" : "12h",
        dateFormat:
          stored.dateFormat === "MM/DD/YYYY" || stored.dateFormat === "YYYY-MM-DD"
            ? stored.dateFormat
            : "DD MMM YYYY",
      });
    }
    setHydrated(true);
  }, []);

  const persistPrefs = (next: UserTimezonePreferences) => {
    setPrefs(next);
    safeSetJson(PLATFORM_TIMEZONE_KEY, next);
  };

  const effectiveTimezone = useMemo(
    () =>
      resolveEffectiveTimezone({
        userTimezone: prefs.mode === "custom" ? prefs.userTimezone : null,
        tenantDefaultTimezone: null,
        deviceTimezone,
      }),
    [prefs.mode, prefs.userTimezone, deviceTimezone]
  );

  const value = useMemo(
    () => ({
      timezone: effectiveTimezone,
      deviceTimezone,
      tenantDefaultTimezone: null,
      userTimezone: prefs.userTimezone,
      isAutoDetect: prefs.mode === "auto" || !prefs.userTimezone,
      hydrated,
      pinnedTimezones: prefs.pinnedTimezones,
      recentTimezones: prefs.recentTimezones,
      hourFormat: prefs.hourFormat,
      dateFormat: prefs.dateFormat,
      setUserTimezone: (tz: string) => {
        if (!isValidTimeZone(tz)) return;
        const clean = tz.trim();
        const nextRecent = [clean, ...prefs.recentTimezones.filter((t) => t !== clean)].slice(
          0,
          5
        );
        persistPrefs({
          ...prefs,
          mode: "custom",
          userTimezone: clean,
          recentTimezones: nextRecent,
        });
      },
      useAutoTimezone: () => {
        persistPrefs({
          ...prefs,
          mode: "auto",
          userTimezone: null,
        });
      },
      togglePinTimezone: (tz: string) => {
        if (!isValidTimeZone(tz)) return;
        const clean = tz.trim();
        const exists = prefs.pinnedTimezones.includes(clean);
        const nextPinned = exists
          ? prefs.pinnedTimezones.filter((t) => t !== clean)
          : [clean, ...prefs.pinnedTimezones].slice(0, 3);
        persistPrefs({ ...prefs, pinnedTimezones: nextPinned });
      },
      setHourFormat: (hourFormat: TimezoneHourFormat) => {
        persistPrefs({ ...prefs, hourFormat });
      },
      setDateFormat: (dateFormat: TimezoneDateFormat) => {
        persistPrefs({ ...prefs, dateFormat });
      },
      formatDateTime: (
        date: Date | string | number | null | undefined,
        options: FormatDateTimeOptions = {}
      ) =>
        formatTzDateTime(date, {
          timeZone: effectiveTimezone,
          hour12: prefs.hourFormat === "12h",
          dateFormat: prefs.dateFormat,
          ...options,
        }),
    }),
    [effectiveTimezone, deviceTimezone, prefs, hydrated]
  );

  return <TimezoneContext.Provider value={value}>{children}</TimezoneContext.Provider>;
}

function PlatformLocationProvider({ children }: { children: React.ReactNode }) {
  const [selectedLocationIds, setSelectedLocationIdsState] = useState<string[]>([]);

  useEffect(() => {
    const stored = safeGetJson<string[]>(PLATFORM_LOCATION_KEY, []);
    if (Array.isArray(stored)) {
      setSelectedLocationIdsState(stored.filter((x): x is string => typeof x === "string"));
    }
  }, []);

  const locationTree = useMemo(
    () =>
      buildMasterLocationTree(
        getSeedLocationsForTenant("ZenDev Software Technologies"),
        []
      ),
    []
  );

  const setSelectedLocationIds = useCallback((ids: string[]) => {
    setSelectedLocationIdsState(ids);
    safeSetJson(PLATFORM_LOCATION_KEY, ids);
  }, []);

  const toggleLocationId = useCallback(
    (id: string) => {
      setSelectedLocationIds(
        selectedLocationIds.includes(id)
          ? selectedLocationIds.filter((x) => x !== id)
          : [...selectedLocationIds, id]
      );
    },
    [selectedLocationIds, setSelectedLocationIds]
  );

  const clearLocationFilter = useCallback(() => {
    setSelectedLocationIds([]);
  }, [setSelectedLocationIds]);

  const selectedLocationLabels = useMemo(
    () =>
      selectedLocationIds
        .map((id) => {
          const loc = locationTree.byId.get(id);
          if (!loc) return null;
          return {
            id: loc.id,
            label: loc.name,
            fullPath: getLocationFullPath(loc, loc.name, locationTree.byId) || loc.name,
          };
        })
        .filter((x): x is { id: string; label: string; fullPath: string } => x !== null),
    [selectedLocationIds, locationTree.byId]
  );

  const value = useMemo(
    () => ({
      selectedLocationIds,
      setSelectedLocationIds,
      toggleLocationId,
      clearLocationFilter,
      locationTree,
      locationsById: locationTree.byId,
      filteredCIsByLocation: [],
      filteredCIIdSet: new Set<string>(),
      isLocationFilterActive: selectedLocationIds.length > 0,
      selectedLocationLabels,
    }),
    [
      selectedLocationIds,
      setSelectedLocationIds,
      toggleLocationId,
      clearLocationFilter,
      locationTree,
      selectedLocationLabels,
    ]
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function PlatformScopeProviders({ children }: { children: React.ReactNode }) {
  return (
    <PlatformTimezoneProvider>
      <PlatformCurrencyProvider>
        <PlatformLocationProvider>{children}</PlatformLocationProvider>
      </PlatformCurrencyProvider>
    </PlatformTimezoneProvider>
  );
}
