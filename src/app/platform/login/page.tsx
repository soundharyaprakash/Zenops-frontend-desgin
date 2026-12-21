"use client";

import React, { useEffect, useId, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  LayoutGrid,
  Lock,
  Mail,
  Shield,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { PlatformTopologyGraph } from "@/components/platform/login/PlatformTopologyGraph";
import {
  DEFAULT_DEMO_ADMIN,
  PLATFORM_SESSION_COOKIE_NAME,
  getPlatformSession,
  setPlatformSession,
} from "@/lib/platform/storage";
import { isDemoAuthEnabled, SESSION_MAX_AGE_MS } from "@/lib/auth/sso";
import { SESSION_COOKIE_NAME } from "@/lib/auth/redirects";
import { cn } from "@/lib/utils";

const FEATURE_HIGHLIGHTS = [
  {
    icon: Building2,
    title: "Tenants & Plans",
    colorClass: "text-[#4B8AFF]",
  },
  {
    icon: LayoutGrid,
    title: "Drag-and-drop Feature Catalog",
    colorClass: "text-[#38BDF8]",
  },
  {
    icon: Shield,
    title: "Single Admin role — full control-plane access",
    colorClass: "text-[#3EF2B5]",
  },
];

const TRUST_BADGES = ["SOC 2", "ISO 27001", "SSO-ready", "99.99% uptime"];

function setDemoMiddlewareCookie(email: string) {
  if (typeof document === "undefined") return;
  const payload = {
    email,
    role: "Platform Admin",
    expiresAt: Date.now() + SESSION_MAX_AGE_MS,
  };
  const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  const maxAgeSec = Math.floor(SESSION_MAX_AGE_MS / 1000);
  document.cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(encoded)}; path=/; max-age=${maxAgeSec}; SameSite=Lax`;
  document.cookie = `${PLATFORM_SESSION_COOKIE_NAME}=${encodeURIComponent(encoded)}; path=/; max-age=${maxAgeSec}; SameSite=Lax`;
}

export default function PlatformLoginPage() {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  const emailId = useId();
  const passwordId = useId();
  const rememberId = useId();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const existing = getPlatformSession();
    if (existing && existing.email) {
      setDemoMiddlewareCookie(existing.email);
      router.replace("/platform/tenants");
      const fallbackTimer = setTimeout(() => {
        if (typeof window !== "undefined" && window.location.pathname.startsWith("/platform/login")) {
          window.location.replace("/platform/tenants");
        }
      }, 600);
      return () => clearTimeout(fallbackTimer);
    }
    setMounted(true);
    setCheckingSession(false);
  }, [router]);

  const isDark = mounted ? resolvedTheme === "dark" : false;
  const showDemoAuth =
    process.env.NEXT_PUBLIC_DEMO_AUTH === "true" ||
    (process.env.NEXT_PUBLIC_DEMO_AUTH !== "false" && isDemoAuthEnabled());

  const completeSignIn = (adminEmail: string, adminName: string, isDemo: boolean) => {
    setSubmitting(true);
    setError(null);
    setPlatformSession({
      name: adminName,
      email: adminEmail,
      role: "Platform Admin",
      isDemo,
      rememberDevice,
      signedInAt: new Date().toISOString(),
    });
    setDemoMiddlewareCookie(adminEmail);
    router.push("/platform/tenants");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password.trim()) {
      setError("Please enter both email and password.");
      return;
    }
    const derivedName =
      trimmedEmail.toLowerCase() === DEFAULT_DEMO_ADMIN.email
        ? DEFAULT_DEMO_ADMIN.name
        : trimmedEmail.split("@")[0].replace(/[._-]+/g, " ");
    completeSignIn(trimmedEmail, derivedName, showDemoAuth);
  };

  const handleDemoAdmin = () => {
    completeSignIn(DEFAULT_DEMO_ADMIN.email, DEFAULT_DEMO_ADMIN.name, true);
  };

  const handleSso = () => {
    completeSignIn(DEFAULT_DEMO_ADMIN.email, DEFAULT_DEMO_ADMIN.name, showDemoAuth);
  };

  const handleKeyEvent = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === "function") {
      setCapsLockOn(e.getModifierState("CapsLock"));
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-app flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-border border-t-primary animate-spin" aria-label="Checking session" />
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden grid grid-cols-1 lg:grid-cols-[55fr_45fr] bg-app text-default font-sans">
      {/* Left: BrandPanel (55%) */}
      <section className="relative flex flex-col justify-between bg-[#0B0F19] text-[#F8FAFC] p-5 sm:p-7 lg:px-10 lg:py-6 overflow-hidden border-b lg:border-b-0 lg:border-r border-white/10">
        {/* Subtle 36px CSS grid texture masked with radial fade */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255, 255, 255, 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.045) 1px, transparent 1px)",
            backgroundSize: "36px 36px",
            maskImage: "radial-gradient(ellipse at 50% 42%, black 25%, transparent 78%)",
            WebkitMaskImage: "radial-gradient(ellipse at 50% 42%, black 25%, transparent 78%)",
          }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full opacity-25 blur-3xl"
          style={{ background: "radial-gradient(circle, #1F6BFF 0%, transparent 70%)" }}
          aria-hidden="true"
        />

        {/* Top Logo */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2.5 select-none">
            <Image
              src="/brand/zenops-mark.svg"
              alt="ZenOps Control Plane"
              width={36}
              height={36}
              className="h-8 w-auto object-contain"
              priority
            />
            <div className="flex flex-col leading-none">
              <span className="text-[20px] font-bold tracking-tight">
                <span className="text-white">Zen</span>
                <span className="text-[#38BDF8]">Ops</span>
              </span>
              <span className="text-[7.5px] font-semibold tracking-[0.14em] text-[#94A3B8] uppercase mt-0.5">
                Service Management Platform
              </span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-medium text-[#CBD5E1]">
            <Shield className="w-3.5 h-3.5 text-[#4B8AFF]" />
            Platform Plane
          </span>
        </div>

        {/* Center: Headline + Subtitle + Features + Topology */}
        <div className="relative z-10 my-3 space-y-3.5 max-w-xl">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl xl:text-[32px] font-bold tracking-tight text-white leading-[1.15]">
              Control every tenant. One control plane.
            </h1>
            <p className="text-xs sm:text-[13px] text-[#94A3B8] leading-relaxed max-w-lg">
              Organizations, plans and feature entitlements — isolated from every customer CMDB workspace.
            </p>
          </div>

          <div className="space-y-2">
            {FEATURE_HIGHLIGHTS.map((feat) => {
              const Icon = feat.icon;
              return (
                <div key={feat.title} className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-md bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                    <Icon className={cn("w-3.5 h-3.5", feat.colorClass)} />
                  </div>
                  <p className="text-xs font-medium text-[#E2E8F0]">{feat.title}</p>
                </div>
              );
            })}
          </div>

          <PlatformTopologyGraph />
        </div>

        {/* Bottom Trust Strip */}
        <div className="relative z-10 pt-3 border-t border-white/10 flex flex-wrap items-center gap-2 text-[11px] text-[#CBD5E1]">
          {TRUST_BADGES.map((badge) => (
            <span
              key={badge}
              className="px-2.5 py-1 rounded-md bg-white/5 border border-white/10 font-mono"
            >
              {badge}
            </span>
          ))}
        </div>
      </section>

      {/* Right: PlatformLoginForm (45%) */}
      <section className="flex flex-col justify-between p-5 sm:p-7 lg:px-10 lg:py-6 bg-app">
        {/* Top bar: mobile logo + theme toggle */}
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <Image
              src={isDark ? "/brand/zenops-logo-dark.png" : "/brand/zenops-logo-light.png"}
              alt="ZenOps"
              width={136}
              height={32}
              className="h-7 w-auto object-contain"
              priority
            />
          </div>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>

        {/* Centered Form Card */}
        <div className="w-full max-w-md mx-auto my-2 space-y-4">
          <div className="rounded-card bg-surface border border-border shadow-card p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-default leading-snug">
                  Welcome back, Platform Admin
                </h2>
                {showDemoAuth && (
                  <Lozenge appearance="subtle" variant="info" size="sm" className="shrink-0 mt-0.5">
                    Demo mode
                  </Lozenge>
                )}
              </div>
              <p className="text-xs text-muted">ZenOps staff only</p>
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

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Work Email */}
              <div className="relative">
                <Mail className="w-4 h-4 text-muted pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id={emailId}
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder=" "
                  className="peer w-full h-12 pl-10 pr-3.5 pt-4 pb-1 rounded-input bg-surface border border-border text-sm text-default focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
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

              {/* Password + Show/Hide + Caps Lock */}
              <div className="space-y-1.5">
                <div className="relative">
                  <Lock className="w-4 h-4 text-muted pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id={passwordId}
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={handleKeyEvent}
                    onKeyUp={handleKeyEvent}
                    placeholder=" "
                    className="peer w-full h-12 pl-10 pr-10 pt-4 pb-1 rounded-input bg-surface border border-border text-sm text-default focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
                  />
                  <label
                    htmlFor={passwordId}
                    className={cn(
                      "pointer-events-none absolute left-10 transition-all duration-150 text-muted",
                      "top-3.5 text-xs peer-focus:top-1.5 peer-focus:text-[10px] peer-focus:text-primary",
                      "peer-[:not(:placeholder-shown)]:top-1.5 peer-[:not(:placeholder-shown)]:text-[10px]"
                    )}
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-default transition-colors"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {capsLockOn && (
                  <p className="text-[11px] text-warning flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Caps Lock is on
                  </p>
                )}
              </div>

              {/* Remember device + Forgot password */}
              <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
                <label
                  htmlFor={rememberId}
                  className="inline-flex items-center gap-2 text-secondary cursor-pointer select-none"
                >
                  <input
                    id={rememberId}
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="h-4 w-4 rounded border-border-strong text-primary focus:ring-primary/30"
                  />
                  Remember this device
                </label>

                <Link
                  href="/platform/forgot-password"
                  className="font-medium text-primary hover:underline"
                >
                  Forgot password?
                </Link>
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
                Sign in to Platform Admin
              </Button>
            </form>

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-border" />
              <span className="px-3 text-[10.5px] uppercase tracking-wider text-muted">
                OR
              </span>
              <div className="flex-grow border-t border-border" />
            </div>

            <div className="space-y-3">
              <Button
                type="button"
                variant="secondary"
                className="w-full h-10 rounded-button bg-sunken hover:bg-border/50 border border-border/60"
                leftIcon={<KeyRound className="w-4 h-4 text-muted" />}
                onClick={handleSso}
              >
                Continue with SSO
              </Button>

              {showDemoAuth && (
                <button
                  type="button"
                  onClick={handleDemoAdmin}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1 text-xs font-medium text-primary hover:underline transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Continue as demo admin
                </button>
              )}
            </div>

            <div className="pt-4 border-t border-border/60 text-center text-xs text-muted">
              Not a platform admin?{" "}
              <Link
                href="/login"
                className="font-medium text-primary hover:underline transition-colors"
              >
                Go to tenant workspace sign-in
              </Link>
            </div>
          </div>

          {/* Card Footer */}
          <div className="text-center text-[11px] text-muted flex items-center justify-center gap-2">
            <span>&copy; 2026 ZenOps</span>
            <span>&middot;</span>
            <Link href="/login" className="hover:text-default transition-colors">
              Privacy
            </Link>
            <span>&middot;</span>
            <Link href="/login" className="hover:text-default transition-colors">
              Terms
            </Link>
            <span>&middot;</span>
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              Status
            </span>
          </div>
        </div>
        <div className="hidden lg:block" aria-hidden="true" />
      </section>
    </div>
  );
}
