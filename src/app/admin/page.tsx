import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, users } from "@/db/schema";
import { normalizeEmployeeRoleScopes } from "@/lib/content-rollout";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";
import { AppNavbar } from "@/components/app-navbar";
import { AdminUsersTable } from "@/components/admin-users-table";

function AdminSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8F9FC] text-[#1E2433]">
      <div className="h-16 border-b border-slate-200 bg-white" />
      <main className="mx-auto max-w-6xl space-y-6 p-6 sm:p-8">
        <div className="h-28 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-6" />
        <div className="h-72 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-6" />
      </main>
    </div>
  );
}

async function AdminContent() {
  await connection();

  let adminUser;
  try {
    adminUser = await requireActiveUser("ADMIN");
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 401) {
      redirect("/login?next=/admin");
    }
    redirect("/dashboard");
  }

  const [rows, clientRows] = await Promise.all([
    db
      .select({
        id: users.id,
        username: users.username,
        role: users.role,
        accountStatus: users.accountStatus,
        clientId: users.clientId,
        staffTrack: users.staffTrack,
        roleScopes: users.roleScopes,
        weeklyCapacityHours: users.weeklyCapacityHours,
        unavailableDates: users.unavailableDates,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.id)),
    db
      .select({
        id: clients.id,
        name: clients.name,
        planTier: clients.planTier,
        isArchived: clients.isArchived,
      })
      .from(clients)
      .where(eq(clients.isArchived, false))
      .orderBy(asc(clients.name)),
  ]);

  const serializedUsers = rows.map((u) => {
    const normalized = normalizeEmployeeRoleScopes(u.roleScopes, u.staffTrack);
    return {
      ...u,
      roleScopes: normalized.length > 0 ? normalized : u.roleScopes,
      createdAt: u.createdAt.toISOString(),
    };
  });

  return (
    <div className="min-h-screen bg-[#F8F9FC] text-[#1E2433]">
      <AppNavbar
        active="admin"
        username={adminUser.username}
        role="ADMIN"
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#4C499E]">
              Bannerman IRM · Administration
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1E2433]">
              User Access &amp; Approvals
            </h1>
            <p className="mt-1 text-sm text-[#525B6E]">
              Approve registrations, assign roles, and link end-client workspaces.
            </p>
          </div>

          <span className="rounded-full border border-slate-200 bg-[#F8F9FC] px-3.5 py-1.5 text-xs font-semibold text-[#4C499E]">
            {serializedUsers.length} accounts
          </span>
        </div>

        <AdminUsersTable
          initialUsers={serializedUsers}
          currentAdminId={adminUser.id}
          clients={clientRows}
        />
      </main>
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <AdminContent />
    </Suspense>
  );
}