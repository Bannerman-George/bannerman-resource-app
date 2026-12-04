"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { BannermanLogo } from "@/components/app-navbar";

export default function RegisterPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmittedMessage(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data?.error || "Registration failed.");
        return;
      }

      setSubmittedMessage(
        data?.message ||
          "Account created with PENDING_APPROVAL status. An administrator must activate it before sign-in."
      );
      setUsername("");
      setPassword("");
    } catch {
      setError("Network error while submitting registration.");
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
            Create Account
          </h1>
        </div>
        <p className="mb-6 text-sm text-[#525B6E]">
          New accounts require administrator approval before accessing the workspace.
        </p>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        {submittedMessage && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
            <p className="font-semibold">Pending Approval</p>
            <p className="mt-1 text-amber-800">{submittedMessage}</p>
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
              minLength={3}
              maxLength={64}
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
              autoComplete="new-password"
              minLength={8}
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
            {loading ? "Submitting..." : "Request Access"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#525B6E]">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-[#4C499E] underline hover:text-[#3F3C87]">
            Sign In
          </Link>
        </p>
      </div>
    </main>
  );
}