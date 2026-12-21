"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  KeyRound,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { PlatformAuthLayout } from "@/components/platform/auth/PlatformAuthLayout";
import { isDemoAuthEnabled } from "@/lib/auth/sso";
import { validatePlatformResetToken } from "@/lib/platform/password-reset";
import { cn } from "@/lib/utils";

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 30;

type OtpTokenState =
  | { status: "validating" }
  | { status: "invalid"; reason: "missing" | "invalid" | "expired" | "used" }
  | { status: "valid"; maskedEmail: string };

function VerifyOtpInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const isDemoMode =
    process.env.NEXT_PUBLIC_DEMO_AUTH === "true" ||
    (process.env.NEXT_PUBLIC_DEMO_AUTH !== "false" && isDemoAuthEnabled());

  const [tokenState, setTokenState] = useState<OtpTokenState>({ status: "validating" });
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(""));
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(RESEND_COOLDOWN_SECONDS);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    const res = validatePlatformResetToken(token);
    if (res.valid) {
      setTokenState({ status: "valid", maskedEmail: res.maskedEmail });
    } else {
      setTokenState({ status: "invalid", reason: res.reason });
    }
  }, [token]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  const code = digits.join("");
  const isComplete = code.length === OTP_LENGTH && /^\d{6}$/.test(code);

  const handleChangeDigit = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, "");
    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      setError(null);
      return;
    }

    if (cleaned.length > 1) {
      const slice = cleaned.slice(0, OTP_LENGTH).split("");
      setDigits(() => {
        const next = Array(OTP_LENGTH).fill("");
        slice.forEach((d, idx) => {
          next[idx] = d;
        });
        return next;
      });
      const focusIdx = Math.min(slice.length, OTP_LENGTH - 1);
      inputRefs.current[focusIdx]?.focus();
      setError(null);
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });
    setError(null);
    if (index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isComplete) {
      setError("Please enter all 6 digits of the verification code.");
      return;
    }

    setVerifying(true);
    setError(null);

    const check = validatePlatformResetToken(token);
    if (!check.valid) {
      setVerifying(false);
      setTokenState({ status: "invalid", reason: check.reason });
      return;
    }

    // In pure-frontend demo mode, any 6-digit code proceeds to password reset
    router.push(`/platform/reset-password?token=${encodeURIComponent((token || "").trim())}`);
  };

  if (tokenState.status === "validating") {
    return (
      <div className="space-y-4 py-2" aria-busy="true" aria-label="Validating verification session">
        <div className="h-6 w-2/3 rounded bg-sunken animate-pulse motion-reduce:animate-none" />
        <div className="h-3.5 w-1/2 rounded bg-sunken animate-pulse motion-reduce:animate-none" />
        <div className="grid grid-cols-6 gap-2">
          {Array.from({ length: OTP_LENGTH }).map((_, i) => (
            <div key={i} className="h-12 rounded-input bg-sunken animate-pulse motion-reduce:animate-none" />
          ))}
        </div>
        <div className="h-11 w-full rounded-button bg-sunken animate-pulse motion-reduce:animate-none" />
      </div>
    );
  }

  if (tokenState.status === "invalid") {
    const reasonText =
      tokenState.reason === "expired"
        ? "This verification session has expired (codes are valid for 15 minutes)."
        : tokenState.reason === "used"
        ? "This reset session has already been completed."
        : "This verification link is invalid or missing a valid token.";

    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-danger-bg border border-danger/30 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4 h-4 text-danger" />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-default">
              Verification unavailable
            </h2>
            <p className="text-xs text-muted">ZenOps staff only</p>
          </div>
        </div>

        <div
          role="alert"
          aria-live="polite"
          className="p-3 rounded-input bg-danger-bg border border-danger/30 text-xs text-danger leading-relaxed"
        >
          {reasonText}
        </div>

        <Button
          type="button"
          variant="primary"
          className="w-full h-11 rounded-button border-0 text-white shadow-sm hover:opacity-95 transition-opacity"
          style={{
            background: "linear-gradient(90deg, #1F6BFF 0%, #1692FF 55%, #06B6D4 100%)",
          }}
          rightIcon={<ArrowRight className="w-4 h-4" />}
          onClick={() => router.push("/platform/forgot-password")}
        >
          Request a new code
        </Button>

        <div className="pt-3 border-t border-border/60 text-center text-xs">
          <Link
            href="/platform/login"
            className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-1">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4 text-primary" />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-default leading-snug">
              Enter verification code
            </h2>
          </div>
          {isDemoMode && (
            <Lozenge appearance="subtle" variant="info" size="sm" className="shrink-0 mt-0.5">
              Demo mode
            </Lozenge>
          )}
        </div>
        <p className="text-xs text-muted">ZenOps staff only</p>
        <p className="text-xs text-secondary pt-1 leading-relaxed">
          Enter the 6-digit security code sent to{" "}
          <span className="font-mono font-semibold text-default">{tokenState.maskedEmail}</span>.
        </p>
      </div>

      <div aria-live="polite">
        {error && (
          <div
            role="alert"
            className="p-3 rounded-input bg-danger-bg border border-danger/30 text-xs text-danger flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-6 gap-2" role="group" aria-label="6-digit verification code">
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={(el) => {
                inputRefs.current[index] = el;
              }}
              type="text"
              inputMode="numeric"
              autoComplete={index === 0 ? "one-time-code" : "off"}
              maxLength={6}
              value={digit}
              onChange={(e) => handleChangeDigit(index, e.target.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              aria-label={`Digit ${index + 1}`}
              className={cn(
                "h-12 w-full text-center font-mono text-base font-bold rounded-input bg-surface border border-border-strong text-default focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors tabular-nums"
              )}
            />
          ))}
        </div>

        {isDemoMode && (
          <p className="text-[11px] text-center text-muted font-mono">
            Demo mode: enter any 6-digit code (e.g. 123456) to continue
          </p>
        )}

        <Button
          type="submit"
          variant="primary"
          disabled={!isComplete || verifying}
          isLoading={verifying}
          className="w-full h-11 rounded-button border-0 text-white shadow-sm hover:opacity-95 transition-opacity disabled:opacity-45"
          style={{
            background: "linear-gradient(90deg, #1F6BFF 0%, #1692FF 55%, #06B6D4 100%)",
          }}
          rightIcon={<ArrowRight className="w-4 h-4" />}
        >
          Verify code
        </Button>

        <Button
          type="button"
          variant="secondary"
          disabled={cooldownSeconds > 0}
          onClick={() => setCooldownSeconds(RESEND_COOLDOWN_SECONDS)}
          className="w-full h-10 rounded-button bg-sunken hover:bg-border/50 border border-border/60"
          leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
        >
          {cooldownSeconds > 0 ? `Resend code (${cooldownSeconds}s)` : "Resend code"}
        </Button>
      </form>

      <div className="pt-3 border-t border-border/60 text-center text-xs">
        <Link
          href="/platform/login"
          className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to sign in
        </Link>
      </div>
    </>
  );
}

export default function PlatformVerifyOtpPage() {
  return (
    <PlatformAuthLayout>
      <Suspense
        fallback={
          <div className="space-y-4 py-2" aria-busy="true">
            <div className="h-6 w-2/3 rounded bg-sunken animate-pulse motion-reduce:animate-none" />
            <div className="h-12 w-full rounded-input bg-sunken animate-pulse motion-reduce:animate-none" />
          </div>
        }
      >
        <VerifyOtpInner />
      </Suspense>
    </PlatformAuthLayout>
  );
}
