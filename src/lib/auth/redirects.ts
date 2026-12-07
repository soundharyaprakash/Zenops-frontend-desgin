export const SESSION_COOKIE_NAME = "zenops_session";

const AUTH_LOOP_PATHS = new Set(["/login", "/register", "/forgot-password"]);

/**
 * Validates and sanitizes an internal `?next=` redirect target.
 * Accepts ONLY internal paths starting with `/` (and never `//`, `/\`, or cross-origin URLs).
 */
export function sanitizeNextPath(
  rawNext: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!rawNext || typeof rawNext !== "string") return fallback;
  const trimmed = rawNext.trim();
  if (!trimmed) return fallback;

  // Reject protocol-relative (`//evil.com`), backslash tricks (`/\evil.com`), or control chars
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\\") ||
    /[\r\n\t\0]/.test(trimmed)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "http://zenops.internal");
    if (parsed.origin !== "http://zenops.internal") {
      return fallback;
    }
    if (AUTH_LOOP_PATHS.has(parsed.pathname)) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Parses and validates the base64-encoded `zenops_session` cookie value.
 */
export function isValidSessionCookieValue(rawCookie: string | undefined): boolean {
  if (!rawCookie) return false;
  try {
    const normalized = decodeURIComponent(rawCookie).replace(/^"(.*)"$/, "$1");
    const decoded = JSON.parse(decodeURIComponent(escape(atob(normalized))));
    return Boolean(
      decoded &&
        typeof decoded.expiresAt === "number" &&
        decoded.expiresAt > Date.now()
    );
  } catch {
    return false;
  }
}
