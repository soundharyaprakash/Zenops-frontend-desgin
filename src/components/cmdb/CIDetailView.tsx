"use client";

import React, { useState } from "react";
import { computeScoreReasons } from "@/lib/cmdb-metrics/trust-score";
import { formatLifecycleStatus } from "@/lib/constants";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Edit2,
  AlertOctagon,
  Network,
  ShieldCheck,
  Radio,
  History,
  Boxes,
  Activity,
  Award,
  Layers,
  ArrowRight,
  ExternalLink,
  Plus,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Info,
  Server,
  Database as DbIcon,
  Cloud,
  FileCheck,
  Copy,
  Check,
  GitMerge,
  FileText,
  Shield,
  Zap,
  DollarSign,
  UserCheck,
  Lock,
  Calendar,
  Tag,
  Paperclip,
  MapPin,
} from "lucide-react";
import {
  getLocationDisplayName,
  getLocationFullPath,
  resolveCILocation,
} from "@/lib/cmdb/locations";
import { LocationPicker } from "@/components/cmdb/LocationPicker";
import { useLocationFilter } from "@/lib/location/location-context";
import { CIItem, CIRelationship } from "@/types/cmdb";
import { Button } from "@/components/ui/Button";
import {
  Lozenge,
  OperationalBadge,
  CriticalityBadge,
  TrustScoreBadge,
} from "@/components/ui/Lozenge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Tabs, TabItem } from "@/components/ui/Tabs";
import { Can } from "@/components/rbac/Can";
import { usePermission } from "@/components/rbac/usePermission";
import { PERMISSIONS } from "@/lib/rbac";
import { Avatar } from "@/components/ui/Avatar";
import { InlineEdit } from "@/components/ui/InlineEdit";
import { TrustScoreRing } from "@/components/ui/TrustScoreRing";
import { CIRetireModal } from "@/components/cmdb/CIRetireModal";
import { CI360DependencyGraph } from "@/components/cmdb/graph/ci360/CI360DependencyGraph";
import { useCMDB } from "@/context/cmdb-context";
import { resolveTenantId } from "@/lib/attestation/selectors";
import { useOpenIncidentsForCI } from "@/lib/itsm/useOpenIncidentsForCI";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { cn } from "@/lib/utils";
import { useTimezone } from "@/lib/timezone/timezone-context";

interface CIDetailViewProps {
  ci: CIItem;
}

export function CIDetailView({ ci: initialCI }: CIDetailViewProps) {
  const { formatDateTime, formatDateOnly } = useTimezone();
  const router = useRouter();
  const {
    getCIRelationships,
    getImpactAnalysis,
    auditHistory,
    dataQualityTasks,
    reconciliationRules,
    updateCI,
    userRole,
    activeTenant,
    showToast,
    requestCiOwnerAction,
  } = useCMDB();

  const [ci, setCi] = useState<CIItem>(initialCI);
  const [activeTab, setActiveTab] = useState("config");
  const [retireModalOpen, setRetireModalOpen] = useState(false);
  const [ownerRequestOpen, setOwnerRequestOpen] = useState(false);
  const [ownerReqType, setOwnerReqType] = useState<"ci_retire" | "ci_merge">("ci_retire");
  const [ownerReqReason, setOwnerReqReason] = useState("");
  const [ownerReqChangeId, setOwnerReqChangeId] = useState("CHG-OWNER-101");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editingLocation, setEditingLocation] = useState(false);
  const [draftLocationId, setDraftLocationId] = useState<string | null>(
    initialCI.locationId ?? null
  );
  const [draftExactPos, setDraftExactPos] = useState(initialCI.exactPosition || "");
  const { locationsById } = useLocationFilter();
  const { formatDisplayMoney } = useDisplayCurrency();
  const resolvedLocation = resolveCILocation(ci, locationsById);
  const isZenDev = resolveTenantId(activeTenant) === "CMP_1001_ZENDEV";
  const { status: incidentStatus, incidents: openIncidents } = useOpenIncidentsForCI(
    ci.id,
    isZenDev
  );

  // Sync when prop updates
  React.useEffect(() => {
    setCi(initialCI);
    setDraftLocationId(initialCI.locationId ?? resolveCILocation(initialCI, locationsById)?.id ?? null);
    setDraftExactPos(initialCI.exactPosition || "");
  }, [initialCI, locationsById]);

  // Relationships & Impact Analysis
  const { parents, children } = getCIRelationships(ci.id);
  const impact = getImpactAnalysis(ci.id);
  const ciAudits = auditHistory.filter((a) => a.ciId === ci.id);
  const ciDQTasks = dataQualityTasks.filter((t) => t.ciId === ci.id);
  const matchingRules = reconciliationRules.filter((r) => r.ciClass === ci.ciClass);

  const isRetired = ci.lifecycleStatus === "Retired" || ci.lifecycleStatus === "Disposed";
  const { allowed: canEditThisCI, reason: editDenyReason } = usePermission(PERMISSIONS.CI_EDIT, {
    id: ci.id,
    name: ci.name,
    environment: ci.environment,
    ciClass: ci.ciClass,
    ownerGroup: ci.supportGroup || ci.owner,
    owner: ci.owner,
    service: (ci as any).businessService || (ci as any).service,
    services: (ci as any).services,
  });

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(label);
    showToast("info", "Copied to Clipboard", `${label}: ${text}`);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // Inline edit handlers
  const handleInlineSave = async (field: keyof CIItem, newValue: string) => {
    const res = updateCI(ci.id, { [field]: newValue }, "Sarah Jenkins (Platform Eng)");
    if (res.success && res.ci) {
      setCi(res.ci);
      showToast("success", "Field Updated", `Saved ${String(field)} to "${newValue}".`);
    }
  };

  const tabs: TabItem[] = [
    {
      id: "config",
      label: "Technical Specs",
      icon: <Layers className="w-3.5 h-3.5" />,
    },
    {
      id: "topology",
      label: "Dependency Topology",
      icon: <Network className="w-3.5 h-3.5" />,
      badge: parents.length + children.length,
    },
    {
      id: "itsm",
      label: "Related ITSM",
      icon: <FileText className="w-3.5 h-3.5" />,
      badge: isZenDev ? openIncidents.length : 4,
    },
    {
      id: "financial",
      label: "Asset & Financial",
      icon: <DollarSign className="w-3.5 h-3.5" />,
    },
    {
      id: "ire",
      label: "IRE Reconciliation",
      icon: <GitMerge className="w-3.5 h-3.5" />,
      badge: matchingRules.length,
    },
    {
      id: "audit",
      label: "Audit Trail",
      icon: <History className="w-3.5 h-3.5" />,
      badge: ciAudits.length,
    },
  ];

  return (
    <div className="space-y-4 pb-16 text-text-default">
      {/* ----------------------------------------------------------------------- */}
      {/* 360 HEADER CARD */}
      {/* ----------------------------------------------------------------------- */}
      <div className="bg-surface rounded-lg border border-border p-4 sm:p-5 shadow-card">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-sunken border border-border text-text-muted">
                {ci.id}
              </span>
              <Lozenge appearance="subtle" variant="info">
                {ci.ciClass}
              </Lozenge>
              <Lozenge appearance="subtle" variant="neutral">
                {ci.environment}
              </Lozenge>
              <OperationalBadge status={ci.operationalStatus} />
              <CriticalityBadge tier={ci.businessCriticality} />
              <span className="inline-flex items-center gap-1 text-[11px] text-text-muted bg-sunken px-2 py-0.5 rounded border border-border/60">
                <Lock className="w-3 h-3 text-text-muted" />
                {activeTenant}
              </span>
              {resolvedLocation && (
                <span
                  title={getLocationFullPath(ci, "Unassigned", locationsById)}
                  className="inline-flex items-center gap-1 text-[11px] text-text-secondary bg-sunken px-2 py-0.5 rounded border border-border/60"
                >
                  <MapPin className="w-3 h-3 text-primary" />
                  <span>
                    {getLocationDisplayName(ci, "Unassigned", locationsById)}
                    {ci.exactPosition ? ` • ${ci.exactPosition}` : ""}
                  </span>
                  {resolvedLocation.status === "Inactive" && (
                    <span className="text-[9.5px] uppercase text-warning font-semibold">(Inactive)</span>
                  )}
                </span>
              )}
            </div>

            {/* Inline Editable CI Name */}
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-default">
                <InlineEdit
                  value={ci.name}
                  onSave={(val) => handleInlineSave("name", val)}
                  disabled={!canEditThisCI || userRole === "Viewer"}
                  className="hover:bg-sunken px-1 rounded"
                />
              </h1>
            </div>

            <p className="text-sm text-text-secondary max-w-3xl leading-relaxed">
              {ci.description || "No architectural description provided for this configuration item."}
            </p>
          </div>

          {/* Trust Score Ring Widget & Header Actions */}
          <div className="flex items-center gap-3 self-start lg:self-center flex-shrink-0">
            <TrustScoreRing score={ci.trustScore} size="lg" />

            {userRole !== "Viewer" && (
              <div className="flex items-center gap-2">
                {canEditThisCI ? (
                  <Link href={`/cis/${ci.id}/edit`}>
                    <Button variant="outline" size="sm" leftIcon={<Edit2 className="w-3.5 h-3.5" />}>
                      Edit CI
                    </Button>
                  </Link>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled
                    leftIcon={<Edit2 className="w-3.5 h-3.5" />}
                    title={editDenyReason || "Editing this CI is restricted by role or ownership scope."}
                  >
                    Edit CI
                  </Button>
                )}

                {!isRetired && (
                  <Can
                    permission={PERMISSIONS.CI_RETIRE}
                    resource={{
                      id: ci.id,
                      name: ci.name,
                      environment: ci.environment,
                      ciClass: ci.ciClass,
                      ownerGroup: ci.supportGroup || ci.owner,
                    }}
                    fallback={
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<AlertOctagon className="w-3.5 h-3.5 text-amber-600" />}
                        onClick={() => setOwnerRequestOpen(true)}
                      >
                        Request Retire / Merge
                      </Button>
                    }
                  >
                    <Button
                      variant="danger"
                      size="sm"
                      leftIcon={<AlertOctagon className="w-3.5 h-3.5" />}
                      onClick={() => setRetireModalOpen(true)}
                    >
                      Retire CI
                    </Button>
                  </Can>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ----------------------------------------------------------------------- */}
      {/* JIRA ISSUE 2-COLUMN LAYOUT: WIDE MAIN + RIGHT DETAILS PANEL */}
      {/* ----------------------------------------------------------------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* ===================================================================== */}
        {/* LEFT COLUMN: 360 TABS & CONTENT (8 Cols) */}
        {/* ===================================================================== */}
        <div className="lg:col-span-8 space-y-4">
          <Tabs
            tabs={tabs}
            activeTab={activeTab}
            onChange={setActiveTab}
            variant="underline"
          />

          {/* TAB 1: Technical Specs & Configuration */}
          {activeTab === "config" && (
            <div className="space-y-4 animate-in fade-in duration-100">
              <Card className="bg-surface border-border">
                <CardHeader>
                  <div>
                    <CardTitle className="text-sm sm:text-base font-bold">Core Specifications & Runtime Metadata</CardTitle>
                    <CardDescription className="text-xs sm:text-sm">
                      Discovered configuration state with attribute source origins
                    </CardDescription>
                  </div>
                  <Lozenge appearance="subtle" variant="neutral" size="sm">
                    Source: {ci.discoverySource}
                  </Lozenge>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
                    <div className="p-3 rounded-md bg-sunken/60 border border-border/80">
                      <span className="text-text-muted text-xs block">Lifecycle Status</span>
                      <p className="font-semibold text-text-default mt-1">{formatLifecycleStatus(ci.lifecycleStatus)}</p>
                    </div>

                    <div className="p-3 rounded-md bg-sunken/60 border border-border/80">
                      <span className="text-text-muted text-xs block">Primary Support Group</span>
                      <p className="font-semibold text-text-default mt-1">{ci.supportGroup}</p>
                    </div>

                    <div className="p-3 rounded-md bg-sunken/60 border border-border/80">
                      <span className="text-text-muted text-xs block">Vendor & Manufacturer</span>
                      <p className="font-semibold text-text-default mt-1">
                        {ci.vendor || "N/A"} &bull; {ci.manufacturer || "N/A"}
                      </p>
                    </div>

                    <div className="p-3 rounded-md bg-sunken/60 border border-border/80">
                      <span className="text-text-muted text-xs block">Model / Form Factor</span>
                      <p className="font-semibold text-text-default mt-1">{ci.model || "N/A"}</p>
                    </div>

                    <div className="p-3 rounded-md bg-sunken/60 border border-border/80">
                      <span className="text-text-muted text-xs block">Asset Tag & Serial</span>
                      <p className="font-mono text-text-default mt-1">
                        {ci.assetTag || "AT-UNTAGGED"} ({ci.serialNumber || "SN-NONE"})
                      </p>
                    </div>

                    <div className="p-2.5 rounded bg-sunken/60 border border-border/80">
                      <span className="text-text-muted text-[11px] block">Cost Center</span>
                      <p className="font-mono text-text-default mt-0.5">{ci.costCenter || "CC-GENERAL"}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Dynamic Class Attributes */}
              {((ci.classAttributes && Object.keys(ci.classAttributes).length > 0) ||
                (ci.attributes && Object.keys(ci.attributes).length > 0)) && (
                <Card className="bg-surface border-border">
                  <CardHeader>
                    <div className="flex items-center justify-between w-full">
                      <div>
                        <CardTitle className="text-xs">Class-Specific Attributes ({ci.ciClass})</CardTitle>
                        <CardDescription className="text-xs">
                          Runtime parameters and class-specific metrics
                        </CardDescription>
                      </div>
                      {(ci.isManual || ci.discoverySource?.toLowerCase().includes("manual")) && (
                        <Lozenge appearance="subtle" variant="neutral" size="xs">
                          Manual
                        </Lozenge>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {Object.entries({ ...(ci.attributes || {}), ...(ci.classAttributes || {}) }).map(([key, val]) => (
                        <div
                          key={key}
                          className="flex items-center justify-between p-2 rounded bg-sunken/50 border border-border/60"
                        >
                          <span className="text-text-secondary font-mono text-[11px] capitalize">
                            {key.replace(/([A-Z])/g, " $1")}:
                          </span>
                          <span className="font-semibold text-text-default font-mono text-[11px]">
                            {String(val)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Trust Score Reasons */}
              <Card className="bg-surface border-border">
                <CardHeader>
                  <div>
                    <CardTitle className="text-xs">Trust Score Reasons ({ci.trustScore}%)</CardTitle>
                    <CardDescription className="text-xs">
                      Factors contributing to or lowering this CI&apos;s trust score
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-1.5 text-xs text-text-secondary list-disc pl-4">
                    {(ci.scoreReasons && ci.scoreReasons.length > 0
                      ? ci.scoreReasons
                      : computeScoreReasons(ci)
                    ).map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 2: Dependency Map & Blast Radius (CI 360) */}
          {activeTab === "topology" && (
            <CI360DependencyGraph key={ci.id} focusCiId={ci.id} />
          )}

          {/* TAB 3: Related ITSM Records */}
          {activeTab === "itsm" && (
            <div className="space-y-4 animate-in fade-in duration-100">
              {isZenDev && (
                <Card className="bg-surface border-border">
                  <CardHeader>
                    <div>
                      <CardTitle className="text-xs">Open Incidents</CardTitle>
                      <CardDescription className="text-xs">
                        Live incidents linked to {ci.id} (excludes resolved, closed and cancelled)
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    {incidentStatus === "idle" ? (
                      <div className="p-4 text-xs text-text-muted">
                        Loading open incidents...
                      </div>
                    ) : incidentStatus === "missing" ? (
                      <div className="p-4 text-xs text-text-muted">
                        No incident data found yet. Open Incident Management first to load incidents.
                      </div>
                    ) : openIncidents.length === 0 ? (
                      <div className="p-4 text-xs text-text-muted">
                        No open incidents linked to this CI.
                      </div>
                    ) : (
                      <div className="divide-y divide-border/60 text-xs">
                        {openIncidents.map((inc) => {
                          const priorityAppearance = inc.priority === 1 ? "bold" : "subtle";
                          const priorityVariant =
                            inc.priority === 1
                              ? "danger"
                              : inc.priority === 2
                              ? "warning"
                              : inc.priority === 3
                              ? "info"
                              : "neutral";
                          const priorityLabel = `P${inc.priority}`;
                          const stateKey = inc.state.toLowerCase();
                          const stateVariant =
                            stateKey === "on hold"
                              ? "warning"
                              : stateKey === "in progress"
                              ? "info"
                              : "neutral";
                          const incidentHref = `/incidents/${encodeURIComponent(inc.id)}`;

                          return (
                            <div
                              key={inc.id}
                              className="p-3.5 flex items-center justify-between gap-3 hover:bg-sunken/40 transition-colors"
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                <Lozenge appearance={priorityAppearance} variant={priorityVariant}>
                                  {priorityLabel}
                                </Lozenge>
                                <a
                                  href={incidentHref}
                                  className="font-mono font-bold text-primary hover:underline shrink-0"
                                >
                                  {inc.number}
                                </a>
                                <span className="text-text-muted shrink-0">&bull;</span>
                                <a
                                  href={incidentHref}
                                  className="font-medium text-text-default hover:underline truncate"
                                >
                                  {inc.title}
                                </a>
                              </div>
                              <Lozenge appearance="subtle" variant={stateVariant} className="shrink-0">
                                {inc.state}
                              </Lozenge>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              <Card className="bg-surface border-border">
                <CardHeader>
                  <div>
                    <CardTitle className="text-xs">
                      {isZenDev ? "Problems, Changes & Requests" : "Active Incidents, Changes & Problems"}
                    </CardTitle>
                    <CardDescription className="text-xs">Cross-module operational linkage for {ci.id}</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="divide-y divide-border/60 text-xs">
                    {/* Record 1 (non-ZenDev fallback only; ZenDev uses live Open Incidents above) */}
                    {!isZenDev && (
                      <div className="p-3.5 flex items-center justify-between hover:bg-sunken/40 transition-colors">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <Lozenge appearance="bold" variant="danger">
                              P1 - CRITICAL
                            </Lozenge>
                            <span className="font-mono font-bold text-text-default">INC-1042</span>
                            <span className="text-text-muted">&bull;</span>
                            <span className="font-medium text-text-default">High CPU saturation on primary node</span>
                          </div>
                          <p className="text-[11px] text-text-muted">Reported 22m ago &bull; Assigned to Platform Eng</p>
                        </div>
                        <Lozenge appearance="subtle" variant="danger">
                          In Triage
                        </Lozenge>
                      </div>
                    )}

                    {/* Record 2 */}
                    <div className="p-3.5 flex items-center justify-between hover:bg-sunken/40 transition-colors">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Lozenge appearance="subtle" variant="warning">
                            P2 - MAJOR
                          </Lozenge>
                          <span className="font-mono font-bold text-text-default">PRB-0089</span>
                          <span className="text-text-muted">&bull;</span>
                          <span className="font-medium text-text-default">Intermittent TLS handshake timeouts</span>
                        </div>
                        <p className="text-[11px] text-text-muted">Root cause investigation &bull; Assigned to NetOps</p>
                      </div>
                      <Lozenge appearance="subtle" variant="warning">
                        Under Analysis
                      </Lozenge>
                    </div>

                    {/* Record 3 */}
                    <div className="p-3.5 flex items-center justify-between hover:bg-sunken/40 transition-colors">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Lozenge appearance="subtle" variant="info">
                            P3 - NORMAL
                          </Lozenge>
                          <span className="font-mono font-bold text-text-default">CHG-2001</span>
                          <span className="text-text-muted">&bull;</span>
                          <span className="font-medium text-text-default">Kernel upgrade to 6.1.72-generic</span>
                        </div>
                        <p className="text-[11px] text-text-muted">CAB Approved &bull; Scheduled maintenance window Saturday</p>
                      </div>
                      <Lozenge appearance="subtle" variant="success">
                        Approved
                      </Lozenge>
                    </div>

                    {/* Record 4 */}
                    <div className="p-3.5 flex items-center justify-between hover:bg-sunken/40 transition-colors">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Lozenge appearance="subtle" variant="neutral">
                            P4 - LOW
                          </Lozenge>
                          <span className="font-mono font-bold text-text-default">REQ-5512</span>
                          <span className="text-text-muted">&bull;</span>
                          <span className="font-medium text-text-default">Storage expansion (+200GB NVMe)</span>
                        </div>
                        <p className="text-[11px] text-text-muted">Catalog request &bull; Self-service workflow</p>
                      </div>
                      <Lozenge appearance="subtle" variant="neutral">
                        Completed
                      </Lozenge>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 4: Asset & Financial Management */}
          {activeTab === "financial" && (
            <div className="space-y-4 animate-in fade-in duration-100">
              <Card className="bg-surface border-border">
                <CardHeader>
                  <CardTitle className="text-xs">Asset Lifecycle & Cost Accounting</CardTitle>
                  <CardDescription className="text-xs">Procurement details, amortization, and warranty</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
                    <div className="p-2.5 rounded bg-sunken/60 border border-border/80">
                      <span className="text-text-muted text-[11px] block">Acquisition Cost</span>
                      {(() => {
                        const costConv = formatDisplayMoney(
                          ci.cost || 1200,
                          ci.currency || "USD",
                          { compact: false }
                        );
                        return (
                          <>
                            <p className="font-mono font-bold text-text-default text-sm mt-0.5 tabular-nums">
                              {costConv.formatted}
                            </p>
                            {costConv.caption && (
                              <p className="text-[10px] font-mono text-text-muted mt-0.5">
                                {costConv.caption}
                              </p>
                            )}
                          </>
                        );
                      })()}
                    </div>

                    <div className="p-2.5 rounded bg-sunken/60 border border-border/80">
                      <span className="text-text-muted text-[11px] block">Purchase Order Number</span>
                      <p className="font-mono font-semibold text-text-default mt-0.5">{ci.po_number || "PO-99201"}</p>
                    </div>

                    <div className="p-2.5 rounded bg-sunken/60 border border-border/80">
                      <span className="text-text-muted text-[11px] block">Cost Center Account</span>
                      <p className="font-mono font-semibold text-text-default mt-0.5">{ci.costCenter || "CC-INFRA-01"}</p>
                    </div>

                    <div className="p-2.5 rounded bg-sunken/60 border border-border/80">
                      <span className="text-text-muted text-[11px] block">Installed Date</span>
                      <p className="font-mono text-text-default mt-0.5">{formatDateOnly(ci.installDate || "2024-01-15")}</p>
                    </div>

                    <div className="p-2.5 rounded bg-sunken/60 border border-border/80">
                      <span className="text-text-muted text-[11px] block">Warranty Expiration</span>
                      <p className="font-mono text-text-default mt-0.5">{formatDateOnly(ci.warrantyEnd || "2028-12-31")}</p>
                    </div>

                    <div className="p-2.5 rounded bg-sunken/60 border border-border/80">
                      <span className="text-text-muted text-[11px] block">Vendor Portal</span>
                      <a
                        href="https://aws.amazon.com/console"
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline font-semibold flex items-center gap-1 mt-0.5"
                      >
                        Launch Portal <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 5: IRE & Reconciliation */}
          {activeTab === "ire" && (
            <div className="space-y-4 animate-in fade-in duration-100">
              <Card className="bg-surface border-border">
                <CardHeader>
                  <div>
                    <CardTitle className="text-xs">Identification & Reconciliation Engine (IRE) Rules</CardTitle>
                    <CardDescription className="text-xs">Precedence and source ranking rules applicable to {ci.ciClass}</CardDescription>
                  </div>
                  <Link href="/reconciliation-rules">
                    <Button size="xs" variant="outline">
                      Rule Editor
                    </Button>
                  </Link>
                </CardHeader>
                <CardContent className="space-y-3">
                  {matchingRules.map((r) => (
                    <div key={r.id} className="p-3 rounded border border-border/70 bg-sunken/40 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-text-default">{r.name}</span>
                        <Lozenge appearance="subtle" variant="success">
                          {r.mergeAction}
                        </Lozenge>
                      </div>
                      <div className="text-[11px] text-text-secondary">
                        <span>Identifiers: </span>
                        <span className="font-mono text-text-default">{r.identifierAttributes.join(", ")}</span>
                      </div>
                      <div className="text-[11px] text-text-secondary">
                        <span>Source Priority: </span>
                        <span className="font-semibold text-primary">{r.sourcePriority.join(" > ")}</span>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 6: Immutable Audit History */}
          {activeTab === "audit" && (
            <div className="space-y-4 animate-in fade-in duration-100">
              <Card className="bg-surface border-border">
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-xs">Immutable Audit Trail</CardTitle>
                    <CardDescription className="text-xs">Historical change logs for {ci.id}</CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Lozenge appearance="subtle" variant="neutral">
                      {ciAudits.length} Events
                    </Lozenge>
                    <Link href={`/audit-history?search=${encodeURIComponent(ci.id)}`}>
                      <Button size="xs" variant="outline" className="h-6 text-[11px]">
                        Open Full Audit Trail &rarr;
                      </Button>
                    </Link>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {ciAudits.length > 0 ? (
                    <div className="divide-y divide-border/60 text-xs">
                      {ciAudits.map((a) => (
                        <div key={a.id} className="p-3.5 space-y-1 hover:bg-sunken/30 transition-colors">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-text-default">{a.changeType} Event</span>
                            <span className="text-[10px] text-text-muted font-mono">{formatDateTime(a.timestamp)}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-text-secondary text-[11px]">
                            <span className="font-mono text-text-muted">{a.fieldChanged}:</span>
                            <span className="line-through text-danger text-[10px]">{a.beforeValue}</span>
                            <span>&rarr;</span>
                            <span className="font-semibold text-success text-[10px]">{a.afterValue}</span>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-text-muted pt-0.5">
                            <span>Actor: {a.changedBy}</span>
                            {a.changeRecord && (
                              <span className="font-mono font-semibold text-primary">{a.changeRecord}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 text-center text-xs text-text-muted">No modification audit events logged yet.</div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </div>

        {/* ===================================================================== */}
        {/* RIGHT COLUMN: JIRA-STYLE "DETAILS" SIDE PANEL (4 Cols) */}
        {/* ===================================================================== */}
        <div className="lg:col-span-4 space-y-4">
          {/* People & Accountability */}
          <Card className="bg-surface border-border shadow-card">
            <CardHeader className="pb-2.5">
              <CardTitle className="text-sm font-bold text-text-default">People & Accountability</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3.5 text-sm">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-text-muted block mb-1">
                  Technical Owner
                </span>
                <div className="flex items-center gap-2.5">
                  <Avatar name={ci.owner} size="sm" />
                  <span className="font-semibold text-text-default">{ci.owner}</span>
                </div>
              </div>

              <div className="pt-2.5 border-t border-border/60">
                <span className="text-xs font-semibold uppercase tracking-wider text-text-muted block mb-0.5">
                  Primary Support Group
                </span>
                <p className="font-semibold text-text-default">{ci.supportGroup}</p>
              </div>

              <div className="pt-2.5 border-t border-border/60 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                    Location
                  </span>
                  <Can permission={PERMISSIONS.CI_EDIT}>
                    <button
                      type="button"
                      onClick={() => setEditingLocation((prev) => !prev)}
                      className="text-[11px] font-semibold text-primary hover:underline"
                    >
                      {editingLocation ? "Cancel" : "Change"}
                    </button>
                  </Can>
                </div>

                {editingLocation ? (
                  <div className="space-y-2 p-2.5 rounded-md bg-sunken/70 border border-border">
                    <LocationPicker
                      value={draftLocationId}
                      onChange={setDraftLocationId}
                    />
                    <input
                      type="text"
                      value={draftExactPos}
                      onChange={(e) => setDraftExactPos(e.target.value)}
                      placeholder="Exact position (e.g. Rack R12, U20-U22)"
                      className="w-full bg-surface border border-border rounded-input px-2.5 py-1.5 text-xs text-text-default placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/25"
                    />
                    <div className="flex justify-end gap-1.5">
                      <Button
                        size="xs"
                        variant="primary"
                        onClick={() => {
                          const res = updateCI(
                            ci.id,
                            {
                              locationId: draftLocationId,
                              exactPosition: draftExactPos.trim() || undefined,
                            },
                            userRole
                          );
                          if (res.success && res.ci) {
                            setCi(res.ci);
                            setEditingLocation(false);
                          }
                        }}
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p
                      title={getLocationFullPath(ci, "Unassigned", locationsById)}
                      className="text-text-default font-medium flex items-center gap-1.5"
                    >
                      <MapPin className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                      <span>{getLocationFullPath(ci, "Unassigned", locationsById)}</span>
                    </p>
                    {resolvedLocation && (
                      <div className="pl-5 space-y-0.5 text-[11px] text-text-secondary">
                        {resolvedLocation.code && (
                          <p className="font-mono text-text-muted">
                            Code: {resolvedLocation.code} ({resolvedLocation.type})
                            {resolvedLocation.status === "Inactive" ? " • Inactive" : ""}
                          </p>
                        )}
                        {resolvedLocation.type === "Cloud Region" ? (
                          resolvedLocation.cloudProvider && (
                            <p>
                              Cloud: {resolvedLocation.cloudProvider}
                              {resolvedLocation.regionCode ? ` (${resolvedLocation.regionCode})` : ""}
                            </p>
                          )
                        ) : (
                          resolvedLocation.addressLine1 && (
                            <p>
                              {[
                                resolvedLocation.addressLine1,
                                resolvedLocation.city,
                                resolvedLocation.postalCode,
                              ]
                                .filter(Boolean)
                                .join(", ")}
                            </p>
                          )
                        )}
                        {ci.exactPosition && (
                          <p className="text-primary font-medium">Position: {ci.exactPosition}</p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-2.5 border-t border-border/60">
                <span className="text-xs font-semibold uppercase tracking-wider text-text-muted block mb-0.5">
                  Managed By Group
                </span>
                <p className="text-text-secondary font-medium">Platform Infrastructure Engineering</p>
              </div>
            </CardContent>
          </Card>

          {/* Source Attribution & Conflict Tags */}
          <Card className="bg-surface border-border shadow-card">
            <CardHeader className="pb-2.5">
              <CardTitle className="text-sm font-bold text-text-default">Source Attribution Tags</CardTitle>
              <CardDescription className="text-xs">Field provenance & discovery confidence</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between p-2.5 rounded-md bg-sunken/60 border border-border/60">
                <span className="text-text-secondary">AWS CloudTrail</span>
                <span className="font-mono text-xs font-semibold text-primary">Weight 90</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-md bg-sunken/60 border border-border/60">
                <span className="text-text-secondary">SCCM Discovery</span>
                <span className="font-mono text-xs font-semibold text-primary">Weight 80</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-md bg-sunken/60 border border-border/60">
                <span className="text-text-secondary">SolarWinds NPM</span>
                <span className="font-mono text-xs font-semibold text-text-muted">Weight 70</span>
              </div>
            </CardContent>
          </Card>

          {/* Identification Fingerprints (1-Click Copy) */}
          <Card className="bg-surface border-border">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs">Identification Keys</CardTitle>
              <CardDescription className="text-xs">Hardware & network fingerprints</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {/* FQDN */}
              {ci.identificationKeys?.fqdn && (
                <div className="p-2 rounded bg-sunken/60 border border-border/70 flex items-center justify-between group">
                  <div className="min-w-0 pr-2">
                    <span className="text-[10px] text-text-muted uppercase tracking-wider block">FQDN</span>
                    <span className="font-mono text-text-default text-[11px] truncate block">
                      {ci.identificationKeys.fqdn}
                    </span>
                  </div>
                  <button
                    onClick={() => handleCopy(ci.identificationKeys.fqdn!, "FQDN")}
                    className="p-1 rounded text-text-muted hover:text-text-default hover:bg-sunken transition-colors flex-shrink-0"
                    title="Copy FQDN"
                  >
                    {copiedKey === "FQDN" ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}

              {/* IP Address */}
              {(ci.attributes?.ipAddress || ci.ip_address) && (
                <div className="p-2 rounded bg-sunken/60 border border-border/70 flex items-center justify-between group">
                  <div className="min-w-0 pr-2">
                    <span className="text-[10px] text-text-muted uppercase tracking-wider block">IP Address</span>
                    <span className="font-mono text-text-default text-[11px] truncate block">
                      {ci.attributes?.ipAddress || ci.ip_address}
                    </span>
                  </div>
                  <button
                    onClick={() => handleCopy((ci.attributes?.ipAddress || ci.ip_address)!, "IP Address")}
                    className="p-1 rounded text-text-muted hover:text-text-default hover:bg-sunken transition-colors flex-shrink-0"
                    title="Copy IP Address"
                  >
                    {copiedKey === "IP Address" ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}

              {/* MAC Address */}
              {(ci.identificationKeys?.macAddress || ci.mac_address) && (
                <div className="p-2 rounded bg-sunken/60 border border-border/70 flex items-center justify-between group">
                  <div className="min-w-0 pr-2">
                    <span className="text-[10px] text-text-muted uppercase tracking-wider block">MAC Address</span>
                    <span className="font-mono text-text-default text-[11px] truncate block">
                      {ci.identificationKeys?.macAddress || ci.mac_address}
                    </span>
                  </div>
                  <button
                    onClick={() => handleCopy((ci.identificationKeys?.macAddress || ci.mac_address)!, "MAC Address")}
                    className="p-1 rounded text-text-muted hover:text-text-default hover:bg-sunken transition-colors flex-shrink-0"
                    title="Copy MAC Address"
                  >
                    {copiedKey === "MAC Address" ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}

              {/* Serial Number */}
              {(ci.serialNumber || ci.identificationKeys?.serialNumber) && (
                <div className="p-2 rounded bg-sunken/60 border border-border/70 flex items-center justify-between group">
                  <div className="min-w-0 pr-2">
                    <span className="text-[10px] text-text-muted uppercase tracking-wider block">Serial Number</span>
                    <span className="font-mono text-text-default text-[11px] truncate block">
                      {ci.serialNumber || ci.identificationKeys?.serialNumber}
                    </span>
                  </div>
                  <button
                    onClick={() => handleCopy((ci.serialNumber || ci.identificationKeys?.serialNumber)!, "Serial")}
                    className="p-1 rounded text-text-muted hover:text-text-default hover:bg-sunken transition-colors flex-shrink-0"
                    title="Copy Serial Number"
                  >
                    {copiedKey === "Serial" ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Dates & Timeline */}
          <Card className="bg-surface border-border">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs">Dates & Timeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-border/60">
                <span className="text-text-muted">First Discovered:</span>
                <span className="font-mono text-text-default">{formatDateTime(ci.firstDiscovered, { style: "date" })}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/60">
                <span className="text-text-muted">Last Discovered:</span>
                <span className="font-mono text-text-default">{formatDateTime(ci.lastDiscovered, { style: "date" })}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/60">
                <span className="text-text-muted">Last Attested:</span>
                <span className="font-mono text-text-default">{formatDateTime(ci.lastVerified, { style: "date" })}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-text-muted">Data Classification:</span>
                <Lozenge appearance="subtle" variant="neutral">
                  {ci.dataClassification}
                </Lozenge>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Retire Modal Dialog (Enforces Change Record ID + Blast Radius check) */}
      <CIRetireModal
        ci={ci}
        isOpen={retireModalOpen}
        onClose={() => setRetireModalOpen(false)}
      />

      {/* CI Owner Steward Request Dialog (Item 13) */}
      {ownerRequestOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-surface border border-border rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-text-default">
              Request Steward Review ({ci.name})
            </h3>
            <p className="text-xs text-text-secondary">
              CI Owners cannot execute direct merge or retire mutations. Submit a task into the Data Steward queue (Four-Eyes enforced on Production).
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold block mb-1">Request Action</label>
                <select
                  value={ownerReqType}
                  onChange={(e) => setOwnerReqType(e.target.value as "ci_retire" | "ci_merge")}
                  className="w-full bg-surface border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default"
                >
                  <option value="ci_retire">Request Retire CI</option>
                  <option value="ci_merge">Request Merge CI</option>
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Change Ticket Reference</label>
                <input
                  type="text"
                  value={ownerReqChangeId}
                  onChange={(e) => setOwnerReqChangeId(e.target.value)}
                  className="w-full bg-surface border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Business Justification *</label>
                <textarea
                  rows={3}
                  value={ownerReqReason}
                  onChange={(e) => setOwnerReqReason(e.target.value)}
                  placeholder="Describe why this CI should be retired or merged..."
                  className="w-full bg-surface border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setOwnerRequestOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const res = requestCiOwnerAction({
                    actionType: ownerReqType,
                    ci,
                    reason: ownerReqReason,
                    changeRecord: ownerReqChangeId,
                  });
                  if (res.success) {
                    setOwnerReqReason("");
                    setOwnerRequestOpen(false);
                  } else if (res.error) {
                    showToast("error", "Validation Required", res.error);
                  }
                }}
              >
                Submit to Steward Queue
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
