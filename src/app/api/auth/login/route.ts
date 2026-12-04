import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { clients, users } from "@/db/schema";
import {
  createSessionToken,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!username || !password) {
      return NextResponse.json(
        { error: "Username and password are required." },
        { status: 400 }
      );
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.username, username))
      .limit(1);

    if (!user) {
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 401 }
      );
    }

    const isValidPassword = await verifyPassword(password, user.passwordHash);
    if (!isValidPassword) {
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 401 }
      );
    }

    if (user.accountStatus === "PENDING_APPROVAL") {
      return NextResponse.json(
        {
          error: "Account pending admin approval.",
          accountStatus: user.accountStatus,
        },
        { status: 403 }
      );
    }

    if (user.accountStatus !== "ACTIVE") {
      return NextResponse.json(
        {
          error: "Account is inactive or removed.",
          accountStatus: user.accountStatus,
        },
        { status: 403 }
      );
    }

    if (user.role === "CLIENT") {
      if (!user.clientId) {
        return NextResponse.json(
          {
            error: "Client account is not linked to a company workspace yet.",
          },
          { status: 403 }
        );
      }

      const [linkedClient] = await db
        .select({ isArchived: clients.isArchived })
        .from(clients)
        .where(eq(clients.id, user.clientId))
        .limit(1);

      if (!linkedClient || linkedClient.isArchived) {
        return NextResponse.json(
          {
            error: "Linked client workspace is unavailable or archived.",
          },
          { status: 403 }
        );
      }
    }

    const token = await createSessionToken({
      userId: user.id,
      username: user.username,
      role: user.role,
      accountStatus: user.accountStatus,
    });

    const redirectTo =
      user.role === "CLIENT" ? "/client-portal" : "/dashboard";

    const response = NextResponse.json(
      {
        message: "Login successful.",
        redirectTo,
        user: {
          id: user.id,
          username: user.username,
          role: user.role,
          accountStatus: user.accountStatus,
          clientId: user.clientId ?? null,
        },
      },
      { status: 200 }
    );

    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json(
      { error: "Authentication failed." },
      { status: 500 }
    );
  }
}