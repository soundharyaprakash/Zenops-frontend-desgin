"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PlatformSidebar } from "./PlatformSidebar";
import { PlatformHeader } from "./PlatformHeader";
import { PageStatusBar } from "./PageStatusBar";
import { ActiveSessionBanner } from "./ActiveSessionBanner";
import { PlatformScopeProviders } from "./PlatformScopeProviders";
import { ToastContainer } from "@/components/ui/Toast";
import {
  getPlatformSession,
  getPlatformSidebarCollapsed,
  setPlatformSidebarCollapsed,
} from "@/lib/platform/storage";

interface PlatformShellProps {
  children: React.ReactNode;
}

export function PlatformShell({ children }: PlatformShellProps) {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const session = getPlatformSession();
    if (!session || !session.email) {
      router.replace("/platform/login");
      return;
    }
    setAuthorized(true);
    setCollapsed(getPlatformSidebarCollapsed());
  }, [router]);

  if (!authorized) {
    return null;
  }

  const handleToggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      setPlatformSidebarCollapsed(next);
      return next;
    });
  };

  return (
    <PlatformScopeProviders>
      <div className="min-h-screen flex bg-app text-default font-sans antialiased">
        <PlatformSidebar
          collapsed={collapsed}
          onToggleCollapse={handleToggleCollapse}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <PlatformHeader onOpenMobileSidebar={() => setMobileOpen(true)} />
          <PageStatusBar />
          <ActiveSessionBanner />

          <main className="flex-1 w-full max-w-7xl 2xl:max-w-[1600px] mx-auto px-3.5 sm:px-5 lg:px-6 py-6">
            {children}
          </main>
        </div>

        <ToastContainer />
      </div>
    </PlatformScopeProviders>
  );
}
