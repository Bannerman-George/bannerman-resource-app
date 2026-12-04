"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { BannermanLogo } from "@/components/app-navbar";

function resolvePostLoginPath(
  data: { redirectTo?: string; user?: { role?: string } },
  rawNext: string
): string {
  if (data?.user?.role === "CLIENT" || data?.redirectTo === "/client-portal") {
    return "/client-portal";
  }

  if (typeof data?.redirectTo === "string" && data.redirectTo.startsWith("/")) {
    return data.redirectTo;
  }

  if (rawNext.startsWith("/") && !rawNext.startsWith("/client-portal")) {
    return rawNext;
  }

  return "/dashboard";
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/dashboard";
  const isInactiveLogout = searchParams.get("reason") === "inactive";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 403 && data?.accountStatus === "PENDING_APPROVAL") {
        router.push("/pending-approval");
        router.refresh();
        return;
      }

      if (!res.ok) {
        setError(data?.error || "Unable to sign in.");
        return;
      }

      const destination = resolvePostLoginPath(data, nextPath);
      router.push(destination);
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8F9FC] px-4 py-10 text-[#1E2433]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-8 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        <div className="mb-6">
          <BannermanLogo className="h-9 w-auto" />
          <p className="mt-4 text-xs font-bold uppercase tracking-wider text-[#4C499E]">
            Agency IRM &amp; Client Portal
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[#1E2433]">
            Sign In
          </h1>
        </div>
        <p className="mb-6 text-sm text-[#525B6E]">
          Enter your credentials to access your agency or client workspace.
        </p>

        {isInactiveLogout && !error && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
            Your session was terminated due to inactivity. Please sign in again
            to continue.
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="username" className="block text-xs font-semibold uppercase tracking-wider text-[#525B6E]">
              Username
            </label>
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-semibold uppercase tracking-wider text-[#525B6E]">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-[#4C499E] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#3F3C87] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#525B6E]">
          Need an account?{" "}
          <Link href="/register" className="font-semibold text-[#4C499E] underline hover:text-[#3F3C87]">
            Register
          </Link>
        </p>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#F8F9FC] text-sm text-[#525B6E]">
          Loading...
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}