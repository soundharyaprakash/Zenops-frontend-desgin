"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useCMDB } from "@/context/cmdb-context";
import { safeGetJson, safeSetJson } from "@/lib/storage";
import {
  DEFAULT_TIMEZONE_PREFS,
  formatDateOnly as formatTzDateOnly,
  formatDateTime as formatTzDateTime,
  getDeviceTimeZone,
  isValidTimeZone,
  normalizeStoredTimezonePrefs,
  resolveEffectiveTimezone,
  type FormatDateTimeOptions,
  type TimezoneDateFormat,
  type TimezoneHourFormat,
  type TimezoneMode,
  type UserTimezonePreferences,
} from "./timezone";

export const LEGACY_USER_TIMEZONE_STORAGE_KEY = "zenops_user_timezone_prefs_v1";
export const USER_TIMEZONE_STORAGE_KEY = "zenops_user_timezone_prefs_v2";
export { normalizeStoredTimezonePrefs, type UserTimezonePreferences };

const DEFAULT_PREFS = DEFAULT_TIMEZONE_PREFS;

export interface TimezoneContextValue {
  timezone: string;
  mode: TimezoneMode;
  deviceTimezone: string;
  tenantDefaultTimezone: string | null;
  userTimezone: string | null;
  isAutoDetect: boolean;
  hydrated: boolean;
  ready: boolean;
  pinnedTimezones: string[];
  recentTimezones: string[];
  hourFormat: TimezoneHourFormat;
  dateFormat: TimezoneDateFormat;
  setUserTimezone: (tz: string) => void;
  useAutoTimezone: () => void;
  selectOrganisationTimezone: () => void;
  togglePinTimezone: (tz: string) => void;
  setHourFormat: (fmt: TimezoneHourFormat) => void;
  setDateFormat: (fmt: TimezoneDateFormat) => void;
  formatDateTime: (
    date: Date | string | number | null | undefined,
    options?: FormatDateTimeOptions
  ) => string;
  formatDateOnly: (
    date: Date | string | number | null | undefined,
    options?: { dateFormat?: TimezoneDateFormat }
  ) => string;
}

export const TimezoneContext = createContext<TimezoneContextValue | undefined>(undefined);

export function TimezoneProvider({ children }: { children: React.ReactNode }) {
  const { tenantDefaultTimezone } = useCMDB();
  const [prefs, setPrefs] = useState<UserTimezonePreferences>(DEFAULT_PREFS);
  const [deviceTimezone, setDeviceTimezone] = useState<string>("UTC");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setDeviceTimezone(getDeviceTimeZone());
    const v2 = safeGetJson<Record<string, unknown> | null>(USER_TIMEZONE_STORAGE_KEY, null);
    if (v2 && typeof v2 === "object") {
      setPrefs(normalizeStoredTimezonePrefs(v2, true));
    } else {
      const v1 = safeGetJson<Record<string, unknown> | null>(LEGACY_USER_TIMEZONE_STORAGE_KEY, null);
      if (v1 && typeof v1 === "object") {
        const migrated = normalizeStoredTimezonePrefs(v1, true);
        setPrefs(migrated);
        safeSetJson(USER_TIMEZONE_STORAGE_KEY, migrated);
      }
    }
    setHydrated(true);

    const onStorage = (e: StorageEvent) => {
      if (e.key !== USER_TIMEZONE_STORAGE_KEY) return;
      try {
        const parsed = e.newValue ? (JSON.parse(e.newValue) as Record<string, unknown>) : null;
        setPrefs(normalizeStoredTimezonePrefs(parsed, true));
      } catch {
        setPrefs(DEFAULT_PREFS);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const persistPrefs = useCallback((next: UserTimezonePreferences) => {
    setPrefs(next);
    safeSetJson(USER_TIMEZONE_STORAGE_KEY, next);
  }, []);

  const effectiveTimezone = useMemo(
    () =>
      resolveEffectiveTimezone({
        mode: prefs.mode,
        userTimezone: prefs.userTimezone,
        tenantDefaultTimezone,
        deviceTimezone,
        allowOrganisationMode: true,
      }),
    [prefs.mode, prefs.userTimezone, tenantDefaultTimezone, deviceTimezone]
  );

  const setUserTimezone = useCallback(
    (tz: string) => {
      if (!isValidTimeZone(tz)) return;
      const clean = tz.trim();
      const nextRecent = [clean, ...prefs.recentTimezones.filter((t) => t !== clean)].slice(0, 5);
      persistPrefs({
        ...prefs,
        mode: "custom",
        userTimezone: clean,
        recentTimezones: nextRecent,
      });
    },
    [prefs, persistPrefs]
  );

  const useAutoTimezone = useCallback(() => {
    persistPrefs({
      ...prefs,
      mode: "device",
      userTimezone: null,
    });
  }, [prefs, persistPrefs]);

  const selectOrganisationTimezone = useCallback(() => {
    persistPrefs({
      ...prefs,
      mode: "organisation",
      userTimezone: null,
    });
  }, [prefs, persistPrefs]);

  const togglePinTimezone = useCallback(
    (tz: string) => {
      if (!isValidTimeZone(tz)) return;
      const clean = tz.trim();
      const exists = prefs.pinnedTimezones.includes(clean);
      const nextPinned = exists
        ? prefs.pinnedTimezones.filter((t) => t !== clean)
        : [clean, ...prefs.pinnedTimezones].slice(0, 3);
      persistPrefs({
        ...prefs,
        pinnedTimezones: nextPinned,
      });
    },
    [prefs, persistPrefs]
  );

  const setHourFormat = useCallback(
    (hourFormat: TimezoneHourFormat) => {
      persistPrefs({ ...prefs, hourFormat });
    },
    [prefs, persistPrefs]
  );

  const setDateFormat = useCallback(
    (dateFormat: TimezoneDateFormat) => {
      persistPrefs({ ...prefs, dateFormat });
    },
    [prefs, persistPrefs]
  );

  const value = useMemo<TimezoneContextValue>(
    () => ({
      timezone: effectiveTimezone,
      mode: prefs.mode,
      deviceTimezone,
      tenantDefaultTimezone: isValidTimeZone(tenantDefaultTimezone) ? tenantDefaultTimezone : null,
      userTimezone: prefs.mode === "custom" ? prefs.userTimezone : null,
      isAutoDetect: prefs.mode === "device",
      hydrated,
      ready: hydrated,
      pinnedTimezones: prefs.pinnedTimezones,
      recentTimezones: prefs.recentTimezones,
      hourFormat: prefs.hourFormat,
      dateFormat: prefs.dateFormat,
      setUserTimezone,
      useAutoTimezone,
      selectOrganisationTimezone,
      togglePinTimezone,
      setHourFormat,
      setDateFormat,
      formatDateTime: (date, options = {}) => {
        if (!hydrated) return "—";
        return formatTzDateTime(date, {
          timeZone: options.timeZone ?? effectiveTimezone,
          hour12: options.hour12 ?? prefs.hourFormat === "12h",
          dateFormat: options.dateFormat ?? prefs.dateFormat,
          ...options,
        });
      },
      formatDateOnly: (date, options = {}) => {
        if (!hydrated) return "—";
        return formatTzDateOnly(date, {
          dateFormat: options.dateFormat ?? prefs.dateFormat,
        });
      },
    }),
    [
      effectiveTimezone,
      deviceTimezone,
      tenantDefaultTimezone,
      prefs,
      hydrated,
      setUserTimezone,
      useAutoTimezone,
      selectOrganisationTimezone,
      togglePinTimezone,
      setHourFormat,
      setDateFormat,
    ]
  );

  return <TimezoneContext.Provider value={value}>{children}</TimezoneContext.Provider>;
}

export function useTimezone(): TimezoneContextValue {
  const ctx = useContext(TimezoneContext);
  if (!ctx) {
    return {
      timezone: "UTC",
      mode: "device",
      deviceTimezone: "UTC",
      tenantDefaultTimezone: null,
      userTimezone: null,
      isAutoDetect: true,
      hydrated: true,
      ready: true,
      pinnedTimezones: [],
      recentTimezones: [],
      hourFormat: "12h",
      dateFormat: "DD MMM YYYY",
      setUserTimezone: () => {},
      useAutoTimezone: () => {},
      selectOrganisationTimezone: () => {},
      togglePinTimezone: () => {},
      setHourFormat: () => {},
      setDateFormat: () => {},
      formatDateTime: (date, options = {}) => formatTzDateTime(date, options),
      formatDateOnly: (date, options = {}) => formatTzDateOnly(date, options),
    };
  }
  return ctx;
}
