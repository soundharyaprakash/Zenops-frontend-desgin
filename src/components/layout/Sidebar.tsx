"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Boxes,
  Network,
  Radio,
  GitMerge,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  History,
  ChevronLeft,
  ChevronRight,
  Briefcase,
  Layers,
  Terminal,
  Settings,
  Sliders,
  Shield,
  Lock,
  ChevronDown,
  Sparkles,
  User,
  X,
  MapPin,
} from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { Lozenge } from "@/components/ui/Lozenge";
import { useCMDB } from "@/context/cmdb-context";
import { useDataQualityCounts } from "@/lib/governance/useDataQualityCounts";
import { usePermission } from "@/components/rbac/usePermission";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { cn } from "@/lib/utils";

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface NavItem {
  name: string;
  href: string;
  icon: any;
  active: boolean;
  highlight?: boolean;
  badge?: number | string;
  badgeVariant?: "success" | "warning" | "danger" | "info" | "neutral";
}

interface NavSection {
  title: string;
  items: NavItem[];
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
}: SidebarProps) {
  const rawPathname = usePathname();
  const pathname = rawPathname || "";
  const { discoverySources, activeTenant, session, approvalRequests, userRole, entitlements } = useCMDB();
  const [advancedExpanded, setAdvancedExpanded] = useState(false);

  const { allowed: hasAttestView } = usePermission(PERMISSIONS.ATTESTATION_VIEW);
  const { allowed: hasAttestManage } = usePermission(PERMISSIONS.ATTESTATION_MANAGE);
  const { allowed: hasAttestApprove } = usePermission(PERMISSIONS.ATTESTATION_APPROVE);
  const { allowed: hasCiView } = usePermission(PERMISSIONS.CI_VIEW);
  const { allowed: hasCiMerge } = usePermission(PERMISSIONS.CI_MERGE);
  const { allowed: hasTaskApprove } = usePermission(PERMISSIONS.TASK_APPROVE);
  const { allowed: hasLocationView } = usePermission(PERMISSIONS.LOCATION_VIEW);
  const { allowed: hasDiscoveryConfigure } = usePermission(PERMISSIONS.DISCOVERY_CONFIGURE);
  const { allowed: hasStagingWrite } = usePermission(PERMISSIONS.STAGING_WRITE);
  const { allowed: hasRulesEdit } = usePermission(PERMISSIONS.RULES_EDIT);
  const { allowed: hasRulesApprove } = usePermission(PERMISSIONS.RULES_APPROVE);
  const { allowed: hasAuditView } = usePermission(PERMISSIONS.AUDIT_VIEW);
  const { allowed: hasRolesDefine } = usePermission(PERMISSIONS.ROLES_DEFINE);
  const { allowed: hasRolesAssign } = usePermission(PERMISSIONS.ROLES_ASSIGN);
  const { allowed: hasSecurityPolicyEdit } = usePermission(PERMISSIONS.SECURITY_POLICY_EDIT);

  const isExecutive =
    String(userRole).toLowerCase().includes("executive") ||
    String(userRole).toLowerCase().includes("viewer");
  const canSeeAttestationNav =
    Boolean(session) &&
    !isExecutive &&
    entitlements.isEnabled("attestation") &&
    (hasAttestView || hasAttestManage || hasAttestApprove);
  const canSeeApprovalsNav =
    Boolean(session) &&
    !isExecutive &&
    hasCiView &&
    (hasTaskApprove || hasCiMerge || hasRulesApprove);
  const canSeeDiscoveryNav =
    !isExecutive &&
    (hasDiscoveryConfigure || hasStagingWrite) &&
    (entitlements.isEnabled("discovery.connectors") || entitlements.isEnabled("ire.staging") || entitlements.isEnabled("ire.console"));
  const canSeeRulesNav =
    !isExecutive &&
    (hasRulesEdit || hasRulesApprove) &&
    entitlements.isEnabled("reconciliation.rules");
  const canSeeAdminSettings = !isExecutive && (hasRolesDefine || hasRulesEdit || hasSecurityPolicyEdit);
  const canSeeSecurityNav =
    !isExecutive &&
    (hasRolesDefine || hasRolesAssign || hasSecurityPolicyEdit || hasAuditView) &&
    entitlements.isEnabled("security.rbac");

  const pendingApprovalsCount = approvalRequests.filter((r) => r.status === "Pending").length;
  const { openCount: openDQCount } = useDataQualityCounts();
  const activeSourcesCount = discoverySources.filter((s) => s.status === "Active").length;

  // Role-scoped Grouped Navigation Structure
  const navSections: NavSection[] = [
    {
      title: "Overview",
      items: [
        ...(!isExecutive
          ? [
              {
                name: "Getting Started",
                href: "/getting-started",
                icon: Sparkles,
                active: pathname === "/getting-started",
                highlight: true,
              },
            ]
          : []),
        {
          name: "CMDB Dashboard",
          href: "/dashboard",
          icon: LayoutDashboard,
          active: pathname === "/dashboard" || pathname === "/",
        },
        ...(!isExecutive
          ? [
              {
                name: "User Profile",
                href: "/profile",
                icon: User,
                active: pathname === "/profile",
              },
            ]
          : []),
      ],
    },
    ...(hasCiView && !isExecutive
      ? [
          {
            title: "Asset & Service Registry",
            items: [
              {
                name: "Configuration Items",
                href: "/cis",
                icon: Boxes,
                active: pathname.startsWith("/cis"),
              },
              {
                name: "Business Services",
                href: "/services",
                icon: Briefcase,
                active: pathname.startsWith("/services"),
              },
              {
                name: "Relationships & Graph",
                href: "/relationships",
                icon: Network,
                active: pathname === "/relationships",
              },
            ],
          },
        ]
      : []),
    ...(canSeeDiscoveryNav || canSeeRulesNav
      ? [
          {
            title: "Discovery & Reconciliation",
            items: [
              ...(canSeeDiscoveryNav && entitlements.isEnabled("discovery.connectors")
                ? [
                    {
                      name: "Discovery Sources",
                      href: "/discovery-sources",
                      icon: Radio,
                      active: pathname.startsWith("/discovery-sources"),
                      badge: activeSourcesCount,
                      badgeVariant: "success" as const,
                    },
                  ]
                : []),
              ...(canSeeRulesNav
                ? [
                    {
                      name: "Reconciliation Rules",
                      href: "/reconciliation-rules",
                      icon: GitMerge,
                      active: pathname.startsWith("/reconciliation-rules"),
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
    ...((hasCiView && !isExecutive) || hasAuditView
      ? [
          {
            title: "Governance & Attestation",
            items: [
              ...(hasCiView && !isExecutive
                ? [
                    {
                      name: "Data Quality Tasks",
                      href: "/data-quality",
                      icon: ShieldCheck,
                      active: pathname.startsWith("/data-quality"),
                      badge: openDQCount > 0 ? openDQCount : undefined,
                      badgeVariant: "warning" as const,
                    },
                  ]
                : []),
              ...(canSeeAttestationNav
                ? [
                    {
                      name: "Attestation Campaigns",
                      href: "/attestation-campaigns",
                      icon: CheckCircle2,
                      active: pathname.startsWith("/attestation-campaigns"),
                    },
                  ]
                : []),
              ...(canSeeApprovalsNav
                ? [
                    {
                      name: "Pending Approvals",
                      href: "/approvals",
                      icon: ShieldAlert,
                      active: pathname.startsWith("/approvals"),
                      badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
                      badgeVariant: "warning" as const,
                    },
                  ]
                : []),
              ...(hasAuditView && !isExecutive && entitlements.isEnabled("audit.history")
                ? [
                    {
                      name: "Audit History",
                      href: "/audit-history",
                      icon: History,
                      active: pathname.startsWith("/audit-history"),
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
  ];

  // Advanced Tools Group (Role-scoped)
  const advancedItems = [
    ...(canSeeDiscoveryNav && entitlements.isEnabled("ire.staging")
      ? [
          {
            name: "Raw Discovery Staging",
            href: "/staging",
            icon: Layers,
            active: pathname.startsWith("/staging"),
          },
        ]
      : []),
    ...(canSeeDiscoveryNav && entitlements.isEnabled("ire.console")
      ? [
          {
            name: "IRE Test Console",
            href: "/ire-console",
            icon: Terminal,
            active: pathname.startsWith("/ire-console"),
          },
        ]
      : []),
    ...(canSeeAdminSettings
      ? [
          {
            name: "General Settings",
            href: "/settings/general",
            icon: Sliders,
            active: pathname.startsWith("/settings/general"),
          },
          {
            name: "Class Hierarchy Designer",
            href: "/settings/classes",
            icon: Settings,
            active: pathname.startsWith("/settings/classes"),
          },
          {
            name: "Trust Score Weights",
            href: "/settings/trust-score",
            icon: Sliders,
            active: pathname.startsWith("/settings/trust-score"),
          },
        ]
      : []),
    ...(hasLocationView && !isExecutive
      ? [
          {
            name: "Locations",
            href: "/settings/locations",
            icon: MapPin,
            active: pathname.startsWith("/settings/locations"),
          },
        ]
      : []),
    ...(canSeeSecurityNav
      ? [
          {
            name: "Security & Access",
            href: "/settings/security/roles",
            icon: Shield,
            active: pathname.startsWith("/settings/security"),
          },
          {
            name: "RBAC Permissions Matrix",
            href: "/settings/security/matrix",
            icon: ShieldCheck,
            active: pathname === "/settings/security/matrix",
          },
        ]
      : []),
    {
      name: "Plan & Add-ons",
      href: "/plan-addons",
      icon: Sparkles,
      active: pathname.startsWith("/plan-addons"),
    },
  ];

  const isAnyAdvancedActive = advancedItems.some((item) => item.active);

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={cn(
          "fixed top-0 bottom-0 left-0 z-50 flex flex-col bg-surface border-r border-border transition-all duration-200 ease-in-out shadow-subtle select-none text-default w-72 max-w-[85vw]",
          collapsed ? "lg:w-16" : "lg:w-64 xl:w-72",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
      >
        {/* Top Logo Header */}
        <div className="h-14 flex items-center justify-between gap-1.5 px-3 py-2 border-b border-border bg-surface transition-colors">
          <div className="flex-1 min-w-0">
            <div className="lg:hidden">
              <Logo collapsed={false} size="sm" />
            </div>
            <div className="hidden lg:block">
              <Logo collapsed={collapsed} size="sm" />
            </div>
          </div>
          {/* Mobile Close Button */}
          {mobileOpen && (
            <button
              onClick={onCloseMobile}
              className="flex lg:hidden p-1.5 rounded-button text-muted hover:text-default hover:bg-sunken transition-colors flex-shrink-0"
              aria-label="Close Navigation"
            >
              <X className="w-5 h-5" />
            </button>
          )}
          {!collapsed && (
            <button
              onClick={onToggleCollapse}
              className="hidden lg:flex p-1 rounded-button text-muted hover:text-default hover:bg-sunken transition-colors flex-shrink-0"
              title="Collapse Sidebar"
              aria-label="Collapse Sidebar"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Collapsed Expand Trigger */}
        {collapsed && (
          <div className="hidden lg:flex justify-center py-2 border-b border-border bg-surface">
            <button
              onClick={onToggleCollapse}
              className="p-1 rounded-button text-muted hover:text-default hover:bg-sunken transition-colors"
              title="Expand Sidebar"
              aria-label="Expand Sidebar"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Current Tenant Isolation Banner (Below Logo) */}
        <div className="p-2.5 border-b border-border bg-sunken/40">
          {!collapsed ? (
            <div className="p-2 rounded-md bg-surface border border-border flex items-center gap-2.5 shadow-2xs">
              <div className="w-7 h-7 rounded bg-sunken flex items-center justify-center text-primary flex-shrink-0">
                <Lock className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-default truncate leading-tight">
                  {activeTenant}
                </p>
                <p className="text-[11px] text-muted flex items-center gap-1.5 mt-0.5 leading-none">
                  <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                  Tenant Isolated
                </p>
              </div>
            </div>
          ) : (
            <div className="flex justify-center">
              <div
                className="w-8 h-8 rounded-md bg-surface border border-border flex items-center justify-center text-primary shadow-2xs"
                title={`Tenant Isolation Active: ${activeTenant}`}
              >
                <Lock className="w-4 h-4" />
              </div>
            </div>
          )}
        </div>

        {/* Navigation Content */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-4">
          {navSections.map((section, sIdx) => (
            <div key={sIdx} className="space-y-0.5">
              <div className={cn("px-3 py-1.5", collapsed && "lg:hidden")}>
                <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                  {section.title}
                </span>
              </div>

              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    onClick={onCloseMobile}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-150 group relative active:scale-[0.99]",
                      item.active
                        ? "bg-selected text-primary font-semibold shadow-2xs"
                        : "text-secondary hover:text-default hover:bg-sunken",
                      item.highlight && !item.active && "text-brand-blue font-semibold",
                      collapsed && "lg:justify-center lg:px-0 lg:py-2.5"
                    )}
                    title={collapsed ? item.name : undefined}
                  >
                    {/* Active Indicator Accent Bar */}
                    {item.active && (
                      <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-primary rounded-r" />
                    )}

                    <Icon
                      className={cn(
                        "w-4 h-4 flex-shrink-0 transition-all duration-200 group-hover:scale-110",
                        item.active
                          ? "text-primary"
                          : item.highlight
                          ? "text-brand-blue"
                          : "text-muted group-hover:text-default"
                      )}
                    />

                    <span
                      className={cn(
                        "truncate flex-1 tracking-tight leading-none",
                        collapsed && "lg:hidden"
                      )}
                    >
                      {item.name}
                    </span>

                    {item.badge !== undefined && (
                      <span className={cn(collapsed && "lg:hidden")}>
                        <Lozenge variant={item.badgeVariant} size="sm">
                          {item.badge}
                        </Lozenge>
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}

          {/* Advanced Group (Collapsible for Startup Simplicity) */}
          {advancedItems.length > 0 && (
          <div className="pt-2 border-t border-border/60 space-y-0.5">
            <button
              type="button"
              onClick={() => setAdvancedExpanded(!advancedExpanded)}
              className={cn(
                "w-full flex items-center justify-between px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted hover:text-default transition-colors",
                collapsed && "lg:hidden"
              )}
            >
              <span>Advanced CMDB Modules</span>
              <ChevronDown
                className={cn(
                  "w-3.5 h-3.5 transition-transform",
                  (advancedExpanded || isAnyAdvancedActive) && "transform rotate-180"
                )}
              />
            </button>

            {(advancedExpanded || isAnyAdvancedActive || collapsed) && (
              <div className="space-y-0.5 animate-in fade-in duration-100">
                {advancedItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.name}
                      href={item.href}
                      onClick={onCloseMobile}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors group relative",
                        item.active
                          ? "bg-selected text-primary font-semibold shadow-2xs"
                          : "text-secondary hover:text-default hover:bg-sunken",
                        collapsed && "lg:justify-center lg:px-0 lg:py-2.5"
                      )}
                      title={collapsed ? item.name : undefined}
                    >
                      {item.active && (
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-primary rounded-r" />
                      )}

                      <Icon
                        className={cn(
                          "w-4 h-4 flex-shrink-0 transition-colors",
                          item.active ? "text-primary" : "text-muted group-hover:text-default"
                        )}
                      />

                      <span
                        className={cn(
                          "truncate flex-1 tracking-tight leading-none",
                          collapsed && "lg:hidden"
                        )}
                      >
                        {item.name}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
          )}
        </nav>
      </aside>
    </>
  );
}
