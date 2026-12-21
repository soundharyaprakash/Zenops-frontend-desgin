"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  Receipt,
  Sparkles,
  Wrench,
  XCircle,
} from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Lozenge } from "@/components/ui/Lozenge";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { useTimezone } from "@/lib/timezone/timezone-context";
import { usePermission } from "@/components/rbac/usePermission";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { useCMDB } from "@/context/cmdb-context";
import {
  isQuoteExpired,
  type CustomerRequest,
  type CustomerRequestQuote,
  type CustomerRequestStatus,
} from "@/lib/plan/requests-store";
import type { QuoteCheckoutOrder } from "@/lib/plan/checkout-helpers";

interface RequestDetailDrawerProps {
  request: CustomerRequest | null;
  onClose: () => void;
  onCancelRequest: (requestId: string) => void;
  onDeclineQuote: (requestId: string) => void;
  onAcceptAndPay: (order: QuoteCheckoutOrder) => void;
  onActivateFree: (requestId: string) => void;
  onSimulateAdminStatus?: (
    requestId: string,
    nextStatus: "in_review" | "quoted" | "approved",
    quote?: CustomerRequestQuote
  ) => void;
}

export function getRequestStatusBadge(status: CustomerRequestStatus): {
  label: string;
  variant: "info" | "success" | "warning" | "danger" | "neutral";
} {
  switch (status) {
    case "submitted":
      return { label: "Submitted", variant: "info" };
    case "in_review":
      return { label: "In review", variant: "warning" };
    case "quoted":
      return { label: "Quoted", variant: "info" };
    case "approved":
      return { label: "Approved", variant: "success" };
    case "completed":
      return { label: "Completed", variant: "success" };
    case "declined":
      return { label: "Declined", variant: "danger" };
    case "cancelled":
    default:
      return { label: "Cancelled", variant: "neutral" };
  }
}

export function RequestDetailDrawer({
  request,
  onClose,
  onCancelRequest,
  onDeclineQuote,
  onAcceptAndPay,
  onActivateFree,
  onSimulateAdminStatus,
}: RequestDetailDrawerProps) {
  const { formatDisplayMoney } = useDisplayCurrency();
  const { formatDateTime } = useTimezone();
  const { showToast } = useCMDB();
  const { allowed: canPay } = usePermission(PERMISSIONS.ROLES_DEFINE);

  const [confirmAction, setConfirmAction] = useState<"cancel" | "decline" | null>(null);
  const [simQuoteAmount, setSimQuoteAmount] = useState("99");

  useEffect(() => {
    setConfirmAction(null);
    setSimQuoteAmount("99");
  }, [request?.id]);

  if (!request) return null;

  const badge = getRequestStatusBadge(request.status);
  const isDevMode = process.env.NODE_ENV !== "production";
  const quoteExpired = request.status === "quoted" && isQuoteExpired(request.quote);

  const handleConfirm = () => {
    if (confirmAction === "cancel") {
      onCancelRequest(request.id);
      showToast("info", "Request cancelled", request.id);
    } else if (confirmAction === "decline") {
      onDeclineQuote(request.id);
      showToast("info", "Quote declined", request.id);
    }
    setConfirmAction(null);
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
          {/* Status & Meta */}
          <div className="flex flex-wrap items-center gap-2">
            <Lozenge appearance="subtle" variant={badge.variant} size="sm">
              {badge.label}
            </Lozenge>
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
            {request.orderId && (
              <span className="text-xs font-mono text-success inline-flex items-center gap-1">
                <Receipt className="w-3.5 h-3.5" />
                {request.orderId}
              </span>
            )}
          </div>

          {/* Description & Contact */}
          <div className="p-4 rounded-card bg-sunken/50 border border-border space-y-2 text-xs">
            <p className="text-sm text-default whitespace-pre-wrap">{request.message}</p>
            <div className="pt-2 border-t border-border/70 flex flex-wrap gap-x-5 gap-y-1 text-muted">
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

          {/* Quote Card */}
          {request.quote && (
            <div className="p-4 rounded-card bg-primary/5 border border-primary/30 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Official Quote
                </span>
                <Lozenge
                  appearance="subtle"
                  variant={quoteExpired ? "danger" : "info"}
                  size="sm"
                >
                  {quoteExpired
                    ? "Quote expired"
                    : request.quote.billing === "monthly"
                      ? "Monthly"
                      : "One-time"}
                </Lozenge>
              </div>

              <div className="flex items-baseline justify-between gap-3">
                <span className="text-2xl font-bold text-default tabular-nums">
                  {
                    formatDisplayMoney(request.quote.amount, request.quote.currency)
                      .formatted
                  }
                  {request.quote.billing === "monthly" && (
                    <span className="text-xs font-normal text-muted"> / month</span>
                  )}
                </span>
                {request.quote.validUntil && (
                  <span className="text-xs text-muted">
                    Valid until {request.quote.validUntil}
                  </span>
                )}
              </div>

              {request.quote.note && (
                <p className="text-xs text-secondary">{request.quote.note}</p>
              )}

              {request.status === "quoted" && (
                <div className="pt-2 flex flex-wrap items-center gap-2">
                  {canPay ? (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={quoteExpired}
                      leftIcon={<CreditCard className="w-3.5 h-3.5" />}
                      onClick={() => {
                        onClose();
                        onAcceptAndPay({
                          kind: "quote",
                          requestId: request.id,
                          title: request.title,
                          quoteAmount: request.quote!.amount,
                          quoteCurrency: request.quote!.currency,
                          billing: request.quote!.billing,
                          featureKey: request.featureKey,
                          targetPlan: request.targetPlan,
                          targetPlanName:
                            request.targetPlan === "mid"
                              ? "Mid-level"
                              : request.targetPlan === "enterprise"
                                ? "Enterprise"
                                : undefined,
                        });
                      }}
                    >
                      Accept and pay
                    </Button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-warning">
                      <Lock className="w-3.5 h-3.5" />
                      Ask your admin to accept &amp; pay
                    </span>
                  )}

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmAction("decline")}
                  >
                    Decline quote
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Action Bar for submitted / in_review / approved */}
          {(request.status === "submitted" || request.status === "in_review") && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<XCircle className="w-3.5 h-3.5" />}
                onClick={() => setConfirmAction("cancel")}
              >
                Cancel request
              </Button>
            </div>
          )}

          {request.status === "approved" && (!request.quote || request.quote.amount === 0) && (
            <div className="p-4 rounded-card bg-success/10 border border-success/30 flex items-center justify-between gap-3">
              <div className="text-xs">
                <p className="font-bold text-default">Approved — No payment required</p>
                <p className="text-secondary">Ready to activate immediately for your workspace.</p>
              </div>
              {canPay ? (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                  onClick={() => {
                    onActivateFree(request.id);
                    showToast("success", "Request activated", request.title);
                  }}
                >
                  Activate now
                </Button>
              ) : (
                <span className="text-xs font-semibold text-warning">Ask your admin</span>
              )}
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

          {/* Dev-Only Admin Simulation Helper */}
          {isDevMode && onSimulateAdminStatus && (
            <div className="p-3.5 rounded-card border border-dashed border-border-strong bg-sunken/30 space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5" />
                Dev Only: Simulate admin response
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onSimulateAdminStatus(request.id, "in_review")}
                >
                  Mark In review
                </Button>
                <div className="w-24">
                  <Input
                    label="Quote USD"
                    type="number"
                    value={simQuoteAmount}
                    onChange={(e) => setSimQuoteAmount(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const amt = Math.max(0, Number(simQuoteAmount) || 0);
                    onSimulateAdminStatus(request.id, "quoted", {
                      amount: amt,
                      currency: "USD",
                      validUntil: new Date(Date.now() + 14 * 86400000)
                        .toISOString()
                        .slice(0, 10),
                      note: "Simulated admin quote for testing.",
                      billing: "monthly",
                    });
                  }}
                >
                  Send quote
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onSimulateAdminStatus(request.id, "approved")}
                >
                  Approve (free)
                </Button>
              </div>
            </div>
          )}
        </div>
      </Drawer>

      {/* Confirm Cancel / Decline Modal */}
      <Modal
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        size="sm"
      >
        <ModalHeader
          title={confirmAction === "cancel" ? "Cancel request?" : "Decline quote?"}
          subtitle={`${request.id} — ${request.title}`}
          onClose={() => setConfirmAction(null)}
        />
        <ModalBody>
          <p className="text-xs text-secondary">
            {confirmAction === "cancel"
              ? "This will mark the request as cancelled and stop review."
              : "This will decline the quote and close the request."}
          </p>
        </ModalBody>
        <ModalFooter>
          <Button variant="ghost" onClick={() => setConfirmAction(null)}>
            Keep
          </Button>
          <Button variant="danger" onClick={handleConfirm}>
            {confirmAction === "cancel" ? "Yes, cancel request" : "Yes, decline quote"}
          </Button>
        </ModalFooter>
      </Modal>
    </>
  );
}
