"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { useCMDB } from "@/context/cmdb-context";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import { resolveTenantDisplay } from "@/lib/platform/tenant-resolve";
import type { PlatformAuditEvent } from "@/lib/platform/platform-audit-store";
import { getSeverityBadgeProps } from "./AuditFeed";

interface AuditDetailDrawerProps {
  event: PlatformAuditEvent | null;
  onClose: () => void;
}

export function AuditDetailDrawer({ event, onClose }: AuditDetailDrawerProps) {
  const { showToast } = useCMDB();
  const { formatDateTime } = useTimezone();
  const { tenants } = usePlatformTenants();

  const [mounted, setMounted] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setCopied(false);
  }, [event?.id]);

  if (!event) return null;

  const sevBadge = getSeverityBadgeProps(event.severity);
  const tenantInfo = event.tenantId
    ? resolveTenantDisplay(event.tenantId, tenants, event.tenantName)
    : event.tenantName
      ? { id: "", name: event.tenantName, exists: false }
      : null;

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(event.id);
      setCopied(true);
      showToast("info", "Event ID copied", event.id);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast("info", "Event ID", event.id);
    }
  };

  return (
    <Drawer
      isOpen={Boolean(event)}
      onClose={onClose}
      title={event.summary}
      description={`${event.module} · ${event.action}`}
      size="lg"
    >
      <div className="space-y-5">
        {/* Badges + Event ID Copy */}
        <div className="p-4 rounded-card bg-sunken/60 border border-border flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Lozenge appearance="subtle" variant={sevBadge.variant} size="sm">
              {sevBadge.label}
            </Lozenge>
            <Lozenge appearance="subtle" variant="neutral" size="sm">
              {event.module}
            </Lozenge>
            {event.source && (
              <Lozenge appearance="subtle" variant="info" size="sm">
                {event.source}
              </Lozenge>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-muted">{event.id}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
              onClick={handleCopyId}
            >
              {copied ? "Copied" : "Copy ID"}
            </Button>
          </div>
        </div>

        {/* Metadata Table */}
        <div className="rounded-card border border-border bg-surface divide-y divide-border/60 text-xs">
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <span className="text-muted">Timestamp</span>
            <span className="font-mono text-default tabular-nums">
              {mounted ? formatDateTime(event.timestamp, { includeUtc: true }) : event.timestamp}
            </span>
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <span className="text-muted">Actor</span>
            <span className="font-semibold text-default">{event.actor}</span>
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <span className="text-muted">Action</span>
            <span className="font-mono text-default">{event.action}</span>
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <span className="text-muted">Target</span>
            <span className="text-default text-right">{event.target}</span>
          </div>
          {tenantInfo && (
            <div className="px-4 py-2.5 flex justify-between gap-4">
              <span className="text-muted">Tenant</span>
              {tenantInfo.exists ? (
                <Link
                  href={`/platform/tenants/${tenantInfo.id}`}
                  onClick={onClose}
                  className="font-semibold text-primary hover:underline inline-flex items-center gap-1"
                >
                  {tenantInfo.name}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              ) : (
                <span className="text-default">{tenantInfo.name}</span>
              )}
            </div>
          )}
          {event.ip && (
            <div className="px-4 py-2.5 flex justify-between gap-4">
              <span className="text-muted">Source IP</span>
              <span className="font-mono text-default">{event.ip}</span>
            </div>
          )}
        </div>

        {/* Before / After Diff */}
        {(event.beforeValue || event.afterValue) && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
              State Diff
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-button-sm bg-sunken/60 border border-border space-y-1">
                <p className="text-[10px] font-bold uppercase text-muted">Before</p>
                <p className="font-mono text-default break-words">
                  {event.beforeValue || "—"}
                </p>
              </div>
              <div className="p-3 rounded-button-sm bg-primary/10 border border-primary/30 space-y-1">
                <p className="text-[10px] font-bold uppercase text-primary">After</p>
                <p className="font-mono text-default break-words">
                  {event.afterValue || "—"}
                </p>
              </div>
            </div>
          </div>
        )}

        {event.details && (
          <div className="p-3.5 rounded-card bg-sunken/40 border border-border text-xs space-y-1">
            <p className="font-semibold text-default">Details</p>
            <p className="text-secondary leading-relaxed">{event.details}</p>
          </div>
        )}
      </div>
    </Drawer>
  );
}
