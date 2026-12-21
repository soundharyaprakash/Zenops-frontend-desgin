"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  GitMerge,
  Play,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Code2,
  Sliders,
  Check,
  Zap,
  Activity,
  Layers,
  Server,
  Lock,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Lozenge } from "@/components/ui/Lozenge";
import { Button } from "@/components/ui/Button";
import { Environment, IREPayload, IRESimulationResult } from "@/types/cmdb";
import { CMDBService } from "@/services/cmdb-service";
import { useCMDB } from "@/context/cmdb-context";
import {
  buildIREPayloadFromQueue,
  clearStagingQueue,
  loadStagingQueue,
  type IREStagingQueueItem,
} from "@/lib/cmdb/stagingQueue";
import { cn } from "@/lib/utils";
import { resolveTenantId } from "@/lib/attestation/selectors";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { formatDateKeyInTimeZone } from "@/lib/timezone/timezone";

const SAMPLE_PAYLOAD_EC2: IREPayload = {
  source: "AWS CloudTrail",
  company_id: "CMP_1001_ZENDEV",
  items: [
    {
      className: "cmdb_ci_server",
      values: {
        name: "PROD-DB-MUMBAI-01",
        ip_address: "10.0.1.42",
        mac_address: "02:42:0a:f0:00:0c",
        serial_number: "SRV-AWS-99120",
        os: "Amazon Linux 2023",
        cpu_count: 32,
        ram: "128GB",
      },
    },
  ],
};

const SAMPLE_PAYLOAD_K8S: IREPayload = {
  source: "Kubernetes Operator",
  company_id: "CMP_1001_ZENDEV",
  items: [
    {
      className: "cmdb_ci_kubernetes_cluster",
      values: {
        name: "auth-service-pod-01",
        ip_address: "10.242.1.9",
        mac_address: "02:42:0a:f2:01:09",
        image: "registry.zenops.io/auth:v2.4",
        namespace: "production-services",
      },
    },
  ],
};

export function IREConsoleView() {
  const { activeTenant, cis, updateCI, addCI, showToast } = useCMDB();
  const { timezone } = useTimezone();
  const activeTenantId = resolveTenantId(activeTenant);
  const [queuedItems, setQueuedItems] = useState<IREStagingQueueItem[]>([]);
  const [targetEnvironment, setTargetEnvironment] = useState<Environment>("Production");
  const [promotedCount, setPromotedCount] = useState<number | null>(null);

  const samplePrimaryPayload = useMemo<IREPayload>(() => {
    const tenantCI = cis.find((c) => c.ciClass !== "Business Service") || cis[0];
    if (!tenantCI || activeTenantId === "CMP_1001_ZENDEV") {
      return SAMPLE_PAYLOAD_EC2;
    }
    return {
      source: tenantCI.discoverySource || "AWS Discovery Connector",
      company_id: activeTenantId,
      items: [
        {
          className: tenantCI.sys_class_name || "cmdb_ci_server",
          values: {
            name: tenantCI.name,
            ip_address: tenantCI.identificationKeys?.ipAddress || tenantCI.ip_address || "10.0.1.10",
            mac_address: tenantCI.identificationKeys?.macAddress || tenantCI.mac_address || "",
            serial_number: tenantCI.serialNumber || "",
            fqdn: tenantCI.identificationKeys?.fqdn || "",
          },
        },
      ],
    };
  }, [cis, activeTenantId]);

  const [jsonText, setJsonText] = useState(JSON.stringify(samplePrimaryPayload, null, 2));
  const [simulationResults, setSimulationResults] = useState<IRESimulationResult[] | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [activeStep, setActiveStep] = useState<number>(0);
  const [datadogEventSent, setDatadogEventSent] = useState(false);

  useEffect(() => {
    const queue = loadStagingQueue(activeTenant);
    if (queue && queue.items.length > 0) {
      setQueuedItems(queue.items);
      setTargetEnvironment(queue.targetEnvironment || "Production");
      setJsonText(
        JSON.stringify(buildIREPayloadFromQueue(queue.items, activeTenantId), null, 2)
      );
      setSimulationResults(null);
      setActiveStep(0);
      setPromotedCount(null);
      return;
    }
    setQueuedItems([]);
    setJsonText(JSON.stringify(samplePrimaryPayload, null, 2));
    setSimulationResults(null);
    setActiveStep(0);
    setPromotedCount(null);
  }, [activeTenant, activeTenantId, samplePrimaryPayload]);

  const handleSimulate = async () => {
    try {
      const parsed = JSON.parse(jsonText) as IREPayload;
      setIsSimulating(true);
      setActiveStep(1);

      // Simulate step-by-step progress
      setTimeout(async () => {
        setActiveStep(2);
        setTimeout(async () => {
          setActiveStep(3);
          const results = await CMDBService.simulateIRE(parsed, cis);
          setSimulationResults(results);

          // If staging items were queued from /staging, promote/convert them into targetEnvironment
          if (queuedItems.length > 0) {
            const nowIso = new Date().toISOString();
            let processed = 0;

            queuedItems.forEach((qItem, idx) => {
              const simMatch = results[idx]?.matchedCI;
              const existing =
                (qItem.ciId ? cis.find((c) => c.id === qItem.ciId) : undefined) ||
                (simMatch ? cis.find((c) => c.id === simMatch.id) : undefined);

              if (existing) {
                const res = updateCI(
                  existing.id,
                  {
                    environment: targetEnvironment,
                    lifecycleStatus:
                      targetEnvironment === "Production" ? "Live" : existing.lifecycleStatus,
                    lastDiscovered: nowIso,
                    lastVerified: nowIso,
                  },
                  "IRE Staging Pipeline",
                  "IRE-STAGING-PROMOTE",
                  { silentToast: true }
                );
                if (res.success) processed += 1;
              } else {
                const res = addCI(
                  {
                    name: qItem.name,
                    ciClass: qItem.ciClass,
                    description: `Promoted from Raw Discovery Staging via IRE (${qItem.source})`,
                    lifecycleStatus:
                      targetEnvironment === "Production" ? "Live" : "Built/Installed",
                    operationalStatus: "Operational",
                    environment: targetEnvironment,
                    businessCriticality: "Tier 2 - Business Critical",
                    owner: "Sarah Jenkins (Platform Eng)",
                    supportGroup: "Core Infrastructure & Cloud Ops",
                    vendor: "Discovered",
                    manufacturer: "ZenOps Systems",
                    model: qItem.sysClassName,
                    serialNumber: String(qItem.values.serial_number || ""),
                    assetTag: `AT-${Date.now().toString().slice(-5)}`,
                    locationId: null,
                    costCenter: "CC-CORE-01",
                    installDate: formatDateKeyInTimeZone(new Date(), timezone),
                    warrantyEnd: "2028-12-31",
                    dataClassification: "Internal",
                    complianceFlags: [],
                    identificationKeys: {
                      ipAddress: String(qItem.values.ip_address || ""),
                      macAddress: String(qItem.values.mac_address || ""),
                      serialNumber: String(qItem.values.serial_number || ""),
                    },
                    discoverySource: qItem.source,
                    firstDiscovered: nowIso,
                    lastDiscovered: nowIso,
                    lastVerified: nowIso,
                    sourceRanking: 2,
                    trustScore: 85,
                    scoreComponents: {
                      completeness: 85,
                      freshness: 95,
                      accuracy: 90,
                      reconciliation: 88,
                    },
                    scoreReasons: [],
                    qualityFlags: [],
                    attributes: {},
                  },
                  "IRE Staging Pipeline"
                );
                if (res.success) processed += 1;
              }
            });

            clearStagingQueue(activeTenant);
            setQueuedItems([]);
            setPromotedCount(processed);
            showToast(
              "success",
              "Staging CIs Processed",
              `IRE Simulation complete: ${processed} item(s) converted into ${targetEnvironment} in Master CMDB.`
            );
          } else {
            showToast(
              "success",
              "IRE Simulation Completed",
              `Matched ${results.length} incoming items against ${activeTenant} catalog.`
            );
          }
          setIsSimulating(false);
        }, 400);
      }, 400);
    } catch {
      showToast("error", "Invalid JSON", "Please ensure your payload is valid JSON.");
      setIsSimulating(false);
    }
  };

  const handleLoadSample = (type: "ec2" | "k8s") => {
    if (type === "ec2") {
      setJsonText(JSON.stringify(samplePrimaryPayload, null, 2));
    } else {
      setJsonText(
        JSON.stringify({ ...SAMPLE_PAYLOAD_K8S, company_id: activeTenantId }, null, 2)
      );
    }
    setSimulationResults(null);
    setActiveStep(0);
  };

  const webhookTargetCI = useMemo(
    () => cis.find((c) => c.id === "CI-000492") || cis[0],
    [cis]
  );

  const handleSendDatadogEvent = () => {
    setDatadogEventSent(true);
    const label = webhookTargetCI
      ? `${webhookTargetCI.name} (${webhookTargetCI.id})`
      : activeTenant;
    showToast(
      "warning",
      "Datadog Alert Triggered",
      `CPU spike webhook received for ${label}. Correlating with Change record...`
    );
    setTimeout(() => setDatadogEventSent(false), 5000);
  };

  return (
    <div className="space-y-6 pb-12 text-text-default">
      {/* ----------------------------------------------------------------------- */}
      {/* HEADER */}
      {/* ----------------------------------------------------------------------- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-default">
              Identification & Reconciliation Engine (IRE) Simulator
            </h1>
            <Lozenge appearance="subtle" variant="info" size="sm">
              IRE v3.2 Active
            </Lozenge>
            <span className="inline-flex items-center gap-1.5 text-xs text-text-muted bg-sunken px-2.5 py-0.5 rounded border border-border/60">
              <Lock className="w-3.5 h-3.5 text-text-muted" />
              {activeTenant}
            </span>
          </div>
          <p className="text-sm text-text-secondary mt-1">
            Test incoming discovery payloads against multi-attribute identification rules and source precedence weights
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleLoadSample("ec2")}
          >
            Load AWS EC2
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleLoadSample("k8s")}
          >
            Load K8s Pod
          </Button>
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Play className="w-4 h-4" />}
            onClick={handleSimulate}
            isLoading={isSimulating}
          >
            Run Simulation
          </Button>
        </div>
      </div>

      {/* Queued from Staging Banner */}
      {queuedItems.length > 0 && (
        <div className="p-3.5 rounded-xl bg-primary/10 border border-primary/30 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Lozenge appearance="bold" variant="info" size="sm">
              Queued from Staging: {queuedItems.length} item(s)
            </Lozenge>
            <span className="text-text-default font-medium">
              Click <strong>Run Simulation</strong> to reconcile and move these CIs into:
            </span>
            <select
              value={targetEnvironment}
              onChange={(e) => setTargetEnvironment(e.target.value as Environment)}
              aria-label="Target CMDB Environment"
              className="py-1 px-2 rounded-input bg-surface border border-border text-text-default font-semibold"
            >
              <option value="Production">Production</option>
              <option value="QA / Test">QA / Test</option>
              <option value="Development">Development</option>
              <option value="DR / Disaster Recovery">DR / Disaster Recovery</option>
              <option value="Staging">Staging</option>
            </select>
          </div>
          <Button
            size="xs"
            variant="secondary"
            onClick={() => {
              clearStagingQueue(activeTenant);
              setQueuedItems([]);
              setJsonText(JSON.stringify(samplePrimaryPayload, null, 2));
            }}
          >
            Clear Queue
          </Button>
        </div>
      )}

      {/* Promoted Confirmation Banner */}
      {promotedCount !== null && (
        <div className="p-3.5 rounded-xl bg-success-bg border border-success/30 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
            <span className="font-semibold text-text-default">
              Processed {promotedCount} CI(s) into <strong>{targetEnvironment}</strong> environment in Master CMDB.
            </span>
          </div>
          <Link href="/cis">
            <Button size="xs" variant="primary" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
              View in Configuration Items
            </Button>
          </Link>
        </div>
      )}

      {/* ----------------------------------------------------------------------- */}
      {/* 2-COLUMN LAYOUT: JSON PAYLOAD EDITOR (5 COLS) + RULE SIMULATOR (7 COLS) */}
      {/* ----------------------------------------------------------------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: JSON Payload Editor */}
        <div className="lg:col-span-5 space-y-4">
          <Card className="bg-surface border-border flex flex-col justify-between shadow-card">
            <CardHeader className="pb-2.5">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-bold">Incoming Discovery Payload (JSON)</CardTitle>
                <Code2 className="w-4 h-4 text-primary" />
              </div>
              <CardDescription className="text-xs">
                Simulate a raw webhook or scheduled collector payload
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <textarea
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                rows={16}
                className="w-full bg-sunken border border-border rounded-md font-mono text-xs p-3 text-text-default focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent leading-relaxed"
              />

              <div className="flex justify-between items-center text-xs text-text-muted">
                <span>Schema: ServiceNow IRE Compliant</span>
                <button
                  onClick={() => setJsonText(JSON.stringify(samplePrimaryPayload, null, 2))}
                  className="text-primary hover:underline font-medium"
                >
                  Reset Sample
                </button>
              </div>
            </CardContent>
          </Card>

          {/* Datadog Webhook Simulation Card */}
          <Card className="bg-surface border-border shadow-card">
            <CardHeader className="pb-2.5">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-bold">Datadog Event Webhook Demo</CardTitle>
                <Activity className="w-4 h-4 text-danger" />
              </div>
              <CardDescription className="text-xs">
                Simulate an automated observability alert triggering incident correlation
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="text-text-secondary leading-relaxed text-xs">
                Sends a synthetic CPU spike webhook for{" "}
                <strong>
                  {webhookTargetCI ? `${webhookTargetCI.name} (${webhookTargetCI.id})` : activeTenant}
                </strong>{" "}
                to demonstrate automated CI correlation.
              </p>

              <Button
                size="sm"
                variant={datadogEventSent ? "secondary" : "danger"}
                leftIcon={<Zap className="w-3.5 h-3.5" />}
                onClick={handleSendDatadogEvent}
              >
                {datadogEventSent ? "Webhook Dispatched" : "Fire Datadog Alert Webhook"}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Step-by-Step Rule Matching & Attribute Winners */}
        <div className="lg:col-span-7 space-y-4">
          {/* Rule Evaluation Sequence */}
          <Card className="bg-surface border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-xs">Step-by-Step Rule Evaluation Hierarchy</CardTitle>
              <CardDescription className="text-xs">
                Ordered identification cascade evaluating identifiers from highest to lowest specificity
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div
                className={cn(
                  "p-2.5 rounded border transition-all flex items-center justify-between",
                  activeStep >= 1
                    ? "bg-selected-bg border-primary ring-1 ring-primary/30"
                    : "bg-sunken border-border/70"
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-primary text-[11px]">Rule 1</span>
                  <span className="font-medium text-text-default">Exact MAC Address Match (mac_address)</span>
                </div>
                <Lozenge appearance="subtle" variant="info">
                  Confidence 98%
                </Lozenge>
              </div>

              <div
                className={cn(
                  "p-2.5 rounded border transition-all flex items-center justify-between",
                  activeStep >= 2
                    ? "bg-selected-bg border-primary ring-1 ring-primary/30"
                    : "bg-sunken border-border/70"
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-primary text-[11px]">Rule 2</span>
                  <span className="font-medium text-text-default">Hardware Serial Number Match (serial_number)</span>
                </div>
                <Lozenge appearance="subtle" variant="info">
                  Confidence 94%
                </Lozenge>
              </div>

              <div
                className={cn(
                  "p-2.5 rounded border transition-all flex items-center justify-between",
                  activeStep >= 3
                    ? "bg-selected-bg border-primary ring-1 ring-primary/30"
                    : "bg-sunken border-border/70"
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-primary text-[11px]">Rule 3</span>
                  <span className="font-medium text-text-default">Composite Name + sys_class_name Match</span>
                </div>
                <Lozenge appearance="subtle" variant="info">
                  Confidence 88%
                </Lozenge>
              </div>

              <div className="p-2.5 rounded border bg-sunken border-border/70 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-text-muted text-[11px]">Rule 4</span>
                  <span className="font-medium text-text-secondary">Fallback: No Match &rarr; Create New CI</span>
                </div>
                <Lozenge appearance="subtle" variant="neutral">
                  Confidence 100%
                </Lozenge>
              </div>
            </CardContent>
          </Card>

          {/* Simulation Output */}
          {simulationResults && simulationResults.length > 0 ? (
            <div className="space-y-4 animate-in fade-in duration-200">
              {simulationResults.map((res, i) => (
                <Card key={i} className="bg-surface border-border">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Lozenge
                          appearance="bold"
                          variant={res.action === "Update" ? "success" : "info"}
                        >
                          Action: {res.action} Existing CI
                        </Lozenge>
                        <span className="text-[11px] font-mono text-text-muted">
                          Confidence: {res.confidenceScore}%
                        </span>
                      </div>
                      <CardTitle className="text-xs mt-1">
                        Matched Rule: {res.matchedRule}
                      </CardTitle>
                    </div>

                    {res.matchedCI && (
                      <Link href={`/cis/${res.matchedCI.id}`}>
                        <Button size="xs" variant="outline">
                          View {res.matchedCI.id} &rarr;
                        </Button>
                      </Link>
                    )}
                  </CardHeader>

                  <CardContent className="space-y-3">
                    <span className="font-bold text-[10px] uppercase tracking-wider text-text-muted block">
                      Attribute Winners (Source Precedence Authority)
                    </span>
                    <div className="border border-border/70 rounded overflow-hidden">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-sunken border-b border-border text-[11px] uppercase text-text-secondary">
                          <tr>
                            <th className="py-2 px-3">Field</th>
                            <th className="py-2 px-3">Incoming Value</th>
                            <th className="py-2 px-3">Winning Source</th>
                            <th className="py-2 px-3 text-right">Weight</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {res.winningAttributes.map((attr) => (
                            <tr key={attr.field} className="hover:bg-sunken/40">
                              <td className="py-2 px-3 font-mono text-[11px] font-medium text-text-default">
                                {attr.field}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-text-secondary truncate max-w-xs">
                                {String(attr.value)}
                              </td>
                              <td className="py-2 px-3">
                                <Lozenge appearance="subtle" variant="info">
                                  {attr.winnerSource || attr.source}
                                </Lozenge>
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-success">
                                {attr.weight}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="bg-surface border-border p-8 text-center text-xs text-text-secondary">
              <p className="font-semibold text-text-default">No simulation results yet.</p>
              <p className="text-[11px] text-text-muted mt-1">
                Click "Run Simulation" above to parse the JSON payload and execute the rule cascade.
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
