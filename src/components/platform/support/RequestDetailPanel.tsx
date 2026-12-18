"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, Clock, Mail, User, XCircle } from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Lozenge } from "@/components/ui/Lozenge";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { resolveTenantDisplay } from "@/lib/platform/tenant-resolve";
import type {
  SupportDurationOption,
  SupportRequest,
  SupportScope,
} from "@/lib/platform/support-types";
import type { Tenant } from "@/lib/platform/types";
import {
  formatDurationOption,
  getRequestStatusBadgeProps,
  getRequestTypeBadgeProps,
  getScopeBadgeProps,
} from "./supportDisplay";

interface RequestDetailPanelProps {
  request: SupportRequest | null;
  tenants: Tenant[];
  onClose: () => void;
  onApprove: (
    requestId: string,
    opts: { scope: SupportScope; duration: SupportDurationOption; note: string; tenantName: string }
  ) => void;
  onDeny: (requestId: string, reason: string, tenantName: string) => void;
}

export function RequestDetailPanel({
  request,
  tenants,
  onClose,
  onApprove,
  onDeny,
}: RequestDetailPanelProps) {
  const { formatDateTime } = useTimezone();
  const [scope, setScope] = useState<SupportScope>("read_only");
  const [duration, setDuration] = useState<SupportDurationOption>("1h");
  const [note, setNote] = useState("");
  const [denyReason, setDenyReason] = useState("");
  const [confirmMode, setConfirmMode] = useState<"approve" | "deny" | null>(null);
  const [denyError, setDenyError] = useState<string | null>(null);

  useEffect(() => {
    if (request) {
      setScope(request.scope);
      setDuration(request.requestedDuration);
      setNote("");
      setDenyReason("");
      setConfirmMode(null);
      setDenyError(null);
    }
  }, [request]);

  if (!request) return null;

  const tenantInfo = resolveTenantDisplay(request.tenantId, tenants);
  const tenantName = tenantInfo.name;
  const statusBadge = getRequestStatusBadgeProps(request.status);
  const typeBadge = getRequestTypeBadgeProps(request.type);
  const scopeBadge = getScopeBadgeProps(request.scope);

  const handleConfirmApprove = () => {
    onApprove(request.id, { scope, duration, note, tenantName });
    setConfirmMode(null);
    onClose();
  };

  const handleConfirmDeny = () => {
    if (denyReason.trim().length < 3) {
      setDenyError("A denial reason is required.");
      return;
    }
    onDeny(request.id, denyReason, tenantName);
    setConfirmMode(null);
    onClose();
  };

  return (
    <>
      <Drawer
        isOpen={Boolean(request)}
        onClose={onClose}
        title={`${tenantName} · ${request.id}`}
        description={`Requested ${formatDateTime(request.createdAt)}`}
        size="lg"
      >
        <div className="space-y-5">
          {/* Status & Badges */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <Lozenge appearance="subtle" variant={typeBadge.variant} size="sm">
                {typeBadge.label}
              </Lozenge>
              <Lozenge appearance="subtle" variant={scopeBadge.variant} size="sm">
                {scopeBadge.label}
              </Lozenge>
              <Lozenge appearance="subtle" variant={statusBadge.variant} size="sm">
                {statusBadge.label}
              </Lozenge>
            </div>
            {tenantInfo.exists ? (
              <Link
                href={`/platform/tenants/${tenantInfo.id}`}
                onClick={onClose}
                className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1"
              >
                {tenantName}
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <span className="text-xs font-semibold text-default">{tenantName}</span>
            )}
          </div>

          {/* Requester & Role details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-button-sm bg-sunken/60 border border-border space-y-1">
              <span className="text-muted flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" /> Requester
              </span>
              <p className="font-semibold text-default">{request.requesterName}</p>
              <p className="font-mono text-[11px] text-secondary flex items-center gap-1">
                <Mail className="w-3 h-3" /> {request.requesterEmail}
              </p>
            </div>

            <div className="p-3 rounded-button-sm bg-sunken/60 border border-border space-y-1">
              <span className="text-muted flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> Requested Duration
              </span>
              <p className="font-semibold text-default">
                {formatDurationOption(request.requestedDuration)}
              </p>
              {request.type === "role_escalation" && (
                <p className="text-[11px] text-secondary">
                  {request.currentRole} &rarr; <strong>{request.requestedRole}</strong>
                </p>
              )}
            </div>
          </div>

          {/* Reason */}
          <div className="p-4 rounded-card bg-surface border border-border space-y-1.5">
            <p className="text-xs font-semibold text-default">Justification</p>
            <p className="text-xs text-secondary leading-relaxed">{request.reason}</p>
          </div>

          {request.status === "pending" ? (
            <div className="p-4 rounded-card bg-sunken/40 border border-border space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-muted">
                Review Decision
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select
                  label="Approved Scope"
                  value={scope}
                  onChange={(e) => setScope(e.target.value as SupportScope)}
                >
                  <option value="read_only">Read-only</option>
                  <option value="limited_write">Limited write</option>
                  <option value="full">Full access</option>
                </Select>

                <Select
                  label="Approved Duration"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value as SupportDurationOption)}
                >
                  <option value="15m">15 minutes</option>
                  <option value="1h">1 hour</option>
                  <option value="4h">4 hours</option>
                  <option value="8h">8 hours</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-secondary uppercase tracking-wider">
                  Approval Note (optional)
                </label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional governance note for audit trail..."
                  className="w-full rounded-input bg-surface border border-border-strong p-3 text-xs text-default focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  leftIcon={<XCircle className="w-3.5 h-3.5" />}
                  onClick={() => {
                    setDenyError(null);
                    setConfirmMode("deny");
                  }}
                >
                  Deny
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                  onClick={() => setConfirmMode("approve")}
                >
                  Approve Request
                </Button>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-card bg-sunken/40 border border-border space-y-1.5 text-xs">
              <p className="font-semibold text-default">Decision Record</p>
              <p className="text-secondary">
                Status: <strong className="capitalize">{request.status}</strong>
                {request.decidedBy && ` · by ${request.decidedBy}`}
                {request.decidedAt && ` · ${formatDateTime(request.decidedAt)}`}
              </p>
              {request.decisionNote && (
                <p className="text-secondary italic">&ldquo;{request.decisionNote}&rdquo;</p>
              )}
            </div>
          )}
        </div>
      </Drawer>

      {/* Approve Confirm Modal */}
      <Modal
        isOpen={confirmMode === "approve"}
        onClose={() => setConfirmMode(null)}
        size="sm"
      >
        <ModalHeader
          title="Confirm approval?"
          subtitle={`${tenantName} · ${scope} · ${formatDurationOption(duration)}`}
          onClose={() => setConfirmMode(null)}
        />
        <ModalBody className="text-xs text-secondary">
          Approving this request records an immutable platform audit entry.
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setConfirmMode(null)}>
            Cancel
          </Button>
          <Button type="button" variant="primary" onClick={handleConfirmApprove}>
            Confirm Approve
          </Button>
        </ModalFooter>
      </Modal>

      {/* Deny Confirm Modal */}
      <Modal
        isOpen={confirmMode === "deny"}
        onClose={() => setConfirmMode(null)}
        size="sm"
      >
        <ModalHeader
          title="Deny support request?"
          subtitle={`${tenantName} · ${request.requesterName}`}
          onClose={() => setConfirmMode(null)}
        />
        <ModalBody className="space-y-2.5">
          {denyError && (
            <p className="text-xs text-danger font-medium">{denyError}</p>
          )}
          <label className="block text-xs font-semibold text-secondary uppercase tracking-wider">
            Denial Reason (required)
          </label>
          <textarea
            rows={3}
            value={denyReason}
            onChange={(e) => setDenyReason(e.target.value)}
            placeholder="Explain why this request is denied..."
            className="w-full rounded-input bg-surface border border-border-strong p-3 text-xs text-default focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
          />
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setConfirmMode(null)}>
            Cancel
          </Button>
          <Button type="button" variant="danger" onClick={handleConfirmDeny}>
            Confirm Deny
          </Button>
        </ModalFooter>
      </Modal>
    </>
  );
}
