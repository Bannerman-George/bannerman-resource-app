import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  clientAssignments,
  clients,
  clientWorkflowStages,
  users,
} from "@/db/schema";
import { getInternalScope } from "@/lib/internal-scope";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";
import { AppNavbar } from "@/components/app-navbar";
import { ClientsManager } from "@/components/clients-manager";

function ClientsSkeleton() {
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

async function ClientsContent() {
  await connection();

  let actor;
  try {
    actor = await requireActiveUser();
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 401) {
      redirect("/login?next=/clients");
    }
    redirect("/pending-approval");
  }

  if (actor.role === "CLIENT") {
    redirect("/client-portal");
  }

  const internalActor = actor as typeof actor & { role: "ADMIN" | "USER" };
  const isAdmin = internalActor.role === "ADMIN";
  const scope = await getInternalScope(internalActor);
  const accessibleClientIds = scope.accessibleClientIds ?? [];

  const clientRows = isAdmin
    ? await db.select().from(clients).orderBy(asc(clients.id))
    : accessibleClientIds.length === 0
      ? []
      : await db
          .select()
          .from(clients)
          .where(
            and(
              inArray(clients.id, accessibleClientIds),
              eq(clients.isArchived, false)
            )
          )
          .orderBy(asc(clients.id));

  const visibleClientIds = clientRows.map((c) => c.id);

  const stageRows =
    visibleClientIds.length === 0
      ? []
      : await db
          .select({
            id: clientWorkflowStages.id,
            clientId: clientWorkflowStages.clientId,
            stageKey: clientWorkflowStages.stageKey,
            label: clientWorkflowStages.label,
            sortOrder: clientWorkflowStages.sortOrder,
            isStandard: clientWorkflowStages.isStandard,
            isEnabled: clientWorkflowStages.isEnabled,
          })
          .from(clientWorkflowStages)
          .where(inArray(clientWorkflowStages.clientId, visibleClientIds))
          .orderBy(
            asc(clientWorkflowStages.clientId),
            asc(clientWorkflowStages.sortOrder),
            asc(clientWorkflowStages.id)
          );

  const assignmentRows = await db
    .select({
      id: clientAssignments.id,
      clientId: clientAssignments.clientId,
      clientName: clients.name,
      userId: clientAssignments.userId,
      username: users.username,
      userRole: users.role,
    })
    .from(clientAssignments)
    .innerJoin(clients, eq(clientAssignments.clientId, clients.id))
    .innerJoin(users, eq(clientAssignments.userId, users.id))
    .where(
      isAdmin
        ? undefined
        : and(
            eq(clientAssignments.userId, internalActor.id),
            eq(clients.isArchived, false)
          )
    )
    .orderBy(asc(clientAssignments.id));

  const activeUsers = isAdmin
    ? await db
        .select({
          id: users.id,
          username: users.username,
          role: users.role,
          staffTrack: users.staffTrack,
          roleScopes: users.roleScopes,
          weeklyCapacityHours: users.weeklyCapacityHours,
        })
        .from(users)
        .where(and(eq(users.accountStatus, "ACTIVE"), ne(users.role, "CLIENT")))
        .orderBy(asc(users.username))
    : [];

  const serializedClients = clientRows.map((c) => ({
    ...c,
    holidayDates: Array.isArray(c.holidayDates) ? c.holidayDates : [],
    sundayExceptionAllowed: Boolean(c.sundayExceptionAllowed),
    closedOutAt: c.closedOutAt ? c.closedOutAt.toISOString() : null,
  }));

  return (
    <div className="min-h-screen bg-[#F8F9FC] text-[#1E2433]">
      <AppNavbar
        active="clients"
        username={internalActor.username}
        role={internalActor.role}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#4C499E]">
              Bannerman IRM · Resource Allocation
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1E2433]">
              Clients &amp; Team Assignments
            </h1>
            <p className="mt-1 text-sm text-[#525B6E]">
              Onboard clients with Momentum, Growth, Authority, or Custom workflows and manage staff allocations.
            </p>
          </div>

          <span className="rounded-full border border-slate-200 bg-[#F8F9FC] px-3.5 py-1.5 text-xs font-semibold text-[#4C499E]">
            {serializedClients.length}{" "}
            {serializedClients.length === 1 ? "client" : "clients"}
          </span>
        </div>

        <ClientsManager
          initialClients={serializedClients}
          initialAssignments={assignmentRows}
          initialStages={stageRows}
          activeUsers={activeUsers}
          isAdmin={isAdmin}
        />
      </main>
    </div>
  );
}

export default function ClientsPage() {
  return (
    <Suspense fallback={<ClientsSkeleton />}>
      <ClientsContent />
    </Suspense>
  );
}
