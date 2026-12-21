"use client";

import React, { Suspense, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { PlatformAuthLayout } from "@/components/platform/auth/PlatformAuthLayout";
import { useCMDB } from "@/context/cmdb-context";
import {
  completePlatformPasswordReset,
  evaluatePasswordStrength,
  validatePlatformResetToken,
} from "@/lib/platform/password-reset";
import { cn } from "@/lib/utils";

type TokenState =
  | { status: "validating" }
  | { status: "invalid"; reason: "missing" | "invalid" | "expired" | "used" }
  | { status: "valid"; maskedEmail: string }
  | { status: "success" };

function ResetPasswordInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useCMDB();
  const token = searchParams.get("token");

  const passwordId = useId();
  const confirmId = useId();

  const [tokenState, setTokenState] = useState<TokenState>({ status: "validating" });
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const res = validatePlatformResetToken(token);
    if (res.valid) {
      setTokenState({ status: "valid", maskedEmail: res.maskedEmail });
    } else {
      setTokenState({ status: "invalid", reason: res.reason });
    }
  }, [token]);

  useEffect(() => {
    if (tokenState.status !== "success") return;
    const timer = setTimeout(() => {
      router.push("/platform/login");
    }, 1200);
    return () => clearTimeout(timer);
  }, [tokenState.status, router]);

  const strength = evaluatePasswordStrength(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const canSubmit = strength.isValid && passwordsMatch && !submitting;

  const handleKeyEvent = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === "function") {
      setCapsLockOn(e.getModifierState("CapsLock"));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!strength.isValid) {
      setError("Please satisfy all password complexity requirements.");
      return;
    }
    if (!passwordsMatch) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    setError(null);

    const res = completePlatformPasswordReset(token);
    setSubmitting(false);

    if (!res.ok) {
      setTokenState({ status: "invalid", reason: res.reason });
      return;
    }

    setTokenState({ status: "success" });
    showToast("success", "Password updated. Sign in with your new password.");
  };

  if (tokenState.status === "validating") {
    return (
      <div className="space-y-4 py-2" aria-busy="true" aria-label="Validating reset token">
        <div className="h-6 w-2/3 rounded bg-sunken animate-pulse motion-reduce:animate-none" />
        <div className="h-3.5 w-1/2 rounded bg-sunken animate-pulse motion-reduce:animate-none" />
        <div className="h-12 w-full rounded-input bg-sunken animate-pulse motion-reduce:animate-none" />
        <div className="h-12 w-full rounded-input bg-sunken animate-pulse motion-reduce:animate-none" />
        <div className="h-11 w-full rounded-button bg-sunken animate-pulse motion-reduce:animate-none" />
      </div>
    );
  }

  if (tokenState.status === "invalid") {
    const reasonText =
      tokenState.reason === "expired"
        ? "This reset link has expired (links are valid for 15 minutes)."
        : tokenState.reason === "used"
        ? "This reset link has already been used."
        : "This reset link is invalid or missing a valid token.";

    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-danger-bg border border-danger/30 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4 h-4 text-danger" />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-default">
              Reset link unavailable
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
          Request a new link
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

  if (tokenState.status === "success") {
    return (
      <div className="space-y-4 py-2 text-center" aria-live="polite">
        <div className="w-12 h-12 mx-auto rounded-full bg-success-bg border border-success/30 flex items-center justify-center animate-in zoom-in-75 duration-200 motion-reduce:animate-none">
          <CheckCircle2 className="w-6 h-6 text-success" />
        </div>
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-tight text-default">
            Password updated
          </h2>
          <p className="text-xs text-secondary">
            Redirecting you to Platform Admin sign-in...
          </p>
        </div>
        <Link
          href="/platform/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
        >
          Continue to sign in
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    );
  }

  const strengthColor =
    strength.score <= 2
      ? "bg-danger"
      : strength.score === 3
      ? "bg-warning"
      : strength.score === 4
      ? "bg-primary"
      : "bg-success";

  const checklistItems = [
    { ok: strength.checks.minLength, label: "At least 12 characters" },
    { ok: strength.checks.hasUpper && strength.checks.hasLower, label: "Upper & lower case" },
    { ok: strength.checks.hasNumber, label: "A number" },
    { ok: strength.checks.hasSymbol, label: "A symbol" },
  ];

  return (
    <>
      <div className="space-y-1">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-xl font-bold tracking-tight text-default leading-snug">
            Create new admin password
          </h2>
          <Lozenge appearance="subtle" variant="info" size="sm" className="shrink-0 mt-0.5">
            {tokenState.maskedEmail}
          </Lozenge>
        </div>
        <p className="text-xs text-muted">ZenOps staff only</p>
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

      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        {/* New Password */}
        <div className="space-y-1">
          <div className="relative">
            <Lock className="w-4 h-4 text-muted pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id={passwordId}
              type={showNewPassword ? "text" : "password"}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={handleKeyEvent}
              onKeyUp={handleKeyEvent}
              placeholder=" "
              className="peer w-full h-12 pl-10 pr-10 pt-4 pb-1 rounded-input bg-surface border border-border-strong text-sm text-default focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
            />
            <label
              htmlFor={passwordId}
              className={cn(
                "pointer-events-none absolute left-10 transition-all duration-150 text-muted",
                "top-3.5 text-xs peer-focus:top-1.5 peer-focus:text-[10px] peer-focus:text-primary",
                "peer-[:not(:placeholder-shown)]:top-1.5 peer-[:not(:placeholder-shown)]:text-[10px]"
              )}
            >
              New password
            </label>
            <button
              type="button"
              onClick={() => setShowNewPassword((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-default transition-colors"
              aria-label={showNewPassword ? "Hide password" : "Show password"}
            >
              {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {capsLockOn && (
            <p className="text-[11px] text-warning flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Caps Lock is on
            </p>
          )}
        </div>

        {/* Strength meter + checklist */}
        <div className="space-y-1.5 rounded-input bg-sunken/70 border border-border/70 p-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-muted font-medium">Password strength</span>
            <span className="font-semibold text-default">{strength.label}</span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {[1, 2, 3, 4].map((step) => {
              const filled =
                newPassword.length > 0 &&
                (step === 1 ||
                  (step === 2 && strength.score >= 3) ||
                  (step === 3 && strength.score >= 4) ||
                  (step === 4 && strength.score === 5));
              return (
                <div
                  key={step}
                  className={cn(
                    "h-1.5 rounded-full transition-colors",
                    filled ? strengthColor : "bg-border"
                  )}
                />
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1 pt-1">
            {checklistItems.map((item) => (
              <div
                key={item.label}
                className={cn(
                  "flex items-center gap-1.5 text-[11px]",
                  item.ok ? "text-success font-medium" : "text-muted"
                )}
              >
                <Check className="w-3 h-3 shrink-0" />
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Confirm Password */}
        <div className="space-y-1">
          <div className="relative">
            <Lock className="w-4 h-4 text-muted pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id={confirmId}
              type={showConfirmPassword ? "text" : "password"}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={handleKeyEvent}
              onKeyUp={handleKeyEvent}
              placeholder=" "
              className="peer w-full h-12 pl-10 pr-10 pt-4 pb-1 rounded-input bg-surface border border-border-strong text-sm text-default focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
            />
            <label
              htmlFor={confirmId}
              className={cn(
                "pointer-events-none absolute left-10 transition-all duration-150 text-muted",
                "top-3.5 text-xs peer-focus:top-1.5 peer-focus:text-[10px] peer-focus:text-primary",
                "peer-[:not(:placeholder-shown)]:top-1.5 peer-[:not(:placeholder-shown)]:text-[10px]"
              )}
            >
              Confirm password
            </label>
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-default transition-colors"
              aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
            >
              {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {confirmPassword.length > 0 && !passwordsMatch && (
            <p className="text-[11px] text-danger" aria-live="polite">
              Passwords do not match.
            </p>
          )}
        </div>

        <Button
          type="submit"
          variant="primary"
          disabled={!canSubmit}
          isLoading={submitting}
          className="w-full h-11 rounded-button border-0 text-white shadow-sm hover:opacity-95 transition-opacity disabled:opacity-45"
          style={{
            background: "linear-gradient(90deg, #1F6BFF 0%, #1692FF 55%, #06B6D4 100%)",
          }}
          rightIcon={<ArrowRight className="w-4 h-4" />}
        >
          Update password
        </Button>
      </form>

      <div className="pt-2 border-t border-border/60 text-center text-xs">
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

export default function PlatformResetPasswordPage() {
  return (
    <PlatformAuthLayout>
      <Suspense
        fallback={
          <div className="space-y-4 py-2" aria-busy="true">
            <div className="h-6 w-2/3 rounded bg-sunken animate-pulse motion-reduce:animate-none" />
            <div className="h-12 w-full rounded-input bg-sunken animate-pulse motion-reduce:animate-none" />
            <div className="h-12 w-full rounded-input bg-sunken animate-pulse motion-reduce:animate-none" />
          </div>
        }
      >
        <ResetPasswordInner />
      </Suspense>
    </PlatformAuthLayout>
  );
}
