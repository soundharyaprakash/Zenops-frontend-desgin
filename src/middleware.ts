import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  SESSION_COOKIE_NAME,
  isValidSessionCookieValue,
  sanitizeNextPath,
} from "@/lib/auth/redirects";

// Public authentication paths
const PUBLIC_AUTH_PATHS = [
  "/login",
  "/register",
  "/verify-otp",
  "/forgot-password",
  "/reset-password",
  "/accept-invite",
  "/logout",
  "/platform/login",
  "/platform/forgot-password",
  "/platform/verify-otp",
  "/platform/reset-password",
];

// Auth entry paths from which an already logged-in user is redirected to /dashboard (or safe ?next=)
const REDIRECT_IF_AUTHENTICATED_PATHS = [
  "/register",
  "/forgot-password",
];

const SAFE_HOST_PATTERN = /^[a-zA-Z0-9.-]+(:\d+)?$/;

function buildRedirectUrl(request: NextRequest, targetPath: string): URL {
  const url = request.nextUrl.clone();
  const rawHost = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(",")[0]
    .trim();
  if (rawHost && SAFE_HOST_PATTERN.test(rawHost)) {
    url.host = rawHost;
  }

  const rawProto = (request.headers.get("x-forwarded-proto") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (rawProto === "http" || rawProto === "https") {
    url.protocol = `${rawProto}:`;
  }

  const parsedTarget = new URL(targetPath, "http://zenops.internal");
  url.pathname = parsedTarget.pathname;
  url.search = parsedTarget.search;
  url.hash = parsedTarget.hash;
  return url;
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // 1. Allow static resources, brand assets, Next internals and API routes
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/incidents-static/") ||
    pathname.startsWith("/brand") ||
    pathname.startsWith("/api/auth") ||
    pathname === "/favicon.ico" ||
    pathname === "/favicon.svg" ||
    pathname.match(/\.(png|jpg|jpeg|svg|gif|webp|ico|css|js|map|txt|json)$/)
  ) {
    return NextResponse.next();
  }

  // 1b. Platform Admin plane isolation (/platform/* except public platform auth routes requires zenops_platform_session)
  if (pathname === "/platform" || pathname.startsWith("/platform/")) {
    if (
      pathname === "/platform/login" ||
      pathname.startsWith("/platform/login/") ||
      pathname === "/platform/forgot-password" ||
      pathname.startsWith("/platform/forgot-password/") ||
      pathname === "/platform/reset-password" ||
      pathname.startsWith("/platform/reset-password/") ||
      pathname === "/platform/verify-otp" ||
      pathname.startsWith("/platform/verify-otp/")
    ) {
      return NextResponse.next();
    }
    const platformCookie = request.cookies.get("zenops_platform_session")?.value;
    if (!isValidSessionCookieValue(platformCookie)) {
      return NextResponse.redirect(buildRedirectUrl(request, "/platform/login"));
    }
    return NextResponse.next();
  }

  // 2. Read & validate session cookie
  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const isAuthenticated = isValidSessionCookieValue(sessionCookie);

  const isPublicAuthPath = PUBLIC_AUTH_PATHS.some(
    (path) => pathname === path || pathname.startsWith(path + "/")
  );
  const isAuthEntryPath = REDIRECT_IF_AUTHENTICATED_PATHS.some(
    (path) => pathname === path || pathname.startsWith(path + "/")
  );

  // 3. Root "/" always redirects to /login first
  if (pathname === "/") {
    return NextResponse.redirect(buildRedirectUrl(request, "/login"));
  }

  // 4. User is NOT authenticated:
  if (!isAuthenticated) {
    // Allow public auth routes (e.g. /login, /register, /forgot-password, /verify-otp, /reset-password, /accept-invite, /logout)
    if (isPublicAuthPath) {
      return NextResponse.next();
    }

    // Next.js 14 strips RSC, Next-Router-State-Tree, Next-Router-Prefetch (and `_rsc`)
    // before middleware runs (see next/dist/server/web/adapter.js FLIGHT_PARAMETERS).
    // Detect non-document (RSC/fetch) requests via Sec-Fetch-* / Accept headers and return
    // 401 so the client router performs a full-page (MPA) navigation to the protected URL,
    // which then receives the normal 307 redirect to /login?next=... without ChunkLoadError.
    const accept = (request.headers.get("accept") || "").toLowerCase();
    const secFetchDest = (request.headers.get("sec-fetch-dest") || "").toLowerCase();
    const secFetchMode = (request.headers.get("sec-fetch-mode") || "").toLowerCase();
    const isDocumentNavigation =
      secFetchMode === "navigate" ||
      secFetchDest === "document" ||
      (accept.includes("text/html") && secFetchMode !== "cors");

    if (!isDocumentNavigation) {
      return new NextResponse(null, { status: 401 });
    }

    // Redirect protected routes to /login with encoded next target
    const loginUrl = buildRedirectUrl(request, "/login");
    const targetPath = pathname + (search || "");
    if (targetPath && targetPath !== "/" && targetPath !== "/login") {
      loginUrl.searchParams.set("next", targetPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  // 5. Logged-in user visiting /login, /register, or /forgot-password redirects to safe ?next= or /dashboard
  if (isAuthEntryPath) {
    const safeTarget = sanitizeNextPath(
      request.nextUrl.searchParams.get("next"),
      "/dashboard"
    );
    return NextResponse.redirect(buildRedirectUrl(request, safeTarget));
  }

  // 6. All other routes (including /logout, /accept-invite, /verify-otp, /reset-password) pass through
  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
