"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  X,
  Network,
  ExternalLink,
  AlertTriangle,
  ShieldCheck,
  DollarSign,
  Lock,
  Sparkles,
  Users,
  Clock,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Lozenge } from "@/components/ui/Lozenge";
import { TrustScoreRing } from "@/components/ui/TrustScoreRing";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { formatDateKeyInTimeZone } from "@/lib/timezone/timezone";
import { ServiceRecord } from "@/lib/services/serviceRecord";
import { isBelowTarget } from "@/lib/services/bands";
import {
  CURRENCY_METADATA,
  SUPPORTED_CURRENCIES,
  useDisplayCurrency,
} from "@/lib/currency/currency-context";
import { useCMDB } from "@/context/cmdb-context";
import { RevenueFigureSource } from "@/types/cmdb";
import {
  RevenueFormulaPopover,
  getRevenueConfidenceMeta,
} from "./RevenueFormulaPopover";

interface ServiceDetailDrawerProps {
  service: ServiceRecord | null;
  onClose: () => void;
  canViewRevenue: boolean;
  ownerCounts: Map<string, number>;
  onRequestRevenue: (svc: ServiceRecord) => void;
  onOpenBreakdownModal: (svc: ServiceRecord) => void;
  onAskCopilot?: (svc: ServiceRecord) => void;
}

export function ServiceDetailDrawer({
  service,
  onClose,
  canViewRevenue,
  ownerCounts,
  onRequestRevenue,
  onOpenBreakdownModal,
  onAskCopilot,
}: ServiceDetailDrawerProps) {
  const { dataQualityTasks, updateCI, canEdit, session } = useCMDB();
  const { formatDisplayMoney } = useDisplayCurrency();
  const { timezone, formatDateTime } = useTimezone();

  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [source, setSource] = useState<RevenueFigureSource>("Declared by owner");
  const [validFrom, setValidFrom] = useState("");
  const [rto, setRto] = useState("");
  const [rpo, setRpo] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!service) return;
    setEditing(false);
    setError(null);
    setAmount(service.revenueRisk.isKnown ? String(service.revenueRisk.sourceAmount) : "");
    setCurrency(service.revenueRisk.sourceCurrency || "USD");
    setSource(service.revenueRisk.source || "Declared by owner");
    setValidFrom(
      service.revenueRisk.validFrom !== "-"
        ? service.revenueRisk.validFrom
        : formatDateKeyInTimeZone(new Date(), timezone)
    );
    setRto(service.rtoMinutes !== null ? String(service.rtoMinutes) : "");
    setRpo(service.rpoMinutes !== null ? String(service.rpoMinutes) : "");
  }, [service, timezone]);

  useEffect(() => {
    if (!service) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [service, onClose]);

  const linkedDQTasks = useMemo(() => {
    if (!service) return [];
    const nodeIds = new Set([service.ciId, ...service.dependentCiIds]);
    return dataQualityTasks.filter(
      (t) =>
        nodeIds.has(t.ciId) &&
        t.status !== "Applied" &&
        t.status !== "Auto-resolved" &&
        t.status !== "Dismissed" &&
        t.status !== "Rejected"
    );
  }, [service, dataQualityTasks]);

  if (!service) return null;

  const belowTarget = isBelowTarget(service.trustScore);
  const bizOwnersCount = ownerCounts.get(service.businessOwner.name) || 0;
  const techOwnersCount = ownerCounts.get(service.technicalOwner.name) || 0;
  const revConv =
    canViewRevenue && service.revenueRisk.isKnown
      ? formatDisplayMoney(
          service.revenueRisk.sourceAmount,
          service.revenueRisk.sourceCurrency,
          { unit: "hr" }
        )
      : null;
  const rtoConv =
    canViewRevenue && service.revenueRisk.isKnown && service.rtoExposure !== null
      ? formatDisplayMoney(service.rtoExposure, service.revenueRisk.sourceCurrency)
      : null;
  const confMeta = getRevenueConfidenceMeta(service.revenueRisk.source);

  const handleSave = () => {
    const trimmed = amount.trim();
    const num = Number(trimmed);
    if (!trimmed || Number.isNaN(num) || num <= 0) {
      setError("Revenue per hour must be a positive number.");
      return;
    }
    if (!currency.trim()) {
      setError("Currency is required.");
      return;
    }
    const parsedRto = rto.trim() === "" ? undefined : Number(rto);
    const parsedRpo = rpo.trim() === "" ? undefined : Number(rpo);
    if (parsedRto !== undefined && (Number.isNaN(parsedRto) || parsedRto < 0)) {
      setError("RTO minutes must be 0 or greater.");
      return;
    }
    if (parsedRpo !== undefined && (Number.isNaN(parsedRpo) || parsedRpo < 0)) {
      setError("RPO minutes must be 0 or greater.");
      return;
    }
    const res = updateCI(
      service.ciId,
      {
        revenuePerHour: num,
        currency,
        revenueCurrency: currency,
        revenueSource: source,
        revenueValidFrom: validFrom || formatDateKeyInTimeZone(new Date(), timezone),
        revenueDeclaredBy: session?.name || service.businessOwner.name,
        revenueDeclaredAt: formatDateKeyInTimeZone(new Date(), timezone),
        rtoMinutes: parsedRto,
        rpoMinutes: parsedRpo,
      },
      session?.name || "Service Owner",
      "SVC-DRAWER-EDIT"
    );
    if (res.success) {
      setEditing(false);
      setError(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Service details for ${service.canonicalName}`}
    >
      <div
        className="w-full max-w-xl h-full bg-surface border-l border-border shadow-2xl flex flex-col text-xs text-text-default animate-in slide-in-from-right duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="p-4 border-b border-border bg-sunken/40 flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs text-text-muted">{service.id}</span>
              <Lozenge
                appearance="bold"
                variant={service.tier === 0 ? "danger" : service.tier === 1 ? "warning" : "info"}
                size="xs"
              >
                {service.tierLabel}
              </Lozenge>
              <Lozenge appearance="subtle" variant="neutral" size="xs">
                {service.environment}
              </Lozenge>
              <Lozenge
                appearance="subtle"
                variant={service.operationalStatus === "Operational" ? "success" : "warning"}
                size="xs"
              >
                {service.operationalStatus}
              </Lozenge>
            </div>
            <h2 className="text-lg font-bold text-text-default truncate">
              {service.canonicalName}
            </h2>
            <p className="text-xs text-text-secondary line-clamp-2">{service.description}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close service drawer"
            className="p-1.5 rounded-button text-text-muted hover:text-text-default hover:bg-sunken"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Score, Band, Sparkline & Overview */}
          <div className="p-3.5 rounded-lg bg-sunken/60 border border-border flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <TrustScoreRing score={service.trustScore} size="md" showLabel={false} />
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-lg font-bold font-mono">{service.trustScore}%</span>
                  <Lozenge appearance="bold" variant={service.band.lozengeVariant} size="xs">
                    {service.band.label}
                  </Lozenge>
                  <Lozenge
                    appearance={belowTarget ? "bold" : "subtle"}
                    variant={service.targetStatus.variant}
                    size="xs"
                  >
                    {service.targetStatus.label}
                  </Lozenge>
                </div>
                <p className="text-[11px] text-text-muted">
                  Score as of <span className="font-mono">{formatDateTime(service.scoreAsOf, { style: "date" })}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1">
              <span className="text-[10px] text-text-muted uppercase tracking-wider font-semibold">
                8-point Trend
              </span>
              <svg width="88" height="22" className="overflow-visible" aria-label="8-point score trend">
                <polyline
                  fill="none"
                  stroke={service.band.color}
                  strokeWidth="2"
                  points={service.liveContext.scoreTrend
                    .map((val, i) => `${i * 12},${20 - (Math.max(0, Math.min(100, val)) / 100) * 18}`)
                    .join(" ")}
                />
              </svg>
            </div>
          </div>

          {/* Enterprise Metadata Grid */}
          <div className="grid grid-cols-2 gap-2.5 p-3 rounded-lg bg-surface border border-border">
            <div>
              <span className="text-[10px] text-text-muted uppercase">Business Unit</span>
              <p className="font-semibold text-text-default">{service.businessUnit}</p>
            </div>
            <div>
              <span className="text-[10px] text-text-muted uppercase">Business Capability</span>
              <p className="font-semibold text-text-default">{service.businessCapability}</p>
            </div>
            <div>
              <span className="text-[10px] text-text-muted uppercase">Lifecycle Stage</span>
              <p className="font-semibold text-text-default">{service.lifecycleStage}</p>
            </div>
            <div>
              <span className="text-[10px] text-text-muted uppercase">Support Group</span>
              <p className="font-semibold text-text-default">{service.supportGroup}</p>
            </div>
            <div>
              <span className="text-[10px] text-text-muted uppercase">RTO</span>
              <p className="font-mono font-semibold text-text-default">{service.rtoFormatted}</p>
            </div>
            <div>
              <span className="text-[10px] text-text-muted uppercase">RPO</span>
              <p className="font-mono font-semibold text-text-default">{service.rpoFormatted}</p>
            </div>
          </div>

          {/* Revenue Exposure Breakdown */}
          <div className="p-3.5 rounded-lg bg-sunken/70 border border-border space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-warning" />
                <span className="font-bold uppercase tracking-wider text-[11px] text-text-muted">
                  Revenue Exposure Breakdown
                </span>
                {canViewRevenue && <RevenueFormulaPopover service={service} />}
              </div>
              {canViewRevenue && canEdit && !editing && (
                <Button size="xs" variant="outline" onClick={() => setEditing(true)}>
                  Edit Valuation
                </Button>
              )}
            </div>

            {!canViewRevenue ? (
              <div className="flex items-center gap-2 text-text-muted py-1">
                <Lock className="w-3.5 h-3.5" />
                <span>Restricted (requires permission: service.revenue.view)</span>
              </div>
            ) : editing ? (
              <div className="p-3 rounded bg-surface border border-border space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Input
                    label="Revenue per hour"
                    type="number"
                    min={1}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                  <div>
                    <label className="block text-[11px] font-semibold text-text-default mb-1">
                      Currency *
                    </label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-sunken border border-border text-xs text-text-default"
                    >
                      {SUPPORTED_CURRENCIES.map((code) => (
                        <option key={code} value={code}>
                          {code} ({CURRENCY_METADATA[code].symbol})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-text-default mb-1">
                      Source of figure
                    </label>
                    <select
                      value={source}
                      onChange={(e) => setSource(e.target.value as RevenueFigureSource)}
                      className="w-full px-2.5 py-1.5 rounded bg-sunken border border-border text-xs text-text-default"
                    >
                      <option value="Declared by owner">Declared by owner</option>
                      <option value="Finance validated">Finance validated</option>
                      <option value="Estimated">Estimated</option>
                    </select>
                  </div>
                  <Input
                    label="Valid from"
                    type="date"
                    value={validFrom}
                    onChange={(e) => setValidFrom(e.target.value)}
                  />
                  <Input
                    label="RTO (minutes)"
                    type="number"
                    min={0}
                    value={rto}
                    onChange={(e) => setRto(e.target.value)}
                  />
                  <Input
                    label="RPO (minutes)"
                    type="number"
                    min={0}
                    value={rpo}
                    onChange={(e) => setRpo(e.target.value)}
                  />
                </div>
                {error && <p className="text-[11px] text-danger font-medium">{error}</p>}
                <div className="flex items-center justify-end gap-2">
                  <Button size="xs" variant="secondary" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                  <Button size="xs" variant="primary" onClick={handleSave}>
                    Save &amp; Log Audit
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2 rounded bg-surface border border-border">
                    <span className="text-[10px] text-text-muted block">Per hour</span>
                    <span
                      data-testid="drawer-revenue-per-hour"
                      className="font-mono font-bold text-warning tabular-nums"
                    >
                      {revConv ? revConv.formatted : "Not declared"}
                    </span>
                  </div>
                  <div className="p-2 rounded bg-surface border border-border">
                    <span className="text-[10px] text-text-muted block">RTO window</span>
                    <span className="font-mono font-bold text-text-default tabular-nums">
                      {service.rtoFormatted}
                    </span>
                  </div>
                  <div className="p-2 rounded bg-surface border border-border">
                    <span className="text-[10px] text-text-muted block">Exposure over RTO</span>
                    <span
                      data-testid="drawer-rto-exposure"
                      className="font-mono font-bold text-danger tabular-nums"
                    >
                      {rtoConv
                        ? rtoConv.formatted
                        : service.rtoMinutes === null
                        ? "Not set"
                        : "Not declared"}
                    </span>
                  </div>
                </div>
                {revConv?.caption && (
                  <p className="text-[10px] font-mono text-text-muted">{revConv.caption}</p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted">
                  <span>
                    Declared by <strong className="text-text-default">{service.revenueRisk.declaredBy}</strong>{" "}
                    on <span className="font-mono">{formatDateTime(service.revenueRisk.declaredAt, { style: "date" })}</span>
                  </span>
                  <Lozenge appearance="subtle" variant={confMeta.variant} size="xs">
                    {confMeta.label}
                  </Lozenge>
                </div>
                {!revConv && (
                  <button
                    type="button"
                    onClick={() => onRequestRevenue(service)}
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    Request value from owner
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Owners & Concentration */}
          <div className="p-3.5 rounded-lg bg-surface border border-border space-y-2">
            <div className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-primary" />
              <span className="font-bold uppercase tracking-wider text-[11px] text-text-muted">
                Accountability &amp; Ownership
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-2.5 rounded bg-sunken/60 border border-border/60 space-y-0.5">
                <span className="text-[10px] text-text-muted uppercase">Business Owner</span>
                <p className="font-semibold text-text-default">{service.businessOwner.name}</p>
                <p className="text-[11px] text-text-secondary">{service.businessOwner.team}</p>
                <p className="text-[10px] font-mono text-text-muted">{service.businessOwner.contact}</p>
                {bizOwnersCount > 3 && (
                  <Lozenge appearance="subtle" variant="warning" size="xs" className="mt-1">
                    Owner concentration: {bizOwnersCount} services
                  </Lozenge>
                )}
              </div>
              <div className="p-2.5 rounded bg-sunken/60 border border-border/60 space-y-0.5">
                <span className="text-[10px] text-text-muted uppercase">Service / Technical Owner</span>
                <p className="font-semibold text-text-default">{service.technicalOwner.name}</p>
                <p className="text-[11px] text-text-secondary">{service.technicalOwner.team}</p>
                <p className="text-[10px] font-mono text-text-muted">{service.technicalOwner.contact}</p>
                {techOwnersCount > 3 && (
                  <Lozenge appearance="subtle" variant="warning" size="xs" className="mt-1">
                    Owner concentration: {techOwnersCount} services
                  </Lozenge>
                )}
              </div>
            </div>
          </div>

          {/* Incidents, Changes & Attestation */}
          <div className="grid grid-cols-3 gap-2">
            <div className="p-2.5 rounded bg-surface border border-border">
              <span className="text-[10px] text-text-muted block">Open Incidents</span>
              <span className="font-mono font-bold text-sm">{service.liveContext.openIncidents}</span>
            </div>
            <div className="p-2.5 rounded bg-surface border border-border">
              <span className="text-[10px] text-text-muted block">Upcoming Changes</span>
              <span className="font-mono font-bold text-sm">{service.liveContext.upcomingChanges}</span>
            </div>
            <div className="p-2.5 rounded bg-surface border border-border">
              <span className="text-[10px] text-text-muted block">Last Attested</span>
              <span className="font-mono font-bold text-xs">{formatDateTime(service.liveContext.lastAttestationDate, { style: "date" })}</span>
            </div>
          </div>

          {/* Dependencies by Class & Lowest Scoring CIs */}
          <div className="p-3.5 rounded-lg bg-surface border border-border space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-[11px] text-text-muted">
                Dependencies ({service.ciCount} CIs)
              </span>
              <Button
                size="xs"
                variant="secondary"
                onClick={() => onOpenBreakdownModal(service)}
              >
                Full Node List
              </Button>
            </div>
            {Object.keys(service.ciCountByClass).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(service.ciCountByClass).map(([cls, count]) => (
                  <span
                    key={cls}
                    className="px-2 py-0.5 rounded bg-sunken border border-border text-[11px]"
                  >
                    {cls}: <strong className="font-mono">{count}</strong>
                  </span>
                ))}
              </div>
            )}
            {service.lowestScoringCIs.length > 0 && (
              <div className="space-y-1 pt-1 border-t border-border/50">
                <span className="text-[10px] font-semibold text-text-muted uppercase">
                  Lowest-Scoring Dependent CIs
                </span>
                {service.lowestScoringCIs.map((dep) => (
                  <Link
                    key={dep.id}
                    href={`/cis/${dep.id}`}
                    className="flex items-center justify-between p-1.5 rounded hover:bg-sunken transition-colors"
                  >
                    <span className="truncate font-medium text-text-default">
                      {dep.name} <span className="text-text-muted font-mono">({dep.ciClass})</span>
                    </span>
                    <span className="font-mono font-bold text-warning">{dep.score}%</span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Top Drivers */}
          <div className="p-3 rounded-lg bg-sunken/60 border border-border/70 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted block">
              Top Score Drivers
            </span>
            <ul className="space-y-1 text-text-secondary">
              {service.topDrivers.map((d, i) => (
                <li key={i} className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3 h-3 text-warning shrink-0" />
                  <span>{d}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Linked DQ Tasks */}
          <div className="p-3.5 rounded-lg bg-surface border border-border space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-[11px] text-text-muted">
                Linked Open Data Quality Tasks ({linkedDQTasks.length})
              </span>
              <Link href="/data-quality" className="text-primary font-semibold hover:underline">
                Open Queue &rarr;
              </Link>
            </div>
            {linkedDQTasks.length === 0 ? (
              <p className="text-text-muted flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                No open governance tasks affecting this service topology.
              </p>
            ) : (
              <div className="space-y-1.5">
                {linkedDQTasks.slice(0, 5).map((task) => (
                  <div
                    key={task.id}
                    className="p-2 rounded bg-sunken/70 border border-border/60 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-text-default">{task.id}</span>{" "}
                      <span className="text-text-secondary truncate">
                        &bull; {task.issueType} ({task.ciName})
                      </span>
                    </div>
                    <Lozenge
                      appearance="subtle"
                      variant={task.severity === "Critical" ? "danger" : "warning"}
                      size="xs"
                    >
                      {task.severity}
                    </Lozenge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Drawer Footer Actions */}
        <div className="p-3.5 border-t border-border bg-sunken/40 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <Link href={`/relationships?ci=${service.id}`}>
              <Button
                size="xs"
                variant="secondary"
                className="border border-border"
                rightIcon={<Network className="w-3.5 h-3.5 text-primary" />}
              >
                Open impact map
              </Button>
            </Link>
            <Link href="/attestation-campaigns">
              <Button size="xs" variant="primary" leftIcon={<ShieldCheck className="w-3.5 h-3.5" />}>
                Request attestation
              </Button>
            </Link>
            {onAskCopilot && (
              <Button
                size="xs"
                variant="outline"
                leftIcon={<Sparkles className="w-3.5 h-3.5 text-primary" />}
                onClick={() => onAskCopilot(service)}
              >
                Ask Copilot
              </Button>
            )}
          </div>
          <Link
            href={`/cis/${service.ciId}`}
            className="text-[11px] font-semibold text-primary hover:underline inline-flex items-center gap-1"
          >
            CI 360 <ExternalLink className="w-3 h-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}
