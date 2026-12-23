import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { alias } from "drizzle-orm/pg-core";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  calendarTasks,
  clients,
  handoverRequests,
  issues,
  statusUpdates,
  users,
} from "@/db/schema";
import {
  getRequiredRoleForTask,
  normalizeEmployeeRoleScopes,
} from "@/lib/content-rollout";
import { buildTaskAccessCondition, getInternalScope } from "@/lib/internal-scope";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";
import { AppNavbar } from "@/components/app-navbar";
import { OperationsPanel } from "@/components/operations-panel";

function OperationsSkeleton() {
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

async function OperationsContent() {
  await connection();

  let actor;
  try {
    actor = await requireActiveUser();
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 401) {
      redirect("/login?next=/operations");
    }
    redirect("/pending-approval");
  }

  if (actor.role === "CLIENT") {
    redirect("/client-portal");
  }

  const internalActor = actor as typeof actor & { role: "ADMIN" | "USER" };
  const isAdmin = internalActor.role === "ADMIN";
  const submitter = alias(users, "submitter");
  const requester = alias(users, "requester");
  const targetUser = alias(users, "target_user");

  const scope = await getInternalScope(internalActor);
  const accessibleClientIds = scope.accessibleClientIds ?? [];
  const taskAccessCondition = buildTaskAccessCondition(internalActor.id, scope);

  const rawClientOptions =
    !isAdmin && accessibleClientIds.length === 0
      ? []
      : await db
          .select({
            id: clients.id,
            name: clients.name,
            planTier: clients.planTier,
            timelineLabel: clients.timelineLabel,
            startDate: clients.startDate,
            endDate: clients.endDate,
            clientGroup: clients.clientGroup,
            operationalFocus: clients.operationalFocus,
            cycleStatus: clients.cycleStatus,
          })
          .from(clients)
          .where(
            isAdmin
              ? eq(clients.isArchived, false)
              : and(
                  inArray(clients.id, accessibleClientIds),
                  eq(clients.isArchived, false)
                )
          )
          .orderBy(asc(clients.id));

  const clientOptions = rawClientOptions.map((c) => ({
    ...c,
    startDate: c.startDate ? String(c.startDate).slice(0, 10) : null,
    endDate: c.endDate ? String(c.endDate).slice(0, 10) : null,
  }));

  const rawTaskOptions = await db
    .select({
      id: calendarTasks.id,
      title: calendarTasks.title,
      clientName: clients.name,
      executionStatus: calendarTasks.executionStatus,
      finalOutStatus: calendarTasks.finalOutStatus,
      finalOutAssetUrl: calendarTasks.finalOutAssetUrl,
      stageKey: calendarTasks.stageKey,
      cycleType: calendarTasks.cycleType,
      assignedUserId: calendarTasks.assignedUserId,
      requiredRole: calendarTasks.requiredRole,
      prerequisiteTaskId: calendarTasks.prerequisiteTaskId,
      autoAssignmentNote: calendarTasks.autoAssignmentNote,
      followUpCount: calendarTasks.followUpCount,
      approvalDueAt: calendarTasks.approvalDueAt,
      approvalDueDate: calendarTasks.approvalDueDate,
      isAdminVerified: calendarTasks.isAdminVerified,
      exceptionStatus: calendarTasks.exceptionStatus,
      delayAttribution: calendarTasks.delayAttribution,
      isAtRisk: calendarTasks.isAtRisk,
      versionNumber: calendarTasks.versionNumber,
      reminderStage: calendarTasks.reminderStage,
      activityLog: calendarTasks.activityLog,
    })
    .from(calendarTasks)
    .innerJoin(clients, eq(calendarTasks.clientId, clients.id))
    .where(taskAccessCondition)
    .orderBy(asc(calendarTasks.id));

  const taskOptions = rawTaskOptions.map((t) => ({
    ...t,
    requiredRole: getRequiredRoleForTask({
      cycleType: t.cycleType,
      requiredRole: t.requiredRole,
      stageKey: t.stageKey,
    }),
    approvalDueAt: t.approvalDueAt ? t.approvalDueAt.toISOString() : null,
    approvalDueDate: t.approvalDueDate ? String(t.approvalDueDate).slice(0, 10) : null,
    activityLog: Array.isArray(t.activityLog) ? t.activityLog : [],
  }));

  const activeUsers = (
    await db
      .select({
        id: users.id,
        username: users.username,
        staffTrack: users.staffTrack,
        roleScopes: users.roleScopes,
        weeklyCapacityHours: users.weeklyCapacityHours,
      })
      .from(users)
      .where(and(eq(users.accountStatus, "ACTIVE"), ne(users.role, "CLIENT")))
      .orderBy(asc(users.username))
  ).map((u) => {
    const normalized = normalizeEmployeeRoleScopes(u.roleScopes, u.staffTrack);
    return {
      ...u,
      roleScopes: normalized.length > 0 ? normalized : u.roleScopes,
    };
  });

  const initialUpdates = await db
    .select({
      id: statusUpdates.id,
      taskId: statusUpdates.taskId,
      taskTitle: calendarTasks.title,
      submittedByUsername: submitter.username,
      proposedStatus: statusUpdates.proposedStatus,
      remarks: statusUpdates.remarks,
      reviewStatus: statusUpdates.reviewStatus,
      adminRemarks: statusUpdates.adminRemarks,
    })
    .from(statusUpdates)
    .innerJoin(calendarTasks, eq(statusUpdates.taskId, calendarTasks.id))
    .innerJoin(submitter, eq(statusUpdates.submittedBy, submitter.id))
    .where(taskAccessCondition)
    .orderBy(desc(statusUpdates.id));

  const initialIssues =
    !isAdmin && accessibleClientIds.length === 0
      ? []
      : await db
          .select({
            id: issues.id,
            clientId: issues.clientId,
            clientName: clients.name,
            taskId: issues.taskId,
            taskTitle: calendarTasks.title,
            raisedByUsername: users.username,
            title: issues.title,
            remarks: issues.remarks,
            status: issues.status,
            resolutionRemarks: issues.resolutionRemarks,
          })
          .from(issues)
          .innerJoin(clients, eq(issues.clientId, clients.id))
          .innerJoin(users, eq(issues.raisedBy, users.id))
          .leftJoin(calendarTasks, eq(issues.taskId, calendarTasks.id))
          .where(
            isAdmin ? undefined : inArray(issues.clientId, accessibleClientIds)
          )
          .orderBy(desc(issues.id));

  const initialHandovers = await db
    .select({
      id: handoverRequests.id,
      taskId: handoverRequests.taskId,
      taskTitle: calendarTasks.title,
      requestedByUsername: requester.username,
      targetUsername: targetUser.username,
      remarks: handoverRequests.remarks,
      status: handoverRequests.status,
      decisionRemarks: handoverRequests.decisionRemarks,
    })
    .from(handoverRequests)
    .innerJoin(calendarTasks, eq(handoverRequests.taskId, calendarTasks.id))
    .innerJoin(requester, eq(handoverRequests.requestedBy, requester.id))
    .leftJoin(targetUser, eq(handoverRequests.targetUserId, targetUser.id))
    .where(taskAccessCondition)
    .orderBy(desc(handoverRequests.id));

  return (
    <div className="min-h-screen bg-[#F8F9FC] text-[#1E2433]">
      <AppNavbar
        active="operations"
        username={internalActor.username}
        role={internalActor.role}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#4C499E]">
              Bannerman IRM · Reviews, Escalations &amp; Handovers
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1E2433]">
              Operations Queue
            </h1>
            <p className="mt-1 text-sm text-[#525B6E]">
              Review deliverable status proposals, track blockers, and process task handovers.
            </p>
          </div>

          <span className="rounded-full border border-slate-200 bg-[#F8F9FC] px-3.5 py-1.5 text-xs font-semibold text-[#525B6E]">
            {initialUpdates.length} updates · {initialIssues.length} issues ·{" "}
            {initialHandovers.length} handovers
          </span>
        </div>

        <OperationsPanel
          initialUpdates={initialUpdates}
          initialIssues={initialIssues}
          initialHandovers={initialHandovers}
          clients={clientOptions}
          tasks={taskOptions}
          activeUsers={activeUsers}
          isAdmin={isAdmin}
        />
      </main>
    </div>
  );
}

export default function OperationsPage() {
  return (
    <Suspense fallback={<OperationsSkeleton />}>
      <OperationsContent />
    </Suspense>
  );
}
