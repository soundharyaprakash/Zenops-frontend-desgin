"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Sparkles,
} from "lucide-react";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Lozenge } from "@/components/ui/Lozenge";
import { TenantCard } from "./TenantCard";
import { PLAN_CATALOG, PLAN_ORDER } from "@/lib/platform/plans";
import { TENANT_LOGO_COLORS, type CreateTenantInput } from "@/lib/platform/tenants-store";
import type { Tenant, TenantPlan, TenantStatus, WorkspaceMode } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

interface AddOrganizationWizardProps {
  isOpen: boolean;
  onClose: () => void;
  isSubdomainAvailable: (candidate: string) => boolean;
  onCreateTenant: (input: CreateTenantInput) => Tenant;
  onNotify: (type: "success" | "error" | "info", title: string, message?: string) => void;
}

const PROVISIONING_STEPS = [
  "Creating organization record",
  "Setting up isolated workspace",
  "Seeding initial CMDB configuration",
  "Sending admin invitation",
];

function slugifyOrgName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

export function AddOrganizationWizard({
  isOpen,
  onClose,
  isSubdomainAvailable,
  onCreateTenant,
  onNotify,
}: AddOrganizationWizardProps) {
  const uid = useId();
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Form state
  const [name, setName] = useState("");
  const [subdomain, setSubdomain] = useState("");
  const [subdomainTouched, setSubdomainTouched] = useState(false);
  const [logoColor, setLogoColor] = useState(TENANT_LOGO_COLORS[0]);
  const [plan, setPlan] = useState<TenantPlan>("mid");
  const [status, setStatus] = useState<Extract<TenantStatus, "trial" | "active">>("trial");
  const [ciLimitOverride, setCiLimitOverride] = useState("");
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("demo");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");

  // Debounced subdomain check
  const [checkingSubdomain, setCheckingSubdomain] = useState(false);
  const [subdomainAvailable, setSubdomainAvailable] = useState<boolean | null>(null);

  // Provisioning & success state
  const [provisioningIndex, setProvisioningIndex] = useState<number | null>(null);
  const [createdTenant, setCreatedTenant] = useState<Tenant | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Validation & discard guard
  const [stepError, setStepError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const isDirty = Boolean(
    name.trim() || subdomain.trim() || adminName.trim() || adminEmail.trim() || ciLimitOverride.trim()
  );

  // Reset state whenever opened fresh
  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setName("");
    setSubdomain("");
    setSubdomainTouched(false);
    setLogoColor(TENANT_LOGO_COLORS[0]);
    setPlan("mid");
    setStatus("trial");
    setCiLimitOverride("");
    setWorkspaceMode("demo");
    setAdminName("");
    setAdminEmail("");
    setCheckingSubdomain(false);
    setSubdomainAvailable(null);
    setProvisioningIndex(null);
    setCreatedTenant(null);
    setCopiedInvite(false);
    setStepError(null);
    setConfirmDiscard(false);
  }, [isOpen]);

  // Auto-generate subdomain from name unless manually edited
  useEffect(() => {
    if (!subdomainTouched) {
      setSubdomain(slugifyOrgName(name));
    }
  }, [name, subdomainTouched]);

  // Debounced availability check
  useEffect(() => {
    const trimmed = subdomain.trim().toLowerCase();
    if (!trimmed) {
      setCheckingSubdomain(false);
      setSubdomainAvailable(null);
      return;
    }
    setCheckingSubdomain(true);
    const timer = setTimeout(() => {
      setSubdomainAvailable(isSubdomainAvailable(trimmed));
      setCheckingSubdomain(false);
    }, 280);
    return () => clearTimeout(timer);
  }, [subdomain, isSubdomainAvailable]);

  const parsedOverride = ciLimitOverride.trim() ? Number(ciLimitOverride.trim()) : undefined;
  const effectiveLimit =
    parsedOverride && Number.isFinite(parsedOverride) && parsedOverride > 0
      ? parsedOverride
      : PLAN_CATALOG[plan].defaultCiLimit;

  const previewTenant: Tenant = useMemo(
    () => ({
      id: createdTenant?.id || "TNT-NEW",
      name: name.trim() || "New Organization",
      subdomain: subdomain.trim().toLowerCase() || "new-org",
      logoColor,
      plan,
      status,
      ciLimit: effectiveLimit,
      ciUsed: workspaceMode === "demo" ? Math.min(48, Math.round(effectiveLimit * 0.04)) : 0,
      adminName: adminName.trim() || "Workspace Admin",
      adminEmail: adminEmail.trim() || "admin@organization.io",
      featureOverrides: {},
      createdAt: "2026-12-18T00:00:00Z",
      workspaceMode,
    }),
    [
      createdTenant?.id,
      name,
      subdomain,
      logoColor,
      plan,
      status,
      effectiveLimit,
      workspaceMode,
      adminName,
      adminEmail,
    ]
  );

  const requestClose = () => {
    if (provisioningIndex !== null) return;
    if (createdTenant || !isDirty) {
      onClose();
      return;
    }
    setConfirmDiscard(true);
  };

  const validateStep = (targetStep: 1 | 2 | 3): boolean => {
    setStepError(null);
    if (targetStep === 1) {
      if (name.trim().length < 2) {
        setStepError("Organization name must be at least 2 characters.");
        return false;
      }
      const slug = subdomain.trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) {
        setStepError("Subdomain must be 3-40 lowercase letters, numbers, or hyphens.");
        return false;
      }
      if (!isSubdomainAvailable(slug)) {
        setStepError("This subdomain is already in use or reserved.");
        return false;
      }
      return true;
    }

    if (targetStep === 2) {
      if (ciLimitOverride.trim()) {
        const val = Number(ciLimitOverride.trim());
        if (!Number.isFinite(val) || val < 100) {
          setStepError("CI limit override must be at least 100.");
          return false;
        }
      }
      return true;
    }

    if (adminName.trim().length < 2) {
      setStepError("Admin full name is required.");
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim())) {
      setStepError("Enter a valid admin email address.");
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (step === 1 && validateStep(1)) setStep(2);
    else if (step === 2 && validateStep(2)) setStep(3);
  };

  const handleCreate = () => {
    if (!validateStep(3)) return;
    setProvisioningIndex(0);

    let current = 0;
    const interval = setInterval(() => {
      current += 1;
      if (current < PROVISIONING_STEPS.length) {
        setProvisioningIndex(current);
      } else {
        clearInterval(interval);
        const created = onCreateTenant({
          name,
          subdomain,
          logoColor,
          plan,
          status,
          ciLimit: parsedOverride,
          workspaceMode,
          adminName,
          adminEmail,
        });
        setProvisioningIndex(null);
        setCreatedTenant(created);
        onNotify("success", "Organization provisioned", `${created.name} (${created.subdomain}.zenops.io) is ready.`);
      }
    }, 360);
  };

  const workspaceUrl = createdTenant
    ? `https://${createdTenant.subdomain}.zenops.io`
    : "";
  const inviteUrl = createdTenant
    ? `${workspaceUrl}/accept-invite?org=${createdTenant.id}`
    : "";

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      onNotify("info", "Invite link copied", inviteUrl);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      onNotify("info", "Invite link ready", inviteUrl);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={requestClose}
        size="4xl"
        dismissible={provisioningIndex === null}
      >
        <ModalHeader
          title={createdTenant ? "Workspace Provisioned" : "Add Organization"}
          subtitle={
            createdTenant
              ? "Tenant partition is active and ready for onboarding."
              : `Step ${step} of 3 · Provision a new isolated tenant workspace`
          }
          onClose={requestClose}
          dismissible={provisioningIndex === null}
        />

        <ModalBody className="space-y-5">
          {provisioningIndex !== null ? (
            <div className="py-8 max-w-md mx-auto space-y-5">
              <div className="text-center space-y-1">
                <Loader2 className="w-8 h-8 text-primary animate-spin mx-auto" />
                <h4 className="text-base font-bold text-default">
                  Provisioning {name.trim()}...
                </h4>
                <p className="text-xs text-secondary font-mono">
                  {subdomain.trim().toLowerCase()}.zenops.io
                </p>
              </div>
              <div className="space-y-2.5">
                {PROVISIONING_STEPS.map((label, idx) => {
                  const done = idx < provisioningIndex;
                  const active = idx === provisioningIndex;
                  return (
                    <div
                      key={label}
                      className={cn(
                        "px-3.5 py-2.5 rounded-button-sm border flex items-center justify-between text-xs",
                        done
                          ? "bg-success-bg/40 border-success/30 text-default"
                          : active
                          ? "bg-primary/10 border-primary/40 text-default font-semibold"
                          : "bg-sunken/50 border-border text-muted"
                      )}
                    >
                      <span>{label}</span>
                      {done ? (
                        <CheckCircle2 className="w-4 h-4 text-success" />
                      ) : active ? (
                        <Loader2 className="w-4 h-4 text-primary animate-spin" />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : createdTenant ? (
            <div className="py-4 space-y-5">
              <div className="p-4 rounded-card bg-success-bg/40 border border-success/30 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-success shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-default">
                    {createdTenant.name} is ready
                  </h4>
                  <p className="text-xs text-secondary">
                    Workspace URL:{" "}
                    <span className="font-mono font-semibold text-default">
                      {workspaceUrl}
                    </span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <TenantCard tenant={createdTenant} isPreview />
                <div className="p-4 rounded-card bg-sunken/50 border border-border space-y-3 text-xs">
                  <p className="font-semibold text-default">Next steps</p>
                  <p className="text-secondary leading-relaxed">
                    Share the admin invite link with{" "}
                    <span className="font-semibold text-default">{createdTenant.adminName}</span>{" "}
                    (<span className="font-mono">{createdTenant.adminEmail}</span>) or inspect the
                    tenant record directly.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={copiedInvite ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                      onClick={handleCopyInvite}
                    >
                      {copiedInvite ? "Copied invite" : "Copy invite link"}
                    </Button>
                    <Link href={`/platform/tenants/${createdTenant.id}`} onClick={onClose}>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        rightIcon={<ExternalLink className="w-3.5 h-3.5" />}
                      >
                        Open workspace
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Stepper Pills */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { num: 1, label: "1. Identity" },
                  { num: 2, label: "2. Plan & Quota" },
                  { num: 3, label: "3. Admin & Review" },
                ].map((item) => (
                  <div
                    key={item.num}
                    className={cn(
                      "px-3 py-2 rounded-button-sm border text-xs font-medium text-center transition-colors",
                      step === item.num
                        ? "bg-primary/10 border-primary/40 text-primary font-semibold"
                        : step > item.num
                        ? "bg-success-bg/30 border-success/30 text-success"
                        : "bg-sunken/50 border-border text-muted"
                    )}
                  >
                    {item.label}
                  </div>
                ))}
              </div>

              {stepError && (
                <div
                  role="alert"
                  className="p-3 rounded-input bg-danger-bg border border-danger/30 text-xs text-danger flex items-center gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{stepError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-6 items-start">
                {/* Left Form Area */}
                <div className="space-y-4">
                  {step === 1 && (
                    <>
                      <Input
                        label="Organization name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Horizon Cloud Systems"
                      />

                      <div className="space-y-1.5">
                        <label
                          htmlFor={`${uid}-subdomain`}
                          className="block text-xs font-semibold text-secondary uppercase tracking-wider"
                        >
                          Workspace subdomain
                        </label>
                        <div className="flex items-center">
                          <input
                            id={`${uid}-subdomain`}
                            value={subdomain}
                            onChange={(e) => {
                              setSubdomainTouched(true);
                              setSubdomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
                            }}
                            placeholder="horizon-cloud"
                            className="flex-1 h-10 px-3 rounded-l-input bg-surface border border-border-strong font-mono text-sm text-default focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                          />
                          <span className="h-10 px-3 rounded-r-input bg-sunken border border-l-0 border-border-strong text-xs font-mono text-muted flex items-center">
                            .zenops.io
                          </span>
                        </div>
                        <div className="h-4 text-[11px] flex items-center gap-1.5">
                          {checkingSubdomain ? (
                            <span className="text-muted inline-flex items-center gap-1">
                              <Loader2 className="w-3 h-3 animate-spin" /> Checking availability...
                            </span>
                          ) : subdomainAvailable === true ? (
                            <span className="text-success inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Available
                            </span>
                          ) : subdomainAvailable === false ? (
                            <span className="text-danger inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" /> Unavailable or invalid format
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <span className="block text-xs font-semibold text-secondary uppercase tracking-wider">
                          Logo swatch color
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {TENANT_LOGO_COLORS.map((color) => (
                            <button
                              key={color}
                              type="button"
                              onClick={() => setLogoColor(color)}
                              className={cn(
                                "w-8 h-8 rounded-button-sm border-2 transition-transform flex items-center justify-center",
                                logoColor === color
                                  ? "border-default scale-110 shadow-subtle"
                                  : "border-transparent hover:scale-105"
                              )}
                              style={{ backgroundColor: color }}
                              aria-label={`Select color ${color}`}
                            >
                              {logoColor === color && <Check className="w-4 h-4 text-white" />}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {step === 2 && (
                    <>
                      <div className="space-y-2">
                        <span className="block text-xs font-semibold text-secondary uppercase tracking-wider">
                          Subscription plan
                        </span>
                        <div className="grid grid-cols-1 gap-2.5">
                          {PLAN_ORDER.map((planKey) => {
                            const meta = PLAN_CATALOG[planKey];
                            const selected = plan === planKey;
                            return (
                              <button
                                key={planKey}
                                type="button"
                                onClick={() => setPlan(planKey)}
                                className={cn(
                                  "p-3 rounded-card border text-left transition-all flex items-center justify-between gap-3",
                                  selected
                                    ? "bg-primary/10 border-primary shadow-subtle"
                                    : "bg-surface border-border hover:border-primary/40"
                                )}
                              >
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-default">{meta.name}</p>
                                  <p className="text-xs text-secondary mt-0.5">{meta.tagline}</p>
                                </div>
                                <Lozenge appearance="subtle" variant={selected ? "info" : "neutral"} size="sm">
                                  {meta.ciLimitDisplay}
                                </Lozenge>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <span className="block text-xs font-semibold text-secondary uppercase tracking-wider">
                            Initial status
                          </span>
                          <div className="grid grid-cols-2 gap-2">
                            {(["trial", "active"] as const).map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => setStatus(st)}
                                className={cn(
                                  "h-10 rounded-button-sm border text-xs font-semibold capitalize transition-colors",
                                  status === st
                                    ? "bg-primary/10 border-primary text-primary"
                                    : "bg-surface border-border text-secondary hover:text-default"
                                )}
                              >
                                {st}
                              </button>
                            ))}
                          </div>
                        </div>

                        <Input
                          label="CI limit override (optional)"
                          type="number"
                          min={100}
                          value={ciLimitOverride}
                          onChange={(e) => setCiLimitOverride(e.target.value)}
                          placeholder={String(PLAN_CATALOG[plan].defaultCiLimit)}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <span className="block text-xs font-semibold text-secondary uppercase tracking-wider">
                          Initial workspace data
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            { id: "demo" as const, label: "Demo data" },
                            { id: "empty" as const, label: "Empty workspace" },
                            { id: "import_later" as const, label: "Import later" },
                          ].map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setWorkspaceMode(m.id)}
                              className={cn(
                                "px-2.5 py-2 rounded-button-sm border text-xs font-medium transition-colors",
                                workspaceMode === m.id
                                  ? "bg-primary/10 border-primary text-primary font-semibold"
                                  : "bg-surface border-border text-secondary hover:text-default"
                              )}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {step === 3 && (
                    <>
                      <Input
                        label="Primary admin full name"
                        value={adminName}
                        onChange={(e) => setAdminName(e.target.value)}
                        placeholder="e.g. Jordan Patel"
                      />
                      <Input
                        label="Primary admin email"
                        type="email"
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        placeholder="e.g. j.patel@horizoncloud.io"
                      />

                      <div className="p-3.5 rounded-card bg-sunken/60 border border-border space-y-2 text-xs">
                        <p className="font-semibold text-default flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-primary" />
                          Provisioning Summary
                        </p>
                        <div className="grid grid-cols-2 gap-y-1.5 text-secondary">
                          <span>Plan</span>
                          <span className="font-semibold text-default text-right">
                            {PLAN_CATALOG[plan].name}
                          </span>
                          <span>CI Limit</span>
                          <span className="font-mono font-semibold text-default text-right tabular-nums">
                            {effectiveLimit.toLocaleString()} CIs
                          </span>
                          <span>Status</span>
                          <span className="font-semibold text-default text-right capitalize">
                            {status}
                          </span>
                          <span>Workspace seed</span>
                          <span className="font-semibold text-default text-right">
                            {workspaceMode === "demo"
                              ? "Demo dataset"
                              : workspaceMode === "empty"
                              ? "Empty workspace"
                              : "Import later"}
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Right: Live Preview Card */}
                <div className="space-y-2">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Live Card Preview
                  </span>
                  <TenantCard tenant={previewTenant} isPreview />
                </div>
              </div>
            </>
          )}
        </ModalBody>

        {provisioningIndex === null && (
          <ModalFooter>
            {createdTenant ? (
              <Button type="button" variant="primary" onClick={onClose}>
                Done
              </Button>
            ) : (
              <div className="w-full flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={step === 1 ? requestClose : () => setStep((s) => (s === 3 ? 2 : 1))}
                  leftIcon={step > 1 ? <ArrowLeft className="w-3.5 h-3.5" /> : undefined}
                >
                  {step === 1 ? "Cancel" : "Back"}
                </Button>

                {step < 3 ? (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={handleNext}
                    rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                  >
                    Next
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={handleCreate}
                    leftIcon={<Check className="w-3.5 h-3.5" />}
                  >
                    Create Organization
                  </Button>
                )}
              </div>
            )}
          </ModalFooter>
        )}
      </Modal>

      {/* Discard Confirmation Modal */}
      <Modal isOpen={confirmDiscard} onClose={() => setConfirmDiscard(false)} size="sm">
        <ModalHeader
          title="Discard unsaved organization?"
          subtitle="Your draft details will be lost."
          onClose={() => setConfirmDiscard(false)}
        />
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setConfirmDiscard(false)}>
            Keep editing
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              setConfirmDiscard(false);
              onClose();
            }}
          >
            Discard
          </Button>
        </ModalFooter>
      </Modal>
    </>
  );
}
