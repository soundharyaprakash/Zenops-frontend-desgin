"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import * as HoverCard from "@radix-ui/react-hover-card";
import {
  AppWindow,
  ArrowRight,
  Briefcase,
  Cloud,
  Database,
  HardDrive,
  Layers,
  MapPin,
  Network,
  Package,
  Radio,
  Server,
  ShieldCheck,
} from "lucide-react";
import { CIItem } from "@/types/cmdb";
import { useCMDB } from "@/context/cmdb-context";
import { CriticalityBadge, Lozenge } from "@/components/ui/Lozenge";
import { cn } from "@/lib/utils";
import { useTimezone } from "@/lib/timezone/timezone-context";
import {
  getLocationDisplayName,
  getLocationFullPath,
  resolveCILocation,
} from "@/lib/cmdb/locations";

/**
 * Formats an ISO timestamp as a human-friendly relative duration
 * (e.g. "2 hours ago", "5 minutes ago", "3 days ago"), returning "—" if missing/invalid.
 */
export function formatRelativeTime(
  isoString?: string | null,
  nowMs: number = Date.now()
): string {
  if (!isoString) return "—";
  const parsed = new Date(isoString);
  if (isNaN(parsed.getTime())) return "—";

  const diffSeconds = Math.floor((nowMs - parsed.getTime()) / 1000);
  if (diffSeconds < 0) return "Just now";
  if (diffSeconds < 60) return "Just now";

  const mins = Math.floor(diffSeconds / 60);
  if (mins < 60) return `${mins} ${mins === 1 ? "minute" : "minutes"} ago`;

  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ${days === 1 ? "day" : "days"} ago`;

  const months = Math.floor(days / 30);
  if (months < 12) return `${months} ${months === 1 ? "month" : "months"} ago`;

  const years = Math.floor(days / 365);
  return `${years} ${years === 1 ? "year" : "years"} ago`;
}

export function CIClassIcon({
  ciClass,
  className,
}: {
  ciClass?: string;
  className?: string;
}) {
  const base = cn("w-3.5 h-3.5 flex-shrink-0", className);
  switch (ciClass) {
    case "Server/VM":
      return <Server className={cn(base, "text-primary")} />;
    case "Database":
      return <Database className={cn(base, "text-success")} />;
    case "Container/Pod":
      return <Layers className={cn(base, "text-brand-cyan")} />;
    case "Network Device":
    case "Network":
      return <Radio className={cn(base, "text-warning")} />;
    case "Security Devices":
      return <ShieldCheck className={cn(base, "text-warning")} />;
    case "Cloud Resource":
      return <Cloud className={cn(base, "text-brand-blue")} />;
    case "Application":
      return <AppWindow className={cn(base, "text-info")} />;
    case "SaaS Subscription":
      return <Package className={cn(base, "text-discovery")} />;
    case "Business Service":
    case "Service Offering":
      return <Briefcase className={cn(base, "text-success")} />;
    case "Storage":
      return <HardDrive className={cn(base, "text-warning")} />;
    default:
      return <Server className={cn(base, "text-text-muted")} />;
  }
}

export function EnvBadge({
  environment,
  className,
}: {
  environment?: string | null;
  className?: string;
}) {
  if (!environment || !environment.trim()) {
    return <span className="text-xs text-text-muted">—</span>;
  }

  const norm = environment.trim().toLowerCase();
  let toneClasses =
    "bg-neutral-bg text-neutral border border-border/60 dark:border-white/10";

  if (norm.includes("prod")) {
    toneClasses =
      "bg-slate-800 text-slate-100 border border-slate-700/70 dark:bg-slate-200 dark:text-slate-900 dark:border-white/20";
  } else if (norm.includes("stag")) {
    toneClasses = "bg-warning-bg text-warning border border-warning/30";
  } else if (norm.includes("dev")) {
    toneClasses = "bg-info-bg text-info border border-info/30";
  } else if (norm === "dr" || norm.includes("disaster") || norm.includes("dr /")) {
    toneClasses = "bg-discovery-bg text-discovery border border-discovery/30";
  }

  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-lozenge text-[10.5px] font-bold uppercase tracking-wider leading-none whitespace-nowrap",
        toneClasses,
        className
      )}
    >
      {environment}
    </span>
  );
}

export function StatusBadge({
  status,
  className,
}: {
  status?: string | null;
  className?: string;
}) {
  if (!status || !status.trim()) {
    return <span className="text-xs text-text-muted">—</span>;
  }

  const norm = status.trim().toLowerCase();
  let badgeClasses = "bg-neutral-bg text-neutral border border-border/60";
  let dotClasses = "bg-neutral";

  if (norm.includes("operation") && !norm.includes("non")) {
    badgeClasses = "bg-success-bg text-success border border-success/25";
    dotClasses = "bg-success";
  } else if (
    norm.includes("non") ||
    norm.includes("offline") ||
    norm.includes("failed")
  ) {
    badgeClasses = "bg-danger-bg text-danger border border-danger/25";
    dotClasses = "bg-danger";
  } else if (norm.includes("degraded") || norm.includes("maint")) {
    badgeClasses = "bg-warning-bg text-warning border border-warning/30";
    dotClasses = "bg-warning";
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lozenge text-[10.5px] font-bold uppercase tracking-wider leading-none whitespace-nowrap",
        badgeClasses,
        className
      )}
    >
      <span className={cn("w-1.5 h-1.5 rounded-full flex-shrink-0", dotClasses)} aria-hidden="true" />
      {status}
    </span>
  );
}

function getOwnerInitials(owner?: string | null): string {
  if (!owner || !owner.trim() || owner.toLowerCase() === "unassigned") return "—";
  const cleaned = owner.replace(/\([^)]*\)/g, "").trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export interface CIHoverCardProps {
  ci: CIItem;
  children: React.ReactElement;
  isScrolling?: boolean;
  disabled?: boolean;
}

export function CIHoverCard({
  ci,
  children,
  isScrolling = false,
  disabled = false,
}: CIHoverCardProps) {
  const { formatDateTime } = useTimezone();
  const [open, setOpen] = useState(false);
  const [isTouchOnly, setIsTouchOnly] = useState(false);
  const lastInputTouchRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const hoverNone = window.matchMedia("(hover: none)").matches;
    const coarseOnly =
      window.matchMedia("(pointer: coarse)").matches &&
      !window.matchMedia("(any-pointer: fine)").matches;
    setIsTouchOnly(hoverNone || coarseOnly);
  }, []);

  // Immediately dismiss if user begins scrolling quickly
  useEffect(() => {
    if (isScrolling && open) {
      setOpen(false);
    }
  }, [isScrolling, open]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen && (disabled || isTouchOnly || isScrolling || lastInputTouchRef.current)) {
      return;
    }
    setOpen(nextOpen);
  };

  const { locations } = useCMDB();
  const locationsById = useMemo(
    () => new Map(locations.map((l) => [l.id, l])),
    [locations]
  );

  const ipAddress =
    ci.ip_address ||
    ci.identificationKeys?.ipAddress ||
    (typeof ci.attributes?.ipAddress === "string" ? ci.attributes.ipAddress : undefined);
  const resolvedLoc = resolveCILocation(ci, locationsById);
  const location = resolvedLoc
    ? `${getLocationDisplayName(ci, "Unassigned", locationsById)}${ci.exactPosition ? ` (${ci.exactPosition})` : ""}`
    : undefined;
  const locationPath = resolvedLoc
    ? getLocationFullPath(ci, "Unassigned", locationsById)
    : undefined;
  const topComplianceTags = Array.isArray(ci.complianceFlags)
    ? ci.complianceFlags.filter(Boolean).slice(0, 2)
    : [];
  const attestationStatus = ci.attestationStatus;

  const hasOptionalDetails = Boolean(
    ipAddress || location || topComplianceTags.length > 0 || attestationStatus
  );

  const ownerDisplay = ci.owner?.trim() || "—";
  const ownerInitials = getOwnerInitials(ci.owner);

  return (
    <HoverCard.Root
      open={open}
      onOpenChange={handleOpenChange}
      openDelay={300}
      closeDelay={100}
    >
      <HoverCard.Trigger
        asChild
        onPointerDown={(e) => {
          lastInputTouchRef.current = e.pointerType === "touch";
        }}
        onPointerEnter={(e) => {
          lastInputTouchRef.current = e.pointerType === "touch";
        }}
        onTouchStart={() => {
          lastInputTouchRef.current = true;
        }}
      >
        {children}
      </HoverCard.Trigger>

      <HoverCard.Portal>
        <HoverCard.Content
          side="right"
          align="start"
          sideOffset={10}
          collisionPadding={16}
          avoidCollisions
          className={cn(
            "ci-hovercard-content z-[70] w-[320px] max-w-[calc(100vw-24px)] rounded-[12px]",
            "bg-[var(--overlay)] text-text-default p-3.5 shadow-dropdown",
            "border border-border-strong dark:ring-1 dark:ring-white/10",
            "focus:outline-none origin-[var(--radix-hover-card-content-transform-origin)]"
          )}
        >
          {/* 1. Header: CI Name (bold), CI ID (mono, muted), Class + Icon */}
          <div className="pb-2.5 border-b border-border/70 dark:border-white/10 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-text-default leading-snug break-words">
                  {ci.name || "—"}
                </p>
                <p className="font-mono text-[11px] text-text-muted mt-0.5">
                  {ci.id || "—"}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sunken text-[11px] font-medium text-text-secondary border border-border/60 dark:border-white/10 flex-shrink-0">
                <CIClassIcon ciClass={ci.ciClass} />
                <span>{ci.ciClass || "—"}</span>
              </span>
            </div>
          </div>

          {/* 2–5. Environment, Operational Status, Lifecycle Status, Criticality */}
          <div className="py-2.5 space-y-2 border-b border-border/70 dark:border-white/10 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-text-muted">Environment</span>
              <EnvBadge environment={ci.environment} />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-text-muted">Operational Status</span>
              <StatusBadge status={ci.operationalStatus} />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-text-muted">Lifecycle Status</span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-sunken text-text-secondary border border-border/60 dark:border-white/10 text-[11px] font-medium">
                {ci.lifecycleStatus || "—"}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-text-muted">Criticality</span>
              {ci.businessCriticality ? (
                <CriticalityBadge tier={ci.businessCriticality} size="xs" />
              ) : (
                <span className="text-xs text-text-muted">—</span>
              )}
            </div>
          </div>

          {/* 6. Owner */}
          <div className="py-2.5 border-b border-border/70 dark:border-white/10 flex items-center justify-between gap-2">
            <span className="text-[11px] text-text-muted flex-shrink-0">Owner</span>
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-5 h-5 rounded-full bg-primary/10 border border-primary/25 text-primary flex items-center justify-center text-[10px] font-bold flex-shrink-0">
                {ownerInitials}
              </div>
              <span className="text-xs font-medium text-text-default truncate">
                {ownerDisplay}
              </span>
            </div>
          </div>

          {/* 7. Discovery details */}
          <div className="py-2.5 space-y-1.5 border-b border-border/70 dark:border-white/10 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-text-muted">Discovery Source</span>
              <span className="text-xs font-medium text-text-default truncate max-w-[175px]">
                {ci.discoverySource || "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-text-muted">First Discovered</span>
              <span className="font-mono text-[11px] text-text-secondary">
                {ci.firstDiscovered ? formatDateTime(ci.firstDiscovered, { style: "date" }) : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-text-muted">Last Seen</span>
              {ci.lastDiscovered ? (
                <span
                  title={formatDateTime(ci.lastDiscovered)}
                  className="font-mono text-[11px] text-text-default underline decoration-dotted decoration-text-muted/60 underline-offset-2 cursor-help"
                >
                  {formatRelativeTime(ci.lastDiscovered)}
                </span>
              ) : (
                <span className="font-mono text-[11px] text-text-muted">—</span>
              )}
            </div>
          </div>

          {/* 8. Optional (only if data exists) */}
          {hasOptionalDetails && (
            <div className="py-2.5 space-y-1.5 border-b border-border/70 dark:border-white/10 text-xs">
              {ipAddress && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-text-muted inline-flex items-center gap-1">
                    <Network className="w-3 h-3" /> IP Address
                  </span>
                  <span className="font-mono text-[11px] text-text-default">
                    {ipAddress}
                  </span>
                </div>
              )}

              {location && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-text-muted inline-flex items-center gap-1 flex-shrink-0">
                    <MapPin className="w-3 h-3" /> Location
                  </span>
                  <span
                    title={locationPath}
                    className="text-[11px] text-text-secondary truncate max-w-[180px]"
                  >
                    {location}
                  </span>
                </div>
              )}

              {(topComplianceTags.length > 0 || attestationStatus) && (
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  {topComplianceTags.map((tag) => (
                    <Lozenge key={tag} variant="info" appearance="subtle" size="xs">
                      <ShieldCheck className="w-2.5 h-2.5" />
                      {tag}
                    </Lozenge>
                  ))}
                  {attestationStatus && (
                    <Lozenge
                      variant={
                        attestationStatus === "Confirmed"
                          ? "success"
                          : attestationStatus === "Changed"
                          ? "warning"
                          : attestationStatus === "Retire Requested"
                          ? "danger"
                          : "neutral"
                      }
                      appearance="subtle"
                      size="xs"
                    >
                      {attestationStatus}
                    </Lozenge>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 9. Footer */}
          <div className="pt-2.5 flex items-center justify-between gap-2">
            <span className="text-[11px] text-text-muted">Click row to open</span>
            <Link
              href={`/cis/${ci.id}`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary-hover hover:underline transition-colors"
            >
              View CI 360
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <HoverCard.Arrow className="fill-[var(--overlay)]" width={12} height={6} />
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}
