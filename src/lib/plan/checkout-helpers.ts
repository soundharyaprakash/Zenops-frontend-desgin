import type { CurrencyCode } from "@/lib/currency";
import type { InvoiceLineItem } from "@/lib/platform/invoice-types";
import type { TenantPlan } from "@/lib/platform/types";
import { ANNUAL_DISCOUNT_MULTIPLIER } from "./constants";

export type CheckoutBillingCycle = "monthly" | "annual";

export interface AddonCheckoutOrder {
  kind: "addon";
  featureKey: string;
  featureName: string;
  category: string;
  description: string;
  unitPriceUsd: number;
  billingCycle: CheckoutBillingCycle;
}

export interface UpgradeCheckoutOrder {
  kind: "upgrade";
  fromPlan: TenantPlan;
  fromPlanName: string;
  toPlan: TenantPlan;
  toPlanName: string;
  newPlanPriceUsd: number;
  creditUsd: number;
  billingCycle: CheckoutBillingCycle;
  unlockedFeatures: string[];
}

export interface QuoteCheckoutOrder {
  kind: "quote";
  requestId: string;
  title: string;
  quoteAmount: number;
  quoteCurrency: CurrencyCode;
  billing: "monthly" | "one_time";
  featureKey?: string;
  targetPlan?: TenantPlan;
  targetPlanName?: string;
}

export type CheckoutOrder =
  | AddonCheckoutOrder
  | UpgradeCheckoutOrder
  | QuoteCheckoutOrder;

export function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function buildCheckoutLineItems(
  order: CheckoutOrder,
  currency: CurrencyCode,
  convertFromUsd: (usd: number) => number,
  convertAny?: (amount: number, from: CurrencyCode, to: CurrencyCode) => number
): {
  lineItems: InvoiceLineItem[];
  subtotal: number;
  tax: number;
  total: number;
} {
  const lineItems: InvoiceLineItem[] = [];

  if (order.kind === "quote") {
    const rawAmount =
      order.quoteCurrency === currency
        ? order.quoteAmount
        : convertAny
          ? convertAny(order.quoteAmount, order.quoteCurrency, currency)
          : order.quoteCurrency === "USD"
            ? convertFromUsd(order.quoteAmount)
            : order.quoteAmount;
    const unitConverted = roundMoney(rawAmount);
    lineItems.push({
      id: "LI-1",
      kind: order.targetPlan ? "plan" : order.featureKey ? "addon" : "one_off",
      description: `${order.title} (${order.requestId})`,
      quantity: 1,
      unitPrice: unitConverted,
      recurring: order.billing === "monthly",
    });
  } else {
    const cycleMult = order.billingCycle === "annual" ? 12 * ANNUAL_DISCOUNT_MULTIPLIER : 1;
    const cycleLabel = order.billingCycle === "annual" ? "Annual" : "Monthly";

    if (order.kind === "addon") {
      const unitConverted = roundMoney(convertFromUsd(order.unitPriceUsd * cycleMult));
      lineItems.push({
        id: "LI-1",
        kind: "addon",
        description: `${order.featureName} Add-on (${cycleLabel})`,
        quantity: 1,
        unitPrice: unitConverted,
        recurring: true,
      });
    } else {
      const newPriceConverted = roundMoney(convertFromUsd(order.newPlanPriceUsd * cycleMult));
      const creditConverted = roundMoney(convertFromUsd(order.creditUsd * cycleMult));
      lineItems.push({
        id: "LI-1",
        kind: "plan",
        description: `${order.toPlanName} Plan (${cycleLabel})`,
        quantity: 1,
        unitPrice: newPriceConverted,
        recurring: true,
      });
      if (creditConverted > 0) {
        lineItems.push({
          id: "LI-2",
          kind: "discount",
          description: `Credit for current plan (${order.fromPlanName})`,
          quantity: 1,
          unitPrice: -creditConverted,
          recurring: false,
        });
      }
    }
  }

  const subtotal = roundMoney(
    lineItems.reduce((sum, li) => sum + li.quantity * li.unitPrice, 0)
  );
  const taxableBase = Math.max(0, subtotal);
  // GST 18% only when invoice currency is INR (matches invoices-store)
  const tax = currency === "INR" ? roundMoney(taxableBase * 0.18) : 0;
  const total = roundMoney(subtotal + tax);

  return { lineItems, subtotal, tax, total };
}

export function validateCardPayment(input: {
  cardNumber: string;
  expiry: string;
  cvv: string;
  cardHolder: string;
}): { valid: boolean; error?: string; declined?: boolean } {
  const digits = input.cardNumber.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) {
    return { valid: false, error: "Enter a valid 13–19 digit card number." };
  }
  const expMatch = input.expiry.trim().match(/^(\d{2})\/(\d{2})$/);
  if (!expMatch) {
    return { valid: false, error: "Enter expiry as MM/YY." };
  }
  const expMonth = Number(expMatch[1]);
  const expYear = 2000 + Number(expMatch[2]);
  if (expMonth < 1 || expMonth > 12) {
    return { valid: false, error: "Expiry month must be between 01 and 12." };
  }
  const now = new Date();
  const curYear = now.getUTCFullYear();
  const curMonth = now.getUTCMonth() + 1;
  if (expYear < curYear || (expYear === curYear && expMonth < curMonth)) {
    return { valid: false, error: "Card expiry date cannot be in the past." };
  }
  const cvvDigits = input.cvv.replace(/\D/g, "");
  if (cvvDigits.length < 3 || cvvDigits.length > 4) {
    return { valid: false, error: "Enter a valid 3 or 4 digit CVV." };
  }
  if (input.cardHolder.trim().length < 2) {
    return { valid: false, error: "Enter cardholder name." };
  }
  if (digits.endsWith("0002")) {
    return {
      valid: false,
      declined: true,
      error: "Payment declined by test issuer (card ending 0002). Please try another card.",
    };
  }
  return { valid: true };
}

export function validateUpiPayment(upiId: string): { valid: boolean; error?: string } {
  const trimmed = upiId.trim();
  if (!/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}$/.test(trimmed)) {
    return { valid: false, error: "Enter a valid UPI ID (e.g. finance@okicici)." };
  }
  return { valid: true };
}

export function validateNetBanking(bank: string): { valid: boolean; error?: string } {
  if (!bank.trim()) {
    return { valid: false, error: "Select a bank to continue." };
  }
  return { valid: true };
}
