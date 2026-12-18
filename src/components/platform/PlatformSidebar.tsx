"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Building2,
  CreditCard,
  FileSearch,
  Layers,
  LifeBuoy,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowUpRight,
  Search,
  X,
} from "lucide-react";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import { PlatformCommandPalette } from "./PlatformCommandPalette";
import { cn } from "@/lib/utils";

interface PlatformSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

export function PlatformSidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: PlatformSidebarProps) {
  const pathname = usePathname() || "";
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const isDark = mounted ? resolvedTheme === "dark" : false;
  const { tenants, hydrated } = usePlatformTenants();
  const tenantCount = hydrated ? tenants.length : undefined;

  const navGroups: NavGroup[] = [
    {
      label: "MANAGE",
      items: [
        {
          name: "Tenants",
          href: "/platform/tenants",
          icon: Building2,
          badge: tenantCount,
        },
        {
          name: "Plans & catalog",
          href: "/platform/plans",
          icon: Layers,
        },
      ],
    },
    {
      label: "OPERATE",
      items: [
        {
          name: "Support tools",
          href: "/platform/support",
          icon: LifeBuoy,
        },
        {
          name: "Billing",
          href: "/platform/billing",
          icon: CreditCard,
        },
      ],
    },
    {
      label: "GOVERN",
      items: [
        {
          name: "Platform audit",
          href: "/platform/audit",
          icon: FileSearch,
        },
      ],
    },
  ];

  const renderSidebarContent = (isMobile = false) => {
    const isCollapsed = !isMobile && collapsed;

    return (
      <div className="flex flex-col h-full bg-surface border-r border-border select-none">
        {/* Top Brand + Collapse Row */}
        <div
          className={cn(
            "h-14 px-3 border-b border-border flex items-center shrink-0",
            isCollapsed ? "justify-center" : "justify-between"
          )}
        >
          <Link
            href="/platform/tenants"
            onClick={isMobile ? onCloseMobile : undefined}
            className="flex items-center gap-2 min-w-0 focus:outline-none"
            aria-label="ZenOps Control Plane Home"
          >
            {isCollapsed ? (
              <div className="w-8 h-8 rounded-[4px] bg-surface border border-border flex items-center justify-center p-1 shadow-subtle">
                <Image
                  src="/brand/zenops-mark.svg"
                  alt="ZenOps"
                  width={24}
                  height={24}
                  className="w-full h-full object-contain"
                  priority
                />
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Image
                  src={isDark ? "/brand/zenops-logo-dark.png" : "/brand/zenops-logo-light.png"}
                  alt="ZenOps Platform"
                  width={136}
                  height={32}
                  className="h-7 w-auto object-contain"
                  priority
                />
              </div>
            )}
          </Link>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 rounded-button-sm text-secondary hover:text-default hover:bg-sunken transition-colors"
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            !isCollapsed && (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="p-1.5 rounded-button-sm text-secondary hover:text-default hover:bg-sunken transition-colors"
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )
          )}
        </div>

        {/* Expand button when collapsed */}
        {isCollapsed && (
          <div className="px-2 pt-2 flex justify-center">
            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-1.5 rounded-button-sm text-secondary hover:text-default hover:bg-sunken transition-colors"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Platform Admin Global Search (first item in sidebar) */}
        <div className="px-2.5 pt-3 pb-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (isMobile) onCloseMobile();
              setSearchOpen(true);
            }}
            title="Search Platform Admin (Ctrl/Cmd+K)"
            aria-label="Search Platform Admin"
            className={cn(
              "w-full flex items-center gap-2 rounded-button-sm bg-sunken/80 hover:bg-sunken border border-border text-xs text-secondary hover:text-default transition-colors",
              isCollapsed ? "justify-center h-9 px-2" : "px-3 py-2 justify-between"
            )}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Search className="w-3.5 h-3.5 text-muted shrink-0" />
              {!isCollapsed && <span className="truncate">Search admin...</span>}
            </span>
            {!isCollapsed && (
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-muted bg-surface border border-border rounded">
                ⌘K
              </kbd>
            )}
          </button>
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5" aria-label="Platform Admin Navigation">
          {navGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              {!isCollapsed && (
                <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                  {group.label}
                </div>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href || pathname.startsWith(item.href + "/");

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={isMobile ? onCloseMobile : undefined}
                    title={isCollapsed ? item.name : undefined}
                    className={cn(
                      "group relative flex items-center gap-2.5 rounded-button-sm px-3 py-2 text-sm font-medium transition-colors",
                      isCollapsed && "justify-center px-2",
                      active
                        ? "bg-brand-500/10 text-primary font-semibold"
                        : "text-secondary hover:text-default hover:bg-sunken"
                    )}
                  >
                    {active && (
                      <span
                        className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-primary"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className={cn(
                        "w-4 h-4 shrink-0 transition-colors",
                        active ? "text-primary" : "text-muted group-hover:text-default"
                      )}
                    />
                    {!isCollapsed && (
                      <>
                        <span className="truncate flex-1 tracking-tight">{item.name}</span>
                        {typeof item.badge === "number" && (
                          <span
                            className={cn(
                              "px-1.5 py-0.5 text-[11px] font-mono font-semibold tabular-nums rounded-lozenge",
                              active
                                ? "bg-primary/15 text-primary"
                                : "bg-sunken text-secondary border border-border"
                            )}
                          >
                            {item.badge}
                          </span>
                        )}
                      </>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Tenant Workspace Card */}
        <div className="p-2.5 border-t border-border bg-sunken/40 shrink-0">
          {isCollapsed ? (
            <Link
              href="/dashboard"
              title="Open Tenant workspace"
              className="w-full h-10 rounded-button-sm bg-surface border border-border hover:border-primary/40 flex items-center justify-center text-secondary hover:text-primary transition-colors shadow-subtle"
              aria-label="Open Tenant workspace"
            >
              <ArrowUpRight className="w-4 h-4" />
            </Link>
          ) : (
            <Link
              href="/dashboard"
              onClick={isMobile ? onCloseMobile : undefined}
              className="block p-3 rounded-card bg-surface border border-border hover:border-primary/40 shadow-card transition-all group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-default group-hover:text-primary transition-colors">
                  Tenant workspace
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-muted group-hover:text-primary transition-colors shrink-0" />
              </div>
              <p className="text-[11px] text-muted mt-0.5 truncate">
                Switch to CMDB tenant app
              </p>
            </Link>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Fixed/Collapsible Sidebar */}
      <aside
        className={cn(
          "hidden lg:block shrink-0 transition-all duration-200 ease-in-out",
          collapsed ? "w-16" : "w-64"
        )}
      >
        <div
          className={cn(
            "fixed top-0 bottom-0 left-0 z-30 transition-all duration-200 ease-in-out",
            collapsed ? "w-16" : "w-64"
          )}
        >
          {renderSidebarContent(false)}
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[85vw] h-full z-10 shadow-dropdown">
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      <PlatformCommandPalette
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
      />
    </>
  );
}
