import { NextResponse, type NextRequest } from "next/server";
import {
  SESSION_ACTIVITY_REFRESH_INTERVAL_SECONDS,
  SESSION_COOKIE_NAME,
  createSessionToken,
  getSessionCookieOptions,
  getSessionFromRequest,
} from "@/lib/auth";

const PUBLIC_PATHS = new Set(["/login", "/register"]);
const PUBLIC_API_PREFIXES = [
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/logout",
];
const INTERNAL_PAGE_PREFIXES = [
  "/dashboard",
  "/clients",
  "/tasks",
  "/operations",
  "/admin",
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApiRoute = pathname.startsWith("/api/");

  // Allow public auth API endpoints
  if (PUBLIC_API_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix))) {
    return NextResponse.next();
  }

  const hasSessionCookie = Boolean(
    request.cookies.get(SESSION_COOKIE_NAME)?.value
  );
  const session = await getSessionFromRequest(request);

  // Redirect already-logged-in ACTIVE users away from /login or /register
  if (PUBLIC_PATHS.has(pathname)) {
    if (session && session.accountStatus === "ACTIVE") {
      const home =
        session.role === "CLIENT" ? "/client-portal" : "/dashboard";
      return NextResponse.redirect(new URL(home, request.url));
    }
    const response = NextResponse.next();
    if (!session && hasSessionCookie) {
      response.cookies.set(SESSION_COOKIE_NAME, "", getSessionCookieOptions(0));
    }
    return response;
  }

  // Require valid session for all other routes
  if (!session) {
    if (isApiRoute) {
      const response = NextResponse.json(
        hasSessionCookie
          ? {
              error: "Session terminated due to inactivity.",
              code: "SESSION_INACTIVE",
            }
          : { error: "Unauthorized." },
        { status: 401 }
      );
      if (hasSessionCookie) {
        response.cookies.set(
          SESSION_COOKIE_NAME,
          "",
          getSessionCookieOptions(0)
        );
      }
      return response;
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    if (hasSessionCookie) {
      loginUrl.searchParams.set("reason", "inactive");
    }
    const response = NextResponse.redirect(loginUrl);
    if (hasSessionCookie) {
      response.cookies.set(SESSION_COOKIE_NAME, "", getSessionCookieOptions(0));
    }
    return response;
  }

  // Enforce ACTIVE account lifecycle gating
  if (session.accountStatus !== "ACTIVE") {
    if (isApiRoute) {
      return NextResponse.json(
        { error: "Account is not active.", accountStatus: session.accountStatus },
        { status: 403 }
      );
    }
    if (pathname !== "/pending-approval") {
      return NextResponse.redirect(new URL("/pending-approval", request.url));
    }
    return NextResponse.next();
  }

  // Prevent ACTIVE users from lingering on /pending-approval
  if (pathname === "/pending-approval") {
    const home = session.role === "CLIENT" ? "/client-portal" : "/dashboard";
    return NextResponse.redirect(new URL(home, request.url));
  }

  // Keep CLIENT accounts strictly inside /client-portal and /api/client-portal/*
  if (session.role === "CLIENT") {
    if (isApiRoute) {
      if (!matchesPrefix(pathname, "/api/client-portal")) {
        return NextResponse.json(
          { error: "Forbidden: Internal workspace access only." },
          { status: 403 }
        );
      }
      return NextResponse.next();
    }

    if (INTERNAL_PAGE_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix))) {
      return NextResponse.redirect(new URL("/client-portal", request.url));
    }
  }

  // Enforce ADMIN role on /admin and /api/admin/users*
  const isAdminOnlyRoute =
    matchesPrefix(pathname, "/admin") ||
    matchesPrefix(pathname, "/api/admin/users");

  if (isAdminOnlyRoute && session.role !== "ADMIN") {
    if (isApiRoute) {
      return NextResponse.json(
        { error: "Forbidden: Admin access required." },
        { status: 403 }
      );
    }
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  const response = NextResponse.next();
  const isPrefetch =
    request.headers.get("next-router-prefetch") === "1" ||
    request.headers.get("purpose") === "prefetch";
  const isActiveInteractionRequest =
    !isPrefetch &&
    pathname !== "/api/auth/heartbeat" &&
    pathname !== "/api/auth/logout" &&
    (!isApiRoute ||
      (request.method !== "GET" && request.method !== "HEAD"));

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (
    isActiveInteractionRequest &&
    nowSeconds - session.lastActivityAt >=
      SESSION_ACTIVITY_REFRESH_INTERVAL_SECONDS
  ) {
    const remainingMaxAge = Math.max(60, session.exp - nowSeconds);
    const refreshedToken = await createSessionToken(
      {
        userId: session.userId,
        username: session.username,
        role: session.role,
        accountStatus: session.accountStatus,
      },
      remainingMaxAge
    );
    response.cookies.set(
      SESSION_COOKIE_NAME,
      refreshedToken,
      getSessionCookieOptions(remainingMaxAge)
    );
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
