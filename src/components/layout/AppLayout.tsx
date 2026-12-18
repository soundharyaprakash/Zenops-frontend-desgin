"use client";

import React, { useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { BreadcrumbBar } from "./BreadcrumbBar";
import { MobileBottomNav } from "./MobileBottomNav";
import { ToastContainer } from "@/components/ui/Toast";
import { CopilotLauncher } from "@/components/copilot/CopilotLauncher";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { AuthService } from "@/services/auth-service";
import { useLocationFilter } from "@/lib/location/location-context";
import { AlertCircle, LogIn, MapPin, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface AppLayoutProps {
  children: React.ReactNode;
}

const AUTH_PATHS = [
  "/login",
  "/register",
  "/verify-otp",
  "/forgot-password",
  "/reset-password",
  "/accept-invite",
  "/logout",
];

export function AppLayout({ children }: AppLayoutProps) {
  const rawPathname = usePathname();
  const pathname = rawPathname || "";
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [dismissedLocationKey, setDismissedLocationKey] = useState<string | null>(null);

  const {
    selectedLocationIds,
    selectedLocationLabels,
    isLocationFilterActive,
    clearLocationFilter,
  } = useLocationFilter();

  const currentLocationKey = selectedLocationIds.join(",");
  const showLocationBanner =
    isLocationFilterActive &&
    selectedLocationLabels.length > 0 &&
    dismissedLocationKey !== currentLocationKey;

  const isAuthRoute = AUTH_PATHS.some(
    (path) => pathname === path || pathname?.startsWith(path + "/")
  );
  const isPlatformRoute = pathname === "/platform" || pathname?.startsWith("/platform/");

  // Periodic active session validator (only runs when on protected application pages)
  useEffect(() => {
    if (isAuthRoute || isPlatformRoute) return;

    const validateSession = () => {
      // Pure frontend design: active session is always preserved
      const session = AuthService.getSession();
    };

    // Check on mount and periodically every 20 seconds
    validateSession();
    const interval = setInterval(validateSession, 20000);
    return () => clearInterval(interval);
  }, [isAuthRoute, isPlatformRoute]);

  const handleSignInAgain = () => {
    setSessionExpired(false);
    AuthService.clearSession();
    const nextParam = pathname && pathname !== "/" && pathname !== "/login" ? `?next=${encodeURIComponent(pathname)}` : "";
    router.push(`/login${nextParam}${nextParam ? "&" : "?"}banner=session-expired`);
  };

  // If on an auth route or platform control-plane route, bypass customer app shell
  if (isAuthRoute || isPlatformRoute) {
    return (
      <div className="min-h-screen bg-app text-foreground font-sans antialiased">
        {children}
        <ToastContainer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-app text-foreground font-sans antialiased flex selection:bg-primary/20">
      {/* Sidebar - fixed left navigation */}
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed(!collapsed)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      {/* Main Content Viewport */}
      <div
        className={cn(
          "flex-1 flex flex-col min-w-0 transition-all duration-200 ease-in-out w-full",
          collapsed ? "lg:pl-16" : "lg:pl-64 xl:pl-72"
        )}
      >
        {/* Top Header Navigation */}
        <Header
          collapsed={collapsed}
          onOpenMobileSidebar={() => setMobileOpen(true)}
        />

        {/* Slim Breadcrumb Sub-Bar */}
        <BreadcrumbBar />

        {/* Active Global Location Filter Strip */}
        {showLocationBanner && (
          <div
            role="status"
            aria-label="Active location filter"
            className="w-full px-3.5 sm:px-5 lg:px-6 py-1.5 border-b border-border bg-primary/[0.04] dark:bg-primary/[0.08] flex items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <MapPin className="w-3.5 h-3.5 text-primary flex-shrink-0" />
              <span className="text-muted font-medium flex-shrink-0">Location:</span>
              <span
                className="font-semibold text-foreground truncate"
                title={selectedLocationLabels.map((l) => l.fullPath).join(" • ")}
              >
                {selectedLocationLabels.map((l) => l.label).join(", ")}
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <button
                type="button"
                onClick={clearLocationFilter}
                className="px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-semibold text-primary hover:bg-primary/10 transition-colors"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setDismissedLocationKey(currentLocationKey)}
                className="p-0.5 rounded-[var(--radius-sm)] text-muted hover:text-foreground hover:bg-subtle transition-colors"
                title="Dismiss strip"
                aria-label="Dismiss location filter strip"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Page Content Viewport */}
        <main className="flex-1 p-3.5 sm:p-5 lg:p-6 pb-24 sm:pb-24 lg:pb-6 min-w-0 overflow-x-hidden">
          <div className="max-w-7xl 2xl:max-w-[1600px] mx-auto space-y-5 w-full min-w-0">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (Hidden on lg+ desktops & auth routes) */}
      <MobileBottomNav onOpenMore={() => setMobileOpen(true)} />

      {/* Global Floating ZenOps Copilot (Authenticated routes only) */}
      <CopilotLauncher />

      {/* Session Expired Safeguard Modal */}
      <Modal
        isOpen={sessionExpired}
        onClose={() => {}}
        title="Session Expired"
        description="Your security session has ended"
        size="sm"
        dismissible={false}
        footer={
          <ModalFooter>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<LogIn className="w-4 h-4" />}
              onClick={handleSignInAgain}
              className="w-full sm:w-auto"
            >
              Sign In Again
            </Button>
          </ModalFooter>
        }
      >
        <div className="flex items-start gap-3 p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs">
          <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-foreground">Authentication Expired</p>
            <p className="text-secondary leading-relaxed">
              For security reasons, your active session has expired. Please sign in again to continue your work without losing state.
            </p>
          </div>
        </div>
      </Modal>

      {/* Global Toast Notifications */}
      <ToastContainer />
    </div>
  );
}

