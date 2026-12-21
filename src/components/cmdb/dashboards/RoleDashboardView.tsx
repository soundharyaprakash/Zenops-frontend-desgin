"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Award,
  Boxes,
  Briefcase,
  CheckCircle2,
  Clock,
  Eye,
  GitMerge,
  History,
  Layers,
  Lock,
  Network,
  Radio,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { KpiCard } from "@/components/cmdb/KpiCard";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Lozenge } from "@/components/ui/Lozenge";
import { Button } from "@/components/ui/Button";
import { useCMDB } from "@/context/cmdb-context";
import { useLocationFilter } from "@/lib/location/location-context";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { getDashboardMetrics, TRUST_TARGET } from "@/lib/dashboard/metrics";
import { getCanonicalServiceRecords } from "@/lib/services/serviceRecord";
import { useTimezone } from "@/lib/timezone/timezone-context";
import type { CIItem, UserRole } from "@/types/cmdb";

export type NormalizedDashboardRole =
  | "cmdb_manager"
  | "cmdb_administrator"
  | "data_steward"
  | "discovery_admin"
  | "ci_owner"
  | "service_owner"
  | "service_desk_agent"
  | "change_manager"
  | "incident_analyst"
  | "auditor"
  | "executive_viewer";

export function normalizeDashboardRole(role: UserRole | string): NormalizedDashboardRole {
  const r = String(role || "").toLowerCase();
  if (r.includes("manager") && !r.includes("change")) return "cmdb_manager";
  if (r.includes("administrator") || r === "admin") return "cmdb_administrator";
  if (r.includes("steward")) return "data_steward";
  if (r.includes("discovery")) return "discovery_admin";
  if (r.includes("ci owner")) return "ci_owner";
  if (r.includes("service owner")) return "service_owner";
  if (r.includes("service desk")) return "service_desk_agent";
  if (r.includes("change manager")) return "change_manager";
  if (r.includes("incident") || r.includes("problem")) return "incident_analyst";
  if (r.includes("auditor")) return "auditor";
  if (r.includes("executive") || r.includes("viewer")) return "executive_viewer";
  return "cmdb_administrator";
}

interface RoleHeaderMeta {
  title: string;
  subtitle: string;
  scopeLabel: string;
}

const ROLE_HEADERS: Record<NormalizedDashboardRole, RoleHeaderMeta> = {
  cmdb_manager: {
    title: "Manager Console",
    subtitle: "Trust across the estate, services short of target, and governance decisions.",
    scopeLabel: "Whole company",
  },
  cmdb_administrator: {
    title: "CMDB Administrator Workspace",
    subtitle: "Discovery ingestion, reconciliation rule authoring, and inventory operations.",
    scopeLabel: "Whole company",
  },
  data_steward: {
    title: "Data Steward Console",
    subtitle: "Record quality: open anomalies, duplicate suspects, and attribute conflicts.",
    scopeLabel: "Whole company",
  },
  discovery_admin: {
    title: "Discovery Console",
    subtitle: "Connector source health, ingestion runs, and staging pipeline.",
    scopeLabel: "Whole company",
  },
  ci_owner: {
    title: "My CI Workspace",
    subtitle: "Configuration items assigned to you, their trust scores, and pending attestations.",
    scopeLabel: "CIs I own",
  },
  service_owner: {
    title: "Service Owner Console",
    subtitle: "Your business services, revenue exposure, and dependency map coverage.",
    scopeLabel: "My services only",
  },
  service_desk_agent: {
    title: "Service Desk Console",
    subtitle: "Read-only lookups: find the record, find the owner, see what changed.",
    scopeLabel: "Whole company · read-only",
  },
  change_manager: {
    title: "Change & Retirement Governance Console",
    subtitle: "Retirement requests, four-eyes approvals, and dependency blast radius.",
    scopeLabel: "Whole company · change records",
  },
  incident_analyst: {
    title: "Incident & Problem Analyst Console",
    subtitle: "Records with open issues, degraded services, and root-cause dependencies.",
    scopeLabel: "Whole company · read-only",
  },
  auditor: {
    title: "Auditor Console",
    subtitle: "Read-only compliance: risky events, governance approvals, and full audit trail.",
    scopeLabel: "Whole company · read-only",
  },
  executive_viewer: {
    title: "Executive Console",
    subtitle: "The four numbers that say whether the CMDB can be trusted.",
    scopeLabel: "Summary only",
  },
};

function isUnowned(ci: CIItem): boolean {
  return !ci.owner || ci.owner.trim() === "" || ci.owner.toLowerCase() === "unassigned";
}

type RoleKpiStatus = "healthy" | "warning" | "danger" | "info" | "neutral";

const STATUS_TO_ACCENT: Record<RoleKpiStatus, "success" | "warning" | "danger" | "primary" | "neutral"> = {
  healthy: "success",
  warning: "warning",
  danger: "danger",
  info: "primary",
  neutral: "neutral",
};

interface RoleKpiCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  href?: string;
  status?: RoleKpiStatus;
}

function RoleKpiCard({ title, value, subtitle, icon, href, status = "neutral" }: RoleKpiCardProps) {
  const router = useRouter();
  return (
    <KpiCard
      title={title}
      value={value}
      subtitle={subtitle}
      icon={icon}
      accentColor={STATUS_TO_ACCENT[status]}
      onClick={href ? () => router.push(href) : undefined}
    />
  );
}

interface RoleDashboardViewProps {
  onOpenEstateHealth?: () => void;
}

export function RoleDashboardView({ onOpenEstateHealth }: RoleDashboardViewProps) {
  const { formatDateTime } = useTimezone();
  const {
    cis,
    relationships,
    discoverySources,
    discoveryRuns,
    reconciliationRules,
    dataQualityTasks,
    attestationCampaigns,
    auditHistory,
    approvalRequests,
    userRole,
    session,
    activeTenant,
    selectedEnvironment,
    trustScoreWeights,
  } = useCMDB();
  const { filteredCIsByLocation, selectedLocationIds } = useLocationFilter();
  const { formatDisplayMoney } = useDisplayCurrency();

  const roleKey = normalizeDashboardRole(userRole);
  const header = ROLE_HEADERS[roleKey];
  const actorName = (session?.name || "").toLowerCase();
  const actorGroups = useMemo(
    () => (session?.groups || []).map((g) => g.toLowerCase()),
    [session?.groups]
  );
  const actorServices = useMemo(
    () => (session?.services || []).map((s) => s.toLowerCase()),
    [session?.services]
  );

  // Scoped CIs per role
  const scopedCis = useMemo(() => {
    const base = filteredCIsByLocation;
    if (roleKey === "ci_owner") {
      if (!actorName && actorGroups.length === 0) return base;
      const owned = base.filter((ci) => {
        const ownerMatch = actorName && (ci.owner || "").toLowerCase().includes(actorName.split(" ")[0]);
        const groupMatch = actorGroups.some((g) => (ci.supportGroup || "").toLowerCase().includes(g));
        return Boolean(ownerMatch || groupMatch);
      });
      return owned.length > 0 ? owned : base.slice(0, 8);
    }
    if (roleKey === "service_owner") {
      const svcs = getCanonicalServiceRecords(base, relationships);
      const ownedSvcs = svcs.filter((s) => {
        const nameMatch = actorServices.some((as) => s.canonicalName.toLowerCase().includes(as));
        const ownerMatch =
          actorName &&
          ((s.businessOwner?.name || "").toLowerCase().includes(actorName.split(" ")[0]) ||
            (s.technicalOwner?.name || "").toLowerCase().includes(actorName.split(" ")[0]));
        return Boolean(nameMatch || ownerMatch);
      });
      const targetSvcs = ownedSvcs.length > 0 ? ownedSvcs : svcs.slice(0, 3);
      const ciIds = new Set<string>();
      targetSvcs.forEach((s) => {
        ciIds.add(s.id);
        s.dependentCiIds.forEach((id) => ciIds.add(id));
      });
      const filtered = base.filter((c) => ciIds.has(c.id));
      return filtered.length > 0 ? filtered : base.slice(0, 10);
    }
    return base;
  }, [
    filteredCIsByLocation,
    roleKey,
    actorName,
    actorGroups,
    actorServices,
    relationships,
    dataQualityTasks,
    attestationCampaigns,
    activeTenant,
  ]);

  const scopedCiIds = useMemo(() => new Set(scopedCis.map((c) => c.id)), [scopedCis]);

  const scopedTasks = useMemo(
    () =>
      roleKey === "ci_owner" || roleKey === "service_owner"
        ? dataQualityTasks.filter((t) => scopedCiIds.has(t.ciId))
        : dataQualityTasks,
    [dataQualityTasks, roleKey, scopedCiIds]
  );

  const metrics = useMemo(
    () =>
      getDashboardMetrics(
        scopedCis,
        relationships,
        discoverySources,
        scopedTasks,
        attestationCampaigns,
        auditHistory,
        selectedEnvironment,
        activeTenant,
        discoveryRuns,
        selectedLocationIds,
        [],
        trustScoreWeights
      ),
    [
      scopedCis,
      relationships,
      discoverySources,
      scopedTasks,
      attestationCampaigns,
      auditHistory,
      selectedEnvironment,
      activeTenant,
      discoveryRuns,
      selectedLocationIds,
      trustScoreWeights,
    ]
  );

  const services = useMemo(
    () => getCanonicalServiceRecords(scopedCis, relationships),
    [scopedCis, relationships]
  );

  const openTasks = useMemo(
    () => scopedTasks.filter((t) => t.status === "Pending" || t.status === "Open" || t.status === "Approved"),
    [scopedTasks]
  );
  const duplicateTasks = useMemo(
    () => openTasks.filter((t) => t.issueType.toLowerCase().includes("duplicate")),
    [openTasks]
  );
  const conflictTasks = useMemo(
    () => openTasks.filter((t) => t.issueType.toLowerCase().includes("conflict")),
    [openTasks]
  );
  const criticalTasks = useMemo(
    () => openTasks.filter((t) => t.severity === "Critical"),
    [openTasks]
  );
  const pendingApprovals = useMemo(
    () => approvalRequests.filter((r) => r.status === "Pending"),
    [approvalRequests]
  );
  const stagingCis = useMemo(
    () => scopedCis.filter((c) => c.environment === "Staging"),
    [scopedCis]
  );
  const pendingAttestItems = useMemo(() => {
    const items: Array<{ campaignId: string; campaignName: string; ciId: string; ciName: string }> = [];
    attestationCampaigns.forEach((camp) => {
      camp.items.forEach((it) => {
        if (it.status === "Pending" && (roleKey !== "ci_owner" || scopedCiIds.has(it.ciId))) {
          items.push({ campaignId: camp.id, campaignName: camp.name, ciId: it.ciId, ciName: it.ciName });
        }
      });
    });
    return items;
  }, [attestationCampaigns, roleKey, scopedCiIds]);

  const unownedCount = useMemo(() => scopedCis.filter(isUnowned).length, [scopedCis]);
  const ownerCoveragePct =
    scopedCis.length > 0 ? Math.round(((scopedCis.length - unownedCount) / scopedCis.length) * 100) : 0;
  const servicesBelowTarget = useMemo(
    () => services.filter((s) => s.trustScore < TRUST_TARGET),
    [services]
  );

  const healthySources = discoverySources.filter((s) => s.status === "Active" && s.result !== "Failed").length;
  const failedSources = discoverySources.filter((s) => s.result === "Failed").length;
  const activeRules = reconciliationRules.filter((r) => r.active).length;
  const pendingRules = reconciliationRules.filter((r) => r.approvalStatus === "Pending Approval" || !r.active).length;

  const isExecutive = roleKey === "executive_viewer";

  return (
    <div className="space-y-6 pb-12 animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-default">
              {header.title}
            </h1>
            <Lozenge appearance="subtle" variant="info" size="sm">
              {userRole}
            </Lozenge>
            <Lozenge appearance="subtle" variant="neutral" size="sm">
              {header.scopeLabel}
            </Lozenge>
            <span className="inline-flex items-center gap-1.5 text-xs text-text-muted bg-sunken px-2.5 py-0.5 rounded border border-border/60">
              <Lock className="w-3.5 h-3.5 text-text-muted" />
              {activeTenant}
            </span>
          </div>
          <p className="text-sm text-text-secondary mt-1">{header.subtitle}</p>
        </div>

        {(roleKey === "cmdb_manager" || roleKey === "cmdb_administrator") && onOpenEstateHealth && (
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Activity className="w-4 h-4" />}
            onClick={onOpenEstateHealth}
          >
            Estate Health View
          </Button>
        )}
      </div>

      {/* ===================================================================== */}
      {/* 1. CMDB MANAGER DASHBOARD                                             */}
      {/* ===================================================================== */}
      {roleKey === "cmdb_manager" && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <RoleKpiCard title="Overall CMDB Trust" value={`${metrics.weightedTrustScore}/100`} subtitle={`Target ${TRUST_TARGET} · weighted estate score`} icon={Award} status="healthy" />
            <RoleKpiCard title="Services Below Target" value={`${servicesBelowTarget.length} / ${services.length}`} subtitle={`Under ${TRUST_TARGET} trust target`} icon={Briefcase} status={servicesBelowTarget.length > 0 ? "warning" : "healthy"} />
            <RoleKpiCard title="Pending Rule Approvals" value={pendingRules} subtitle="Awaiting manager publish" icon={GitMerge} status={pendingRules > 0 ? "warning" : "healthy"} />
            <RoleKpiCard title="Pending Approvals" value={pendingApprovals.length} subtitle="Four-eyes decisions open" icon={ShieldAlert} status={pendingApprovals.length > 0 ? "warning" : "healthy"} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <RoleKpiCard title="Open Quality Tasks" value={openTasks.length} subtitle={`${criticalTasks.length} critical`} icon={ShieldCheck} href="/data-quality" status={criticalTasks.length > 0 ? "danger" : "neutral"} />
            <RoleKpiCard title="Stale CIs" value={metrics.staleCount} subtitle="Not recently synced" icon={Clock} href="/data-quality?tab=stale" status={metrics.staleCount > 0 ? "warning" : "healthy"} />
            <RoleKpiCard title="Owner Coverage" value={`${ownerCoveragePct}%`} subtitle={`${unownedCount} unowned CIs`} icon={UserCheck} href="/cis" status={unownedCount > 0 ? "warning" : "healthy"} />
            <RoleKpiCard title="Discovery Sources" value={`${healthySources} / ${discoverySources.length}`} subtitle={`${failedSources} failing`} icon={Radio} href="/discovery-sources" status={failedSources > 0 ? "danger" : "healthy"} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="bg-surface border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <CardTitle className="text-sm font-bold">Service Health Overview</CardTitle>
                  <CardDescription className="text-xs">Lowest trust business services first</CardDescription>
                </div>
                <Link href="/services" className="text-xs font-semibold text-primary hover:underline">
                  All services &rarr;
                </Link>
              </CardHeader>
              <CardContent className="divide-y divide-border/60">
                {[...services]
                  .sort((a, b) => a.trustScore - b.trustScore)
                  .slice(0, 4)
                  .map((s) => (
                    <Link key={s.id} href={`/services`} className="py-2.5 flex items-center justify-between hover:bg-sunken/40 px-2 rounded transition-colors">
                      <div>
                        <p className="text-xs font-semibold text-text-default">{s.canonicalName}</p>
                        <p className="text-[11px] text-text-muted">{s.businessUnit || "Enterprise"} &middot; {s.dependentCiIds.length} CIs</p>
                      </div>
                      <Lozenge variant={s.trustScore >= TRUST_TARGET ? "success" : "warning"}>{s.trustScore}/100</Lozenge>
                    </Link>
                  ))}
              </CardContent>
            </Card>

            <Card className="bg-surface border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <CardTitle className="text-sm font-bold">Pending Decisions & Approvals</CardTitle>
                  <CardDescription className="text-xs">Items awaiting manager review</CardDescription>
                </div>
                <Link href="/approvals" className="text-xs font-semibold text-primary hover:underline">
                  Open approvals &rarr;
                </Link>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <Link href="/data-quality" className="p-2.5 rounded-lg bg-sunken/60 hover:bg-sunken flex items-center justify-between">
                  <span className="font-medium text-text-default">Quality Task Approvals</span>
                  <span className="font-mono font-bold text-primary">{openTasks.length} &rarr;</span>
                </Link>
                <Link href="/reconciliation-rules" className="p-2.5 rounded-lg bg-sunken/60 hover:bg-sunken flex items-center justify-between">
                  <span className="font-medium text-text-default">Matching Rule Reviews</span>
                  <span className="font-mono font-bold text-primary">{pendingRules} &rarr;</span>
                </Link>
                <Link href="/approvals" className="p-2.5 rounded-lg bg-sunken/60 hover:bg-sunken flex items-center justify-between">
                  <span className="font-medium text-text-default">Four-Eyes Approval Queue</span>
                  <span className="font-mono font-bold text-primary">{pendingApprovals.length} &rarr;</span>
                </Link>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* 2. CMDB ADMINISTRATOR DASHBOARD                                       */}
      {/* ===================================================================== */}
      {roleKey === "cmdb_administrator" && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <RoleKpiCard title="Staging Inbox" value={stagingCis.length} subtitle="CIs in Staging environment" icon={Layers} href="/staging" status={stagingCis.length > 0 ? "info" : "healthy"} />
            <RoleKpiCard title="Active Matching Rules" value={activeRules} subtitle={`${pendingRules} draft/inactive rules`} icon={GitMerge} href="/reconciliation-rules" status="healthy" />
            <RoleKpiCard title="Open Quality Tasks" value={openTasks.length} subtitle="Steward & owner queue" icon={ShieldCheck} href="/data-quality" status={openTasks.length > 0 ? "warning" : "healthy"} />
            <RoleKpiCard title="Discovery Sources" value={discoverySources.length} subtitle={`${failedSources} failing`} icon={Radio} href="/discovery-sources" status={failedSources > 0 ? "danger" : "healthy"} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="bg-surface border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold">Source Health</CardTitle>
                <Link href="/discovery-sources" className="text-xs font-semibold text-primary hover:underline">
                  Manage sources &rarr;
                </Link>
              </CardHeader>
              <CardContent className="divide-y divide-border/60 text-xs">
                {discoverySources.slice(0, 5).map((src) => (
                  <div key={src.id} className="py-2 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-text-default">{src.name}</p>
                      <p className="text-[11px] text-text-muted">{src.type} &middot; {src.schedule}</p>
                    </div>
                    <Lozenge variant={src.result === "Failed" ? "danger" : src.status === "Active" ? "success" : "warning"}>
                      {src.result === "Failed" ? "Failed" : src.status}
                    </Lozenge>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="bg-surface border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold">Recent Audit Entries</CardTitle>
                <Link href="/audit-history" className="text-xs font-semibold text-primary hover:underline">
                  Open audit trail &rarr;
                </Link>
              </CardHeader>
              <CardContent className="divide-y divide-border/60 text-xs">
                {auditHistory.slice(0, 5).map((aud) => (
                  <Link key={aud.id} href="/audit-history" className="py-2 flex items-center justify-between hover:bg-sunken/40 px-1 rounded">
                    <div className="min-w-0 pr-2">
                      <p className="font-semibold text-text-default truncate">{aud.ciName} &middot; {aud.fieldChanged}</p>
                      <p className="text-[11px] text-text-muted truncate">{aud.changedBy} &rarr; {aud.afterValue}</p>
                    </div>
                    <span className="font-mono text-[10px] text-text-muted shrink-0">{formatDateTime(aud.timestamp)}</span>
                  </Link>
                ))}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* 3. DATA STEWARD DASHBOARD                                             */}
      {/* ===================================================================== */}
      {roleKey === "data_steward" && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <RoleKpiCard title="Open Quality Tasks" value={openTasks.length} subtitle={`${criticalTasks.length} critical`} icon={ShieldCheck} href="/data-quality" status={criticalTasks.length > 0 ? "danger" : "warning"} />
            <RoleKpiCard title="Duplicates to Review" value={duplicateTasks.length} subtitle="Pairs awaiting merge decision" icon={GitMerge} href="/data-quality?tab=duplicates" status={duplicateTasks.length > 0 ? "warning" : "healthy"} />
            <RoleKpiCard title="Attribute Conflicts" value={conflictTasks.length} subtitle="Multi-source disagreements" icon={AlertTriangle} href="/data-quality?tab=conflicts" status={conflictTasks.length > 0 ? "warning" : "healthy"} />
            <RoleKpiCard title="Unassigned Owners" value={unownedCount} subtitle="Live CIs missing owner" icon={UserCheck} href="/data-quality?tab=missing-owner" status={unownedCount > 0 ? "danger" : "healthy"} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="bg-surface border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold">Priority Quality Queue</CardTitle>
                <Link href="/data-quality" className="text-xs font-semibold text-primary hover:underline">Open queue &rarr;</Link>
              </CardHeader>
              <CardContent className="divide-y divide-border/60 text-xs">
                {openTasks.slice(0, 5).map((t) => (
                  <Link key={t.id} href="/data-quality" className="py-2 flex items-center justify-between hover:bg-sunken/40 px-1 rounded">
                    <div>
                      <p className="font-semibold text-text-default">{t.ciName} ({t.ciId})</p>
                      <p className="text-[11px] text-text-muted">{t.issueType}</p>
                    </div>
                    <Lozenge variant={t.severity === "Critical" ? "danger" : "warning"}>{t.severity}</Lozenge>
                  </Link>
                ))}
              </CardContent>
            </Card>

            <Card className="bg-surface border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold">Duplicate & Stale Breakdown</CardTitle>
                <Link href="/cis" className="text-xs font-semibold text-primary hover:underline">Inspect CIs &rarr;</Link>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <Link href="/data-quality?tab=duplicates" className="p-2.5 rounded-lg bg-sunken/60 hover:bg-sunken flex justify-between">
                  <span>Duplicate Suspect Tasks</span>
                  <span className="font-mono font-bold text-primary">{duplicateTasks.length} &rarr;</span>
                </Link>
                <Link href="/data-quality?tab=stale" className="p-2.5 rounded-lg bg-sunken/60 hover:bg-sunken flex justify-between">
                  <span>Stale CIs Detected</span>
                  <span className="font-mono font-bold text-primary">{metrics.staleCount} &rarr;</span>
                </Link>
                <Link href="/approvals" className="p-2.5 rounded-lg bg-sunken/60 hover:bg-sunken flex justify-between">
                  <span>Pending Merge Approvals</span>
                  <span className="font-mono font-bold text-primary">{pendingApprovals.length} &rarr;</span>
                </Link>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* 4. DISCOVERY / INTEGRATION ADMIN DASHBOARD                            */}
      {/* ===================================================================== */}
      {roleKey === "discovery_admin" && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <RoleKpiCard title="Source Health" value={`${healthySources}/${discoverySources.length}`} subtitle={`${failedSources} failing`} icon={Radio} href="/discovery-sources" status={failedSources > 0 ? "danger" : "healthy"} />
            <RoleKpiCard title="Recent Runs" value={discoveryRuns.length} subtitle="Logged pipeline executions" icon={Activity} href="/discovery-sources" status="info" />
            <RoleKpiCard title="Staging CIs" value={stagingCis.length} subtitle="Awaiting IRE promotion" icon={Layers} href="/staging" status="warning" />
            <RoleKpiCard title="Discovery Coverage" value={`${metrics.discoveryCoveragePct ?? 0}%`} subtitle="Estate covered by connectors" icon={CheckCircle2} href="/cis" status="healthy" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="bg-surface border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold">Connector Feeds</CardTitle>
                <Link href="/discovery-sources" className="text-xs font-semibold text-primary hover:underline">Open sources &rarr;</Link>
              </CardHeader>
              <CardContent className="divide-y divide-border/60 text-xs">
                {discoverySources.slice(0, 6).map((src) => (
                  <div key={src.id} className="py-2 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-text-default">{src.name}</p>
                      <p className="text-[11px] text-text-muted">{src.type} &middot; Last run: {formatDateTime(src.lastRun)}</p>
                    </div>
                    <Lozenge variant={src.result === "Failed" ? "danger" : "success"}>{src.result}</Lozenge>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="bg-surface border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold">Staging & IRE Pipeline</CardTitle>
                <Link href="/staging" className="text-xs font-semibold text-primary hover:underline">Open staging &rarr;</Link>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <Link href="/staging" className="p-2.5 rounded-lg bg-sunken/60 hover:bg-sunken flex justify-between">
                  <span>Raw Discovery Staging Buffer</span>
                  <span className="font-mono font-bold text-primary">{stagingCis.length} CIs &rarr;</span>
                </Link>
                <Link href="/ire-console" className="p-2.5 rounded-lg bg-sunken/60 hover:bg-sunken flex justify-between">
                  <span>IRE Test Simulator</span>
                  <span className="font-mono font-bold text-primary">Open &rarr;</span>
                </Link>
                <Link href="/audit-history" className="p-2.5 rounded-lg bg-sunken/60 hover:bg-sunken flex justify-between">
                  <span>Discovery Audit Events</span>
                  <span className="font-mono font-bold text-primary">{auditHistory.length} &rarr;</span>
                </Link>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* 5. CI OWNER DASHBOARD (OWNED CIs ONLY)                                */}
      {/* ===================================================================== */}
      {roleKey === "ci_owner" && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <RoleKpiCard title="My Configuration Items" value={scopedCis.length} subtitle="Assigned to you / your group" icon={Boxes} href="/cis" status="info" />
            <RoleKpiCard title="My Trust Score" value={`${metrics.weightedTrustScore}/100`} subtitle={`Target ${TRUST_TARGET}`} icon={Award} status={metrics.weightedTrustScore >= TRUST_TARGET ? "healthy" : "warning"} />
            <RoleKpiCard title="Attestation Pending" value={pendingAttestItems.length} subtitle="Campaign items awaiting your confirmation" icon={CheckCircle2} href="/attestation-campaigns" status={pendingAttestItems.length > 0 ? "warning" : "healthy"} />
            <RoleKpiCard title="My Open DQ Tasks" value={openTasks.length} subtitle={`${criticalTasks.length} critical`} icon={ShieldCheck} href="/data-quality" status={openTasks.length > 0 ? "warning" : "healthy"} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="bg-surface border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold">My CI Portfolio (Lowest Trust First)</CardTitle>
                <Link href="/cis" className="text-xs font-semibold text-primary hover:underline">View all &rarr;</Link>
              </CardHeader>
              <CardContent className="divide-y divide-border/60 text-xs">
                {[...scopedCis]
                  .sort((a, b) => a.trustScore - b.trustScore)
                  .slice(0, 6)
                  .map((ci) => (
                    <Link key={ci.id} href={`/cis/${ci.id}`} className="py-2 flex items-center justify-between hover:bg-sunken/40 px-1 rounded">
                      <div>
                        <p className="font-semibold text-text-default">{ci.name}</p>
                        <p className="text-[11px] text-text-muted">{ci.ciClass} &middot; {ci.environment}</p>
                      </div>
                      <Lozenge variant={ci.trustScore >= 80 ? "success" : ci.trustScore >= 60 ? "warning" : "danger"}>
                        {ci.trustScore}%
                      </Lozenge>
                    </Link>
                  ))}
              </CardContent>
            </Card>

            <Card className="bg-surface border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold">Pending Attestations & Quality</CardTitle>
                <Link href="/attestation-campaigns" className="text-xs font-semibold text-primary hover:underline">Attest &rarr;</Link>
              </CardHeader>
              <CardContent className="divide-y divide-border/60 text-xs">
                {pendingAttestItems.slice(0, 4).map((item) => (
                  <Link key={`${item.campaignId}-${item.ciId}`} href="/attestation-campaigns" className="py-2 flex items-center justify-between hover:bg-sunken/40 px-1 rounded">
                    <div>
                      <p className="font-semibold text-text-default">{item.ciName}</p>
                      <p className="text-[11px] text-text-muted">{item.campaignName}</p>
                    </div>
                    <Lozenge variant="warning">Pending</Lozenge>
                  </Link>
                ))}
                {pendingAttestItems.length === 0 && (
                  <p className="py-6 text-center text-text-muted">All assigned CI attestations are up to date.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* 6. SERVICE OWNER DASHBOARD                                            */}
      {/* ===================================================================== */}
      {roleKey === "service_owner" && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <RoleKpiCard title="My Services" value={services.length} subtitle={header.scopeLabel} icon={Briefcase} href="/services" status="info" />
            <RoleKpiCard
              title="Revenue at Risk"
              value={formatDisplayMoney(
                servicesBelowTarget.reduce((sum, s) => sum + (s.revenueRisk?.amount || 0), 0)
              ).formatted}
              subtitle="Per hour (below target services)"
              icon={AlertOctagon}
              href="/services"
              status={servicesBelowTarget.length > 0 ? "danger" : "healthy"}
            />
            <RoleKpiCard title="Dependency Gaps" value={services.filter((s) => s.dependentCiIds.length === 0).length} subtitle="Services with thin maps" icon={Network} href="/relationships" status="warning" />
            <RoleKpiCard title="Service Trust Score" value={`${metrics.weightedTrustScore}/100`} subtitle="Across owned services" icon={Award} status={metrics.weightedTrustScore >= TRUST_TARGET ? "healthy" : "warning"} />
          </div>

          <Card className="bg-surface border-border">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-bold">My Business Services</CardTitle>
              <Link href="/services" className="text-xs font-semibold text-primary hover:underline">Open services &rarr;</Link>
            </CardHeader>
            <CardContent className="divide-y divide-border/60 text-xs">
              {services.slice(0, 6).map((s) => (
                <Link key={s.id} href="/services" className="py-2.5 flex items-center justify-between hover:bg-sunken/40 px-1 rounded">
                  <div>
                    <p className="font-semibold text-text-default">{s.canonicalName}</p>
                    <p className="text-[11px] text-text-muted">{s.dependentCiIds.length} dependent CIs &middot; {s.businessUnit || "Core"}</p>
                  </div>
                  <Lozenge variant={s.trustScore >= TRUST_TARGET ? "success" : "warning"}>{s.trustScore}/100</Lozenge>
                </Link>
              ))}
            </CardContent>
          </Card>
        </>
      )}

      {/* ===================================================================== */}
      {/* 7. SERVICE DESK AGENT / 8. INCIDENT ANALYST                           */}
      {/* ===================================================================== */}
      {(roleKey === "service_desk_agent" || roleKey === "incident_analyst") && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <RoleKpiCard title="CIs in Scope" value={scopedCis.length} subtitle={header.scopeLabel} icon={Boxes} href="/cis" status="info" />
            <RoleKpiCard title="Open Quality Tasks" value={openTasks.length} subtitle="Known data issues" icon={ShieldCheck} href="/data-quality" status="warning" />
            <RoleKpiCard title={roleKey === "incident_analyst" ? "Critical Tasks" : "Without Owner"} value={roleKey === "incident_analyst" ? criticalTasks.length : unownedCount} subtitle={roleKey === "incident_analyst" ? "Fix first" : "Escalate to steward"} icon={AlertTriangle} status="danger" />
            <RoleKpiCard title="Services Below Target" value={servicesBelowTarget.length} subtitle={`of ${services.length} services`} icon={Briefcase} href="/services" status={servicesBelowTarget.length > 0 ? "warning" : "healthy"} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="bg-surface border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold">Quick Lookups</CardTitle>
                <Link href="/cis" className="text-xs font-semibold text-primary hover:underline">Search CIs &rarr;</Link>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <Link href="/cis" className="p-2.5 rounded-lg bg-sunken/60 hover:bg-sunken flex justify-between">
                  <span>Configuration Items</span>
                  <span className="font-mono font-bold text-primary">{scopedCis.length} &rarr;</span>
                </Link>
                <Link href="/services" className="p-2.5 rounded-lg bg-sunken/60 hover:bg-sunken flex justify-between">
                  <span>Business Services</span>
                  <span className="font-mono font-bold text-primary">{services.length} &rarr;</span>
                </Link>
                <Link href="/relationships" className="p-2.5 rounded-lg bg-sunken/60 hover:bg-sunken flex justify-between">
                  <span>Dependency & Impact Map</span>
                  <span className="font-mono font-bold text-primary">{relationships.length} edges &rarr;</span>
                </Link>
              </CardContent>
            </Card>

            <Card className="bg-surface border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold">Services Needing Attention</CardTitle>
                <Link href="/services" className="text-xs font-semibold text-primary hover:underline">Open services &rarr;</Link>
              </CardHeader>
              <CardContent className="divide-y divide-border/60 text-xs">
                {servicesBelowTarget.slice(0, 4).map((s) => (
                  <Link key={s.id} href="/services" className="py-2 flex items-center justify-between">
                    <span className="font-semibold text-text-default">{s.canonicalName}</span>
                    <Lozenge variant="warning">{s.trustScore}/100</Lozenge>
                  </Link>
                ))}
                {servicesBelowTarget.length === 0 && (
                  <p className="py-6 text-center text-text-muted">All business services meet target health.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* 9. CHANGE MANAGER DASHBOARD                                           */}
      {/* ===================================================================== */}
      {roleKey === "change_manager" && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <RoleKpiCard title="Pending Approvals" value={pendingApprovals.length} subtitle="Awaiting change/custody review" icon={ShieldAlert} href="/approvals" status={pendingApprovals.length > 0 ? "warning" : "healthy"} />
            <RoleKpiCard title="Retire Requested" value={scopedCis.filter((c) => c.lifecycleStatus === "Retire Requested" || c.lifecycleStatus === "Decommissioning").length} subtitle="Pending decommissioning" icon={Clock} href="/cis" status="info" />
            <RoleKpiCard title="Retired CIs" value={scopedCis.filter((c) => c.lifecycleStatus === "Retired").length} subtitle="Kept for audit history" icon={Boxes} href="/cis" status="neutral" />
            <RoleKpiCard title="Relationships Mapped" value={relationships.length} subtitle="Impact analysis graph" icon={Network} href="/relationships" status="healthy" />
          </div>

          <Card className="bg-surface border-border">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-bold">Governance & Change Audit Trail</CardTitle>
              <Link href="/audit-history" className="text-xs font-semibold text-primary hover:underline">Open audit trail &rarr;</Link>
            </CardHeader>
            <CardContent className="divide-y divide-border/60 text-xs">
              {auditHistory.slice(0, 5).map((a) => (
                <div key={a.id} className="py-2 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-text-default">{a.ciName} &middot; {a.changeType}</p>
                    <p className="text-[11px] text-text-muted">{a.fieldChanged}: {a.beforeValue} &rarr; {a.afterValue}</p>
                  </div>
                  <span className="font-mono text-[10px] text-text-muted">{a.changedBy}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </>
      )}

      {/* ===================================================================== */}
      {/* 10. AUDITOR DASHBOARD                                                 */}
      {/* ===================================================================== */}
      {roleKey === "auditor" && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <RoleKpiCard
              title="Policy / Retire Events"
              value={auditHistory.filter((a) => a.changeType === "Retire" || a.changeType === "Policy").length}
              subtitle="High-sensitivity changes"
              icon={ShieldAlert}
              href="/audit-history"
              status="warning"
            />
            <RoleKpiCard title="Pending Approvals" value={pendingApprovals.length} subtitle="Governance decisions" icon={Clock} status="info" />
            <RoleKpiCard title="Total Audit Entries" value={auditHistory.length} subtitle="Immutable trail, read-only" icon={History} href="/audit-history" status="healthy" />
            <RoleKpiCard title="CIs in Scope" value={scopedCis.length} subtitle={header.scopeLabel} icon={Boxes} href="/cis" status="neutral" />
          </div>

          <Card className="bg-surface border-border">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-bold">Recent Immutable Audit Trail</CardTitle>
              <Link href="/audit-history" className="text-xs font-semibold text-primary hover:underline">Open audit trail &rarr;</Link>
            </CardHeader>
            <CardContent className="divide-y divide-border/60 text-xs">
              {auditHistory.slice(0, 6).map((a) => (
                <Link key={a.id} href="/audit-history" className="py-2 flex items-center justify-between hover:bg-sunken/40 px-1 rounded">
                  <div>
                    <p className="font-semibold text-text-default">{a.ciName} ({a.ciId}) &middot; {a.fieldChanged}</p>
                    <p className="text-[11px] text-text-muted">{a.changedBy} &middot; {a.changeType}</p>
                  </div>
                  <span className="font-mono text-[10px] text-text-muted">{formatDateTime(a.timestamp)}</span>
                </Link>
              ))}
            </CardContent>
          </Card>
        </>
      )}

      {/* ===================================================================== */}
      {/* 11. EXECUTIVE / REPORT VIEWER (SUMMARY ONLY — NO DRILL-DOWNS)         */}
      {/* ===================================================================== */}
      {isExecutive && (
        <>
          <div className="p-3 rounded-lg bg-sunken/70 border border-border flex items-center gap-2 text-xs text-text-secondary">
            <Eye className="w-4 h-4 text-primary shrink-0" />
            <span>
              <strong>Executive Summary Mode:</strong> High-level estate health KPIs only. Individual CI, task, and audit drill-downs are restricted.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <RoleKpiCard title="Trust Average" value={`${metrics.weightedTrustScore}/100`} subtitle="Weighted across all CIs" icon={Award} status={metrics.weightedTrustScore >= TRUST_TARGET ? "healthy" : "warning"} />
            <RoleKpiCard title="Stale CIs" value={metrics.staleCount} subtitle="No sync within threshold" icon={Clock} status={metrics.staleCount > 0 ? "warning" : "healthy"} />
            <RoleKpiCard title="Owner Coverage" value={`${ownerCoveragePct}%`} subtitle={`${unownedCount} records unowned`} icon={UserCheck} status={unownedCount > 0 ? "warning" : "healthy"} />
            <RoleKpiCard title="Services Below Target" value={`${servicesBelowTarget.length} / ${services.length}`} subtitle={`Under ${TRUST_TARGET} trust target`} icon={Briefcase} status={servicesBelowTarget.length > 0 ? "danger" : "healthy"} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="bg-surface border-border">
              <CardHeader>
                <CardTitle className="text-sm font-bold">Trust Distribution</CardTitle>
                <CardDescription className="text-xs">Estate breakdown by health band</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                {[
                  { label: "Healthy (80-100)", count: scopedCis.filter((c) => c.trustScore >= 80).length, variant: "success" as const },
                  { label: "At Risk (60-79)", count: scopedCis.filter((c) => c.trustScore >= 60 && c.trustScore < 80).length, variant: "warning" as const },
                  { label: "Critical (<60)", count: scopedCis.filter((c) => c.trustScore < 60).length, variant: "danger" as const },
                ].map((band) => (
                  <div key={band.label} className="p-2.5 rounded-lg bg-sunken/60 flex items-center justify-between">
                    <span className="font-medium text-text-default">{band.label}</span>
                    <Lozenge variant={band.variant}>
                      {band.count} ({scopedCis.length > 0 ? Math.round((band.count / scopedCis.length) * 100) : 0}%)
                    </Lozenge>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="bg-surface border-border">
              <CardHeader>
                <CardTitle className="text-sm font-bold">Services Below Target</CardTitle>
                <CardDescription className="text-xs">Non-clickable summary</CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-border/60 text-xs">
                {servicesBelowTarget.slice(0, 4).map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between">
                    <span className="font-medium text-text-default">{s.canonicalName}</span>
                    <Lozenge variant="warning">{s.trustScore}/100</Lozenge>
                  </div>
                ))}
                {servicesBelowTarget.length === 0 && (
                  <p className="py-6 text-center text-text-muted">All business services meet target trust.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
