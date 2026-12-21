"use client";

import { safeGetJson, safeSetJson } from "@/lib/storage";
import { appendPlatformAuditEvent } from "./platform-audit-store";

export const PLATFORM_RESET_STORAGE_KEY = "zenops_platform_reset_v1";
const RESET_EXPIRY_MS = 15 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 5;

export interface PlatformResetRecord {
  tokenId: string;
  maskedEmail: string;
  expiresAt: number;
  used: boolean;
  requestTimestamps?: number[];
}

export interface PasswordStrengthResult {
  score: number;
  label: "Weak" | "Fair" | "Good" | "Strong";
  isValid: boolean;
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
  };
}

export function maskEmail(rawEmail: string): string {
  const trimmed = rawEmail.trim();
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0) return "***";
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (!domain) return "***";
  const visiblePrefix = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visiblePrefix}***@${domain}`;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    minLength: password.length >= 12,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };

  const score = Object.values(checks).filter(Boolean).length;
  const isValid = score === 5;
  const label: PasswordStrengthResult["label"] =
    score <= 2 ? "Weak" : score === 3 ? "Fair" : score === 4 ? "Good" : "Strong";

  return { score, label, isValid, checks };
}

export type RequestResetResult =
  | {
      ok: true;
      tokenId: string;
      maskedEmail: string;
      expiresAt: number;
    }
  | {
      ok: false;
      rateLimited: true;
      retryAfterMinutes: number;
    };

export function requestPlatformPasswordReset(email: string): RequestResetResult {
  const now = Date.now();
  const existing = safeGetJson<Partial<PlatformResetRecord> | null>(
    PLATFORM_RESET_STORAGE_KEY,
    null
  );

  const recentTimestamps = Array.isArray(existing?.requestTimestamps)
    ? existing.requestTimestamps.filter(
        (ts) => typeof ts === "number" && Number.isFinite(ts) && now - ts < RATE_LIMIT_WINDOW_MS
      )
    : [];

  if (recentTimestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    const oldest = Math.min(...recentTimestamps);
    const retryAfterMinutes = Math.max(
      1,
      Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 60000)
    );
    return { ok: false, rateLimited: true, retryAfterMinutes };
  }

  const tokenId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  const masked = maskEmail(email);
  const expiresAt = now + RESET_EXPIRY_MS;

  const record: PlatformResetRecord = {
    tokenId,
    maskedEmail: masked,
    expiresAt,
    used: false,
    requestTimestamps: [...recentTimestamps, now],
  };

  safeSetJson(PLATFORM_RESET_STORAGE_KEY, record);

  appendPlatformAuditEvent({
    module: "auth",
    action: "Admin password reset requested",
    target: masked,
    summary: `Admin password reset requested for ${masked}`,
    severity: "sensitive",
  });

  return {
    ok: true,
    tokenId,
    maskedEmail: masked,
    expiresAt,
  };
}

export type TokenValidationResult =
  | { valid: true; maskedEmail: string }
  | { valid: false; reason: "missing" | "invalid" | "expired" | "used" };

export function validatePlatformResetToken(token: string | null): TokenValidationResult {
  const trimmed = (token || "").trim();
  if (!trimmed) {
    return { valid: false, reason: "missing" };
  }

  const record = safeGetJson<Partial<PlatformResetRecord> | null>(
    PLATFORM_RESET_STORAGE_KEY,
    null
  );

  if (!record || typeof record.tokenId !== "string" || record.tokenId !== trimmed) {
    return { valid: false, reason: "invalid" };
  }

  if (record.used) {
    return { valid: false, reason: "used" };
  }

  if (typeof record.expiresAt !== "number" || Date.now() > record.expiresAt) {
    return { valid: false, reason: "expired" };
  }

  return {
    valid: true,
    maskedEmail: record.maskedEmail || "***",
  };
}

export function completePlatformPasswordReset(
  token: string | null
): { ok: true; maskedEmail: string } | { ok: false; reason: "missing" | "invalid" | "expired" | "used" } {
  const check = validatePlatformResetToken(token);
  if (!check.valid) {
    return { ok: false, reason: check.reason };
  }

  const existing = safeGetJson<Partial<PlatformResetRecord> | null>(
    PLATFORM_RESET_STORAGE_KEY,
    null
  );

  const updated: PlatformResetRecord = {
    tokenId: existing?.tokenId || (token || "").trim(),
    maskedEmail: check.maskedEmail,
    expiresAt: typeof existing?.expiresAt === "number" ? existing.expiresAt : Date.now(),
    used: true,
    requestTimestamps: Array.isArray(existing?.requestTimestamps)
      ? existing.requestTimestamps
      : [],
  };

  safeSetJson(PLATFORM_RESET_STORAGE_KEY, updated);

  appendPlatformAuditEvent({
    module: "auth",
    action: "Admin password reset completed",
    target: check.maskedEmail,
    summary: `Admin password reset completed for ${check.maskedEmail}`,
    severity: "sensitive",
  });

  return { ok: true, maskedEmail: check.maskedEmail };
}
