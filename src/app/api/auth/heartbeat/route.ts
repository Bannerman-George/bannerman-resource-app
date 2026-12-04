import { connection, NextResponse, type NextRequest } from "next/server";
import {
  SESSION_COOKIE_NAME,
  SESSION_IDLE_TIMEOUT_SECONDS,
  createSessionToken,
  getSessionCookieOptions,
  getSessionFromRequest,
} from "@/lib/auth";

export async function GET(request: NextRequest) {
  await connection();
  const session = await getSessionFromRequest(request);

  if (!session) {
    const response = NextResponse.json(
      {
        error: "Session terminated due to inactivity.",
        code: "SESSION_INACTIVE",
      },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
    response.cookies.set(SESSION_COOKIE_NAME, "", getSessionCookieOptions(0));
    return response;
  }

  return NextResponse.json(
    {
      ok: true,
      idleTimeoutSeconds: SESSION_IDLE_TIMEOUT_SECONDS,
      lastActivityAt: session.lastActivityAt,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);

  if (!session) {
    const response = NextResponse.json(
      {
        error: "Session terminated due to inactivity.",
        code: "SESSION_INACTIVE",
      },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
    response.cookies.set(SESSION_COOKIE_NAME, "", getSessionCookieOptions(0));
    return response;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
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

  const response = NextResponse.json(
    {
      ok: true,
      idleTimeoutSeconds: SESSION_IDLE_TIMEOUT_SECONDS,
      lastActivityAt: nowSeconds,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
  response.cookies.set(
    SESSION_COOKIE_NAME,
    refreshedToken,
    getSessionCookieOptions(remainingMaxAge)
  );
  return response;
}
