import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { alias } from "drizzle-orm/pg-core";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  calendarTasks,
  clients,
  clientWorkflowStages,
  finalOutApprovals,
  users,
} from "@/db/schema";
import {
  getRequiredRoleForTask,
  normalizeEmployeeRoleScopes,
  resolveClientProductionPolicy,
  resolveTaskCycleType,
  type DelayAttribution,
  type ProductionCategory,
  type ReminderStage,
  type TaskExceptionStatus,
  type WaveType,
} from "@/lib/content-rollout";
import { buildTaskAccessCondition, getInternalScope } from "@/lib/internal-scope";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";
import { AppNavbar } from "@/components/app-navbar";
import { TasksBoard } from "@/components/tasks-board";

function normalizeOptDate(raw: unknown): string | null {
  if (!raw) return null;
  if (typeof raw === "string") return raw.slice(0, 10);
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  return String(raw).slice(0, 10);
}

function TasksSkeleton() {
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

async function TasksContent() {
  await connection();

  let actor;
  try {
    actor = await requireActiveUser();
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 401) {
      redirect("/login?next=/tasks");
    }
    redirect("/pending-approval");
  }

  if (actor.role === "CLIENT") {
    redirect("/client-portal");
  }

  const internalActor = actor as typeof actor & { role: "ADMIN" | "USER" };
  const isAdmin = internalActor.role === "ADMIN";
  const assignee = alias(users, "assignee");
  const scope = await getInternalScope(internalActor);
  const accessibleClientIds = scope.accessibleClientIds ?? [];

  const rawClientRows = isAdmin
    ? await db
        .select({
          id: clients.id,
          name: clients.name,
          timelineLabel: clients.timelineLabel,
          planTier: clients.planTier,
          rolloutWeekSlot: clients.rolloutWeekSlot,
          slotCode: clients.slotCode,
          clientGroup: clients.clientGroup,
          operationalFocus: clients.operationalFocus,
          productionPolicy: clients.productionPolicy,
          startDate: clients.startDate,
          endDate: clients.endDate,
          contentCycleStartDate: clients.contentCycleStartDate,
          contentCycleEndDate: clients.contentCycleEndDate,
          sundayExceptionAllowed: clients.sundayExceptionAllowed,
          holidayDates: clients.holidayDates,
          cycleStatus: clients.cycleStatus,
        })
        .from(clients)
        .where(eq(clients.isArchived, false))
        .orderBy(asc(clients.id))
    : accessibleClientIds.length === 0
      ? []
      : await db
          .select({
            id: clients.id,
            name: clients.name,
            timelineLabel: clients.timelineLabel,
            planTier: clients.planTier,
            rolloutWeekSlot: clients.rolloutWeekSlot,
            slotCode: clients.slotCode,
            clientGroup: clients.clientGroup,
            operationalFocus: clients.operationalFocus,
            startDate: clients.startDate,
            endDate: clients.endDate,
            contentCycleStartDate: clients.contentCycleStartDate,
            contentCycleEndDate: clients.contentCycleEndDate,
            sundayExceptionAllowed: clients.sundayExceptionAllowed,
            holidayDates: clients.holidayDates,
            cycleStatus: clients.cycleStatus,
          })
          .from(clients)
          .where(
            and(
              inArray(clients.id, accessibleClientIds),
              eq(clients.isArchived, false)
            )
          )
          .orderBy(asc(clients.id));

  const clientRows = rawClientRows.map((c) => ({
    ...c,
    startDate: normalizeOptDate(c.startDate),
    endDate: normalizeOptDate(c.endDate),
    contentCycleStartDate: normalizeOptDate(c.contentCycleStartDate),
    contentCycleEndDate: normalizeOptDate(c.contentCycleEndDate),
  }));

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
            isEnabled: clientWorkflowStages.isEnabled,
          })
          .from(clientWorkflowStages)
          .where(
            and(
              inArray(clientWorkflowStages.clientId, visibleClientIds),
              eq(clientWorkflowStages.isEnabled, true)
            )
          )
          .orderBy(asc(clientWorkflowStages.sortOrder));

  const taskAccessCondition = buildTaskAccessCondition(internalActor.id, scope);

  const rawTaskRows = await db
    .select({
      id: calendarTasks.id,
      clientId: calendarTasks.clientId,
      clientName: clients.name,
      clientPlanTier: clients.planTier,
      clientTimelineLabel: clients.timelineLabel,
      clientStartDate: clients.startDate,
      clientEndDate: clients.endDate,
      clientGroup: clients.clientGroup,
      clientSlotCode: clients.slotCode,
      clientProductionPolicy: clients.productionPolicy,
      clientSundayExceptionAllowed: clients.sundayExceptionAllowed,
      clientHolidayDates: clients.holidayDates,
      assignedUserId: calendarTasks.assignedUserId,
      assignedUsername: assignee.username,
      title: calendarTasks.title,
      description: calendarTasks.description,
      contentDetails: calendarTasks.contentDetails,
      weekNumber: calendarTasks.weekNumber,
      platform: calendarTasks.platform,
      contentType: calendarTasks.contentType,
      stageKey: calendarTasks.stageKey,
      stageOrder: calendarTasks.stageOrder,
      cycleType: calendarTasks.cycleType,
      operationalTrack: calendarTasks.operationalTrack,
      cadenceSlot: calendarTasks.cadenceSlot,
      requiredRole: calendarTasks.requiredRole,
      prerequisiteTaskId: calendarTasks.prerequisiteTaskId,
      autoAssignmentNote: calendarTasks.autoAssignmentNote,
      productionCategory: calendarTasks.productionCategory,
      waveType: calendarTasks.waveType,
      estimatedHours: calendarTasks.estimatedHours,
      shootLocation: calendarTasks.shootLocation,
      equipmentRequired: calendarTasks.equipmentRequired,
      isPieceWork: calendarTasks.isPieceWork,
      subActivities: calendarTasks.subActivities,
      scheduleDate: calendarTasks.scheduleDate,
      productionDeadline: calendarTasks.productionDeadline,
      executionDate: calendarTasks.executionDate,
      approvalDueDate: calendarTasks.approvalDueDate,
      approvalType: calendarTasks.approvalType,
      approverRole: calendarTasks.approverRole,
      publishDate: calendarTasks.publishDate,
      approvedAt: calendarTasks.approvedAt,
      submittedForClientAt: calendarTasks.submittedForClientAt,
      approvalDueAt: calendarTasks.approvalDueAt,
      followUpCount: calendarTasks.followUpCount,
      lastFollowUpAt: calendarTasks.lastFollowUpAt,
      noResponseAdvancedAt: calendarTasks.noResponseAdvancedAt,
      isAdminVerified: calendarTasks.isAdminVerified,
      exceptionStatus: calendarTasks.exceptionStatus,
      delayAttribution: calendarTasks.delayAttribution,
      isAtRisk: calendarTasks.isAtRisk,
      versionNumber: calendarTasks.versionNumber,
      parentTaskId: calendarTasks.parentTaskId,
      reminderStage: calendarTasks.reminderStage,
      writtenClientExceptionNote: calendarTasks.writtenClientExceptionNote,
      activityLog: calendarTasks.activityLog,
      outOfScopeFlags: calendarTasks.outOfScopeFlags,
      extraScopeNotes: calendarTasks.extraScopeNotes,
      finalOutStatus: calendarTasks.finalOutStatus,
      finalOutAssetUrl: calendarTasks.finalOutAssetUrl,
      isClientVisible: calendarTasks.isClientVisible,
      calendarColorState: calendarTasks.calendarColorState,
      executionStatus: calendarTasks.executionStatus,
    })
    .from(calendarTasks)
    .innerJoin(clients, eq(calendarTasks.clientId, clients.id))
    .leftJoin(assignee, eq(calendarTasks.assignedUserId, assignee.id))
    .where(taskAccessCondition)
    .orderBy(asc(calendarTasks.scheduleDate), asc(calendarTasks.id));

  const taskIds = rawTaskRows.map((t) => t.id);
  const approvalHistoryRows =
    taskIds.length === 0
      ? []
      : await db
          .select({
            id: finalOutApprovals.id,
            taskId: finalOutApprovals.taskId,
            roundNumber: finalOutApprovals.roundNumber,
            actorUsername: users.username,
            actorRole: finalOutApprovals.actorRole,
            action: finalOutApprovals.action,
            stageScope: finalOutApprovals.stageScope,
            assetUrl: finalOutApprovals.assetUrl,
            remarks: finalOutApprovals.remarks,
            createdAt: finalOutApprovals.createdAt,
          })
          .from(finalOutApprovals)
          .innerJoin(users, eq(finalOutApprovals.actorUserId, users.id))
          .where(inArray(finalOutApprovals.taskId, taskIds))
          .orderBy(desc(finalOutApprovals.createdAt), desc(finalOutApprovals.id));

  const historyByTask = new Map<
    number,
    Array<{
      id: number;
      taskId: number;
      roundNumber: number;
      actorUsername: string;
      actorRole: "ADMIN" | "USER" | "CLIENT";
      action: "SUBMITTED" | "APPROVED" | "CHANGES_REQUESTED";
      stageScope: string;
      assetUrl: string | null;
      remarks: string | null;
      createdAt: string;
    }>
  >();

  for (const h of approvalHistoryRows) {
    const list = historyByTask.get(h.taskId) ?? [];
    list.push({
      ...h,
      createdAt: h.createdAt.toISOString(),
    });
    historyByTask.set(h.taskId, list);
  }

  const taskRows = rawTaskRows.map((t) => {
    const history = historyByTask.get(t.id) ?? [];
    const clientRevisionCount = history.filter(
      (h) => h.stageScope === "CLIENT_REVIEW" && h.action === "CHANGES_REQUESTED"
    ).length;
    const clientPolicy = resolveClientProductionPolicy(
      t.clientPlanTier,
      t.clientProductionPolicy
    );
    return {
      ...t,
      cycleType: resolveTaskCycleType(t),
      productionCategory: (t.productionCategory ?? null) as ProductionCategory | null,
      waveType: (t.waveType ?? null) as WaveType | null,
      requiredRole: getRequiredRoleForTask({
        requiredRole: t.requiredRole,
        stageKey: t.stageKey,
        operationalTrack: t.operationalTrack,
        contentType: t.contentType,
        cadenceSlot: t.cadenceSlot,
        approverRole: t.approverRole,
        title: t.title,
        productionCategory: t.productionCategory,
        isPieceWork: t.isPieceWork,
      }),
      exceptionStatus: (t.exceptionStatus ?? null) as TaskExceptionStatus | null,
      delayAttribution: (t.delayAttribution ?? null) as DelayAttribution | null,
      reminderStage: (t.reminderStage ?? null) as ReminderStage | null,
      activityLog: Array.isArray(t.activityLog) ? t.activityLog : [],
      clientStartDate: normalizeOptDate(t.clientStartDate),
      clientEndDate: normalizeOptDate(t.clientEndDate),
      scheduleDate: normalizeOptDate(t.scheduleDate) ?? "",
      productionDeadline: normalizeOptDate(t.productionDeadline),
      executionDate: normalizeOptDate(t.executionDate),
      approvalDueDate: normalizeOptDate(t.approvalDueDate),
      publishDate: normalizeOptDate(t.publishDate),
      approvedAt: t.approvedAt ? t.approvedAt.toISOString() : null,
      submittedForClientAt: t.submittedForClientAt
        ? t.submittedForClientAt.toISOString()
        : null,
      approvalDueAt: t.approvalDueAt ? t.approvalDueAt.toISOString() : null,
      lastFollowUpAt: t.lastFollowUpAt ? t.lastFollowUpAt.toISOString() : null,
      noResponseAdvancedAt: t.noResponseAdvancedAt
        ? t.noResponseAdvancedAt.toISOString()
        : null,
      clientRevisionCount,
      clientPolicy,
      finalOutHistory: history,
    };
  });

  const activeUsers = isAdmin
    ? (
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
        const normalized = normalizeEmployeeRoleScopes(
          u.roleScopes,
          u.staffTrack
        );
        return {
          ...u,
          roleScopes: normalized.length > 0 ? normalized : u.roleScopes,
        };
      })
    : [];

  return (
    <div className="min-h-screen bg-[#F8F9FC] text-[#1E2433]">
      <AppNavbar
        active="tasks"
        username={internalActor.username}
        role={internalActor.role}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#4C499E]">
              Bannerman IRM · Production Lifecycle &amp; Schedule
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1E2433]">
              Calendar Tasks
            </h1>
            <p className="mt-1 text-sm text-[#525B6E]">
              Manage workflow stages, Content Preparation checklists, distinct deadlines, and Final Out approvals.
            </p>
          </div>

          <span className="rounded-full border border-slate-200 bg-[#F8F9FC] px-3.5 py-1.5 text-xs font-semibold text-[#4C499E]">
            {taskRows.length} {taskRows.length === 1 ? "task" : "tasks"}
          </span>
        </div>

        <TasksBoard
          initialTasks={taskRows}
          clients={clientRows}
          clientStages={stageRows}
          activeUsers={activeUsers}
          isAdmin={isAdmin}
        />
      </main>
    </div>
  );
}

export default function TasksPage() {
  return (
    <Suspense fallback={<TasksSkeleton />}>
      <TasksContent />
    </Suspense>
  );
}
