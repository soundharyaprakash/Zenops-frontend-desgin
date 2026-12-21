"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Play,
  Receipt,
  RotateCcw,
  Send,
  XCircle,
} from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Lozenge } from "@/components/ui/Lozenge";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { addDaysDateOnly, formatDateKeyInTimeZone } from "@/lib/timezone/timezone";
import { useCMDB } from "@/context/cmdb-context";
import { resolveTenantDisplay } from "@/lib/platform/tenant-resolve";
import type { Tenant } from "@/lib/platform/types";
import {
  isQuoteExpired,
  type CustomerRequest,
  type CustomerRequestQuote,
} from "@/lib/plan/requests-store";
import { getRequestStatusBadge } from "@/components/plan/RequestDetailDrawer";

interface CustomerRequestDrawerProps {
  request: CustomerRequest | null;
  tenants: Tenant[];
  onClose: () => void;
  onMoveToReview: (id: string, note?: string) => boolean;
  onSendQuote: (id: string, quote: CustomerRequestQuote) => boolean;
  onApproveFree: (id: string, note?: string) => boolean;
  onDecline: (id: string, reason: string) => boolean;
}

export function CustomerRequestDrawer({
  request,
  tenants,
  onClose,
  onMoveToReview,
  onSendQuote,
  onApproveFree,
  onDecline,
}: CustomerRequestDrawerProps) {
  const { formatDisplayMoney } = useDisplayCurrency();
  const { timezone, formatDateTime } = useTimezone();
  const { showToast } = useCMDB();

  const [reviewNote, setReviewNote] = useState("");
  const [quoteAmountUsd, setQuoteAmountUsd] = useState("99");
  const [quoteBilling, setQuoteBilling] = useState<"monthly" | "one_time">("monthly");
  const [quoteValidUntil, setQuoteValidUntil] = useState("");
  const [quoteNote, setQuoteNote] = useState("");
  const [freeNote, setFreeNote] = useState("");
  const [declineReason, setDeclineReason] = useState("");
  const [withdrawNote, setWithdrawNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<
    "quote" | "approve_free" | "decline" | "withdraw" | null
  >(null);

  useEffect(() => {
    if (!request) return;
    setReviewNote("");
    setQuoteAmountUsd(request.quote ? String(request.quote.amount) : "99");
    setQuoteBilling(request.quote?.billing || "monthly");
    setQuoteValidUntil(
      request.quote?.validUntil ||
        addDaysDateOnly(formatDateKeyInTimeZone(new Date(), timezone), 14)
    );
    setQuoteNote(request.quote?.note || "");
    setFreeNote("");
    setDeclineReason("");
    setWithdrawNote("");
    setError(null);
    setConfirmMode(null);
  }, [request, timezone]);

  if (!request) return null;

  const badge = getRequestStatusBadge(request.status);
  const tenantInfo = resolveTenantDisplay(request.tenantId, tenants, request.tenantName);
  const matchedTenant = tenants.find((t) => t.id === tenantInfo.id);
  const numericAmount = Math.max(0, Number(quoteAmountUsd) || 0);
  const previewMoney = formatDisplayMoney(numericAmount, "USD");
  const expired = request.status === "quoted" && isQuoteExpired(request.quote, "UTC");

  const handleConfirm = () => {
    setError(null);
    if (confirmMode === "quote") {
      if (numericAmount <= 0 || !quoteValidUntil) {
        setError("Enter a quote amount > 0 and a valid-until date.");
        setConfirmMode(null);
        return;
      }
      onSendQuote(request.id, {
        amount: numericAmount,
        currency: "USD",
        billing: quoteBilling,
        validUntil: quoteValidUntil,
        note: quoteNote.trim() || undefined,
      });
      showToast("success", "Quote sent", `${request.id} quoted to ${tenantInfo.name}.`);
    } else if (confirmMode === "approve_free") {
      onApproveFree(request.id, freeNote);
      showToast("success", "Approved at no cost", `${request.id} ready for customer activation.`);
    } else if (confirmMode === "decline") {
      if (declineReason.trim().length < 3) {
        setError("A decline reason is required.");
        setConfirmMode(null);
        return;
      }
      onDecline(request.id, declineReason);
      showToast("info", "Request declined", request.id);
    } else if (confirmMode === "withdraw") {
      onMoveToReview(request.id, withdrawNote.trim() || "Quote withdrawn by admin");
      showToast("info", "Quote withdrawn", `${request.id} returned to review.`);
    }
    setConfirmMode(null);
  };

  return (
    <>
      <Drawer
        isOpen={Boolean(request)}
        onClose={onClose}
        title={request.title}
        description={`${request.id} · Submitted ${formatDateTime(request.createdAt)}`}
        size="lg"
      >
        <div className="space-y-5">
          {/* Status & Tenant Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Lozenge appearance="subtle" variant={badge.variant} size="sm">
                {badge.label}
              </Lozenge>
              {expired && (
                <Lozenge appearance="subtle" variant="danger" size="sm">
                  Quote expired
                </Lozenge>
              )}
              <Lozenge appearance="subtle" variant="neutral" size="sm">
                {request.type.replace(/_/g, " ")}
              </Lozenge>
              <Lozenge
                appearance="subtle"
                variant={request.priority === "urgent" ? "danger" : "neutral"}
                size="sm"
              >
                {request.priority}
              </Lozenge>
            </div>

            {tenantInfo.exists ? (
              <Link
                href={`/platform/tenants/${tenantInfo.id}`}
                onClick={onClose}
                className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1"
              >
                {tenantInfo.name}
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <span className="text-xs font-semibold text-default">{tenantInfo.name}</span>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-input bg-danger-bg border border-danger/30 text-xs text-danger flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Request Details */}
          <div className="p-4 rounded-card bg-sunken/50 border border-border space-y-2 text-xs">
            <p className="text-sm text-default whitespace-pre-wrap">{request.message}</p>
            <div className="pt-2 border-t border-border/70 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-muted">
              <span>
                Plan: <strong className="text-default">{matchedTenant?.plan || "—"}</strong>
              </span>
              <span>
                Contact: <strong className="text-default">{request.contactName}</strong> ({request.contactEmail})
              </span>
              {request.featureKey && (
                <span>
                  Feature: <code className="font-mono text-default">{request.featureKey}</code>
                </span>
              )}
              {request.targetPlan && (
                <span>
                  Target plan: <strong className="text-default">{request.targetPlan}</strong>
                </span>
              )}
            </div>
          </div>

          {/* SUBMITTED -> Start Review */}
          {request.status === "submitted" && (
            <div className="p-4 rounded-card border border-border bg-surface space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted">
                Triage Request
              </h4>
              <Input
                label="Review note (optional)"
                placeholder="Initial triage notes..."
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
              />
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Play className="w-3.5 h-3.5" />}
                onClick={() => {
                  onMoveToReview(request.id, reviewNote);
                  showToast("info", "Review started", request.id);
                }}
              >
                Start review
              </Button>
            </div>
          )}

          {/* IN_REVIEW -> Send Quote / Approve Free / Decline */}
          {request.status === "in_review" && (
            <div className="space-y-4">
              <div className="p-4 rounded-card border border-primary/30 bg-primary/5 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-primary">
                  Send Quote
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Input
                    label="Amount (USD)"
                    type="number"
                    value={quoteAmountUsd}
                    onChange={(e) => setQuoteAmountUsd(e.target.value)}
                  />
                  <Select
                    label="Billing"
                    value={quoteBilling}
                    onChange={(e) => setQuoteBilling(e.target.value as "monthly" | "one_time")}
                  >
                    <option value="monthly">Monthly</option>
                    <option value="one_time">One-time</option>
                  </Select>
                  <Input
                    label="Valid until"
                    type="date"
                    value={quoteValidUntil}
                    onChange={(e) => setQuoteValidUntil(e.target.value)}
                  />
                </div>
                <Input
                  label="Quote note"
                  placeholder="Scope, SLA, or implementation notes..."
                  value={quoteNote}
                  onChange={(e) => setQuoteNote(e.target.value)}
                />
                <div className="p-2.5 rounded-input bg-surface border border-border text-xs flex items-center justify-between">
                  <span className="text-muted">Customer preview:</span>
                  <span className="font-mono font-bold text-default tabular-nums">
                    {previewMoney.formatted} ({quoteBilling === "monthly" ? "Monthly" : "One-time"})
                  </span>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Send className="w-3.5 h-3.5" />}
                  onClick={() => setConfirmMode("quote")}
                >
                  Send quote
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-card border border-border bg-surface space-y-2.5">
                  <h5 className="text-xs font-bold text-default">Approve at no cost</h5>
                  <Input
                    placeholder="Approval note (optional)"
                    value={freeNote}
                    onChange={(e) => setFreeNote(e.target.value)}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<CheckCircle2 className="w-3.5 h-3.5 text-success" />}
                    onClick={() => setConfirmMode("approve_free")}
                  >
                    Approve at no cost
                  </Button>
                </div>

                <div className="p-3.5 rounded-card border border-border bg-surface space-y-2.5">
                  <h5 className="text-xs font-bold text-default">Decline request</h5>
                  <Input
                    placeholder="Reason (required)"
                    value={declineReason}
                    onChange={(e) => setDeclineReason(e.target.value)}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<XCircle className="w-3.5 h-3.5 text-danger" />}
                    onClick={() => {
                      if (declineReason.trim().length < 3) {
                        setError("Please enter a decline reason (at least 3 characters).");
                        return;
                      }
                      setConfirmMode("decline");
                    }}
                  >
                    Decline
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* QUOTED -> Show Quote & Withdraw */}
          {request.status === "quoted" && request.quote && (
            <div className="p-4 rounded-card border border-border bg-surface space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-default">Active Quote</span>
                <span className="font-mono font-bold text-primary tabular-nums">
                  {formatDisplayMoney(request.quote.amount, request.quote.currency).formatted} (
                  {request.quote.billing === "monthly" ? "Monthly" : "One-time"})
                </span>
              </div>
              {request.quote.validUntil && (
                <p className="text-xs text-muted">Valid until: {request.quote.validUntil}</p>
              )}
              <Input
                placeholder="Reason for withdrawing quote (optional)"
                value={withdrawNote}
                onChange={(e) => setWithdrawNote(e.target.value)}
              />
              <Button
                variant="outline"
                size="sm"
                leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                onClick={() => setConfirmMode("withdraw")}
              >
                Withdraw quote
              </Button>
            </div>
          )}

          {/* COMPLETED -> Linked Invoice & Activation */}
          {request.status === "completed" && (
            <div className="p-4 rounded-card bg-success/10 border border-success/30 space-y-1.5 text-xs">
              <p className="font-bold text-default flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-success" />
                Request Completed
              </p>
              <p className="text-secondary">
                Invoice: <span className="font-mono font-semibold text-default">{request.orderId || "No invoice (free enablement)"}</span>
              </p>
              <p className="text-secondary">
                Activated:{" "}
                <strong className="text-default">
                  {request.targetPlan || request.featureKey || request.title}
                </strong>
              </p>
            </div>
          )}

          {/* Status Timeline */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Status Timeline
            </h4>
            <div className="border border-border rounded-card divide-y divide-border/60 bg-surface">
              {request.history.map((h, idx) => (
                <div key={`${h.at}-${idx}`} className="px-3.5 py-2.5 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-default">{h.action}</span>
                    <span className="font-mono text-[11px] text-muted tabular-nums">
                      {formatDateTime(h.at)}
                    </span>
                  </div>
                  <p className="text-secondary">
                    {h.actor}
                    {h.note ? ` — ${h.note}` : ""}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Drawer>

      {/* Confirmation Modal */}
      <Modal
        isOpen={Boolean(confirmMode)}
        onClose={() => setConfirmMode(null)}
        size="sm"
      >
        <ModalHeader
          title={
            confirmMode === "quote"
              ? "Confirm Send Quote"
              : confirmMode === "approve_free"
                ? "Confirm Free Approval"
                : confirmMode === "decline"
                  ? "Confirm Decline Request"
                  : "Confirm Withdraw Quote"
          }
          subtitle={`${request.id} · ${tenantInfo.name}`}
          onClose={() => setConfirmMode(null)}
        />
        <ModalBody>
          <p className="text-xs text-secondary">
            {confirmMode === "quote"
              ? `Send a ${quoteBilling} quote of ${previewMoney.formatted} to ${tenantInfo.name}?`
              : confirmMode === "approve_free"
                ? `Approve ${request.title} at no cost so ${tenantInfo.name} can activate it immediately?`
                : confirmMode === "decline"
                  ? `Decline ${request.id} permanently? Reason: "${declineReason.trim()}"`
                  : `Withdraw the active quote and return ${request.id} to review?`}
          </p>
        </ModalBody>
        <ModalFooter>
          <Button variant="ghost" onClick={() => setConfirmMode(null)}>
            Cancel
          </Button>
          <Button
            variant={confirmMode === "decline" ? "danger" : "primary"}
            onClick={handleConfirm}
          >
            Confirm
          </Button>
        </ModalFooter>
      </Modal>
    </>
  );
}
