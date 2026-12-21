import { safeGetJson, safeSetJson, safeRemoveItem } from "@/lib/storage";

export const PLATFORM_SESSION_COOKIE_NAME = "zenops_platform_session";

export const PLATFORM_STORAGE_KEYS = {
  SESSION: "zenops_platform_session",
  SIDEBAR_COLLAPSED: "zenops_platform_sidebar_collapsed",
  NOTIFICATIONS_READ: "zenops_platform_notifications_read",
} as const;

export interface PlatformAdminSession {
  name: string;
  email: string;
  role: string;
  isDemo: boolean;
  rememberDevice: boolean;
  signedInAt: string;
}

export const DEFAULT_DEMO_ADMIN: Omit<PlatformAdminSession, "signedInAt" | "rememberDevice"> = {
  name: "Aisha Rahman",
  email: "admin@zenops.io",
  role: "Platform Admin",
  isDemo: true,
};

export function getPlatformSession(): PlatformAdminSession | null {
  return safeGetJson<PlatformAdminSession | null>(PLATFORM_STORAGE_KEYS.SESSION, null);
}

export function setPlatformSession(session: PlatformAdminSession): boolean {
  return safeSetJson(PLATFORM_STORAGE_KEYS.SESSION, session);
}

export function clearPlatformSession(): boolean {
  if (typeof document !== "undefined") {
    document.cookie = `${PLATFORM_SESSION_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`;
  }
  return safeRemoveItem(PLATFORM_STORAGE_KEYS.SESSION);
}

export function getPlatformSidebarCollapsed(): boolean {
  return safeGetJson<boolean>(PLATFORM_STORAGE_KEYS.SIDEBAR_COLLAPSED, false);
}

export function setPlatformSidebarCollapsed(collapsed: boolean): boolean {
  return safeSetJson(PLATFORM_STORAGE_KEYS.SIDEBAR_COLLAPSED, collapsed);
}

export function getPlatformReadNotificationIds(): string[] {
  return safeGetJson<string[]>(PLATFORM_STORAGE_KEYS.NOTIFICATIONS_READ, []);
}

export function setPlatformReadNotificationIds(ids: string[]): boolean {
  return safeSetJson(PLATFORM_STORAGE_KEYS.NOTIFICATIONS_READ, ids);
}
