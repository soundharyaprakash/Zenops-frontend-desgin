"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { PlatformShell } from "@/components/platform/PlatformShell";

export function PlatformLayoutGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const isPlatformLogin =
    pathname === "/platform/login" || pathname.startsWith("/platform/login/");

  if (isPlatformLogin) {
    return <>{children}</>;
  }

  return <PlatformShell>{children}</PlatformShell>;
}
