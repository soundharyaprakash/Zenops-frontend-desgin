"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Popover from "@radix-ui/react-popover";
import {
  Bell,
  Check,
  ChevronDown,
  Clock,
  LogOut,
  Menu,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { TimezoneClockPopover } from "@/components/layout/TimezoneClockPopover";
import { LocationPicker } from "@/components/locations/LocationPicker";
import { CurrencySelector } from "@/components/currency/CurrencySelector";
import { useLocationFilter } from "@/lib/location/location-context";
import { Avatar } from "@/components/ui/Avatar";
import { Lozenge } from "@/components/ui/Lozenge";
import {
  clearPlatformSession,
  DEFAULT_DEMO_ADMIN,
  getPlatformReadNotificationIds,
  getPlatformSession,
  setPlatformReadNotificationIds,
  type PlatformAdminSession,
} from "@/lib/platform/storage";
import { useSupport } from "@/lib/platform/support-store";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import { formatCountdownMs } from "./support/supportDisplay";
import {
  MOCK_PLATFORM_NOTIFICATIONS,
} from "@/data/mock/platform-mock-data";
import { cn } from "@/lib/utils";

interface PlatformHeaderProps {
  onOpenMobileSidebar: () => void;
}

interface PlatformNotification {
  id: string;
  title: string;
  detail: string;
  time: string;
}

const PLATFORM_NOTIFICATIONS: PlatformNotification[] = MOCK_PLATFORM_NOTIFICATIONS;

export function PlatformHeader({ onOpenMobileSidebar }: PlatformHeaderProps) {
  const router = useRouter();
  const { locationTree, selectedLocationIds, setSelectedLocationIds } = useLocationFilter();
  const { activeSession } = useSupport();
  const { tenants } = usePlatformTenants();

  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [sessionNowMs, setSessionNowMs] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const [adminSession, setAdminSession] = useState<Omit<PlatformAdminSession, "signedInAt" | "rememberDevice">>(
    DEFAULT_DEMO_ADMIN
  );

  useEffect(() => {
    setMounted(true);
    setReadIds(getPlatformReadNotificationIds());
    const stored = getPlatformSession();
    if (stored) {
      setAdminSession({
        name: stored.name,
        email: stored.email,
        role: stored.role,
        isDemo: stored.isDemo,
      });
    }
  }, []);

  useEffect(() => {
    if (!activeSession) {
      setSessionNowMs(null);
      return;
    }
    setSessionNowMs(Date.now());
    const t = setInterval(() => setSessionNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [activeSession]);

  const unreadCount = PLATFORM_NOTIFICATIONS.filter((n) => !readIds.includes(n.id)).length;

  const markAllRead = () => {
    const allIds = PLATFORM_NOTIFICATIONS.map((n) => n.id);
    setReadIds(allIds);
    setPlatformReadNotificationIds(allIds);
  };

  const handleSignOut = () => {
    setProfileOpen(false);
    clearPlatformSession();
    router.push("/platform/login");
  };

  return (
    <>
      <header className="sticky top-0 z-30 h-14 w-full bg-surface border-b border-border px-3.5 sm:px-5 lg:px-6 flex items-center justify-between gap-3">
        {/* Left: Mobile menu + Control Plane label */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="lg:hidden p-1.5 rounded-button-sm text-secondary hover:text-default hover:bg-sunken transition-colors"
            aria-label="Open platform navigation"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="hidden sm:flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-default">
              <ShieldCheck className="w-4 h-4 text-primary" />
              ZenOps Control Plane
            </span>
          </div>
        </div>

        {/* Right: Active Support Indicator, Location, Currency, Timezone, Theme, Notifications, Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {activeSession && (
            <Link
              href="/platform/support"
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-warning-bg border border-warning/40 text-[11px] font-semibold text-default hover:opacity-90 transition-opacity"
              title="Active support session — click to manage"
            >
              <Clock className="w-3 h-3 text-warning shrink-0" />
              <span className="truncate max-w-[110px]">
                {tenants.find((t) => t.id === activeSession.tenantId)?.name || activeSession.tenantId}
              </span>
              <span className="font-mono tabular-nums text-muted">
                {sessionNowMs !== null
                  ? formatCountdownMs(new Date(activeSession.expiresAt).getTime() - sessionNowMs)
                  : "--:--"}
              </span>
            </Link>
          )}

          {/* Location Picker */}
          <LocationPicker
            variant="header"
            tree={locationTree}
            selectedIds={selectedLocationIds}
            onChange={setSelectedLocationIds}
          />

          {/* Currency Selector */}
          <CurrencySelector compactTrigger />

          {/* Timezone Picker with Live Clock (rendered after mount to avoid hydration mismatch) */}
          <div className="hidden md:block">
            {mounted ? (
              <TimezoneClockPopover />
            ) : (
              <div className="w-36 h-8 rounded-button bg-sunken/60" aria-hidden="true" />
            )}
          </div>

          {/* Theme Toggle */}
          <ThemeToggle />

          {/* Notifications Popover */}
          <Popover.Root open={notifOpen} onOpenChange={setNotifOpen}>
            <Popover.Trigger asChild>
              <button
                type="button"
                className="relative p-1.5 rounded-button text-secondary hover:text-default hover:bg-sunken transition-colors"
                aria-label="Platform notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
                  </span>
                )}
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="end"
                sideOffset={8}
                className="z-50 w-80 rounded-card bg-surface border border-border shadow-dropdown p-3 text-xs animate-in fade-in zoom-in-95 duration-100"
              >
                <div className="flex items-center justify-between pb-2 border-b border-border">
                  <span className="font-semibold text-default">Control Plane Alerts</span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-[11px] font-medium text-primary hover:underline inline-flex items-center gap-1"
                    >
                      <Check className="w-3 h-3" />
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="divide-y divide-border/60 mt-1">
                  {PLATFORM_NOTIFICATIONS.map((item) => {
                    const isRead = readIds.includes(item.id);
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "py-2.5 flex flex-col gap-0.5",
                          isRead && "opacity-65"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-default">{item.title}</span>
                          <span className="text-[10px] font-mono text-muted">{item.time}</span>
                        </div>
                        <p className="text-[11px] text-secondary leading-relaxed">
                          {item.detail}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>

          {/* Profile Menu */}
          <Popover.Root open={profileOpen} onOpenChange={setProfileOpen}>
            <Popover.Trigger asChild>
              <button
                type="button"
                className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-button hover:bg-sunken transition-colors"
                aria-label="Open platform admin profile menu"
              >
                <Avatar name={adminSession.name} size="sm" />
                <div className="hidden lg:flex flex-col items-start text-left leading-tight">
                  <span className="text-xs font-semibold text-default">{adminSession.name}</span>
                  <span className="text-[10px] text-muted">{adminSession.role}</span>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-muted hidden sm:block" />
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="end"
                sideOffset={8}
                className="z-50 w-64 rounded-card bg-surface border border-border shadow-dropdown p-2 text-xs animate-in fade-in zoom-in-95 duration-100"
              >
                <div className="px-2.5 py-2 border-b border-border mb-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-default truncate">{adminSession.name}</span>
                    {adminSession.isDemo && (
                      <Lozenge appearance="subtle" variant="info" size="sm">
                        <Sparkles className="w-3 h-3 mr-1 inline" />
                        DEMO
                      </Lozenge>
                    )}
                  </div>
                  <p className="text-[11px] font-mono text-muted truncate mt-0.5">
                    {adminSession.email}
                  </p>
                  <p className="text-[11px] text-secondary mt-0.5">{adminSession.role}</p>
                </div>

                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-button-sm text-danger hover:bg-danger-bg/60 font-medium transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </div>
      </header>
    </>
  );
}
