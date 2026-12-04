"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function SignOutButton() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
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
    <button
      type="button"
      disabled={signingOut}
      onClick={handleSignOut}
      className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-[#E06D53]/50 hover:bg-[#E06D53]/10 hover:text-[#B5472F] disabled:opacity-50"
    >
      {signingOut ? "Signing out..." : "Sign Out"}
    </button>
  );
}
