import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  calendarTasks,
  clientAssignments,
  clients,
  clientWorkflowStages,
  users,
} from "@/db/schema";
import {
  addDaysYmd,
  buildContentCycleTasks,
  buildStarterTasksForStages,
  DEFAULT_CONTENT_PREP_SUBACTIVITIES,
  EMPLOYEE_ROLE_SCOPE_OPTIONS,
  getCalendarDisplayDateForTask,
  getContentCycleEndDate,
  getContentPrepCycleWindow,
  getDependsOnStageKey,
  getNextMondayYmd,
  getRequiredRoleForTask,
  isOperationalDate,
  normalizeEmployeeRoleScopes,
  parseYmdUtcMs,
  proposeNextValidOperationalDate,
  resolveClientProductionPolicy,
  resolveStaggeredLifecycleDates,
  STANDARD_WORKFLOW_STAGES,
  type EmployeeRoleScope,
  type TaskAuditEntry,
  type TaskExceptionStatus,
} from "@/lib/content-rollout";
import { getMondayOfWeek } from "@/lib/scheduling-conflicts";

export interface SchedulerCandidateUser {
  id: number;
  username: string;
  role: "ADMIN" | "USER" | "CLIENT";
  roleScopes: EmployeeRoleScope[];
  weeklyCapacityHours: number;
  unavailableDates: Set<string>;
}

export interface AutoAssignmentItem {
  taskId: number;
  clientId: number;
  clientName: string;
  title: string;
  stageKey: string | null;
  requiredRole: EmployeeRoleScope;
  assignedUserId: number;
  assignedUsername: string;
  weekStart: string;
  hoursAdded: number;
  utilizationBeforePct: number;
  utilizationAfterPct: number;
  weeklyCapacityHours: number;
  continuityMatch: boolean;
  reason: string;
  scopeWarnings: string[];
}

export interface AutoConflictItem {
  taskId: number;
  clientId: number;
  clientName: string;
  title: string;
  stageKey: string | null;
  requiredRole: EmployeeRoleScope;
  reason: string;
  conflictCodes: string[];
  suggestedDates: Record<string, string>;
  recommendedAction: string;
}

export interface DownstreamHandoffEvent {
  taskId: number;
  clientId: number;
  clientName: string;
  title: string;
  action:
    | "UNBLOCKED"
    | "BLOCKED"
    | "REBLOCKED_REVISION"
    | "READY_ASSIGNED"
    | "CYCLE_ALIGNED";
  detail: string;
}

export interface StaffWeekUtilization {
  userId: number;
  username: string;
  role: "ADMIN" | "USER" | "CLIENT";
  roleScopes: EmployeeRoleScope[];
  weeklyCapacityHours: number;
  weekStart: string;
  assignedHours: number;
  utilizationPct: number;
  taskCount: number;
}

export interface SchedulerDiagnostics {
  pendingCandidateCount: number;
  alreadyAssignedCount: number;
  activeTaskCount: number;
  eligibleRoleStaffCount: number;
  emptyStateReason: string | null;
}

export interface AutoScheduleResult {
  mode: "PREVIEW" | "APPLY";
  generatedTaskCount: number;
  assignments: AutoAssignmentItem[];
  conflicts: AutoConflictItem[];
  handoffs: DownstreamHandoffEvent[];
  staffUtilization: StaffWeekUtilization[];
  diagnostics?: SchedulerDiagnostics;
}

function userHasScope(
  user: SchedulerCandidateUser,
  requiredRole: EmployeeRoleScope
): boolean {
  return user.roleScopes.includes(requiredRole);
}

function isPhysicalShootTask(task: {
  stageKey: string | null;
  cadenceSlot: string | null;
  productionCategory: string | null;
}): boolean {
  return (
    task.stageKey === "SHOOT" ||
    task.cadenceSlot === "MON_TUE_PERMANENT_SHOOT" ||
    task.cadenceSlot === "FRI_PIECE_WORK_SHOOT" ||
    task.productionCategory === "EXTRA_SHOOT"
  );
}

function getAnchorWeekStart(task: {
  executionDate: string | null;
  productionDeadline: string | null;
  publishDate: string | null;
  scheduleDate: string;
}): string {
  const anchor =
    task.executionDate ||
    task.productionDeadline ||
    task.publishDate ||
    task.scheduleDate;
  return getMondayOfWeek(String(anchor).slice(0, 10));
}

function normalizeYmd(val: unknown): string | null {
  if (!val) return null;
  return String(val).slice(0, 10);
}

async function loadSchedulerContext(clientIdsFilter?: number[]) {
  const activeUsersRaw = await db
    .select({
      id: users.id,
      username: users.username,
      role: users.role,
      roleScopes: users.roleScopes,
      staffTrack: users.staffTrack,
      weeklyCapacityHours: users.weeklyCapacityHours,
      unavailableDates: users.unavailableDates,
    })
    .from(users)
    .where(and(eq(users.accountStatus, "ACTIVE"), ne(users.role, "CLIENT")))
    .orderBy(asc(users.id));

  const candidates: SchedulerCandidateUser[] = activeUsersRaw.map((u) => ({
    id: u.id,
    username: u.username,
    role: u.role,
    roleScopes: normalizeEmployeeRoleScopes(u.roleScopes, u.staffTrack),
    weeklyCapacityHours: u.weeklyCapacityHours,
    unavailableDates: new Set(
      Array.isArray(u.unavailableDates) ? u.unavailableDates : []
    ),
  }));

  const clientRows = await db
    .select()
    .from(clients)
    .where(
      clientIdsFilter && clientIdsFilter.length > 0
        ? inArray(clients.id, clientIdsFilter)
        : eq(clients.isArchived, false)
    )
    .orderBy(asc(clients.id));

  const assignmentRows = await db
    .select({
      clientId: clientAssignments.clientId,
      userId: clientAssignments.userId,
    })
    .from(clientAssignments);

  const clientAssignmentSet = new Set(
    assignmentRows.map((a) => `${a.clientId}:${a.userId}`)
  );

  const allTasks = await db
    .select()
    .from(calendarTasks)
    .orderBy(
      asc(calendarTasks.scheduleDate),
      asc(calendarTasks.stageOrder),
      asc(calendarTasks.id)
    );

  return { candidates, clientRows, clientAssignmentSet, allTasks };
}

/**
 * Links starter tasks inserted for a client cycle via prerequisiteTaskId based
 * on stage dependencies (CONTENT_PREPARATION -> CONTENT_CONFIRMATION -> PRE_PRODUCTION -> SHOOT -> EDIT -> FINAL_OUT -> SCHEDULING).
 */
export async function wireClientStageDependencies(
  txOrDb: Pick<typeof db, "select" | "update">,
  clientId: number
): Promise<void> {
  const clientTasks = await txOrDb
    .select({
      id: calendarTasks.id,
      stageKey: calendarTasks.stageKey,
      cycleType: calendarTasks.cycleType,
      prerequisiteTaskId: calendarTasks.prerequisiteTaskId,
      weekNumber: calendarTasks.weekNumber,
      cadenceSlot: calendarTasks.cadenceSlot,
    })
    .from(calendarTasks)
    .where(eq(calendarTasks.clientId, clientId))
    .orderBy(asc(calendarTasks.weekNumber), asc(calendarTasks.id));

  const latestBySlot = new Map<string, number>();
  for (const t of clientTasks) {
    if (
      t.cycleType === "CONTENT_CYCLE" &&
      t.cadenceSlot &&
      !latestBySlot.has(t.cadenceSlot)
    ) {
      latestBySlot.set(t.cadenceSlot, t.id);
    }
  }

  const contentCyclePrereqBySlot: Record<string, string> = {
    CONTENT_CYCLE_REVIEW_WINDOW: "CONTENT_CYCLE_PREP",
    CONTENT_CYCLE_FINAL_APPROVAL: "CONTENT_CYCLE_REVIEW_WINDOW",
    CONTENT_CYCLE_HANDOVER: "CONTENT_CYCLE_FINAL_APPROVAL",
  };

  for (const t of clientTasks) {
    if (t.cycleType !== "CONTENT_CYCLE" || t.prerequisiteTaskId) continue;
    const prereqId =
      t.cadenceSlot === "CONTENT_CYCLE_HANDOVER"
        ? (latestBySlot.get("CONTENT_CYCLE_FINAL_APPROVAL") ??
          latestBySlot.get("CONTENT_CYCLE_REVIEW_WINDOW"))
        : (() => {
            const depSlot = t.cadenceSlot
              ? contentCyclePrereqBySlot[t.cadenceSlot]
              : undefined;
            return depSlot ? latestBySlot.get(depSlot) : undefined;
          })();
    if (prereqId && prereqId !== t.id) {
      await txOrDb
        .update(calendarTasks)
        .set({ prerequisiteTaskId: prereqId })
        .where(eq(calendarTasks.id, t.id));
    }
  }

  const latestByStage = new Map<string, number>();
  for (const t of clientTasks) {
    if (
      t.cycleType !== "CONTENT_CYCLE" &&
      t.stageKey &&
      !t.cadenceSlot?.startsWith("WEEK4_NEXT_CYCLE") &&
      !latestByStage.has(t.stageKey)
    ) {
      latestByStage.set(t.stageKey, t.id);
    }
  }

  const contentHandoverId = latestBySlot.get("CONTENT_CYCLE_HANDOVER");

  for (const t of clientTasks) {
    if (t.cycleType === "CONTENT_CYCLE" || t.prerequisiteTaskId) continue;
    if (t.cadenceSlot?.startsWith("WEEK4_NEXT_CYCLE")) continue;

    // Link Production Cycle Stage 4 (PRE_PRODUCTION) into the Content Cycle Handover checkpoint
    if (t.stageKey === "PRE_PRODUCTION" && contentHandoverId && contentHandoverId !== t.id) {
      await txOrDb
        .update(calendarTasks)
        .set({ prerequisiteTaskId: contentHandoverId })
        .where(eq(calendarTasks.id, t.id));
      continue;
    }

    const depStage = getDependsOnStageKey(t.stageKey);
    if (!depStage) continue;
    const prereqId = latestByStage.get(depStage);
    if (prereqId && prereqId !== t.id) {
      await txOrDb
        .update(calendarTasks)
        .set({ prerequisiteTaskId: prereqId })
        .where(eq(calendarTasks.id, t.id));
    }
  }
}

/**
 * Evaluates and advances or blocks downstream tasks based on prerequisite
 * completion, Admin verification, and explicit Client Approval gates.
 */
export async function syncDownstreamHandoffs(params: {
  clientId?: number;
  actorUsername: string;
  actorRole: string;
  apply: boolean;
}): Promise<DownstreamHandoffEvent[]> {
  const { clientRows, allTasks } = await loadSchedulerContext(
    params.clientId ? [params.clientId] : undefined
  );
  const clientById = new Map(clientRows.map((c) => [c.id, c]));
  const taskById = new Map(allTasks.map((t) => [t.id, t]));
  const events: DownstreamHandoffEvent[] = [];
  const nowIso = new Date().toISOString();

  for (const task of allTasks) {
    if (params.clientId && task.clientId !== params.clientId) continue;
    if (!task.prerequisiteTaskId) continue;
    if (task.exceptionStatus === "CANCELLED" || task.executionStatus === "COMPLETE") {
      continue;
    }

    const prereq = taskById.get(task.prerequisiteTaskId);
    if (!prereq) continue;

    const client = clientById.get(task.clientId);
    if (!client || client.isArchived || client.cycleStatus === "CLOSED") continue;

    const requiresInternalApprovalGate =
      task.stageKey === "SCHEDULING" || prereq.stageKey === "FINAL_OUT";

    const prereqRevisionOrBlocked =
      prereq.cycleType !== "CONTENT_CYCLE" &&
      prereq.finalOutStatus === "ADMIN_CHANGES_REQUESTED";

    const prereqSatisfied = requiresInternalApprovalGate
      ? prereq.isAdminVerified === true &&
        prereq.finalOutStatus === "APPROVED" &&
        prereq.approvedAt !== null
      : prereq.cycleType === "CONTENT_CYCLE"
        ? prereq.executionStatus === "COMPLETE" || prereq.finalOutStatus === "APPROVED"
        : prereq.executionStatus === "COMPLETE" ||
          (prereq.isAdminVerified === true && prereq.finalOutStatus === "APPROVED");

    const priorLog = Array.isArray(task.activityLog) ? task.activityLog : [];

    if (prereqRevisionOrBlocked) {
      const nextNote = `Blocked: upstream "${prereq.title}" requires internal revisions (${prereq.finalOutStatus}).`;
      const needsUpdate =
        task.exceptionStatus !== "BLOCKED" ||
        !task.isAtRisk ||
        task.autoAssignmentNote !== nextNote;

      if (needsUpdate) {
        const actionType =
          prereq.finalOutStatus === "CLIENT_CHANGES_REQUESTED"
            ? "REBLOCKED_REVISION"
            : "BLOCKED";
        events.push({
          taskId: task.id,
          clientId: task.clientId,
          clientName: client.name,
          title: task.title,
          action: actionType,
          detail: nextNote,
        });
        if (params.apply) {
          const auditEntry: TaskAuditEntry = {
            at: nowIso,
            actorUsername: params.actorUsername,
            actorRole: params.actorRole,
            action:
              actionType === "REBLOCKED_REVISION"
                ? "DOWNSTREAM_BLOCKED_BY_REVISION"
                : "DOWNSTREAM_BLOCKED_PREREQUISITE",
            reason: nextNote,
            delayAttribution:
              prereq.delayAttribution === "INTERNAL_DELAY"
                ? "INTERNAL_DELAY"
                : "CLIENT_DELAY",
          };
          await db
            .update(calendarTasks)
            .set({
              exceptionStatus: "BLOCKED",
              isAtRisk: true,
              delayAttribution:
                prereq.delayAttribution === "INTERNAL_DELAY"
                  ? "INTERNAL_DELAY"
                  : "CLIENT_DELAY",
              autoAssignmentNote: nextNote,
              activityLog: [...priorLog, auditEntry],
              updatedAt: new Date(),
            })
            .where(eq(calendarTasks.id, task.id));
        }
      }
      continue;
    }

    if (prereqSatisfied && (task.exceptionStatus === "BLOCKED" || task.isAtRisk)) {
      const detail = `Unlocked: prerequisite "${prereq.title}" satisfied; ready for ${getRequiredRoleForTask(task)}.`;
      events.push({
        taskId: task.id,
        clientId: task.clientId,
        clientName: client.name,
        title: task.title,
        action: "UNBLOCKED",
        detail,
      });
      if (params.apply) {
        const auditEntry: TaskAuditEntry = {
          at: nowIso,
          actorUsername: params.actorUsername,
          actorRole: params.actorRole,
          action: "DOWNSTREAM_HANDOFF_READY",
          reason: detail,
          delayAttribution: "NONE",
        };
        await db
          .update(calendarTasks)
          .set({
            exceptionStatus: null,
            isAtRisk: false,
            delayAttribution: "NONE",
            autoAssignmentNote: detail,
            activityLog: [...priorLog, auditEntry],
            updatedAt: new Date(),
          })
          .where(eq(calendarTasks.id, task.id));
      }
    } else if (!prereqSatisfied && task.stageKey === "SCHEDULING" && task.exceptionStatus === null) {
      // Keep scheduling gated until Final Out has internal Admin sign-off
      const detail = `Awaiting internal Admin sign-off on "${prereq.title}" before scheduling/publishing.`;
      events.push({
        taskId: task.id,
        clientId: task.clientId,
        clientName: client.name,
        title: task.title,
        action: "BLOCKED",
        detail,
      });
      if (params.apply) {
        await db
          .update(calendarTasks)
          .set({
            exceptionStatus: "BLOCKED",
            autoAssignmentNote: detail,
            updatedAt: new Date(),
          })
          .where(eq(calendarTasks.id, task.id));
      }
    }
  }

  // Re-align non-completed T-1 week Content Cycle tasks when a client's Production & Scheduling start date shifts
  for (const client of clientRows) {
    if (client.isArchived || client.cycleStatus === "CLOSED" || !client.startDate) {
      continue;
    }
    const prodStartYmd = String(client.startDate).slice(0, 10);
    const prepWindow = getContentPrepCycleWindow(prodStartYmd, {
      sundayExceptionAllowed: Boolean(client.sundayExceptionAllowed),
      holidayDates: Array.isArray(client.holidayDates) ? client.holidayDates : [],
    });
    if (!prepWindow) continue;

    if (
      params.apply &&
      (normalizeYmd(client.contentCycleStartDate) !== prepWindow.startDate ||
        normalizeYmd(client.contentCycleEndDate) !== prepWindow.endDate)
    ) {
      await db
        .update(clients)
        .set({
          contentCycleStartDate: prepWindow.startDate,
          contentCycleEndDate: prepWindow.endDate,
          updatedAt: new Date(),
        })
        .where(eq(clients.id, client.id));
    }

    const expectedMilestones = buildContentCycleTasks({
      clientId: client.id,
      clientName: client.name,
      productionStartDate: prodStartYmd,
      assignedUserId: null,
      createdBy: 0,
      slotCode: client.slotCode,
      planTier: client.planTier,
      sundayExceptionAllowed: Boolean(client.sundayExceptionAllowed),
      holidayDates: Array.isArray(client.holidayDates) ? client.holidayDates : [],
    });
    const expectedBySlot = new Map(
      expectedMilestones.map((m) => [m.cadenceSlot, m])
    );

    const contentTasks = allTasks.filter(
      (t) =>
        t.clientId === client.id &&
        t.cycleType === "CONTENT_CYCLE" &&
        t.executionStatus !== "COMPLETE" &&
        t.exceptionStatus !== "CANCELLED"
    );

    for (const task of contentTasks) {
      const target = task.cadenceSlot
        ? expectedBySlot.get(task.cadenceSlot as typeof expectedMilestones[number]["cadenceSlot"])
        : undefined;
      if (!target) continue;

      const curProd = normalizeYmd(task.productionDeadline);
      const curExec = normalizeYmd(task.executionDate);
      const curAppr = normalizeYmd(task.approvalDueDate);
      const curPub = normalizeYmd(task.publishDate);
      const curSched = normalizeYmd(task.scheduleDate);

      if (
        curProd === target.productionDeadline &&
        curExec === target.executionDate &&
        curAppr === target.approvalDueDate &&
        curPub === target.publishDate &&
        curSched === target.scheduleDate
      ) {
        continue;
      }

      const alignDetail = `Aligned T-1 week Content Cycle (${prepWindow.label}) to Production & Scheduling start (${prodStartYmd}).`;
      events.push({
        taskId: task.id,
        clientId: client.id,
        clientName: client.name,
        title: task.title,
        action: "CYCLE_ALIGNED",
        detail: alignDetail,
      });

      if (params.apply) {
        const priorLog = Array.isArray(task.activityLog) ? task.activityLog : [];
        const auditEntry: TaskAuditEntry = {
          at: nowIso,
          actorUsername: params.actorUsername,
          actorRole: params.actorRole,
          action: "CONTENT_CYCLE_ALIGNED",
          previousDates: {
            productionDeadline: curProd,
            executionDate: curExec,
            approvalDueDate: curAppr,
            publishDate: curPub,
          },
          newDates: {
            productionDeadline: target.productionDeadline,
            executionDate: target.executionDate,
            approvalDueDate: target.approvalDueDate,
            publishDate: target.publishDate,
          },
          reason: alignDetail,
          delayAttribution: "NONE",
        };
        await db
          .update(calendarTasks)
          .set({
            scheduleDate: target.scheduleDate,
            productionDeadline: target.productionDeadline,
            executionDate: target.executionDate,
            approvalDueDate: target.approvalDueDate,
            publishDate: target.publishDate,
            activityLog: [...priorLog, auditEntry],
            updatedAt: new Date(),
          })
          .where(eq(calendarTasks.id, task.id));
      }
    }
  }

  return events;
}

/**
 * Deterministic multi-client, multi-role auto-scheduler.
 * Supports PREVIEW (dry-run) and APPLY (persists assignments, conflicts, and handoffs).
 */
export async function runMultiClientAutoScheduler(params: {
  mode: "PREVIEW" | "APPLY";
  action?: "AUTO_ASSIGN_PENDING" | "GENERATE_CYCLES_AND_ASSIGN";
  clientIds?: number[];
  actorId: number;
  actorUsername: string;
  actorRole: string;
}): Promise<AutoScheduleResult> {
  const action = params.action ?? "AUTO_ASSIGN_PENDING";
  let generatedTaskCount = 0;

  if (params.mode === "APPLY" && action === "GENERATE_CYCLES_AND_ASSIGN") {
    const initialCtx = await loadSchedulerContext();
    const roleDailyCapMap = new Map<EmployeeRoleScope, number>();
    let videographerCount = 0;
    for (const opt of EMPLOYEE_ROLE_SCOPE_OPTIONS) {
      const holders = initialCtx.candidates.filter((u) =>
        u.roleScopes.includes(opt.code)
      );
      if (opt.code === "VIDEOGRAPHER") {
        videographerCount = holders.length;
      }
      const sumDailyCap = holders.reduce(
        (acc, u) => acc + Math.max(4, Math.ceil(u.weeklyCapacityHours / 5)),
        0
      );
      roleDailyCapMap.set(opt.code, holders.length > 0 ? sumDailyCap : 8);
    }

    const roleDayHoursMap = new Map<string, number>();
    const dayShootCountMap = new Map<string, number>();
    for (const existingTask of initialCtx.allTasks) {
      if (existingTask.exceptionStatus === "CANCELLED") continue;
      const rRole = getRequiredRoleForTask(existingTask);
      const opDay = getCalendarDisplayDateForTask(
        {
          cycleType: existingTask.cycleType,
          requiredRole: rRole,
          stageKey: existingTask.stageKey,
          operationalTrack: existingTask.operationalTrack,
          contentType: existingTask.contentType,
          cadenceSlot: existingTask.cadenceSlot,
          approvalType: existingTask.approvalType,
          approverRole: existingTask.approverRole,
          title: existingTask.title,
          productionCategory: existingTask.productionCategory,
          isPieceWork: existingTask.isPieceWork,
          productionDeadline: normalizeYmd(existingTask.productionDeadline),
          executionDate: normalizeYmd(existingTask.executionDate),
          approvalDueDate: normalizeYmd(existingTask.approvalDueDate),
          publishDate: normalizeYmd(existingTask.publishDate),
          scheduleDate: normalizeYmd(existingTask.scheduleDate),
        },
        "INTERNAL"
      );
      if (!opDay) continue;
      const hrs = Math.max(0, existingTask.estimatedHours ?? 4);
      roleDayHoursMap.set(
        `${rRole}:${opDay}`,
        (roleDayHoursMap.get(`${rRole}:${opDay}`) ?? 0) + hrs
      );
      if (isPhysicalShootTask(existingTask)) {
        dayShootCountMap.set(opDay, (dayShootCountMap.get(opDay) ?? 0) + 1);
      }
    }

    const targetClients = await db
      .select()
      .from(clients)
      .where(
        params.clientIds && params.clientIds.length > 0
          ? inArray(clients.id, params.clientIds)
          : eq(clients.isArchived, false)
      )
      .orderBy(asc(clients.id));

    for (const c of targetClients) {
      if (c.isArchived || c.cycleStatus === "CLOSED") continue;
      const existingClientTasks = await db
        .select({ id: calendarTasks.id })
        .from(calendarTasks)
        .where(eq(calendarTasks.clientId, c.id))
        .limit(1);
      if (existingClientTasks.length > 0) continue;

      const stageRows = await db
        .select({
          stageKey: clientWorkflowStages.stageKey,
          label: clientWorkflowStages.label,
          sortOrder: clientWorkflowStages.sortOrder,
          isEnabled: clientWorkflowStages.isEnabled,
        })
        .from(clientWorkflowStages)
        .where(
          and(
            eq(clientWorkflowStages.clientId, c.id),
            eq(clientWorkflowStages.isEnabled, true)
          )
        )
        .orderBy(asc(clientWorkflowStages.sortOrder));

      const effectiveStages =
        stageRows.length > 0
          ? stageRows
          : STANDARD_WORKFLOW_STAGES.map((s) => ({
              stageKey: s.key,
              label: s.label,
              sortOrder: s.order,
            }));

      const cycleStart =
        c.startDate
          ? String(c.startDate).slice(0, 10)
          : getNextMondayYmd(new Date().toISOString().slice(0, 10));
      const cycleEnd = c.endDate
        ? String(c.endDate).slice(0, 10)
        : getContentCycleEndDate(cycleStart);
      const opOpts = {
        sundayExceptionAllowed: Boolean(c.sundayExceptionAllowed),
        holidayDates: Array.isArray(c.holidayDates) ? c.holidayDates : [],
      };

      const starterPayloads = buildStarterTasksForStages({
        clientId: c.id,
        clientName: c.name,
        planTier: c.planTier,
        slotCode: c.slotCode,
        stages: effectiveStages,
        baseStartDate: cycleStart,
        assignedUserId: null,
        createdBy: params.actorId,
        defaultContentPrepSubActivities: DEFAULT_CONTENT_PREP_SUBACTIVITIES,
        sundayExceptionAllowed: opOpts.sundayExceptionAllowed,
        holidayDates: opOpts.holidayDates,
      });

      // Stagger any generated Production & Scheduling task whose operational day exceeds per-role daily capacity.
      // Content Cycle (T-1 week) milestones stay pinned inside T-1 Mon–Sat ahead of Production Week 1.
      const staggeredPayloads = starterPayloads.map((item) => {
        if (item.cycleType === "CONTENT_CYCLE") {
          const contentDay = getCalendarDisplayDateForTask(item, "INTERNAL");
          const hrs = Math.max(0, item.estimatedHours ?? 2);
          roleDayHoursMap.set(
            `${item.requiredRole}:${contentDay}`,
            (roleDayHoursMap.get(`${item.requiredRole}:${contentDay}`) ?? 0) + hrs
          );
          return item;
        }
        const hrs = Math.max(0, item.estimatedHours ?? 4);
        const dailyCap = roleDailyCapMap.get(item.requiredRole) ?? 8;
        const shootTask = isPhysicalShootTask(item);
        const isPublishSlot =
          item.requiredRole === "SOCIAL_MEDIA_MANAGER" ||
          item.stageKey === "SCHEDULING" ||
          item.cadenceSlot === "WEEK4_SAT_CLOSEOUT";
        const baseAnchor = isPublishSlot
          ? item.publishDate
          : item.stageKey === "CONTENT_CONFIRMATION"
            ? item.approvalDueDate
            : item.executionDate;

        let chosenShiftDays = 0;
        const endWindowMs = parseYmdUtcMs(addDaysYmd(cycleEnd, 6));
        const anchorMs = parseYmdUtcMs(baseAnchor);
        const rawSpanDays =
          endWindowMs !== null && anchorMs !== null
            ? Math.round((endWindowMs - anchorMs) / 86_400_000)
            : 14;
        const maxSearchDays = Math.max(7, Math.min(26, rawSpanDays));

        for (let shift = 0; shift <= maxSearchDays; shift++) {
          const candidateYmd = addDaysYmd(baseAnchor, shift);
          if (!isOperationalDate(candidateYmd, opOpts).operational) continue;
          const usedHrs =
            roleDayHoursMap.get(`${item.requiredRole}:${candidateYmd}`) ?? 0;
          const shootsOnDay = dayShootCountMap.get(candidateYmd) ?? 0;
          const shootConflict =
            shootTask &&
            shootsOnDay >= Math.max(1, videographerCount) &&
            usedHrs > 0;
          const capacityOk =
            (usedHrs === 0 || usedHrs + hrs <= dailyCap) && !shootConflict;
          if (capacityOk) {
            chosenShiftDays = shift;
            break;
          }
        }

        const resolvedDates =
          chosenShiftDays > 0
            ? resolveStaggeredLifecycleDates({
                productionDeadline: addDaysYmd(
                  item.productionDeadline,
                  chosenShiftDays
                ),
                executionDate: addDaysYmd(item.executionDate, chosenShiftDays),
                approvalDueDate: addDaysYmd(
                  item.approvalDueDate,
                  chosenShiftDays
                ),
                publishDate: addDaysYmd(item.publishDate, chosenShiftDays),
                sundayExceptionAllowed: opOpts.sundayExceptionAllowed,
                holidayDates: opOpts.holidayDates,
              })
            : {
                productionDeadline: item.productionDeadline,
                executionDate: item.executionDate,
                approvalDueDate: item.approvalDueDate,
                publishDate: item.publishDate,
              };

        const finalDisplayDate = getCalendarDisplayDateForTask(
          {
            ...item,
            productionDeadline: resolvedDates.productionDeadline,
            executionDate: resolvedDates.executionDate,
            approvalDueDate: resolvedDates.approvalDueDate,
            publishDate: resolvedDates.publishDate,
          },
          "INTERNAL"
        );

        roleDayHoursMap.set(
          `${item.requiredRole}:${finalDisplayDate}`,
          (roleDayHoursMap.get(`${item.requiredRole}:${finalDisplayDate}`) ?? 0) +
            hrs
        );
        if (shootTask) {
          dayShootCountMap.set(
            finalDisplayDate,
            (dayShootCountMap.get(finalDisplayDate) ?? 0) + 1
          );
        }

        const nextLog =
          chosenShiftDays > 0
            ? [
                ...item.activityLog,
                {
                  at: new Date().toISOString(),
                  actorUsername: params.actorUsername,
                  actorRole: params.actorRole,
                  action: "CYCLE_STAGGERED_CAPACITY",
                  newDates: resolvedDates,
                  reason: `Staggered by ${chosenShiftDays} day(s) to respect ${item.requiredRole} daily capacity (${dailyCap}h/day) on operational Mon–Sat dates.`,
                  delayAttribution: "NONE" as const,
                },
              ]
            : item.activityLog;

        return {
          ...item,
          ...resolvedDates,
          scheduleDate: finalDisplayDate || item.scheduleDate,
          activityLog: nextLog,
        };
      });

      if (staggeredPayloads.length > 0) {
        const cleanToInsert = staggeredPayloads.map((item) => {
          const { dependsOnStageKey: _dep, ...dbRow } = item;
          void _dep;
          return dbRow;
        });
        await db.insert(calendarTasks).values(cleanToInsert);
        await wireClientStageDependencies(db, c.id);
        generatedTaskCount += cleanToInsert.length;
      }
    }
  }

  // First sync downstream handoffs so unlocked tasks can be auto-assigned
  const handoffs = await syncDownstreamHandoffs({
    clientId:
      params.clientIds && params.clientIds.length === 1
        ? params.clientIds[0]
        : undefined,
    actorUsername: params.actorUsername,
    actorRole: params.actorRole,
    apply: params.mode === "APPLY",
  });

  const { candidates, clientRows, clientAssignmentSet, allTasks } =
    await loadSchedulerContext();
  const clientById = new Map(clientRows.map((c) => [c.id, c]));
  const targetClientSet =
    params.clientIds && params.clientIds.length > 0
      ? new Set(params.clientIds)
      : null;

  // Build baseline workload, daily hours, shoot dates, location bookings, and continuity maps from ALL active tasks across clients
  const userWeekHours = new Map<string, number>();
  const userWeekTaskCount = new Map<string, number>();
  const userDayHours = new Map<string, number>(); // `${userId}:${ymd}`
  const userShootDates = new Set<string>(); // `${userId}:${ymd}`
  const locationBookings = new Map<string, { taskId: number; clientId: number; title: string }>(); // `${ymd}:${loc}`
  const clientUserAssignedTaskSet = new Set<string>(); // `${clientId}:${userId}`
  const weekStartsSeen = new Set<string>();

  for (const t of allTasks) {
    if (t.exceptionStatus === "CANCELLED") continue;
    const wk = getAnchorWeekStart(t);
    weekStartsSeen.add(wk);
    const hrs = Math.max(0, t.estimatedHours ?? 4);
    const actionYmd = getCalendarDisplayDateForTask(
      {
        requiredRole: t.requiredRole,
        stageKey: t.stageKey,
        operationalTrack: t.operationalTrack,
        contentType: t.contentType,
        cadenceSlot: t.cadenceSlot,
        approvalType: t.approvalType,
        approverRole: t.approverRole,
        title: t.title,
        productionCategory: t.productionCategory,
        isPieceWork: t.isPieceWork,
        productionDeadline: normalizeYmd(t.productionDeadline),
        executionDate: normalizeYmd(t.executionDate),
        approvalDueDate: normalizeYmd(t.approvalDueDate),
        publishDate: normalizeYmd(t.publishDate),
        scheduleDate: normalizeYmd(t.scheduleDate),
      },
      "INTERNAL"
    );
    if (t.assignedUserId) {
      clientUserAssignedTaskSet.add(`${t.clientId}:${t.assignedUserId}`);
      const key = `${t.assignedUserId}:${wk}`;
      userWeekHours.set(key, (userWeekHours.get(key) ?? 0) + hrs);
      userWeekTaskCount.set(key, (userWeekTaskCount.get(key) ?? 0) + 1);
      if (actionYmd) {
        const dayKey = `${t.assignedUserId}:${actionYmd}`;
        userDayHours.set(dayKey, (userDayHours.get(dayKey) ?? 0) + hrs);
      }
      if (isPhysicalShootTask(t) && t.executionDate) {
        userShootDates.add(
          `${t.assignedUserId}:${String(t.executionDate).slice(0, 10)}`
        );
      }
    }
    if (t.executionDate && t.shootLocation?.trim()) {
      const execYmd = String(t.executionDate).slice(0, 10);
      const locKey = `${execYmd}:${t.shootLocation.trim().toLowerCase()}`;
      if (!locationBookings.has(locKey)) {
        locationBookings.set(locKey, {
          taskId: t.id,
          clientId: t.clientId,
          title: t.title,
        });
      }
    }
  }

  // Track client package counts so we can attach non-blocking scope warnings
  const clientShootDates = new Map<number, Set<string>>();
  const clientReelsCount = new Map<number, number>();
  const clientPostersCount = new Map<number, number>();
  for (const t of allTasks) {
    if (t.exceptionStatus === "CANCELLED") continue;
    if (isPhysicalShootTask(t) && t.executionDate) {
      const s = clientShootDates.get(t.clientId) ?? new Set<string>();
      s.add(String(t.executionDate).slice(0, 10));
      clientShootDates.set(t.clientId, s);
    }
    const ctype = (t.contentType ?? "").toLowerCase();
    if (ctype.includes("reel") || ctype.includes("video")) {
      clientReelsCount.set(t.clientId, (clientReelsCount.get(t.clientId) ?? 0) + 1);
    } else if (ctype.includes("poster") || ctype.includes("graphic")) {
      clientPostersCount.set(
        t.clientId,
        (clientPostersCount.get(t.clientId) ?? 0) + 1
      );
    }
  }

  const taskById = new Map(allTasks.map((t) => [t.id, t]));
  const assignments: AutoAssignmentItem[] = [];
  const conflicts: AutoConflictItem[] = [];
  const nowIso = new Date().toISOString();

  // Consider unassigned, non-cancelled, non-complete tasks belonging to active non-archived, non-closed clients
  const pendingTasks = allTasks.filter((t) => {
    if (t.assignedUserId !== null) return false;
    if (t.exceptionStatus === "CANCELLED" || t.executionStatus === "COMPLETE") {
      return false;
    }
    if (targetClientSet && !targetClientSet.has(t.clientId)) return false;
    const client = clientById.get(t.clientId);
    if (!client || client.isArchived || client.cycleStatus === "CLOSED") {
      return false;
    }
    return true;
  });

  for (const task of pendingTasks) {
    const client = clientById.get(task.clientId)!;
    const requiredRole = getRequiredRoleForTask(task);
    const weekStart = getAnchorWeekStart(task);
    weekStartsSeen.add(weekStart);
    const taskHours = Math.max(0, task.estimatedHours ?? 4);
    const execYmd = normalizeYmd(task.executionDate);
    const prodYmd = normalizeYmd(task.productionDeadline);
    const appYmd = normalizeYmd(task.approvalDueDate);
    const pubYmd = normalizeYmd(task.publishDate);

    // 1. Check operational calendar dates (never silently overwrite existing task dates)
    const opOpts = {
      sundayExceptionAllowed: Boolean(client.sundayExceptionAllowed),
      holidayDates: Array.isArray(client.holidayDates) ? client.holidayDates : [],
    };
    const suggestedDates: Record<string, string> = {};
    const dateCollisionReasons: string[] = [];
    const dateCodes: string[] = [];

    for (const [field, ymd] of [
      ["productionDeadline", prodYmd],
      ["executionDate", execYmd],
      ["approvalDueDate", appYmd],
      ["publishDate", pubYmd],
    ] as const) {
      if (!ymd) continue;
      const check = proposeNextValidOperationalDate(ymd, opOpts);
      if (!check.valid) {
        suggestedDates[field] = check.suggestedDate;
        dateCodes.push(
          check.reason === "HOLIDAY"
            ? "HOLIDAY_COLLISION"
            : "SUNDAY_NON_OPERATIONAL"
        );
        dateCollisionReasons.push(
          `${field} (${ymd}) lands on ${check.reason === "HOLIDAY" ? "a holiday" : "Sunday (non-operational)"}; proposed: ${check.suggestedDate}`
        );
      }
    }

    if (dateCollisionReasons.length > 0) {
      const reason = dateCollisionReasons.join(" | ");
      conflicts.push({
        taskId: task.id,
        clientId: task.clientId,
        clientName: client.name,
        title: task.title,
        stageKey: task.stageKey,
        requiredRole,
        reason,
        conflictCodes: Array.from(new Set(dateCodes)),
        suggestedDates,
        recommendedAction:
          "Confirm proposed operational dates before assigning or releasing work.",
      });
      if (params.mode === "APPLY") {
        await recordConflictNote(
          task.id,
          task.activityLog,
          task.exceptionStatus,
          reason,
          params.actorUsername,
          params.actorRole,
          nowIso
        );
      }
      continue;
    }

    // 2. Check upstream prerequisite block before assigning execution-gated work if blocked by client overdue/revision
    if (task.prerequisiteTaskId) {
      const prereq = taskById.get(task.prerequisiteTaskId);
      if (
        prereq &&
        (prereq.exceptionStatus === "OVERDUE" ||
          prereq.finalOutStatus === "CLIENT_CHANGES_REQUESTED")
      ) {
        const reason = `Upstream prerequisite "${prereq.title}" is ${prereq.exceptionStatus === "OVERDUE" ? "Client Approval Overdue" : "in client revision"}.`;
        conflicts.push({
          taskId: task.id,
          clientId: task.clientId,
          clientName: client.name,
          title: task.title,
          stageKey: task.stageKey,
          requiredRole,
          reason,
          conflictCodes: ["PREREQUISITE_BLOCKED"],
          suggestedDates: {},
          recommendedAction:
            "Resolve client approval or complete upstream revision first.",
        });
        continue;
      }
    }

    // 3. Location clash check on shoot date across different clients
    if (isPhysicalShootTask(task) && execYmd && task.shootLocation?.trim()) {
      const locKey = `${execYmd}:${task.shootLocation.trim().toLowerCase()}`;
      const existingLoc = locationBookings.get(locKey);
      if (existingLoc && existingLoc.taskId !== task.id && existingLoc.clientId !== task.clientId) {
        const reason = `Location "${task.shootLocation.trim()}" on ${execYmd} clashes with "${existingLoc.title}".`;
        conflicts.push({
          taskId: task.id,
          clientId: task.clientId,
          clientName: client.name,
          title: task.title,
          stageKey: task.stageKey,
          requiredRole,
          reason,
          conflictCodes: ["LOCATION_CLASH"],
          suggestedDates: {
            executionDate: proposeNextValidOperationalDate(
              addDaysYmd(execYmd, 1),
              opOpts
            ).suggestedDate,
          },
          recommendedAction: "Move shoot date or assign an alternate shoot location.",
        });
        if (params.mode === "APPLY") {
          await recordConflictNote(
            task.id,
            task.activityLog,
            task.exceptionStatus,
            reason,
            params.actorUsername,
            params.actorRole,
            nowIso
          );
        }
        continue;
      }
    }

    // 4. Filter eligible multi-role staff
    const roleMatches = candidates.filter((u) => userHasScope(u, requiredRole));
    if (roleMatches.length === 0) {
      const reason = `No active staff member holds required role "${requiredRole}".`;
      conflicts.push({
        taskId: task.id,
        clientId: task.clientId,
        clientName: client.name,
        title: task.title,
        stageKey: task.stageKey,
        requiredRole,
        reason,
        conflictCodes: ["NO_ROLE_CANDIDATE"],
        suggestedDates: {},
        recommendedAction: `Assign ${requiredRole} scope to an active staff member in /admin.`,
      });
      if (params.mode === "APPLY") {
        await recordConflictNote(
          task.id,
          task.activityLog,
          task.exceptionStatus,
          reason,
          params.actorUsername,
          params.actorRole,
          nowIso
        );
      }
      continue;
    }

    const rejectionReasons: string[] = [];
    const rejectionCodes = new Set<string>();
    const scoredCandidates: Array<{
      user: SchedulerCandidateUser;
      weekHours: number;
      utilBefore: number;
      utilAfter: number;
      continuity: boolean;
      score: number;
    }> = [];

    const checkDates = [execYmd, prodYmd].filter((d): d is string => Boolean(d));
    const taskIsShoot = isPhysicalShootTask(task);
    const taskActionYmd = getCalendarDisplayDateForTask(
      {
        cycleType: task.cycleType,
        requiredRole,
        stageKey: task.stageKey,
        operationalTrack: task.operationalTrack,
        contentType: task.contentType,
        cadenceSlot: task.cadenceSlot,
        approvalType: task.approvalType,
        approverRole: task.approverRole,
        title: task.title,
        productionCategory: task.productionCategory,
        isPieceWork: task.isPieceWork,
        productionDeadline: prodYmd,
        executionDate: execYmd,
        approvalDueDate: appYmd,
        publishDate: pubYmd,
        scheduleDate: normalizeYmd(task.scheduleDate),
      },
      "INTERNAL"
    );

    for (const u of roleMatches) {
      const unavailHit = checkDates.find((d) => u.unavailableDates.has(d));
      if (unavailHit) {
        rejectionCodes.add("EMPLOYEE_UNAVAILABLE");
        rejectionReasons.push(`${u.username} unavailable on ${unavailHit}`);
        continue;
      }

      if (taskIsShoot && execYmd && userShootDates.has(`${u.id}:${execYmd}`)) {
        rejectionCodes.add("CREW_SHOOT_CLASH");
        rejectionReasons.push(`${u.username} has a shoot clash on ${execYmd}`);
        continue;
      }

      const key = `${u.id}:${weekStart}`;
      const currentHours = userWeekHours.get(key) ?? 0;
      if (u.weeklyCapacityHours <= 0 || currentHours + taskHours > u.weeklyCapacityHours) {
        rejectionCodes.add("CAPACITY_EXCEEDED");
        rejectionReasons.push(
          `${u.username} at ${currentHours}/${u.weeklyCapacityHours}h (+${taskHours}h)`
        );
        continue;
      }

      const utilBefore = currentHours / u.weeklyCapacityHours;
      const utilAfter = (currentHours + taskHours) / u.weeklyCapacityHours;
      const dailyCap = Math.max(4, Math.ceil(u.weeklyCapacityHours / 5));
      const dayHrs = taskActionYmd
        ? (userDayHours.get(`${u.id}:${taskActionYmd}`) ?? 0)
        : 0;
      // Intentionally allow S1/S2 Thursday Content Writer overlaps in T-1 Content Cycle without daily penalty
      const dayRatio =
        task.cycleType === "CONTENT_CYCLE" ? 0 : (dayHrs + taskHours) / dailyCap;
      const continuity =
        clientAssignmentSet.has(`${task.clientId}:${u.id}`) ||
        clientUserAssignedTaskSet.has(`${task.clientId}:${u.id}`);
      const score = utilAfter + dayRatio * 0.2 - (continuity ? 0.05 : 0);

      scoredCandidates.push({
        user: u,
        weekHours: currentHours,
        utilBefore,
        utilAfter,
        continuity,
        score,
      });
    }

    if (scoredCandidates.length === 0) {
      const reason = `No ${requiredRole} candidate has open availability/capacity (${weekStart}): ${rejectionReasons.join("; ")}.`;
      conflicts.push({
        taskId: task.id,
        clientId: task.clientId,
        clientName: client.name,
        title: task.title,
        stageKey: task.stageKey,
        requiredRole,
        reason,
        conflictCodes: Array.from(rejectionCodes),
        suggestedDates: {},
        recommendedAction:
          "Increase weekly capacity, adjust leave dates, reschedule task to next operational week, or reassign manually.",
      });
      if (params.mode === "APPLY") {
        await recordConflictNote(
          task.id,
          task.activityLog,
          task.exceptionStatus,
          reason,
          params.actorUsername,
          params.actorRole,
          nowIso
        );
      }
      continue;
    }

    scoredCandidates.sort((a, b) => {
      if (Math.abs(a.score - b.score) > 1e-9) return a.score - b.score;
      if (a.weekHours !== b.weekHours) return a.weekHours - b.weekHours;
      return a.user.id - b.user.id;
    });

    const chosen = scoredCandidates[0];

    // Check package scope warnings (non-blocking)
    const policy = resolveClientProductionPolicy(
      client.planTier,
      client.productionPolicy
    );
    const scopeWarnings: string[] = [];
    if (task.productionCategory === "EXTRA_SHOOT") {
      scopeWarnings.push("EXTRA_SHOOT flagged for out-of-scope review.");
    } else if (
      taskIsShoot &&
      (clientShootDates.get(client.id)?.size ?? 0) > policy.shootDaysPerMonth
    ) {
      scopeWarnings.push(
        `Client shoot days exceed baseline (${policy.shootDaysPerMonth}/mo).`
      );
    }
    const ctype = (task.contentType ?? "").toLowerCase();
    if (
      (ctype.includes("reel") || ctype.includes("video")) &&
      (clientReelsCount.get(client.id) ?? 0) > policy.includedReels
    ) {
      scopeWarnings.push(
        `Reels exceed package limit (${policy.includedReels}).`
      );
    }
    if (
      (ctype.includes("poster") || ctype.includes("graphic")) &&
      (clientPostersCount.get(client.id) ?? 0) > policy.includedPosters
    ) {
      scopeWarnings.push(
        `Posters exceed package limit (${policy.includedPosters}).`
      );
    }

    // Reserve weekly & daily capacity & shoot slot in memory for subsequent tasks in this batch
    const weekKey = `${chosen.user.id}:${weekStart}`;
    userWeekHours.set(weekKey, chosen.weekHours + taskHours);
    userWeekTaskCount.set(weekKey, (userWeekTaskCount.get(weekKey) ?? 0) + 1);
    if (taskActionYmd) {
      const dayKey = `${chosen.user.id}:${taskActionYmd}`;
      userDayHours.set(dayKey, (userDayHours.get(dayKey) ?? 0) + taskHours);
    }
    clientUserAssignedTaskSet.add(`${task.clientId}:${chosen.user.id}`);
    if (taskIsShoot && execYmd) {
      userShootDates.add(`${chosen.user.id}:${execYmd}`);
      if (task.shootLocation?.trim()) {
        locationBookings.set(
          `${execYmd}:${task.shootLocation.trim().toLowerCase()}`,
          { taskId: task.id, clientId: task.clientId, title: task.title }
        );
      }
    }

    const utilBeforePct = Math.round(chosen.utilBefore * 100);
    const utilAfterPct = Math.round(chosen.utilAfter * 100);
    const assignReason = `Auto-assigned to ${chosen.user.username} (${requiredRole}, ${utilBeforePct}% -> ${utilAfterPct}% wk ${weekStart}${chosen.continuity ? ", client continuity" : ""}).`;

    assignments.push({
      taskId: task.id,
      clientId: task.clientId,
      clientName: client.name,
      title: task.title,
      stageKey: task.stageKey,
      requiredRole,
      assignedUserId: chosen.user.id,
      assignedUsername: chosen.user.username,
      weekStart,
      hoursAdded: taskHours,
      utilizationBeforePct: utilBeforePct,
      utilizationAfterPct: utilAfterPct,
      weeklyCapacityHours: chosen.user.weeklyCapacityHours,
      continuityMatch: chosen.continuity,
      reason: assignReason,
      scopeWarnings,
    });

    if (params.mode === "APPLY") {
      const priorLog = Array.isArray(task.activityLog) ? task.activityLog : [];
      const auditEntry: TaskAuditEntry = {
        at: nowIso,
        actorUsername: params.actorUsername,
        actorRole: params.actorRole,
        action: "AUTO_ASSIGNED",
        reason:
          scopeWarnings.length > 0
            ? `${assignReason} Scope note: ${scopeWarnings.join(" ")}`
            : assignReason,
        delayAttribution: "NONE",
      };
      await db
        .update(calendarTasks)
        .set({
          assignedUserId: chosen.user.id,
          requiredRole,
          autoAssignmentNote: assignReason,
          activityLog: [...priorLog, auditEntry],
          updatedAt: new Date(),
        })
        .where(eq(calendarTasks.id, task.id));
    }
  }

  // Compile per-user, per-week utilization table
  const sortedWeeks = Array.from(weekStartsSeen).sort();
  const activeWeeks =
    sortedWeeks.length > 0
      ? sortedWeeks
      : [getMondayOfWeek(new Date().toISOString().slice(0, 10))];

  const staffUtilization: StaffWeekUtilization[] = [];
  for (const wk of activeWeeks) {
    for (const u of candidates) {
      const hrs = userWeekHours.get(`${u.id}:${wk}`) ?? 0;
      const count = userWeekTaskCount.get(`${u.id}:${wk}`) ?? 0;
      const utilPct =
        u.weeklyCapacityHours > 0
          ? Math.round((hrs / u.weeklyCapacityHours) * 100)
          : hrs > 0
            ? 100
            : 0;
      staffUtilization.push({
        userId: u.id,
        username: u.username,
        role: u.role,
        roleScopes: u.roleScopes,
        weeklyCapacityHours: u.weeklyCapacityHours,
        weekStart: wk,
        assignedHours: hrs,
        utilizationPct: utilPct,
        taskCount: count,
      });
    }
  }

  const scopedActiveTasks = allTasks.filter((t) => {
    if (t.exceptionStatus === "CANCELLED" || t.executionStatus === "COMPLETE") {
      return false;
    }
    if (targetClientSet && !targetClientSet.has(t.clientId)) return false;
    const c = clientById.get(t.clientId);
    return Boolean(c && !c.isArchived && c.cycleStatus !== "CLOSED");
  });
  const alreadyAssignedCount = scopedActiveTasks.filter(
    (t) => t.assignedUserId !== null
  ).length;

  let emptyStateReason: string | null = null;
  if (assignments.length === 0) {
    if (scopedActiveTasks.length === 0) {
      emptyStateReason =
        action === "GENERATE_CYCLES_AND_ASSIGN"
          ? "No active open client cycles found without existing tasks (or all client workflows already have active tasks)."
          : "No active tasks exist yet for this client filter. Click 'Generate & Assign Cycles' or add starter/custom tasks first.";
    } else if (pendingTasks.length === 0 && alreadyAssignedCount > 0) {
      emptyStateReason = `0 unassigned tasks remaining — all ${alreadyAssignedCount} active task(s) in scope already have assigned owners.`;
    } else if (candidates.length === 0) {
      emptyStateReason =
        "No active internal staff accounts exist to receive auto-assignments. Activate staff accounts and assign their roles in /admin.";
    } else if (conflicts.length > 0) {
      emptyStateReason = `0 assignments could be confirmed because all ${pendingTasks.length} pending task(s) hit scheduling, capacity, or role-scope conflicts (${conflicts.length} flagged below).`;
    } else {
      emptyStateReason = "No eligible unassigned tasks matched current scheduling rules.";
    }
  }

  return {
    mode: params.mode,
    generatedTaskCount,
    assignments,
    conflicts,
    handoffs,
    staffUtilization,
    diagnostics: {
      pendingCandidateCount: pendingTasks.length,
      alreadyAssignedCount,
      activeTaskCount: scopedActiveTasks.length,
      eligibleRoleStaffCount: candidates.length,
      emptyStateReason,
    },
  };
}

async function recordConflictNote(
  taskId: number,
  priorLogRaw: TaskAuditEntry[] | null,
  currentException: string | null,
  reason: string,
  actorUsername: string,
  actorRole: string,
  nowIso: string
) {
  const priorLog = Array.isArray(priorLogRaw) ? priorLogRaw : [];
  const last = priorLog[priorLog.length - 1];
  const sameAsLast =
    last?.action === "AUTO_ASSIGN_CONFLICT" && last?.reason === reason;
  const nextException: TaskExceptionStatus =
    (currentException as TaskExceptionStatus | null) ?? "BLOCKED";

  const nextLog: TaskAuditEntry[] = sameAsLast
    ? priorLog
    : [
        ...priorLog,
        {
          at: nowIso,
          actorUsername,
          actorRole,
          action: "AUTO_ASSIGN_CONFLICT",
          reason,
          delayAttribution: "INTERNAL_DELAY",
        },
      ];

  await db
    .update(calendarTasks)
    .set({
      exceptionStatus: nextException,
      isAtRisk: true,
      autoAssignmentNote: reason,
      activityLog: nextLog,
      updatedAt: new Date(),
    })
    .where(eq(calendarTasks.id, taskId));
}

export async function getSchedulerOverviewSnapshot() {
  const preview = await runMultiClientAutoScheduler({
    mode: "PREVIEW",
    action: "AUTO_ASSIGN_PENDING",
    actorId: 0,
    actorUsername: "system",
    actorRole: "ADMIN",
  });

  const { allTasks, clientRows } = await loadSchedulerContext();
  const clientNameById = new Map(clientRows.map((c) => [c.id, c.name]));

  const conflictAndBlockedTasks = allTasks
    .filter(
      (t) =>
        t.exceptionStatus === "BLOCKED" ||
        t.exceptionStatus === "OVERDUE" ||
        (t.assignedUserId === null && t.exceptionStatus !== "CANCELLED")
    )
    .map((t) => ({
      taskId: t.id,
      clientId: t.clientId,
      clientName: clientNameById.get(t.clientId) ?? `Client #${t.clientId}`,
      title: t.title,
      stageKey: t.stageKey,
      requiredRole: getRequiredRoleForTask(t),
      exceptionStatus: t.exceptionStatus,
      isAtRisk: t.isAtRisk,
      assignedUserId: t.assignedUserId,
      autoAssignmentNote: t.autoAssignmentNote,
      prerequisiteTaskId: t.prerequisiteTaskId,
      executionDate: normalizeYmd(t.executionDate),
      approvalDueDate: normalizeYmd(t.approvalDueDate),
      publishDate: normalizeYmd(t.publishDate),
    }));

  return {
    preview,
    conflictAndBlockedTasks,
  };
}

export function isValidMondayOrError(startDate: string): string | null {
  const ms = parseYmdUtcMs(startDate);
  if (ms === null) return "Invalid date format.";
  return null;
}
