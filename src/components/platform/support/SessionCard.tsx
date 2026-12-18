"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Clock, Square } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { resolveTenantDisplay } from "@/lib/platform/tenant-resolve";
import type { SupportSession } from "@/lib/platform/support-types";
import type { Tenant } from "@/lib/platform/types";
import {
  formatCountdownMs,
  getScopeBadgeProps,
  getSessionStatusBadgeProps,
} from "./supportDisplay";

interface SessionCardProps {
  session: SupportSession;
  tenants: Tenant[];
  onEndSession: (sessionId: string, tenantName: string) => void;
}

export function SessionCard({ session, tenants, onEndSession }: SessionCardProps) {
  const { formatDateTime } = useTimezone();
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (session.status !== "active") {
      setNowMs(null);
      return;
    }
    setNowMs(Date.now());
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [session.status]);

  const tenantInfo = resolveTenantDisplay(session.tenantId, tenants);
  const tenantName = tenantInfo.name;
  const scopeBadge = getScopeBadgeProps(session.scope);
  const statusBadge = getSessionStatusBadgeProps(session.status);
  const remainingMs =
    nowMs !== null ? new Date(session.expiresAt).getTime() - nowMs : 0;

  return (
    <Card className="p-4 bg-surface border border-border rounded-card shadow-card flex flex-col justify-between gap-3">
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            {tenantInfo.exists ? (
              <Link
                href={`/platform/tenants/${tenantInfo.id}`}
                className="text-sm font-semibold text-default hover:text-primary hover:underline inline-flex items-center gap-1"
              >
                {tenantName}
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <h3 className="text-sm font-semibold text-default">{tenantName}</h3>
            )}
            <p className="text-[11px] font-mono text-muted">
              {session.id} · by {session.startedBy}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Lozenge appearance="subtle" variant={scopeBadge.variant} size="sm">
              {scopeBadge.label}
            </Lozenge>
            <Lozenge appearance="subtle" variant={statusBadge.variant} size="sm">
              {statusBadge.label}
            </Lozenge>
          </div>
        </div>

        <p className="text-xs text-secondary leading-relaxed">{session.reason}</p>
      </div>

      <div className="pt-2.5 border-t border-border/60 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="space-y-0.5">
          <p className="text-[11px] text-muted tabular-nums">
            Started: {formatDateTime(session.startedAt)}
          </p>
          {session.status === "active" ? (
            <p className="font-mono font-semibold text-warning inline-flex items-center gap-1 tabular-nums">
              <Clock className="w-3 h-3" />
              Remaining: {nowMs !== null ? formatCountdownMs(remainingMs) : "--:--"}
            </p>
          ) : (
            <p className="text-[11px] text-muted tabular-nums">
              {session.endedAt
                ? `Ended: ${formatDateTime(session.endedAt)}`
                : `Expired: ${formatDateTime(session.expiresAt)}`}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/platform/audit"
            className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1"
          >
            Audit log
            <ArrowUpRight className="w-3 h-3" />
          </Link>
          {session.status === "active" && (
            <Button
              type="button"
              variant="danger"
              size="sm"
              leftIcon={<Square className="w-3 h-3 fill-current" />}
              onClick={() => onEndSession(session.id, tenantName)}
            >
              End
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
