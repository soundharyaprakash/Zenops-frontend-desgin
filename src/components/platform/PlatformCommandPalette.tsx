"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CreditCard,
  FileSearch,
  FileText,
  Layers,
  LifeBuoy,
  Search,
  X,
} from "lucide-react";
import { Lozenge } from "@/components/ui/Lozenge";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import { usePlatformPlans } from "@/lib/platform/plans-store";
import { useSupport } from "@/lib/platform/support-store";
import { useInvoices } from "@/lib/platform/invoices-store";
import { usePlatformAudit } from "@/lib/platform/platform-audit-store";
import { getInvoiceTotal } from "@/lib/platform/invoice-helpers";
import { PLAN_ORDER } from "@/lib/platform/plans";
import { cn } from "@/lib/utils";

interface PlatformCommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

interface SearchHit {
  id: string;
  group: "Pages" | "Tenants" | "Plans & Features" | "Support" | "Invoices" | "Audit";
  title: string;
  subtitle: string;
  badge?: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PLATFORM_PAGES: SearchHit[] = [
  {
    id: "page-tenants",
    group: "Pages",
    title: "Tenants",
    subtitle: "Manage customer organizations, quotas, and status",
    href: "/platform/tenants",
    icon: Building2,
  },
  {
    id: "page-plans",
    group: "Pages",
    title: "Plans & catalog",
    subtitle: "Subscription tiers, pricing, and feature entitlements",
    href: "/platform/plans",
    icon: Layers,
  },
  {
    id: "page-support",
    group: "Pages",
    title: "Support tools",
    subtitle: "Access requests, role escalations, and active sessions",
    href: "/platform/support",
    icon: LifeBuoy,
  },
  {
    id: "page-billing",
    group: "Pages",
    title: "Billing",
    subtitle: "MRR/ARR analytics, collections, subscriptions, and invoices",
    href: "/platform/billing",
    icon: CreditCard,
  },
  {
    id: "page-audit",
    group: "Pages",
    title: "Platform audit",
    subtitle: "Immutable control-plane activity and state diffs",
    href: "/platform/audit",
    icon: FileSearch,
  },
];

export function PlatformCommandPalette({
  isOpen,
  onClose,
}: PlatformCommandPaletteProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  const { tenants } = usePlatformTenants();
  const { plans, features } = usePlatformPlans();
  const { requests, sessions } = useSupport();
  const { invoices } = useInvoices();
  const { events } = usePlatformAudit();

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [isOpen]);

  const results = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return [
        ...PLATFORM_PAGES,
        ...tenants.slice(0, 4).map((t) => ({
          id: `t-${t.id}`,
          group: "Tenants" as const,
          title: t.name,
          subtitle: `${t.subdomain}.zenops.io · ${t.id}`,
          badge: t.status,
          href: `/platform/tenants/${t.id}`,
          icon: Building2,
        })),
      ];
    }

    const hits: SearchHit[] = [];

    // 1. Platform Pages
    PLATFORM_PAGES.forEach((p) => {
      if (`${p.title} ${p.subtitle}`.toLowerCase().includes(q)) {
        hits.push(p);
      }
    });

    // 2. Tenants
    tenants.forEach((t) => {
      const hay = `${t.id} ${t.name} ${t.subdomain} ${t.adminName} ${t.adminEmail} ${t.plan} ${t.status}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({
          id: `tenant-${t.id}`,
          group: "Tenants",
          title: t.name,
          subtitle: `${t.subdomain}.zenops.io · ${t.adminName} · ${t.id}`,
          badge: t.status,
          href: `/platform/tenants/${t.id}`,
          icon: Building2,
        });
      }
    });

    // 3. Plans & Catalog Features
    PLAN_ORDER.forEach((planId) => {
      const p = plans[planId];
      if (`${p.name} ${p.tagline} ${p.id}`.toLowerCase().includes(q)) {
        hits.push({
          id: `plan-${p.id}`,
          group: "Plans & Features",
          title: p.name,
          subtitle: `${p.ciLimit.toLocaleString()} CIs · $${p.priceMonthlyUsd}/mo`,
          badge: "Plan",
          href: "/platform/plans",
          icon: Layers,
        });
      }
    });
    features.forEach((f) => {
      if (`${f.name} ${f.category} ${f.description}`.toLowerCase().includes(q)) {
        hits.push({
          id: `feat-${f.id}`,
          group: "Plans & Features",
          title: f.name,
          subtitle: `${f.category} · ${f.description}`,
          badge: "Feature",
          href: "/platform/plans",
          icon: Layers,
        });
      }
    });

    // 4. Support Requests & Sessions
    requests.forEach((r) => {
      const hay = `${r.id} ${r.requesterName} ${r.requesterEmail} ${r.reason} ${r.type} ${r.status}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({
          id: `sup-req-${r.id}`,
          group: "Support",
          title: `${r.id} · ${r.requesterName}`,
          subtitle: r.reason,
          badge: r.status,
          href: "/platform/support",
          icon: LifeBuoy,
        });
      }
    });
    sessions.forEach((s) => {
      const hay = `${s.id} ${s.reason} ${s.scope} ${s.status} ${s.startedBy}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({
          id: `sup-ses-${s.id}`,
          group: "Support",
          title: `Session ${s.id} (${s.scope})`,
          subtitle: s.reason,
          badge: s.status,
          href: "/platform/support",
          icon: LifeBuoy,
        });
      }
    });

    // 5. Invoices
    invoices.forEach((inv) => {
      const hay = `${inv.id} ${inv.tenantName} ${inv.period} ${inv.status} ${inv.currency}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({
          id: `inv-${inv.id}`,
          group: "Invoices",
          title: `${inv.id} · ${inv.tenantName}`,
          subtitle: `Period ${inv.period} · ${getInvoiceTotal(inv).toLocaleString()} ${inv.currency}`,
          badge: inv.status,
          href: "/platform/billing",
          icon: FileText,
        });
      }
    });

    // 6. Platform Audit Events
    events.forEach((evt) => {
      const hay = `${evt.id} ${evt.actor} ${evt.action} ${evt.summary} ${evt.target} ${evt.module} ${evt.severity}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({
          id: `aud-${evt.id}`,
          group: "Audit",
          title: evt.summary,
          subtitle: `${evt.actor} · ${evt.action} · ${evt.id}`,
          badge: evt.severity,
          href: "/platform/audit",
          icon: FileSearch,
        });
      }
    });

    return hits.slice(0, 24);
  }, [query, tenants, plans, features, requests, sessions, invoices, events]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [results.length, query]);

  if (!isOpen) return null;

  const navigateToHit = (hit: SearchHit) => {
    onClose();
    router.push(hit.href);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => (results.length > 0 ? (i + 1) % results.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) =>
        results.length > 0 ? (i - 1 + results.length) % results.length : 0
      );
    } else if (e.key === "Enter" && results[selectedIndex]) {
      e.preventDefault();
      navigateToHit(results[selectedIndex]);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-start justify-center pt-[10vh] px-4">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Platform Admin Global Search"
        onKeyDown={handleKeyDown}
        className="relative z-10 w-full max-w-xl rounded-card bg-surface border border-border shadow-dropdown overflow-hidden"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 px-4 h-12 border-b border-border">
          <Search className="w-4 h-4 text-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Platform Admin: tenants, plans, support, invoices, audit..."
            className="flex-1 bg-transparent text-sm text-default placeholder:text-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-muted hover:text-default hover:bg-sunken"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[56vh] overflow-y-auto p-2 space-y-1">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted">
              No Platform Admin records match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            results.map((hit, idx) => {
              const Icon = hit.icon;
              const active = idx === selectedIndex;
              return (
                <button
                  key={hit.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => navigateToHit(hit)}
                  className={cn(
                    "w-full text-left px-3 py-2.5 rounded-button-sm flex items-center justify-between gap-3 transition-colors",
                    active ? "bg-selected" : "hover:bg-sunken/60"
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-button-sm bg-sunken border border-border flex items-center justify-center shrink-0 text-primary">
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-default truncate">
                          {hit.title}
                        </span>
                        <span className="text-[10px] font-mono uppercase text-muted">
                          {hit.group}
                        </span>
                      </div>
                      <p className="text-[11px] text-secondary truncate">
                        {hit.subtitle}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {hit.badge && (
                      <Lozenge appearance="subtle" variant="neutral" size="sm">
                        {hit.badge}
                      </Lozenge>
                    )}
                    <ArrowRight className="w-3.5 h-3.5 text-muted" />
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t border-border bg-sunken/40 flex items-center justify-between text-[11px] text-muted">
          <span>Platform Control Plane Search (Admin-only)</span>
          <span className="font-mono">↑↓ navigate · ↵ open · Esc close</span>
        </div>
      </div>
    </div>
  );
}
