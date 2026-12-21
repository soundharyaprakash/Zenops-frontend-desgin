"use client";

import React, { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowRight, Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { PlatformAuthLayout } from "@/components/platform/auth/PlatformAuthLayout";
import { useCMDB } from "@/context/cmdb-context";
import { isDemoAuthEnabled } from "@/lib/auth/sso";
import { requestPlatformPasswordReset } from "@/lib/platform/password-reset";
import { cn } from "@/lib/utils";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function PlatformForgotPasswordPage() {
  const router = useRouter();
  const { showToast } = useCMDB();
  const emailId = useId();
  const isDemoMode =
    process.env.NEXT_PUBLIC_DEMO_AUTH === "true" ||
    (process.env.NEXT_PUBLIC_DEMO_AUTH !== "false" && isDemoAuthEnabled());

  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      setError("Please enter your work email address.");
      return;
    }
    if (!EMAIL_REGEX.test(trimmed)) {
      setError("Please enter a valid work email address.");
      return;
    }

    setSubmitting(true);
    setError(null);

    const res = requestPlatformPasswordReset(trimmed);
    if (!res.ok) {
      setSubmitting(false);
      setError(
        `Too many reset requests from this browser. Please wait ${res.retryAfterMinutes} minute(s) before trying again.`
      );
      return;
    }

    showToast(
      "info",
      "Verification code sent",
      `If an account exists for ${res.maskedEmail}, a 6-digit security code has been sent.`
    );
    router.push(`/platform/verify-otp?token=${encodeURIComponent(res.tokenId)}`);
  };

  return (
    <PlatformAuthLayout>
      <div className="space-y-1">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-default leading-snug">
            Reset your admin password
          </h2>
          {isDemoMode && (
            <Lozenge appearance="subtle" variant="info" size="sm" className="shrink-0 mt-0.5">
              Demo mode
            </Lozenge>
          )}
        </div>
        <p className="text-xs text-muted">ZenOps staff only</p>
        <p className="text-xs text-secondary pt-1 leading-relaxed">
          Enter your work email and we will send a 6-digit verification code valid for 15 minutes.
        </p>
      </div>

      <div aria-live="polite">
        {error && (
          <div
            role="alert"
            className="p-3 rounded-input bg-danger-bg border border-danger/30 text-xs text-danger flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        <div className="relative">
          <Mail className="w-4 h-4 text-muted pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            id={emailId}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (error) setError(null);
            }}
            placeholder=" "
            className="peer w-full h-12 pl-10 pr-3.5 pt-4 pb-1 rounded-input bg-surface border border-border-strong text-sm text-default focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
          />
          <label
            htmlFor={emailId}
            className={cn(
              "pointer-events-none absolute left-10 transition-all duration-150 text-muted",
              "top-3.5 text-xs peer-focus:top-1.5 peer-focus:text-[10px] peer-focus:text-primary",
              "peer-[:not(:placeholder-shown)]:top-1.5 peer-[:not(:placeholder-shown)]:text-[10px]"
            )}
          >
            Work email
          </label>
        </div>

        <Button
          type="submit"
          variant="primary"
          className="w-full h-11 rounded-button border-0 text-white shadow-sm hover:opacity-95 transition-opacity"
          style={{
            background: "linear-gradient(90deg, #1F6BFF 0%, #1692FF 55%, #06B6D4 100%)",
          }}
          isLoading={submitting}
          rightIcon={<ArrowRight className="w-4 h-4" />}
        >
          Continue to verification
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
    </PlatformAuthLayout>
  );
}
