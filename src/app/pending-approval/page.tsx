"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BannermanLogo } from "@/components/app-navbar";
import { InactivityGuard } from "@/components/inactivity-guard";

export default function PendingApprovalPage() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleLogout() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8F9FC] px-4 text-[#1E2433]">
      <InactivityGuard />
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        <div className="mb-5 flex justify-center">
          <BannermanLogo className="h-9 w-auto" />
        </div>
        <span className="inline-block rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-800">
          Pending Approval
        </span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#1E2433]">
          Awaiting Admin Approval
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#525B6E]">
          Your account has been registered, but workspace access is restricted until an
          administrator activates your profile.
        </p>

        <button
          type="button"
          onClick={handleLogout}
          disabled={signingOut}
          className="mt-6 w-full rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-[#4C499E] hover:text-[#4C499E] disabled:opacity-50"
        >
          {signingOut ? "Signing out..." : "Sign Out"}
        </button>
      </div>
    </main>
  );
}