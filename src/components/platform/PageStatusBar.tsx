"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import * as Popover from "@radix-ui/react-popover";
import { Activity, CheckCircle2, Shield } from "lucide-react";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/ui/Breadcrumbs";
import { Lozenge } from "@/components/ui/Lozenge";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import { MOCK_CONTROL_PLANE_SUBSYSTEMS } from "@/data/mock/platform-mock-data";
import { cn } from "@/lib/utils";

interface PageStatusBarProps {
  statLabel?: string;
  statValue?: string | number;
}

const ROUTE_LABELS: Record<string, { label: string; defaultStatLabel: string; defaultStatValue: string }> = {
  "/platform/tenants": {
    label: "Tenants",
    defaultStatLabel: "Organizations",
    defaultStatValue: "—",
  },
  "/platform/plans": {
    label: "Plans & catalog",
    defaultStatLabel: "Catalog tiers",
    defaultStatValue: "3",
  },
  "/platform/support": {
    label: "Support tools",
    defaultStatLabel: "Open diagnostics",
    defaultStatValue: "0",
  },
  "/platform/billing": {
    label: "Billing",
    defaultStatLabel: "Billing cycles",
    defaultStatValue: "Monthly",
  },
  "/platform/audit": {
    label: "Platform audit",
    defaultStatLabel: "Audit stream",
    defaultStatValue: "Active",
  },
};

const SUBSYSTEMS = MOCK_CONTROL_PLANE_SUBSYSTEMS;

export function PageStatusBar({ statLabel, statValue }: PageStatusBarProps) {
  const pathname = usePathname() || "";
  const [scrolled, setScrolled] = useState(false);
  const { tenants, hydrated } = usePlatformTenants();

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 4);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const matchedKey = Object.keys(ROUTE_LABELS).find(
    (key) => pathname === key || pathname.startsWith(key + "/")
  );
  const routeMeta = matchedKey ? ROUTE_LABELS[matchedKey] : undefined;

  const crumbs: BreadcrumbItem[] = [{ label: "Platform", href: "/platform/tenants" }];
  if (routeMeta) {
    crumbs.push({ label: routeMeta.label });
  }

  const resolvedStatLabel = statLabel ?? routeMeta?.defaultStatLabel;
  const resolvedStatValue =
    statValue ??
    (matchedKey === "/platform/tenants" && hydrated
      ? String(tenants.length)
      : routeMeta?.defaultStatValue);

  return (
    <div
      className={cn(
        "sticky top-14 z-20 shrink-0 w-full h-10 bg-app border-b border-border px-3.5 sm:px-5 lg:px-6 flex items-center transition-shadow duration-150",
        scrolled && "shadow-card"
      )}
    >
      <div className="max-w-7xl 2xl:max-w-[1600px] mx-auto w-full min-w-0 flex items-center justify-between gap-3">
        {/* Left: Auto Breadcrumbs */}
        <div className="min-w-0 overflow-hidden">
          <Breadcrumbs items={crumbs} />
        </div>

        {/* Right: Status Pill, Live Sync, Page Stat, Chips */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* SystemStatusPill Popover */}
          <Popover.Root>
            <Popover.Trigger asChild>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-surface border border-border hover:border-primary/40 text-[11px] font-medium text-secondary hover:text-default transition-colors"
                aria-label="View control plane system status"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true" />
                <span className="hidden sm:inline">All systems operational</span>
                <span className="sm:hidden">Healthy</span>
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="end"
                sideOffset={6}
                className="z-50 w-72 rounded-card bg-surface border border-border shadow-dropdown p-3 text-xs animate-in fade-in zoom-in-95 duration-100"
              >
                <div className="flex items-center justify-between pb-2 border-b border-border mb-2">
                  <span className="font-semibold text-default inline-flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-primary" />
                    Control Plane Health
                  </span>
                  <Lozenge appearance="subtle" variant="success" size="sm">
                    99.99% SLA
                  </Lozenge>
                </div>
                <div className="space-y-2">
                  {SUBSYSTEMS.map((sub) => (
                    <div key={sub.name} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
                        <span className="text-default truncate">{sub.name}</span>
                      </div>
                      <span className="font-mono text-[10px] text-muted tabular-nums shrink-0">
                        {sub.latency}
                      </span>
                    </div>
                  ))}
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>

          {/* LiveSyncIndicator */}
          <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] text-muted">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-60" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-success" />
            </span>
            Live sync
          </span>

          {/* Page Stat Slot */}
          {resolvedStatLabel && resolvedStatValue !== undefined && (
            <div className="hidden xl:flex items-center gap-1.5 px-2 py-0.5 rounded-lozenge bg-sunken border border-border text-[11px]">
              <span className="text-muted">{resolvedStatLabel}:</span>
              <span className="font-mono font-semibold text-default tabular-nums">
                {resolvedStatValue}
              </span>
            </div>
          )}

          {/* Soft Control Plane & DEMO chips */}
          <Lozenge appearance="subtle" variant="neutral" size="sm" className="hidden sm:inline-flex">
            <Shield className="w-3 h-3 mr-1 inline" />
            Control Plane
          </Lozenge>
          <Lozenge appearance="subtle" variant="info" size="sm">
            DEMO
          </Lozenge>
        </div>
      </div>
    </div>
  );
}
