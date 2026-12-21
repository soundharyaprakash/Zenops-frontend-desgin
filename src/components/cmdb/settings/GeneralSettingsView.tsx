"use client";

import React, { useEffect, useState } from "react";
import { Lock, Coins, CheckCircle2, Info, RotateCcw, Globe } from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Lozenge } from "@/components/ui/Lozenge";
import { Button } from "@/components/ui/Button";
import { useCMDB } from "@/context/cmdb-context";
import {
  CURRENCY_METADATA,
  CurrencyCode,
  SUPPORTED_CURRENCIES,
  useDisplayCurrency,
} from "@/lib/currency/currency-context";
import { TIMEZONE_CATALOG } from "@/lib/timezone/timezone";
import { useTimezone } from "@/lib/timezone/timezone-context";

export function GeneralSettingsView() {
  const {
    activeTenant,
    userRole,
    canAdmin,
    tenantDefaultCurrency,
    setTenantDefaultCurrency,
    tenantDefaultTimezone,
    setTenantDefaultTimezone,
    session,
  } = useCMDB();
  const {
    timezone: activeTimezone,
    formatDateTime,
    isAutoDetect,
    useAutoTimezone,
  } = useTimezone();
  const {
    displayCurrency,
    setDisplayCurrency,
    resetToTenantDefault,
    ratesTable,
    ratesStale,
  } = useDisplayCurrency();

  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>(tenantDefaultCurrency);
  const [selectedTimezone, setSelectedTimezone] = useState<string>(tenantDefaultTimezone || "");
  const [applyToCurrentSession, setApplyToCurrentSession] = useState(true);

  useEffect(() => {
    setSelectedCurrency(tenantDefaultCurrency);
  }, [tenantDefaultCurrency]);

  useEffect(() => {
    setSelectedTimezone(tenantDefaultTimezone || "");
  }, [tenantDefaultTimezone]);

  const roleStr = String(userRole || "");
  const isAdmin =
    canAdmin ||
    roleStr === "Admin" ||
    roleStr === "CMDB Administrator" ||
    roleStr === "Break-glass Administrator";

  const handleSave = () => {
    const res = setTenantDefaultCurrency(selectedCurrency, session?.name || "CMDB Administrator");
    if (res.success && applyToCurrentSession) {
      setDisplayCurrency(selectedCurrency);
    }
  };

  const handleSaveTimezone = () => {
    setTenantDefaultTimezone(
      selectedTimezone.trim() ? selectedTimezone : null,
      session?.name || "CMDB Administrator"
    );
  };

  return (
    <div className="max-w-3xl space-y-6 pb-12 text-default">
      <div>
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="text-2xl font-bold tracking-tight text-default">General Workspace Settings</h1>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted bg-sunken px-2.5 py-0.5 rounded border border-border/60">
            <Lock className="w-3.5 h-3.5 text-muted" />
            {activeTenant}
          </span>
        </div>
        <p className="text-sm text-secondary mt-1">
          Configure tenant-wide default display currency and indicative FX preferences. Changes are written to the Audit Log.
        </p>
      </div>

      <Card className="bg-surface border-border shadow-card">
        <CardHeader className="border-b border-border/60">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Coins className="w-4 h-4 text-primary" />
              <div>
                <CardTitle className="text-base font-bold text-default">Default Display Currency</CardTitle>
                <CardDescription className="text-xs text-secondary">
                  Default currency applied to Business Services revenue exposure when no user override is set.
                </CardDescription>
              </div>
            </div>
            <Lozenge appearance="subtle" variant={isAdmin ? "info" : "warning"} size="xs">
              {isAdmin ? "Admin Editable" : "Admin Only"}
            </Lozenge>
          </div>
        </CardHeader>

        <CardContent className="p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="tenant-default-currency"
                className="block font-semibold text-default mb-1.5"
              >
                Tenant Default Currency
              </label>
              <select
                id="tenant-default-currency"
                value={selectedCurrency}
                disabled={!isAdmin}
                onChange={(e) => setSelectedCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3 py-2 rounded-input bg-sunken border border-border text-xs text-default focus:outline-none focus:border-primary disabled:opacity-60"
              >
                {SUPPORTED_CURRENCIES.map((code) => {
                  const meta = CURRENCY_METADATA[code];
                  return (
                    <option key={code} value={code}>
                      {meta.symbol} {meta.code} — {meta.name}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="p-3 rounded-md bg-sunken/70 border border-border/60 flex flex-col justify-center gap-1">
              <span className="text-[11px] text-muted">Active Session Override</span>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-sm text-default">
                  {CURRENCY_METADATA[displayCurrency].symbol} {displayCurrency}
                </span>
                {displayCurrency !== tenantDefaultCurrency && (
                  <Button
                    size="xs"
                    variant="outline"
                    leftIcon={<RotateCcw className="w-3 h-3" />}
                    onClick={resetToTenantDefault}
                  >
                    Use Tenant Default
                  </Button>
                )}
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={applyToCurrentSession}
              onChange={(e) => setApplyToCurrentSession(e.target.checked)}
              className="rounded border-border text-primary focus:ring-primary"
            />
            <span>Also switch my current session display currency on save</span>
          </label>

          <div className="p-3 rounded-md bg-primary/5 border border-primary/20 flex items-start gap-2 text-xs text-secondary">
            <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-default">
                FX Reference Table: {ratesTable.label} (as of {formatDateTime(ratesTable.asOf, { style: "date" })})
                {ratesStale && " · Stale (>7d)"}
              </p>
              <p className="text-[11px] text-muted">
                Conversion is display-only. Stored source amounts and currencies on Business Service CIs remain unchanged.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
            <Button
              variant="primary"
              size="sm"
              disabled={!isAdmin || selectedCurrency === tenantDefaultCurrency}
              onClick={handleSave}
              leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
            >
              Save Default Currency
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="bg-surface border-border shadow-card">
        <CardHeader className="border-b border-border/60">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-primary" />
              <div>
                <CardTitle className="text-base font-bold text-default">Default Organization Timezone</CardTitle>
                <CardDescription className="text-xs text-secondary">
                  Tenant-wide default timezone applied when users have not set a personal timezone override.
                </CardDescription>
              </div>
            </div>
            <Lozenge appearance="subtle" variant={isAdmin ? "info" : "warning"} size="xs">
              {isAdmin ? "Admin Editable" : "Admin Only"}
            </Lozenge>
          </div>
        </CardHeader>

        <CardContent className="p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="tenant-default-timezone"
                className="block font-semibold text-default mb-1.5"
              >
                Tenant Default Timezone
              </label>
              <select
                id="tenant-default-timezone"
                value={selectedTimezone}
                disabled={!isAdmin}
                onChange={(e) => setSelectedTimezone(e.target.value)}
                className="w-full px-3 py-2 rounded-input bg-sunken border border-border text-xs text-default focus:outline-none focus:border-primary disabled:opacity-60"
              >
                <option value="">Auto-detect from user device</option>
                {TIMEZONE_CATALOG.map((tz) => (
                  <option key={tz.id} value={tz.id}>
                    {tz.flag} {tz.country} — {tz.city} ({tz.id})
                  </option>
                ))}
              </select>
            </div>

            <div className="p-3 rounded-md bg-sunken/70 border border-border/60 flex flex-col justify-center gap-1">
              <span className="text-[11px] text-muted">Active Session Timezone</span>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-sm text-default truncate">
                  {activeTimezone}
                </span>
                {!isAutoDetect && (
                  <Button
                    size="xs"
                    variant="outline"
                    leftIcon={<RotateCcw className="w-3 h-3" />}
                    onClick={useAutoTimezone}
                  >
                    Use Tenant/Device Default
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
            <Button
              variant="primary"
              size="sm"
              disabled={!isAdmin || (selectedTimezone || null) === tenantDefaultTimezone}
              onClick={handleSaveTimezone}
              leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
            >
              Save Default Timezone
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
