"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useCMDB } from "@/context/cmdb-context";
import { safeGetJson, safeSetJson } from "@/lib/storage";
import {
  formatDateTime as formatTzDateTime,
  getDeviceTimeZone,
  isValidTimeZone,
  resolveEffectiveTimezone,
  setActiveDisplayTimezonePrefs,
  type FormatDateTimeOptions,
  type TimezoneDateFormat,
  type TimezoneHourFormat,
} from "./timezone";

export const USER_TIMEZONE_STORAGE_KEY = "zenops_user_timezone_prefs_v1";

export interface UserTimezonePreferences {
  mode: "auto" | "custom";
  userTimezone: string | null;
  recentTimezones: string[];
  pinnedTimezones: string[];
  hourFormat: TimezoneHourFormat;
  dateFormat: TimezoneDateFormat;
}

const DEFAULT_PREFS: UserTimezonePreferences = {
  mode: "auto",
  userTimezone: null,
  recentTimezones: [],
  pinnedTimezones: [],
  hourFormat: "12h",
  dateFormat: "DD MMM YYYY",
};

interface TimezoneContextValue {
  timezone: string;
  deviceTimezone: string;
  tenantDefaultTimezone: string | null;
  userTimezone: string | null;
  isAutoDetect: boolean;
  hydrated: boolean;
  pinnedTimezones: string[];
  recentTimezones: string[];
  hourFormat: TimezoneHourFormat;
  dateFormat: TimezoneDateFormat;
  setUserTimezone: (tz: string) => void;
  useAutoTimezone: () => void;
  togglePinTimezone: (tz: string) => void;
  setHourFormat: (fmt: TimezoneHourFormat) => void;
  setDateFormat: (fmt: TimezoneDateFormat) => void;
  formatDateTime: (
    date: Date | string | number | null | undefined,
    options?: FormatDateTimeOptions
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
    const stored = safeGetJson<Partial<UserTimezonePreferences> | null>(
      USER_TIMEZONE_STORAGE_KEY,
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
    safeSetJson(USER_TIMEZONE_STORAGE_KEY, next);
  };

  const effectiveTimezone = useMemo(
    () =>
      resolveEffectiveTimezone({
        userTimezone: prefs.mode === "custom" ? prefs.userTimezone : null,
        tenantDefaultTimezone,
        deviceTimezone,
      }),
    [prefs.mode, prefs.userTimezone, tenantDefaultTimezone, deviceTimezone]
  );

  // Sync module-level defaults so utility calls outside hooks use the active preference
  useEffect(() => {
    setActiveDisplayTimezonePrefs({
      timeZone: effectiveTimezone,
      hourFormat: prefs.hourFormat,
      dateFormat: prefs.dateFormat,
    });
  }, [effectiveTimezone, prefs.hourFormat, prefs.dateFormat]);

  const setUserTimezone = (tz: string) => {
    if (!isValidTimeZone(tz)) return;
    const clean = tz.trim();
    const nextRecent = [clean, ...prefs.recentTimezones.filter((t) => t !== clean)].slice(0, 5);
    persistPrefs({
      ...prefs,
      mode: "custom",
      userTimezone: clean,
      recentTimezones: nextRecent,
    });
  };

  const useAutoTimezone = () => {
    persistPrefs({
      ...prefs,
      mode: "auto",
      userTimezone: null,
    });
  };

  const togglePinTimezone = (tz: string) => {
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
  };

  const setHourFormat = (hourFormat: TimezoneHourFormat) => {
    persistPrefs({ ...prefs, hourFormat });
  };

  const setDateFormat = (dateFormat: TimezoneDateFormat) => {
    persistPrefs({ ...prefs, dateFormat });
  };

  const value = useMemo<TimezoneContextValue>(
    () => ({
      timezone: effectiveTimezone,
      deviceTimezone,
      tenantDefaultTimezone: isValidTimeZone(tenantDefaultTimezone) ? tenantDefaultTimezone : null,
      userTimezone: prefs.mode === "custom" ? prefs.userTimezone : null,
      isAutoDetect: prefs.mode === "auto",
      hydrated,
      pinnedTimezones: prefs.pinnedTimezones,
      recentTimezones: prefs.recentTimezones,
      hourFormat: prefs.hourFormat,
      dateFormat: prefs.dateFormat,
      setUserTimezone,
      useAutoTimezone,
      togglePinTimezone,
      setHourFormat,
      setDateFormat,
      formatDateTime: (date, options = {}) =>
        formatTzDateTime(date, {
          timeZone: options.timeZone ?? effectiveTimezone,
          hour12: options.hour12 ?? prefs.hourFormat === "12h",
          dateFormat: options.dateFormat ?? prefs.dateFormat,
          ...options,
        }),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveTimezone, deviceTimezone, tenantDefaultTimezone, prefs, hydrated]
  );

  return <TimezoneContext.Provider value={value}>{children}</TimezoneContext.Provider>;
}

export function useTimezone(): TimezoneContextValue {
  const ctx = useContext(TimezoneContext);
  if (!ctx) {
    return {
      timezone: "UTC",
      deviceTimezone: "UTC",
      tenantDefaultTimezone: null,
      userTimezone: null,
      isAutoDetect: true,
      hydrated: true,
      pinnedTimezones: [],
      recentTimezones: [],
      hourFormat: "12h",
      dateFormat: "DD MMM YYYY",
      setUserTimezone: () => {},
      useAutoTimezone: () => {},
      togglePinTimezone: () => {},
      setHourFormat: () => {},
      setDateFormat: () => {},
      formatDateTime: (date, options = {}) => formatTzDateTime(date, options),
    };
  }
  return ctx;
}
