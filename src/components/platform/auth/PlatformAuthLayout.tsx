"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useTheme } from "next-themes";
import { Building2, LayoutGrid, Shield } from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { PlatformTopologyGraph } from "@/components/platform/login/PlatformTopologyGraph";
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

export function PlatformAuthLayout({ children }: { children: React.ReactNode }) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted ? resolvedTheme === "dark" : false;

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden grid grid-cols-1 lg:grid-cols-[55fr_45fr] bg-app text-default font-sans">
      {/* Left: BrandPanel (55%, always dark in both themes) */}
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

      {/* Right: Centered Auth Card (45%) */}
      <section className="flex flex-col justify-between p-5 sm:p-7 lg:px-10 lg:py-6 bg-app">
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

        <div className="w-full max-w-md mx-auto my-2 space-y-4">
          <div className="rounded-card bg-surface border border-border shadow-card p-5 sm:p-6 space-y-4">
            {children}
          </div>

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
