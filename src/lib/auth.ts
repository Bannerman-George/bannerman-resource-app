import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

export const SESSION_COOKIE_NAME = "bannerman_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days
const DEFAULT_IDLE_TIMEOUT_SECONDS = 60 * 30; // 30 minutes
const parsedIdleTimeout = Number(process.env.SESSION_IDLE_TIMEOUT_SECONDS);
export const SESSION_IDLE_TIMEOUT_SECONDS =
  Number.isFinite(parsedIdleTimeout) && parsedIdleTimeout >= 60
    ? Math.floor(parsedIdleTimeout)
    : DEFAULT_IDLE_TIMEOUT_SECONDS;
export const SESSION_ACTIVITY_REFRESH_INTERVAL_SECONDS = 60;

export type SessionRole = "ADMIN" | "USER" | "CLIENT";
export type SessionAccountStatus = "PENDING_APPROVAL" | "ACTIVE" | "REMOVED";

export interface SessionPayload {
  userId: number;
  username: string;
  role: SessionRole;
  accountStatus: SessionAccountStatus;
  exp: number;
  lastActivityAt: number;
}

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("SESSION_SECRET must be set and at least 16 characters long.");
  }
  return secret;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const normalized = padded + "=".repeat((4 - (padded.length % 4)) % 4);
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function signHmacSha256(data: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return toBase64Url(new Uint8Array(signature));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createSessionToken(
  payload: Omit<SessionPayload, "exp" | "lastActivityAt">,
  maxAgeSeconds: number = SESSION_MAX_AGE_SECONDS
): Promise<string> {
  const secret = getSessionSecret();
  const nowSeconds = Math.floor(Date.now() / 1000);
  const fullPayload: SessionPayload = {
    ...payload,
    exp: nowSeconds + maxAgeSeconds,
    lastActivityAt: nowSeconds,
  };
  const encodedPayload = toBase64Url(
    new TextEncoder().encode(JSON.stringify(fullPayload))
  );
  const signature = await signHmacSha256(encodedPayload, secret);
  return `${encodedPayload}.${signature}`;
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  try {
    const secret = getSessionSecret();
    const expectedSignature = await signHmacSha256(encodedPayload, secret);
    if (!constantTimeEqual(signature, expectedSignature)) {
      return null;
    }

    const decodedJson = new TextDecoder().decode(fromBase64Url(encodedPayload));
    const parsed = JSON.parse(decodedJson) as SessionPayload;

    if (
      typeof parsed.userId !== "number" ||
      typeof parsed.username !== "string" ||
      (parsed.role !== "ADMIN" &&
        parsed.role !== "USER" &&
        parsed.role !== "CLIENT") ||
      (parsed.accountStatus !== "PENDING_APPROVAL" &&
        parsed.accountStatus !== "ACTIVE" &&
        parsed.accountStatus !== "REMOVED") ||
      typeof parsed.exp !== "number" ||
      (parsed.lastActivityAt !== undefined &&
        typeof parsed.lastActivityAt !== "number")
    ) {
      return null;
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSeconds) {
      return null;
    }

    const lastActivityAt =
      typeof parsed.lastActivityAt === "number"
        ? parsed.lastActivityAt
        : parsed.exp - SESSION_MAX_AGE_SECONDS;

    if (nowSeconds - lastActivityAt > SESSION_IDLE_TIMEOUT_SECONDS) {
      return null;
    }

    return {
      ...parsed,
      lastActivityAt,
    };
  } catch {
    return null;
  }
}

export function getSessionCookieOptions(maxAgeSeconds: number = SESSION_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
    secure: process.env.NODE_ENV === "production",
  };
}

export async function getSessionFromCookies(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function getSessionFromRequest(
  request: NextRequest
): Promise<SessionPayload | null> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}