import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";

async function HomeRouter() {
  try {
    await requireActiveUser();
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 401) {
      redirect("/login");
    }
    redirect("/pending-approval");
  }

  redirect("/dashboard");
  return null;
}

export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <HomeRouter />
    </Suspense>
  );
}