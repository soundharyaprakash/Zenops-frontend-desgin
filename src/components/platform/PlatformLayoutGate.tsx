
"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { PlatformShell } from "@/components/platform/PlatformShell";

export function PlatformLayoutGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const isPlatformAuth =
    pathname === "/platform/login" ||
    pathname.startsWith("/platform/login/") ||
    pathname === "/platform/forgot-password" ||
    pathname.startsWith("/platform/forgot-password/") ||
    pathname === "/platform/reset-password" ||
    pathname.startsWith("/platform/reset-password/") ||
    pathname === "/platform/verify-otp" ||
    pathname.startsWith("/platform/verify-otp/");

  if (isPlatformAuth) {
    return <>{children}</>;
  }

  return <PlatformShell>{children}</PlatformShell>;
}
