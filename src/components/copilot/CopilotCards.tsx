"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  GitBranch,
  Layers,
  Shield,
  ShieldAlert,
  User,
  Users,
  X,
} from "lucide-react";
import { OperationalBadge, TrustScoreBadge } from "@/components/ui/Lozenge";
import { cn } from "@/lib/utils";
import { ActionProposalCard } from "./ActionProposalCard";
import { BlastRadiusGraph } from "./BlastRadiusGraph";
import { TrustGauge } from "./TrustGauge";
import { DQBarChart } from "./DQBarChart";
import { CoverageRing } from "./CoverageRing";
import type {
  CICardData,
  CopilotCard,
  DependencyCardData,
  PermissionMatrixCardData,
  RoleCardData,
  RoleCompareCardData,
  TaskListCardData,
} from "@/lib/copilot/types";

function EnvironmentPill({ environment }: { environment: string }) {
  const isProd = environment.toLowerCase().includes("prod");
  const isStaging = environment.toLowerCase().includes("stag");
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold border whitespace-nowrap",
        isProd
          ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
          : isStaging
          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
          : "bg-neutral-bg text-neutral border-border/60"
      )}
    >
      {environment}
    </span>
  );
}

function CICard({ card }: { card: CICardData }) {
  return (
    <div className="rounded-xl bg-surface dark:bg-raised border border-border dark:ring-1 dark:ring-white/10 p-3 shadow-xs space-y-2.5 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-mono text-[11px] font-bold text-primary">
              {card.id}
            </span>
            <EnvironmentPill environment={card.environment} />
          </div>
          <p className="font-bold text-sm text-default truncate mt-0.5" title={card.name}>
            {card.name}
          </p>
          <p className="text-[11px] text-muted truncate">
            {card.ciClass}
            {card.sysClassName ? ` (${card.sysClassName})` : ""}
          </p>
        </div>
        <TrustScoreBadge score={card.trustScore} size="xs" />
      </div>

      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/70 dark:border-white/10 text-[11px]">
        <div>
          <span className="text-muted block">Status</span>
          <OperationalBadge status={card.operationalStatus} size="xs" className="mt-0.5" />
        </div>
        <div className="min-w-0">
          <span className="text-muted block">Technical Owner</span>
          <span className="font-semibold text-default truncate block mt-0.5" title={card.owner}>
            {card.owner}
          </span>
        </div>
        {card.ipAddress && (
          <div className="min-w-0">
            <span className="text-muted block">IP Address</span>
            <span className="font-mono text-default truncate block">{card.ipAddress}</span>
          </div>
        )}
        {card.supportGroup && (
          <div className="min-w-0">
            <span className="text-muted block">Support Group</span>
            <span className="text-secondary truncate block" title={card.supportGroup}>
              {card.supportGroup}
            </span>
          </div>
        )}
      </div>

      <div className="pt-1 flex justify-end">
        <Link
          href={card.href}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/15 text-primary font-semibold text-[11.5px] transition-colors"
        >
          <span>Open CI 360</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}

function RoleCard({ card }: { card: RoleCardData }) {
  const [tab, setTab] = useState<"permissions" | "scope" | "users">("permissions");

  return (
    <div className="rounded-xl bg-surface dark:bg-raised border border-border dark:ring-1 dark:ring-white/10 p-3 shadow-xs space-y-2.5 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-primary shrink-0" />
            <p className="font-bold text-sm text-default truncate">{card.name}</p>
          </div>
          <p className="text-[11px] text-secondary mt-0.5 leading-snug">{card.description}</p>
        </div>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sunken dark:bg-overlay text-secondary text-[10.5px] font-semibold shrink-0">
          <Users className="w-3 h-3" />
          {card.userCount}
        </span>
      </div>

      {card.sodWarnings.length > 0 && (
        <div className="flex items-start gap-1.5 p-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span className="leading-snug">{card.sodWarnings[0]}</span>
        </div>
      )}

      {/* Tabs: Permissions | Scope | Users */}
      <div className="flex items-center gap-1 p-0.5 rounded-lg bg-sunken dark:bg-overlay">
        {(["permissions", "scope", "users"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={cn(
              "flex-1 py-1 px-2 rounded-md text-[11px] font-semibold capitalize transition-colors",
              tab === t
                ? "bg-surface dark:bg-raised text-primary shadow-2xs"
                : "text-muted hover:text-default"
            )}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "permissions" && (
        <div className="flex flex-wrap gap-1">
          {card.permissions.map((perm) => (
            <span
              key={perm.key}
              title={perm.label}
              className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium"
            >
              {perm.key}
            </span>
          ))}
        </div>
      )}

      {tab === "scope" && (
        <div className="p-2 rounded-lg bg-sunken/70 dark:bg-overlay/70 space-y-1">
          <p className="font-semibold text-[11px] text-default capitalize">
            Scope: {card.scopeType}
          </p>
          <p className="text-[11px] text-secondary leading-snug">{card.scopeDescription}</p>
        </div>
      )}

      {tab === "users" && (
        <div className="space-y-1.5 max-h-32 overflow-y-auto">
          {card.holders.length > 0 ? (
            card.holders.map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between gap-2 p-1.5 rounded bg-sunken/70 dark:bg-overlay/70"
              >
                <div className="min-w-0 flex items-center gap-1.5">
                  <User className="w-3 h-3 text-muted shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-default truncate text-[11px]">{h.name}</p>
                    <p className="text-[10px] text-muted truncate">{h.title}</p>
                  </div>
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface dark:bg-raised text-secondary shrink-0">
                  {h.assignmentSource}
                </span>
              </div>
            ))
          ) : (
            <p className="text-[11px] text-muted italic">
              Auto-granted dynamically or no static holders assigned.
            </p>
          )}
        </div>
      )}

      <div className="pt-1 flex justify-end">
        <Link
          href={card.href}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/15 text-primary font-semibold text-[11.5px] transition-colors"
        >
          <span>View in RBAC Matrix</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}

function PermissionMatrixCard({ card }: { card: PermissionMatrixCardData }) {
  const renderMark = (val: boolean) =>
    val ? (
      <span
        className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
        title="Allowed"
      >
        <Check className="w-3 h-3" />
      </span>
    ) : (
      <span
        className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-rose-500/10 text-rose-500 dark:text-rose-400"
        title="Not allowed"
      >
        <X className="w-3 h-3" />
      </span>
    );

  return (
    <div className="rounded-xl bg-surface dark:bg-raised border border-border dark:ring-1 dark:ring-white/10 p-3 shadow-xs space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-default text-xs">{card.title}</p>
        <span className="text-[10.5px] text-muted">{card.rows.length} roles</span>
      </div>

      <div className="overflow-x-auto -mx-1 px-1">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-muted border-b border-border/70">
              <th className="py-1.5 pr-2 font-semibold">Role</th>
              <th className="py-1.5 px-1.5 text-center font-semibold">View</th>
              <th className="py-1.5 px-1.5 text-center font-semibold">Edit</th>
              <th className="py-1.5 px-1.5 text-center font-semibold">Approve</th>
              <th className="py-1.5 px-1.5 text-center font-semibold">Delete</th>
              <th className="py-1.5 pl-1.5 text-center font-semibold">Admin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {card.rows.map((row) => (
              <tr key={row.roleKey}>
                <td className="py-1.5 pr-2 font-medium text-default whitespace-nowrap">
                  <div>{row.roleName}</div>
                  {row.sodNote && (
                    <span className="text-[9.5px] text-amber-600 dark:text-amber-400 block">
                      {row.sodNote}
                    </span>
                  )}
                </td>
                <td className="py-1.5 px-1.5 text-center">{renderMark(row.view)}</td>
                <td className="py-1.5 px-1.5 text-center">{renderMark(row.edit)}</td>
                <td className="py-1.5 px-1.5 text-center">{renderMark(row.approve)}</td>
                <td className="py-1.5 px-1.5 text-center">{renderMark(row.deleteOrRetire)}</td>
                <td className="py-1.5 pl-1.5 text-center">{renderMark(row.admin)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="pt-1 flex justify-end">
        <Link
          href={card.href}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/15 text-primary font-semibold text-[11.5px] transition-colors"
        >
          <span>View in RBAC Matrix</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}

function RoleCompareCard({ card }: { card: RoleCompareCardData }) {
  const renderMark = (val: boolean) =>
    val ? (
      <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
        <Check className="w-3 h-3" />
      </span>
    ) : (
      <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-rose-500/10 text-rose-500 dark:text-rose-400">
        <X className="w-3 h-3" />
      </span>
    );

  // Highlight key differences first, up to 8 rows for compact readability
  const prioritized = [
    ...card.diffs.filter((d) => d.isDifferent),
    ...card.diffs.filter((d) => !d.isDifferent),
  ].slice(0, 8);

  return (
    <div className="rounded-xl bg-surface dark:bg-raised border border-border dark:ring-1 dark:ring-white/10 p-3 shadow-xs space-y-2.5 text-xs">
      <div className="grid grid-cols-2 gap-2">
        <div className="p-2 rounded-lg bg-sunken/70 dark:bg-overlay/70">
          <p className="font-bold text-default text-[11.5px] truncate">{card.leftRole.name}</p>
          <p className="text-[10.5px] text-muted capitalize mt-0.5">
            {card.leftRole.scopeLabel} · {card.leftRole.userCount} users
          </p>
        </div>
        <div className="p-2 rounded-lg bg-sunken/70 dark:bg-overlay/70">
          <p className="font-bold text-default text-[11.5px] truncate">{card.rightRole.name}</p>
          <p className="text-[10.5px] text-muted capitalize mt-0.5">
            {card.rightRole.scopeLabel} · {card.rightRole.userCount} users
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-muted border-b border-border/70">
              <th className="py-1 pr-2 font-semibold">Capability</th>
              <th className="py-1 px-2 text-center font-semibold truncate max-w-[85px]">
                {card.leftRole.name.split(" ")[0]}
              </th>
              <th className="py-1 pl-2 text-center font-semibold truncate max-w-[85px]">
                {card.rightRole.name.split(" ")[0]}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {prioritized.map((d) => (
              <tr
                key={d.key}
                className={cn(
                  d.isDifferent && "bg-primary/[0.06] dark:bg-primary/[0.12]"
                )}
              >
                <td className="py-1.5 pr-2">
                  <div className="flex items-center gap-1.5">
                    <span className={cn("font-medium", d.isDifferent ? "text-default font-semibold" : "text-secondary")}>
                      {d.label}
                    </span>
                    {d.isDifferent && (
                      <span className="text-[9px] px-1 py-0.2 rounded bg-primary/15 text-primary font-bold uppercase">
                        Diff
                      </span>
                    )}
                  </div>
                  {d.note && (
                    <span className="text-[9.5px] text-amber-600 dark:text-amber-400 block">
                      {d.note}
                    </span>
                  )}
                </td>
                <td className="py-1.5 px-2 text-center">{renderMark(d.leftHas)}</td>
                <td className="py-1.5 pl-2 text-center">{renderMark(d.rightHas)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {card.sodSummary && (
        <div className="flex items-start gap-1.5 p-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[10.5px] text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span className="leading-snug">{card.sodSummary}</span>
        </div>
      )}

      <div className="pt-0.5 flex justify-end">
        <Link
          href={card.href}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/15 text-primary font-semibold text-[11.5px] transition-colors"
        >
          <span>View in RBAC Matrix</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}

function DependencyCard({ card }: { card: DependencyCardData }) {
  const riskColor =
    card.riskLevel === "Severe"
      ? "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30"
      : card.riskLevel === "High"
      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
      : card.riskLevel === "Moderate"
      ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30"
      : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";

  return (
    <div className="rounded-xl bg-surface dark:bg-raised border border-border dark:ring-1 dark:ring-white/10 p-3 shadow-xs space-y-2.5 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <GitBranch className="w-3.5 h-3.5 text-primary shrink-0" />
            <span className="font-mono text-[11px] font-bold text-primary">{card.ciId}</span>
          </div>
          <p className="font-bold text-default text-xs truncate mt-0.5">{card.ciName}</p>
        </div>
        <span className={cn("px-2 py-0.5 rounded-full text-[10.5px] font-bold border shrink-0", riskColor)}>
          {card.riskLevel} ({card.blastRadiusScore}/100)
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="p-2 rounded-lg bg-sunken/70 dark:bg-overlay/70">
          <span className="text-[10px] text-muted block">Upstream</span>
          <span className="font-mono font-bold text-sm text-default">{card.upstreamCount}</span>
        </div>
        <div className="p-2 rounded-lg bg-sunken/70 dark:bg-overlay/70">
          <span className="text-[10px] text-muted block">Downstream</span>
          <span className="font-mono font-bold text-sm text-default">{card.downstreamCount}</span>
        </div>
        <div className="p-2 rounded-lg bg-sunken/70 dark:bg-overlay/70">
          <span className="text-[10px] text-muted block">Exposure</span>
          <span className="font-mono font-bold text-xs text-warning truncate block">
            {card.revenueAtRiskFormatted}
          </span>
        </div>
      </div>

      {card.topBusinessServices.length > 0 && (
        <div className="space-y-1">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1">
            <Layers className="w-3 h-3" />
            Top Dependent Business Services
          </p>
          <div className="space-y-1">
            {card.topBusinessServices.slice(0, 3).map((svc) => (
              <div
                key={svc.id}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-sunken/60 dark:bg-overlay/60"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-default truncate text-[11.5px]">{svc.name}</p>
                  <p className="text-[10px] text-muted truncate">{svc.criticality}</p>
                </div>
                {svc.revenueDisplay && (
                  <span className="font-mono text-[10.5px] font-semibold text-warning shrink-0">
                    {svc.revenueDisplay}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="pt-0.5 flex justify-end">
        <Link
          href={card.href}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/15 text-primary font-semibold text-[11.5px] transition-colors"
        >
          <span>Open Dependency Map</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}

function TaskListCard({ card }: { card: TaskListCardData }) {
  const severityBadge = (sev: TaskListCardData["tasks"][number]["severity"]) => {
    if (sev === "Critical") {
      return (
        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 shrink-0">
          Critical
        </span>
      );
    }
    if (sev === "High" || sev === "Medium") {
      return (
        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 shrink-0">
          Warning
        </span>
      );
    }
    return (
      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 shrink-0">
        Info
      </span>
    );
  };

  return (
    <div className="rounded-xl bg-surface dark:bg-raised border border-border dark:ring-1 dark:ring-white/10 p-3 shadow-xs space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-default text-xs truncate">{card.title}</p>
        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-[10.5px] font-bold shrink-0">
          {card.totalPendingCount} Pending
        </span>
      </div>

      <div className="space-y-1.5">
        {card.tasks.map((task) => (
          <div
            key={task.id}
            className="p-2 rounded-lg bg-sunken/70 dark:bg-overlay/70 space-y-1"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono text-[10.5px] font-bold text-primary shrink-0">
                  {task.ciId}
                </span>
                <span className="font-semibold text-default truncate text-[11.5px]">
                  {task.ciName}
                </span>
              </div>
              {severityBadge(task.severity)}
            </div>
            <p className="text-[11px] text-secondary leading-snug">{task.issueType}</p>
          </div>
        ))}
      </div>

      <div className="pt-0.5 flex justify-end">
        <Link
          href={card.href}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/15 text-primary font-semibold text-[11.5px] transition-colors"
        >
          <span>Open Data Quality</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}

export function CopilotCardRenderer({
  card,
  messageId = "msg",
}: {
  card: CopilotCard;
  messageId?: string;
}) {
  switch (card.type) {
    case "ci":
      return <CICard card={card} />;
    case "role":
      return <RoleCard card={card} />;
    case "permission_matrix":
      return <PermissionMatrixCard card={card} />;
    case "role_compare":
      return <RoleCompareCard card={card} />;
    case "dependency":
      return <DependencyCard card={card} />;
    case "task_list":
      return <TaskListCard card={card} />;
    case "action_proposal":
      return <ActionProposalCard messageId={messageId} card={card} />;
    case "blast_radius_graph":
      return <BlastRadiusGraph card={card} />;
    case "trust_gauge":
      return <TrustGauge card={card} />;
    case "dq_bar_chart":
      return <DQBarChart card={card} />;
    case "coverage_ring":
      return <CoverageRing card={card} />;
    default:
      return null;
  }
}
