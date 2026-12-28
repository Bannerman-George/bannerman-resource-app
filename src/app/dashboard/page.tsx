import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { alias } from "drizzle-orm/pg-core";
import { and, asc, count, eq, inArray } from "drizzle-orm";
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
  resolveTaskCycleType,
} from "@/lib/content-rollout";
import {
  buildTaskAccessCondition,
  filterTasksForStaffCalendar,
  getInternalScope,
} from "@/lib/internal-scope";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";
import { AppNavbar } from "@/components/app-navbar";
import { ClientNotificationsPanel } from "@/components/client-notifications-panel";
import {
  DashboardCalendar,
  type DashboardCalendarClient,
  type DashboardCalendarTask,
} from "@/components/dashboard-calendar";

function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8F9FC] text-[#1E2433]">
      <div className="h-16 border-b border-slate-200 bg-white" />
      <main className="mx-auto max-w-6xl space-y-6 p-6 sm:p-8">
        <div className="h-28 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]" />
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="h-44 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-6" />
          <div className="h-44 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-6" />
          <div className="h-44 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-6" />
          <div className="h-44 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-6" />
        </div>
        <div className="h-96 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-6" />
      </main>
    </div>
  );
}

async function DashboardContent() {
  await connection();

  let actor;
  try {
    actor = await requireActiveUser();
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 401) {
      redirect("/login?next=/dashboard");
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
  const taskAccessCondition = buildTaskAccessCondition(internalActor.id, scope);

  const accessibleClientIds = scope.accessibleClientIds ?? [];
  const hasNoClientScope = !isAdmin && accessibleClientIds.length === 0;

  const rawClientList = hasNoClientScope
    ? []
    : await db
        .select({
          id: clients.id,
          name: clients.name,
          timelineLabel: clients.timelineLabel,
          startDate: clients.startDate,
          endDate: clients.endDate,
          contentCycleStartDate: clients.contentCycleStartDate,
          contentCycleEndDate: clients.contentCycleEndDate,
          clientGroup: clients.clientGroup,
          planTier: clients.planTier,
          slotCode: clients.slotCode,
          sundayExceptionAllowed: clients.sundayExceptionAllowed,
          holidayDates: clients.holidayDates,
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

  const clientCount = rawClientList.length;

  const calendarClients: DashboardCalendarClient[] = rawClientList.map((c) => ({
    id: c.id,
    name: c.name,
    timelineLabel: c.timelineLabel,
    startDate: c.startDate ? String(c.startDate).slice(0, 10) : null,
    endDate: c.endDate ? String(c.endDate).slice(0, 10) : null,
    contentCycleStartDate: c.contentCycleStartDate
      ? String(c.contentCycleStartDate).slice(0, 10)
      : null,
    contentCycleEndDate: c.contentCycleEndDate
      ? String(c.contentCycleEndDate).slice(0, 10)
      : null,
    clientGroup: c.clientGroup,
    planTier: c.planTier,
    slotCode: c.slotCode,
    sundayExceptionAllowed: Boolean(c.sundayExceptionAllowed),
    holidayDates: Array.isArray(c.holidayDates) ? c.holidayDates : [],
    cycleStatus: c.cycleStatus,
  }));

  const [{ value: taskCount }] = await db
    .select({ value: count() })
    .from(calendarTasks)
    .where(taskAccessCondition);

  const [{ value: openIssueCount }] = hasNoClientScope
    ? [{ value: 0 }]
    : await db
        .select({ value: count() })
        .from(issues)
        .where(
          isAdmin
            ? eq(issues.status, "OPEN")
            : and(
                eq(issues.status, "OPEN"),
                inArray(issues.clientId, accessibleClientIds)
              )
        );

  const [{ value: pendingUpdateCount }] = await db
    .select({ value: count() })
    .from(statusUpdates)
    .innerJoin(calendarTasks, eq(statusUpdates.taskId, calendarTasks.id))
    .where(
      taskAccessCondition
        ? and(eq(statusUpdates.reviewStatus, "PENDING_REVIEW"), taskAccessCondition)
        : eq(statusUpdates.reviewStatus, "PENDING_REVIEW")
    );

  const [{ value: pendingHandoverCount }] = await db
    .select({ value: count() })
    .from(handoverRequests)
    .innerJoin(calendarTasks, eq(handoverRequests.taskId, calendarTasks.id))
    .where(
      taskAccessCondition
        ? and(eq(handoverRequests.status, "PENDING"), taskAccessCondition)
        : eq(handoverRequests.status, "PENDING")
    );

  const [{ value: pendingUserCount }] = isAdmin
    ? await db
        .select({ value: count() })
        .from(users)
        .where(eq(users.accountStatus, "PENDING_APPROVAL"))
    : [{ value: 0 }];

  const rawCalendarTasks = await db
    .select({
      id: calendarTasks.id,
      clientId: calendarTasks.clientId,
      clientName: clients.name,
      clientPlanTier: clients.planTier,
      clientGroup: clients.clientGroup,
      clientSlotCode: clients.slotCode,
      assignedUsername: assignee.username,
      title: calendarTasks.title,
      description: calendarTasks.description,
      contentDetails: calendarTasks.contentDetails,
      weekNumber: calendarTasks.weekNumber,
      platform: calendarTasks.platform,
      contentType: calendarTasks.contentType,
      stageKey: calendarTasks.stageKey,
      cycleType: calendarTasks.cycleType,
      operationalTrack: calendarTasks.operationalTrack,
      cadenceSlot: calendarTasks.cadenceSlot,
      productionCategory: calendarTasks.productionCategory,
      requiredRole: calendarTasks.requiredRole,
      assignedUserId: calendarTasks.assignedUserId,
      isPieceWork: calendarTasks.isPieceWork,
      finalOutStatus: calendarTasks.finalOutStatus,
      scheduleDate: calendarTasks.scheduleDate,
      productionDeadline: calendarTasks.productionDeadline,
      executionDate: calendarTasks.executionDate,
      approvalDueDate: calendarTasks.approvalDueDate,
      approvalType: calendarTasks.approvalType,
      publishDate: calendarTasks.publishDate,
      approvedAt: calendarTasks.approvedAt,
      exceptionStatus: calendarTasks.exceptionStatus,
      isAtRisk: calendarTasks.isAtRisk,
      isAdminVerified: calendarTasks.isAdminVerified,
      versionNumber: calendarTasks.versionNumber,
      calendarColorState: calendarTasks.calendarColorState,
      executionStatus: calendarTasks.executionStatus,
    })
    .from(calendarTasks)
    .innerJoin(clients, eq(calendarTasks.clientId, clients.id))
    .leftJoin(assignee, eq(calendarTasks.assignedUserId, assignee.id))
    .where(
      taskAccessCondition
        ? and(taskAccessCondition, eq(clients.isArchived, false))
        : eq(clients.isArchived, false)
    )
    .orderBy(asc(calendarTasks.scheduleDate), asc(calendarTasks.id));

  const scopedCalendarTasks = filterTasksForStaffCalendar(
    rawCalendarTasks,
    internalActor
  );

  const calendarTasksForView: DashboardCalendarTask[] = scopedCalendarTasks.map(
    (t) => ({
      ...t,
      cycleType: resolveTaskCycleType(t),
      requiredRole: getRequiredRoleForTask(t),
      scheduleDate:
        typeof t.scheduleDate === "string"
          ? t.scheduleDate.slice(0, 10)
          : new Date(t.scheduleDate as unknown as string)
              .toISOString()
              .slice(0, 10),
      productionDeadline: t.productionDeadline
        ? String(t.productionDeadline).slice(0, 10)
        : null,
      executionDate: t.executionDate
        ? String(t.executionDate).slice(0, 10)
        : null,
      approvalDueDate: t.approvalDueDate
        ? String(t.approvalDueDate).slice(0, 10)
        : null,
      publishDate: t.publishDate ? String(t.publishDate).slice(0, 10) : null,
      approvedAt: t.approvedAt ? t.approvedAt.toISOString() : null,
    })
  );

  const overdueTaskCount = calendarTasksForView.filter(
    (t) => t.exceptionStatus === "OVERDUE"
  ).length;
  const atRiskTaskCount = calendarTasksForView.filter((t) => t.isAtRisk).length;
  const blockedOrUnassignedCount = scopedCalendarTasks.filter(
    (t) =>
      t.exceptionStatus === "BLOCKED" ||
      (t.assignedUserId === null && t.exceptionStatus !== "CANCELLED")
  ).length;
  const closedCycleCount = calendarClients.filter(
    (c) => c.cycleStatus === "CLOSED"
  ).length;

  const navCards = [
    {
      title: "Clients & Assignments",
      href: "/clients",
      metric: `${clientCount} clients`,
      variant: "indigo" as const,
      description: isAdmin
        ? "Manage client timelines, archive state, and active user assignments."
        : "View clients assigned to your workspace.",
    },
    {
      title: "Calendar Tasks",
      href: "/tasks",
      metric: `${taskCount} tasks`,
      variant: "gold" as const,
      description:
        "Inspect scheduled deliverables, platforms, dates, and execution states.",
    },
    {
      title: "Operations Queue",
      href: "/operations",
      metric: `${pendingUpdateCount} updates · ${openIssueCount} issues · ${pendingHandoverCount} handovers`,
      variant: "light" as const,
      description: isAdmin
        ? "Review status proposals, resolve client issues, and decide handovers."
        : "Submit status updates, report blockers, and request task handovers.",
    },
    ...(isAdmin
      ? [
          {
            title: "Admin User Approvals",
            href: "/admin",
            metric: `${pendingUserCount} pending`,
            variant: "light" as const,
            description:
              "Approve pending registrations, adjust roles, or remove accounts.",
          },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen bg-[#F8F9FC] text-[#1E2433]">
      <AppNavbar
        active="dashboard"
        username={internalActor.username}
        role={internalActor.role}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#4C499E]">
              Bannerman IRM · Workspace Hub
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1E2433]">
              {isAdmin ? "Admin Command Dashboard" : "My Execution Dashboard"}
            </h1>
            <p className="mt-1 text-sm text-[#525B6E]">
              {isAdmin
                ? "Control 28-day Monday-start cycles, Admin verification gates, client delays, and team capacity."
                : "Track your assigned deliverables, 4-date milestones, prep checklists, and submissions."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-[#F8F9FC] px-3 py-1.5 text-xs font-semibold text-[#525B6E]">
              <span className="h-2 w-2 rounded-full bg-[#F2B705]" />
              {clientCount} active clients
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-[#F8F9FC] px-3 py-1.5 text-xs font-semibold text-[#525B6E]">
              <span className="h-2 w-2 rounded-full bg-[#4C499E]" />
              {taskCount} scheduled tasks
            </span>
            {(overdueTaskCount > 0 || atRiskTaskCount > 0 || (isAdmin && blockedOrUnassignedCount > 0)) && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700">
                {overdueTaskCount} overdue · {atRiskTaskCount} at risk
                {isAdmin ? ` · ${blockedOrUnassignedCount} unassigned/blocked` : ""}
              </span>
            )}
            {closedCycleCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800">
                {closedCycleCount} cycle closed out
              </span>
            )}
          </div>
        </header>

        <section
          className={`grid gap-5 ${
            navCards.length === 3 ? "md:grid-cols-3" : "sm:grid-cols-2"
          }`}
        >
          {navCards.map((card) => {
            const isIndigo = card.variant === "indigo";
            const isGold = card.variant === "gold";

            const cardClass = isIndigo
              ? "border-[#4C499E] bg-[#4C499E] text-white shadow-[0_8px_24px_rgba(76,73,158,0.22)] hover:bg-[#43408E]"
              : isGold
                ? "border-[#D8BE18] bg-[#D8BE18] text-[#1E2433] shadow-[0_8px_24px_rgba(216,190,24,0.22)] hover:bg-[#CEB414]"
                : "border-slate-200/80 bg-white text-[#1E2433] shadow-[0_4px_20px_rgba(15,23,42,0.05)] hover:border-[#4C499E]/40";

            const metricClass = isIndigo
              ? "border-white/25 bg-white/15 text-white"
              : isGold
                ? "border-[#1E2433]/15 bg-white/75 text-[#1E2433]"
                : "border-slate-200 bg-[#F8F9FC] text-[#4C499E]";

            const descClass = isIndigo
              ? "text-indigo-100"
              : isGold
                ? "text-[#1E2433]/85"
                : "text-[#525B6E]";

            const ctaClass = isIndigo
              ? "bg-[#FACC15] text-[#1E293B] group-hover:bg-[#FDE047]"
              : isGold
                ? "bg-[#4C499E] text-white group-hover:bg-[#3F3C87]"
                : "border border-slate-200 bg-[#F8F9FC] text-[#4C499E] group-hover:border-[#4C499E] group-hover:bg-[#4C499E] group-hover:text-white";

            return (
              <Link
                key={card.href}
                href={card.href}
                className={`group flex flex-col justify-between rounded-2xl border p-6 transition ${cardClass}`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-bold tracking-tight">
                      {card.title}
                    </h2>
                    <span
                      className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${metricClass}`}
                    >
                      {card.metric}
                    </span>
                  </div>
                  <p className={`mt-2.5 text-sm leading-relaxed ${descClass}`}>
                    {card.description}
                  </p>
                </div>
                <div className="mt-5">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition ${ctaClass}`}
                  >
                    Explore module →
                  </span>
                </div>
              </Link>
            );
          })}
        </section>

        <ClientNotificationsPanel />

        <DashboardCalendar
          tasks={calendarTasksForView}
          clients={calendarClients}
          isAdmin={isAdmin}
          userRoleScopes={internalActor.roleScopes ?? []}
        />
      </main>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}
