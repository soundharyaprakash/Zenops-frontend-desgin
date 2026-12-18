"use client";

import React from "react";
import { CheckCircle2, Clock, Inbox, ShieldAlert } from "lucide-react";
import { Card } from "@/components/ui/Card";
import type { SupportRequest, SupportSession } from "@/lib/platform/support-types";

interface SupportKpiStripProps {
  requests: SupportRequest[];
  sessions: SupportSession[];
}

export function SupportKpiStrip({ requests, sessions }: SupportKpiStripProps) {
  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const activeSessionsCount = sessions.filter((s) => s.status === "active").length;

  const decidedRequests = requests.filter((r) => r.decidedAt);
  const approvedCount = requests.filter((r) => r.status === "approved").length;

  // Average response time in minutes across decided requests
  const avgMins =
    decidedRequests.length > 0
      ? Math.round(
          decidedRequests.reduce((sum, r) => {
            const diff =
              new Date(r.decidedAt!).getTime() - new Date(r.createdAt).getTime();
            return sum + Math.max(1, diff / 60000);
          }, 0) / decidedRequests.length
        )
      : 0;

  const tiles = [
    {
      label: "Pending Requests",
      value: pendingCount,
      sub: `${requests.length} total requests`,
      icon: Inbox,
      tone:
        pendingCount > 0
          ? "text-warning bg-warning/10 border-warning/20"
          : "text-success bg-success/10 border-success/20",
    },
    {
      label: "Active Sessions",
      value: activeSessionsCount,
      sub: `${sessions.length} total logged`,
      icon: ShieldAlert,
      tone:
        activeSessionsCount > 0
          ? "text-danger bg-danger/10 border-danger/20"
          : "text-primary bg-primary/10 border-primary/20",
    },
    {
      label: "Approved Requests",
      value: approvedCount,
      sub: "Governed access grants",
      icon: CheckCircle2,
      tone: "text-success bg-success/10 border-success/20",
    },
    {
      label: "Avg Response Time",
      value: avgMins > 0 ? `${avgMins}m` : "—",
      sub: "Decision turnaround",
      icon: Clock,
      tone: "text-info bg-info/10 border-info/20",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {tiles.map((tile) => {
        const Icon = tile.icon;
        return (
          <Card
            key={tile.label}
            className="p-4 bg-surface border border-border rounded-card shadow-card flex items-start justify-between gap-3"
          >
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {tile.label}
              </p>
              <p className="text-2xl font-bold text-default tabular-nums mt-1">
                {tile.value}
              </p>
              <p className="text-xs text-secondary mt-0.5 tabular-nums">{tile.sub}</p>
            </div>
            <div
              className={`w-9 h-9 rounded-button-sm border flex items-center justify-center shrink-0 ${tile.tone}`}
            >
              <Icon className="w-4 h-4" />
            </div>
          </Card>
        );
      })}
    </div>
  );
}
