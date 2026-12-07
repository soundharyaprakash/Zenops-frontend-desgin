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
];

// Auth entry paths from which an already logged-in user is redirected to /dashboard (or safe ?next=)
const REDIRECT_IF_AUTHENTICATED_PATHS = [
  "/login",
  "/register",
  "/forgot-password",
];

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // 1. Allow static resources, brand assets, Next internals and API routes
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/brand") ||
    pathname.startsWith("/api/auth") ||
    pathname === "/favicon.ico" ||
    pathname === "/favicon.svg" ||
    pathname.match(/\.(png|jpg|jpeg|svg|gif|webp|ico|css|js|map|txt|json)$/)
  ) {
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

  // 3. Root "/" redirects cleanly based on authentication state
  if (pathname === "/") {
    return NextResponse.redirect(
      new URL(isAuthenticated ? "/dashboard" : "/login", request.url)
    );
  }

  // 4. User is NOT authenticated:
  if (!isAuthenticated) {
    // Allow public auth routes (e.g. /login, /register, /forgot-password, /verify-otp, /reset-password, /accept-invite, /logout)
    if (isPublicAuthPath) {
      return NextResponse.next();
    }

    // Redirect protected routes to /login with encoded next target
    const loginUrl = new URL("/login", request.url);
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
    return NextResponse.redirect(new URL(safeTarget, request.url));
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
