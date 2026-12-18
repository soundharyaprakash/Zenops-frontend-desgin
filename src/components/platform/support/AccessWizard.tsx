"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Search,
  ShieldAlert,
} from "lucide-react";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Lozenge } from "@/components/ui/Lozenge";
import type { SupportDurationOption, SupportScope } from "@/lib/platform/support-types";
import type { Tenant } from "@/lib/platform/types";
import { formatDurationOption } from "./supportDisplay";
import { cn } from "@/lib/utils";

interface AccessWizardProps {
  isOpen: boolean;
  onClose: () => void;
  tenants: Tenant[];
  onStartSession: (input: {
    tenantId: string;
    tenantName: string;
    scope: SupportScope;
    duration: SupportDurationOption;
    reason: string;
  }) => void;
}

export function AccessWizard({
  isOpen,
  onClose,
  tenants,
  onStartSession,
}: AccessWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [tenantSearch, setTenantSearch] = useState("");
  const [selectedTenantId, setSelectedTenantId] = useState<string>("");
  const [scope, setScope] = useState<SupportScope>("read_only");
  const [duration, setDuration] = useState<SupportDurationOption>("15m");
  const [reason, setReason] = useState("");
  const [confirmName, setConfirmName] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setTenantSearch("");
      setSelectedTenantId(tenants[0]?.id || "");
      setScope("read_only");
      setDuration("15m");
      setReason("");
      setConfirmName("");
      setError(null);
    }
  }, [isOpen, tenants]);

  const filteredTenants = useMemo(() => {
    const q = tenantSearch.trim().toLowerCase();
    if (!q) return tenants;
    return tenants.filter((t) =>
      `${t.name} ${t.subdomain} ${t.id}`.toLowerCase().includes(q)
    );
  }, [tenants, tenantSearch]);

  const selectedTenant = tenants.find((t) => t.id === selectedTenantId) || null;

  const handleNext = () => {
    setError(null);
    if (step === 1) {
      if (!selectedTenant) {
        setError("Select a tenant to continue.");
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (reason.trim().length < 5) {
        setError("Please provide a clear reason (at least 5 characters).");
        return;
      }
      setStep(3);
    }
  };

  const handleStart = () => {
    if (!selectedTenant) return;
    if (scope === "full" && confirmName.trim() !== selectedTenant.name) {
      setError(`Type "${selectedTenant.name}" exactly to confirm Full access.`);
      return;
    }
    onStartSession({
      tenantId: selectedTenant.id,
      tenantName: selectedTenant.name,
      scope,
      duration,
      reason,
    });
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg">
      <ModalHeader
        title="Start Support Access Session"
        subtitle={`Step ${step} of 3 · Temporary audited tenant access`}
        onClose={onClose}
      />

      <ModalBody className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {["1. Choose Tenant", "2. Scope & Reason", "3. Review & Start"].map((lbl, idx) => (
            <div
              key={lbl}
              className={cn(
                "px-3 py-2 rounded-button-sm border text-xs font-medium text-center",
                step === idx + 1
                  ? "bg-primary/10 border-primary/40 text-primary font-semibold"
                  : step > idx + 1
                  ? "bg-success-bg/30 border-success/30 text-success"
                  : "bg-sunken/50 border-border text-muted"
              )}
            >
              {lbl}
            </div>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-input bg-danger-bg border border-danger/30 text-xs text-danger flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <Input
              value={tenantSearch}
              onChange={(e) => setTenantSearch(e.target.value)}
              placeholder="Search organization name, subdomain, or ID..."
              leftIcon={<Search className="w-4 h-4" />}
            />

            <div className="max-h-60 overflow-y-auto divide-y divide-border/60 border border-border rounded-card bg-surface">
              {filteredTenants.map((t) => {
                const selected = t.id === selectedTenantId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTenantId(t.id)}
                    className={cn(
                      "w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs transition-colors",
                      selected ? "bg-selected" : "hover:bg-sunken/50"
                    )}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-default truncate">{t.name}</p>
                      <p className="font-mono text-[11px] text-muted">
                        {t.subdomain}.zenops.io · {t.id}
                      </p>
                    </div>
                    <Lozenge
                      appearance="subtle"
                      variant={
                        t.status === "active"
                          ? "success"
                          : t.status === "trial"
                          ? "info"
                          : "danger"
                      }
                      size="sm"
                    >
                      {t.status}
                    </Lozenge>
                  </button>
                );
              })}
            </div>

            {selectedTenant?.status === "suspended" && (
              <div className="p-3 rounded-button-sm bg-warning-bg/60 border border-warning/40 text-xs text-default flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                <span>
                  <strong>Warning:</strong> {selectedTenant.name} is currently{" "}
                  <strong>suspended</strong>. Only initiate diagnostic sessions if authorized for
                  incident/compliance investigation.
                </span>
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Access Scope"
                value={scope}
                onChange={(e) => setScope(e.target.value as SupportScope)}
              >
                <option value="read_only">Read-only (diagnostics)</option>
                <option value="limited_write">Limited write (remediation)</option>
                <option value="full">Full access (break-glass)</option>
              </Select>

              <Select
                label="Session Duration"
                value={duration}
                onChange={(e) => setDuration(e.target.value as SupportDurationOption)}
              >
                <option value="15m">15 minutes</option>
                <option value="1h">1 hour</option>
                <option value="4h">4 hours</option>
                <option value="8h">8 hours</option>
                <option value="10s">10 seconds (Dev expiry test)</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-secondary uppercase tracking-wider">
                Reason for Access (required)
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ticket ID or diagnostic justification..."
                className="w-full rounded-input bg-surface border border-border-strong p-3 text-xs text-default focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>
          </div>
        )}

        {step === 3 && selectedTenant && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-card bg-warning-bg/50 border border-warning/40 text-xs text-default flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-warning shrink-0 mt-0.5" />
              <span>
                <strong>Transparency notice:</strong> This session is logged in the platform audit
                trail and is visible to the tenant&apos;s security administrators.
              </span>
            </div>

            <div className="p-4 rounded-card bg-sunken/50 border border-border grid grid-cols-2 gap-y-2 text-xs">
              <span className="text-muted">Tenant</span>
              <span className="font-semibold text-default text-right">{selectedTenant.name}</span>
              <span className="text-muted">Scope</span>
              <span className="font-semibold text-default text-right">{scope}</span>
              <span className="text-muted">Duration</span>
              <span className="font-mono text-default text-right">
                {formatDurationOption(duration)}
              </span>
              <span className="text-muted">Reason</span>
              <span className="text-default text-right truncate">{reason}</span>
            </div>

            {scope === "full" && (
              <div className="space-y-1.5">
                <Input
                  label={`Type "${selectedTenant.name}" to confirm Full access`}
                  value={confirmName}
                  onChange={(e) => setConfirmName(e.target.value)}
                  placeholder={selectedTenant.name}
                />
              </div>
            )}
          </div>
        )}
      </ModalBody>

      <ModalFooter>
        <div className="w-full flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={step === 1 ? onClose : () => setStep((s) => (s === 3 ? 2 : 1))}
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
              onClick={handleStart}
              leftIcon={<Check className="w-3.5 h-3.5" />}
            >
              Start Session
            </Button>
          )}
        </div>
      </ModalFooter>
    </Modal>
  );
}
