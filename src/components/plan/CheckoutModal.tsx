"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  Loader2,
  Lock,
  Receipt,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Lozenge } from "@/components/ui/Lozenge";
import { useCMDB } from "@/context/cmdb-context";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import { formatMoney } from "@/lib/currency";
import { usePermissionStrict, evaluatePermissionStrict } from "@/lib/rbac/usePermissionStrict";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { AuthService } from "@/services/auth-service";
import type { Invoice } from "@/lib/platform/invoice-types";
import {
  buildCheckoutLineItems,
  validateCardPayment,
  validateNetBanking,
  validateUpiPayment,
  type CheckoutOrder,
} from "@/lib/plan/checkout-helpers";
import {
  completePurchase,
  createOrderId,
  openPrintableInvoice,
} from "@/lib/plan/purchase-service";
import { cn } from "@/lib/utils";

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: CheckoutOrder | null;
  tenantId: string;
  tenantName: string;
  onSuccessComplete?: (invoice: Invoice) => void;
  onViewBilling?: () => void;
}

type CheckoutStep = 1 | 2 | 3 | 4;
type PaymentTab = "card" | "upi" | "netbanking";

const MOCK_BANKS = [
  "HDFC Bank",
  "ICICI Bank",
  "State Bank of India",
  "Axis Bank",
  "Citibank",
  "HSBC",
];

export function CheckoutModal({
  isOpen,
  onClose,
  order,
  tenantId,
  tenantName,
  onSuccessComplete,
  onViewBilling,
}: CheckoutModalProps) {
  const { showToast, session, userRole, activeTenant } = useCMDB();
  const { displayCurrency, convertAmount } = useDisplayCurrency();
  const { allowed: canPurchase } = usePermissionStrict(PERMISSIONS.PLAN_MANAGE);

  const [step, setStep] = useState<CheckoutStep>(1);
  const [paymentTab, setPaymentTab] = useState<PaymentTab>("card");
  const [orderId, setOrderId] = useState<string>("");
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);

  // Ephemeral payment form state — NEVER stored, logged, or persisted
  const [cardNumber, setCardNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvv, setCvv] = useState("");
  const [cardHolder, setCardHolder] = useState("");
  const [upiId, setUpiId] = useState("");
  const [bank, setBank] = useState(MOCK_BANKS[0]);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const [createdInvoice, setCreatedInvoice] = useState<Invoice | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Reset all ephemeral payment fields whenever modal opens/closes
  useEffect(() => {
    if (!isOpen) {
      setCardNumber("");
      setExpiry("");
      setCvv("");
      setCardHolder("");
      setUpiId("");
      setPaymentError(null);
      submittingRef.current = false;
      return;
    }
    setOrderId(createOrderId());
    setStep(1);
    setPaymentTab("card");
    setPaymentError(null);
    setCreatedInvoice(null);
    submittingRef.current = false;
  }, [isOpen, order]);

  const convertFromUsd = (usd: number) => {
    const converted = convertAmount(usd, "USD", displayCurrency);
    return converted !== null ? converted : usd;
  };

  const convertAny = (amount: number, from: typeof displayCurrency, to: typeof displayCurrency) => {
    const converted = convertAmount(amount, from, to);
    return converted !== null ? converted : amount;
  };

  const pricing = useMemo(() => {
    if (!order) return null;
    return buildCheckoutLineItems(order, displayCurrency, convertFromUsd, convertAny);
  }, [order, displayCurrency]);

  if (!order || !pricing) return null;

  const handleUseTestCard = () => {
    setCardNumber("4242 4242 4242 4242");
    setExpiry("12/28");
    setCvv("424");
    setCardHolder("ZenOps Test Admin");
    setPaymentError(null);
  };

  const handlePayNow = () => {
    if (!canPurchase) {
      setPaymentError("Only CMDB Administrators can complete plan or add-on purchases.");
      return;
    }
    if (submittingRef.current) return;
    setPaymentError(null);

    if (paymentTab === "card") {
      const check = validateCardPayment({ cardNumber, expiry, cvv, cardHolder });
      if (!check.valid) {
        setPaymentError(check.error || "Invalid card details.");
        return;
      }
    } else if (paymentTab === "upi") {
      const check = validateUpiPayment(upiId);
      if (!check.valid) {
        setPaymentError(check.error || "Invalid UPI ID.");
        return;
      }
    } else {
      const check = validateNetBanking(bank);
      if (!check.valid) {
        setPaymentError(check.error || "Select a bank.");
        return;
      }
    }

    const activeSession = session || AuthService.getSession();
    const strictDecision = evaluatePermissionStrict(
      {
        id: activeSession?.userId || "USR-DEMO",
        name: activeSession?.name || "Demo User",
        email: activeSession?.email || "demo@zenops.local",
        role: userRole || activeSession?.role || "Admin",
        tenantId,
        tenantName: activeTenant || tenantName,
        groups: activeSession?.groups || [],
        services: activeSession?.services || [],
      },
      PERMISSIONS.PLAN_MANAGE,
      undefined,
      { audit: false }
    );
    if (!canPurchase || !strictDecision.allowed) {
      setPaymentError("Only a CMDB Administrator can complete plan or add-on purchases.");
      showToast("error", "Permission required", "Ask your CMDB Administrator to complete this purchase.");
      return;
    }

    submittingRef.current = true;

    // Clear sensitive payment inputs immediately before processing
    setCardNumber("");
    setExpiry("");
    setCvv("");
    setCardHolder("");
    setUpiId("");
    setStep(3);

    const activeOrderId = orderId || createOrderId();

    // Run purchase synchronously inside purchase-service (independent of modal lifetime)
    const { invoice } = completePurchase(activeOrderId, order, {
      tenantId,
      tenantName,
      currency: displayCurrency,
      convertFromUsd,
      convertAny,
    });

    setTimeout(() => {
      submittingRef.current = false;
      if (!mountedRef.current) return;
      setCreatedInvoice(invoice);
      setStep(4);
      showToast(
        "success",
        order.kind === "upgrade"
          ? "Plan upgraded"
          : order.kind === "quote"
            ? "Quote accepted & paid"
            : "Add-on activated",
        order.kind === "upgrade"
          ? `${tenantName} is now on ${order.toPlanName}.`
          : order.kind === "quote"
            ? `${order.title} (${order.requestId}) is now completed.`
            : `${order.featureName} is now active.`
      );
      onSuccessComplete?.(invoice);
    }, 350);
  };

  return (
    <Modal isOpen={isOpen} onClose={step === 3 ? () => {} : onClose} size="lg">
      <ModalHeader
        title={
          step === 1
            ? "Review Order"
            : step === 2
              ? "Mock Payment Gateway"
              : step === 3
                ? "Activating Workspace..."
                : "Activation Complete"
        }
        subtitle={`Step ${step} of 4 · ${tenantName}`}
        onClose={onClose}
      />

      <ModalBody className="space-y-4">
        {!canPurchase && (
          <div
            role="alert"
            className="p-3 rounded-input bg-warning/10 border border-warning/30 text-xs text-warning flex items-center gap-2"
          >
            <Lock className="w-4 h-4 shrink-0" />
            <span>Administrator role is required to complete plan or add-on purchases.</span>
          </div>
        )}

        {/* Stepper Bar */}
        <div className="grid grid-cols-4 gap-2 text-[11px] font-semibold">
          {["1. Review", "2. Payment", "3. Activating", "4. Receipt"].map((label, idx) => {
            const num = (idx + 1) as CheckoutStep;
            const active = step === num;
            const done = step > num;
            return (
              <div
                key={label}
                className={cn(
                  "px-2.5 py-1.5 rounded-button-sm border text-center transition-colors",
                  active
                    ? "bg-selected border-primary/40 text-primary"
                    : done
                      ? "bg-success/10 border-success/30 text-success"
                      : "bg-sunken/50 border-border text-muted"
                )}
              >
                {label}
              </div>
            );
          })}
        </div>

        {/* STEP 1: REVIEW */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="p-4 rounded-card bg-sunken/50 border border-border space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted">
                  {order.kind === "upgrade"
                    ? "Plan Upgrade"
                    : order.kind === "quote"
                      ? `Custom Quote (${order.requestId})`
                      : "Add-on Subscription"}
                </span>
                <Lozenge appearance="subtle" variant="info" size="sm">
                  {order.kind === "quote"
                    ? order.billing === "monthly"
                      ? "Monthly"
                      : "One-time"
                    : order.billingCycle === "annual"
                      ? "Annual (-15%)"
                      : "Monthly"}
                </Lozenge>
              </div>

              <div className="divide-y divide-border/70">
                {pricing.lineItems.map((li) => (
                  <div
                    key={li.id}
                    className="py-2 flex items-center justify-between gap-3 text-sm"
                  >
                    <span className={cn(li.kind === "discount" ? "text-success" : "text-default")}>
                      {li.description}
                    </span>
                    <span
                      className={cn(
                        "font-mono font-semibold tabular-nums",
                        li.kind === "discount" ? "text-success" : "text-default"
                      )}
                    >
                      {formatMoney(li.unitPrice * li.quantity, displayCurrency)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-border space-y-1 text-xs">
                <div className="flex justify-between text-secondary tabular-nums">
                  <span>Subtotal</span>
                  <span className="font-mono">
                    {formatMoney(pricing.subtotal, displayCurrency)}
                  </span>
                </div>
                <div className="flex justify-between text-secondary tabular-nums">
                  <span>GST {displayCurrency === "INR" ? "(18%)" : "(0% — non-INR)"}</span>
                  <span className="font-mono">
                    {formatMoney(pricing.tax, displayCurrency)}
                  </span>
                </div>
                <div className="flex justify-between text-base font-bold text-default pt-1.5 border-t border-border/70 tabular-nums">
                  <span>Total due today</span>
                  <span className="font-mono">
                    {formatMoney(pricing.total, displayCurrency)}
                  </span>
                </div>
              </div>
            </div>

            {/* Activation Preview */}
            <div className="p-3.5 rounded-card bg-primary/5 border border-primary/25 space-y-2">
              <p className="text-xs font-bold text-primary flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                You will get:
              </p>
              {order.kind === "addon" ? (
                <div className="text-xs text-default flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">{order.featureName}</p>
                    <p className="text-secondary">{order.description}</p>
                  </div>
                </div>
              ) : order.kind === "quote" ? (
                <div className="text-xs text-default flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">{order.title}</p>
                    <p className="text-secondary">
                      {order.targetPlanName
                        ? `Upgrades workspace to ${order.targetPlanName}`
                        : order.featureKey
                          ? `Activates ${order.featureKey} immediately`
                          : "Marks custom request as completed"}
                    </p>
                  </div>
                </div>
              ) : (
                <ul className="space-y-1 text-xs text-default">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
                    <span>
                      Immediate upgrade to <strong>{order.toPlanName}</strong>
                    </span>
                  </li>
                  {order.unlockedFeatures.slice(0, 4).map((fname) => (
                    <li key={fname} className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
                      <span>Unlocks {fname}</span>
                    </li>
                  ))}
                  {order.unlockedFeatures.length > 4 && (
                    <li className="text-[11px] text-muted pl-5">
                      +{order.unlockedFeatures.length - 4} more capabilities
                    </li>
                  )}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: PAYMENT */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="p-3 rounded-card bg-warning/10 border border-warning/30 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-warning flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                Test mode — no real charge
              </span>
              <span className="font-mono font-bold text-default tabular-nums">
                {formatMoney(pricing.total, displayCurrency)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: "card" as const, label: "Card", icon: CreditCard },
                { id: "upi" as const, label: "UPI", icon: Smartphone },
                { id: "netbanking" as const, label: "Net banking", icon: Building2 },
              ].map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setPaymentTab(tab.id);
                      setPaymentError(null);
                    }}
                    className={cn(
                      "px-3 py-2 rounded-button-sm border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors",
                      paymentTab === tab.id
                        ? "bg-selected border-primary text-primary"
                        : "bg-surface border-border text-secondary hover:text-default"
                    )}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {paymentError && (
              <div
                role="alert"
                className="p-3 rounded-input bg-danger-bg border border-danger/30 text-xs text-danger flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{paymentError}</span>
              </div>
            )}

            {paymentTab === "card" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-muted">
                    Card ending 0002 simulates a declined payment.
                  </span>
                  <button
                    type="button"
                    onClick={handleUseTestCard}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Use test card
                  </button>
                </div>

                <Input
                  label="Card number"
                  placeholder="4242 4242 4242 4242"
                  value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  autoComplete="off"
                />

                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Expiry (MM/YY)"
                    placeholder="12/28"
                    value={expiry}
                    onChange={(e) => setExpiry(e.target.value)}
                    autoComplete="off"
                  />
                  <Input
                    label="CVV"
                    placeholder="424"
                    type="password"
                    value={cvv}
                    onChange={(e) => setCvv(e.target.value)}
                    autoComplete="off"
                  />
                </div>

                <Input
                  label="Cardholder name"
                  placeholder="Name on card"
                  value={cardHolder}
                  onChange={(e) => setCardHolder(e.target.value)}
                  autoComplete="off"
                />
              </div>
            )}

            {paymentTab === "upi" && (
              <Input
                label="UPI ID"
                placeholder="finance@okicici"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                autoComplete="off"
              />
            )}

            {paymentTab === "netbanking" && (
              <Select
                label="Select Bank"
                value={bank}
                onChange={(e) => setBank(e.target.value)}
              >
                {MOCK_BANKS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </Select>
            )}
          </div>
        )}

        {/* STEP 3: PROCESSING */}
        {step === 3 && (
          <div className="py-10 flex flex-col items-center justify-center text-center space-y-3">
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
            <p className="text-sm font-semibold text-default">
              Confirming payment &amp; activating {tenantName}...
            </p>
            <p className="text-xs text-muted">
              Generating invoice and unlocking workspace entitlements.
            </p>
          </div>
        )}

        {/* STEP 4: RECEIPT */}
        {step === 4 && createdInvoice && (
          <div className="space-y-4">
            <div className="p-4 rounded-card bg-success/10 border border-success/30 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-success shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-default">
                  {order.kind === "upgrade"
                    ? `Upgraded to ${order.toPlanName}`
                    : order.kind === "quote"
                      ? `${order.title} activated`
                      : `${order.featureName} activated`}
                </p>
                <p className="text-xs text-secondary">
                  Your workspace entitlements and sidebar modules have been updated immediately.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-card bg-sunken/50 border border-border space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5" /> Invoice ID
                </span>
                <span className="font-mono font-bold text-default">{createdInvoice.id}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Status</span>
                <Lozenge appearance="subtle" variant="success" size="sm">
                  Paid
                </Lozenge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Total paid</span>
                <span className="font-mono font-bold text-default tabular-nums">
                  {formatMoney(createdInvoice.total, createdInvoice.currency)}
                </span>
              </div>
            </div>
          </div>
        )}
      </ModalBody>

      <ModalFooter>
        {step === 1 && (
          <>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={!canPurchase}
              rightIcon={<ArrowRight className="w-4 h-4" />}
              onClick={() => setStep(2)}
            >
              Continue to payment
            </Button>
          </>
        )}

        {step === 2 && (
          <>
            <Button type="button" variant="ghost" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={!canPurchase}
              onClick={handlePayNow}
            >
              Pay {formatMoney(pricing.total, displayCurrency)}
            </Button>
          </>
        )}

        {step === 3 && (
          <Button type="button" variant="primary" disabled isLoading>
            Activating...
          </Button>
        )}

        {step === 4 && createdInvoice && (
          <>
            <Button
              type="button"
              variant="outline"
              leftIcon={<Download className="w-3.5 h-3.5" />}
              onClick={() => openPrintableInvoice(createdInvoice)}
            >
              Download invoice
            </Button>
            {onViewBilling && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onClose();
                  onViewBilling();
                }}
              >
                View Billing
              </Button>
            )}
            <Button type="button" variant="primary" onClick={onClose}>
              Done
            </Button>
          </>
        )}
      </ModalFooter>
    </Modal>
  );
}
