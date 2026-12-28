import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, clients, users } from "@/db/schema";
import {
  DEFAULT_CONTENT_PREP_SUBACTIVITIES,
  getCalendarDisplayDateForTask,
  getRequiredRoleForTask,
  isValidOrLegacyRoleScope,
  normalizeCycleType,
  OUT_OF_SCOPE_OPTIONS,
  parseYmdUtcMs,
  resolveClientProductionPolicy,
  resolveTaskCycleType,
  STANDARD_WORKFLOW_STAGES,
  type DelayAttribution,
  type OutOfScopeFlag,
  type TaskAuditEntry,
} from "@/lib/content-rollout";
import { syncDownstreamHandoffs } from "@/lib/auto-scheduler";
import { canAccessTaskRecord, getInternalScope } from "@/lib/internal-scope";
import {
  notifyAdminsForTaskReview,
  notifyDownstreamProductionHandover,
  notifyStaffForReviewDecision,
} from "@/lib/notifications";
import { evaluateTaskSchedulingConflicts } from "@/lib/scheduling-conflicts";
import {
  AuthGuardError,
  requireActiveUser,
  requireInternalUser,
} from "@/lib/session-guard";

const VALID_EXECUTION = new Set([
  "HAVENT_INITIATED",
  "IN_PROGRESS",
  "SENT_FOR_REVIEW",
  "PENDING",
  "IN_REVIEW",
  "COMPLETE",
]);

const STAFF_ALLOWED_FIELDS = new Set([
  "action",
  "executionStatus",
  "calendarColorState",
  "description",
  "contentDetails",
  "finalOutAssetUrl",
  "shootLocation",
  "equipmentRequired",
  "remarks",
]);

const VALID_COLOR = new Set([
  "COMPLETE",
  "PENDING",
  "DEADLINE_MISSED",
  "HAVENT_INITIATED",
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireInternalUser();
    const isAdmin = actor.role === "ADMIN";

    const { id } = await context.params;
    const taskId = Number(id);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const [existingRecord] = await db
      .select({
        task: calendarTasks,
        clientName: clients.name,
        clientPlanTier: clients.planTier,
        clientProductionPolicy: clients.productionPolicy,
      })
      .from(calendarTasks)
      .innerJoin(clients, eq(calendarTasks.clientId, clients.id))
      .where(eq(calendarTasks.id, taskId))
      .limit(1);

    if (!existingRecord) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }
    const existing = existingRecord.task;

    if (!isAdmin) {
      const scope = await getInternalScope(actor);
      if (!canAccessTaskRecord(actor.id, scope, existing)) {
        return NextResponse.json(
          { error: "Forbidden: You are not assigned to this task." },
          { status: 403 }
        );
      }
      const forbiddenKeys = Object.keys(body).filter(
        (key) => !STAFF_ALLOWED_FIELDS.has(key)
      );
      if (forbiddenKeys.length > 0) {
        return NextResponse.json(
          {
            error: `Forbidden: Staff cannot modify restricted admin field(s): ${forbiddenKeys.join(", ")}`,
          },
          { status: 403 }
        );
      }
      if (
        typeof body.executionStatus === "string" &&
        body.executionStatus === "COMPLETE"
      ) {
        return NextResponse.json(
          { error: "Forbidden: Only an Admin can mark a task COMPLETE directly." },
          { status: 403 }
        );
      }
    }

    const updates: Partial<typeof calendarTasks.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (typeof body.title === "string") {
      const trimmed = body.title.trim();
      if (!trimmed) {
        return NextResponse.json({ error: "Title cannot be empty." }, { status: 400 });
      }
      updates.title = trimmed;
    }

    if (body.description === null || typeof body.description === "string") {
      updates.description =
        typeof body.description === "string" && body.description.trim()
          ? body.description.trim()
          : null;
    }

    if (body.contentDetails === null || typeof body.contentDetails === "string") {
      updates.contentDetails =
        typeof body.contentDetails === "string" && body.contentDetails.trim()
          ? body.contentDetails.trim()
          : null;
    }

    if (typeof body.scheduleDate === "string" && body.scheduleDate.trim()) {
      updates.scheduleDate = body.scheduleDate.trim();
    }

    if (body.productionDeadline === null || typeof body.productionDeadline === "string") {
      updates.productionDeadline =
        typeof body.productionDeadline === "string" &&
        body.productionDeadline.trim()
          ? body.productionDeadline.trim()
          : null;
    }

    if (body.executionDate === null || typeof body.executionDate === "string") {
      updates.executionDate =
        typeof body.executionDate === "string" && body.executionDate.trim()
          ? body.executionDate.trim()
          : null;
    }

    if (body.approvalDueDate === null || typeof body.approvalDueDate === "string") {
      updates.approvalDueDate =
        typeof body.approvalDueDate === "string" && body.approvalDueDate.trim()
          ? body.approvalDueDate.trim().slice(0, 10)
          : null;
    }

    if (body.approvalType === null || typeof body.approvalType === "string") {
      updates.approvalType =
        typeof body.approvalType === "string" && body.approvalType.trim()
          ? body.approvalType.trim().toUpperCase()
          : null;
    }

    if (body.approverRole === null || typeof body.approverRole === "string") {
      updates.approverRole =
        typeof body.approverRole === "string" && body.approverRole.trim()
          ? body.approverRole.trim().toUpperCase()
          : null;
    }

    if (body.publishDate === null || typeof body.publishDate === "string") {
      updates.publishDate =
        typeof body.publishDate === "string" && body.publishDate.trim()
          ? body.publishDate.trim()
          : null;
      if (updates.publishDate && !updates.scheduleDate) {
        updates.scheduleDate = updates.publishDate;
      }
    }

    if (
      body.productionCategory === null ||
      typeof body.productionCategory === "string"
    ) {
      updates.productionCategory =
        typeof body.productionCategory === "string" &&
        body.productionCategory.trim()
          ? body.productionCategory.trim().toUpperCase()
          : null;
    }

    if (body.waveType === null || typeof body.waveType === "string") {
      updates.waveType =
        typeof body.waveType === "string" && body.waveType.trim()
          ? body.waveType.trim().toUpperCase()
          : null;
    }

    if (typeof body.cycleType === "string" && body.cycleType.trim()) {
      updates.cycleType = resolveTaskCycleType({
        cycleType: normalizeCycleType(body.cycleType),
        cadenceSlot:
          updates.cadenceSlot !== undefined
            ? updates.cadenceSlot
            : existing.cadenceSlot,
        approvalType:
          updates.approvalType !== undefined
            ? updates.approvalType
            : existing.approvalType,
      });
    } else if (
      (updates.cadenceSlot !== undefined &&
        updates.cadenceSlot?.startsWith("CONTENT_CYCLE_")) ||
      (updates.approvalType !== undefined &&
        updates.approvalType?.startsWith("CONTENT_CYCLE_"))
    ) {
      updates.cycleType = "CONTENT_CYCLE";
    }

    if (body.requiredRole === null || body.requiredRole === "") {
      updates.requiredRole = null;
    } else if (typeof body.requiredRole === "string" && body.requiredRole.trim()) {
      if (!isValidOrLegacyRoleScope(body.requiredRole)) {
        return NextResponse.json(
          { error: `Invalid requiredRole value: ${body.requiredRole}` },
          { status: 400 }
        );
      }
      updates.requiredRole = getRequiredRoleForTask({
        requiredRole: body.requiredRole,
        stageKey:
          updates.stageKey !== undefined ? updates.stageKey : existing.stageKey,
        operationalTrack:
          updates.operationalTrack !== undefined
            ? updates.operationalTrack
            : existing.operationalTrack,
        contentType:
          updates.contentType !== undefined
            ? updates.contentType
            : existing.contentType,
        cadenceSlot:
          updates.cadenceSlot !== undefined
            ? updates.cadenceSlot
            : existing.cadenceSlot,
        approverRole:
          updates.approverRole !== undefined
            ? updates.approverRole
            : existing.approverRole,
        title: updates.title !== undefined ? updates.title : existing.title,
        productionCategory:
          updates.productionCategory !== undefined
            ? updates.productionCategory
            : existing.productionCategory,
        isPieceWork:
          updates.isPieceWork !== undefined
            ? updates.isPieceWork
            : existing.isPieceWork,
      });
    }

    if (body.prerequisiteTaskId === null || body.prerequisiteTaskId === "") {
      updates.prerequisiteTaskId = null;
    } else if (body.prerequisiteTaskId !== undefined) {
      const pid = Number(body.prerequisiteTaskId);
      if (Number.isInteger(pid) && pid > 0 && pid !== taskId) {
        updates.prerequisiteTaskId = pid;
      }
    }

    if (body.estimatedHours === null || body.estimatedHours === "") {
      updates.estimatedHours = null;
    } else if (body.estimatedHours !== undefined) {
      updates.estimatedHours = Math.max(0, Number(body.estimatedHours) || 0);
    }

    if (body.shootLocation === null || typeof body.shootLocation === "string") {
      updates.shootLocation =
        typeof body.shootLocation === "string" && body.shootLocation.trim()
          ? body.shootLocation.trim()
          : null;
    }

    if (
      body.equipmentRequired === null ||
      typeof body.equipmentRequired === "string"
    ) {
      updates.equipmentRequired =
        typeof body.equipmentRequired === "string" &&
        body.equipmentRequired.trim()
          ? body.equipmentRequired.trim()
          : null;
    }

    if (
      body.exceptionStatus === null ||
      typeof body.exceptionStatus === "string"
    ) {
      updates.exceptionStatus =
        typeof body.exceptionStatus === "string" &&
        body.exceptionStatus.trim()
          ? body.exceptionStatus.trim().toUpperCase()
          : null;
    }

    if (
      body.delayAttribution === null ||
      typeof body.delayAttribution === "string"
    ) {
      updates.delayAttribution =
        typeof body.delayAttribution === "string" &&
        body.delayAttribution.trim()
          ? body.delayAttribution.trim().toUpperCase()
          : "NONE";
    }

    if (typeof body.isAtRisk === "boolean") {
      updates.isAtRisk = body.isAtRisk;
    }

    if (typeof body.isAdminVerified === "boolean") {
      updates.isAdminVerified = body.isAdminVerified;
    }

    if (
      body.writtenClientExceptionNote === null ||
      typeof body.writtenClientExceptionNote === "string"
    ) {
      updates.writtenClientExceptionNote =
        typeof body.writtenClientExceptionNote === "string" &&
        body.writtenClientExceptionNote.trim()
          ? body.writtenClientExceptionNote.trim()
          : null;
    }

    if (body.stageKey === null || typeof body.stageKey === "string") {
      const nextStageKey =
        typeof body.stageKey === "string" && body.stageKey.trim()
          ? body.stageKey.trim()
          : null;
      updates.stageKey = nextStageKey;
      const matched = nextStageKey
        ? STANDARD_WORKFLOW_STAGES.find((s) => s.key === nextStageKey)
        : undefined;
      if (matched && body.stageOrder === undefined) {
        updates.stageOrder = matched.order;
      }
      if (
        nextStageKey === "CONTENT_PREPARATION" &&
        body.subActivities === undefined
      ) {
        updates.subActivities = DEFAULT_CONTENT_PREP_SUBACTIVITIES.map(
          (a) => ({ ...a })
        );
      }
    }

    if (typeof body.stageOrder === "number" && Number.isInteger(body.stageOrder)) {
      updates.stageOrder = body.stageOrder;
    }

    if (body.weekNumber === null || body.weekNumber === "") {
      updates.weekNumber = null;
    } else if (body.weekNumber !== undefined) {
      const wk = Number(body.weekNumber);
      if (Number.isInteger(wk) && wk >= 1) {
        updates.weekNumber = wk;
      }
    }

    if (
      body.operationalTrack === null ||
      typeof body.operationalTrack === "string"
    ) {
      updates.operationalTrack =
        typeof body.operationalTrack === "string" &&
        body.operationalTrack.trim()
          ? body.operationalTrack.trim().toUpperCase()
          : null;
    }

    if (body.cadenceSlot === null || typeof body.cadenceSlot === "string") {
      updates.cadenceSlot =
        typeof body.cadenceSlot === "string" && body.cadenceSlot.trim()
          ? body.cadenceSlot.trim().toUpperCase()
          : null;
    }

    if (typeof body.isPieceWork === "boolean") {
      updates.isPieceWork = body.isPieceWork;
      if (body.isPieceWork) {
        updates.isClientVisible = false;
        if (updates.productionCategory === undefined && !existing.productionCategory) {
          updates.productionCategory = "PIECE_WORK";
        }
      }
    }
    if (updates.productionCategory === "PIECE_WORK") {
      updates.isPieceWork = true;
      updates.isClientVisible = false;
    }

    const validOutOfScopeCodes = new Set(OUT_OF_SCOPE_OPTIONS.map((o) => o.code));
    if (Array.isArray(body.outOfScopeFlags)) {
      updates.outOfScopeFlags = body.outOfScopeFlags
        .filter(
          (item: unknown): item is OutOfScopeFlag =>
            Boolean(
              item &&
                typeof item === "object" &&
                typeof (item as OutOfScopeFlag).code === "string" &&
                validOutOfScopeCodes.has((item as OutOfScopeFlag).code)
            )
        )
        .map((item: OutOfScopeFlag) => ({
          code: item.code,
          label:
            OUT_OF_SCOPE_OPTIONS.find((o) => o.code === item.code)?.label ??
            item.label ??
            item.code,
          notes:
            typeof item.notes === "string" ? item.notes.trim() || null : null,
          flaggedAt: item.flaggedAt ?? new Date().toISOString(),
        }));
    }

    if (
      body.extraScopeNotes === null ||
      typeof body.extraScopeNotes === "string"
    ) {
      updates.extraScopeNotes =
        typeof body.extraScopeNotes === "string" &&
        body.extraScopeNotes.trim()
          ? body.extraScopeNotes.trim()
          : null;
    }

    // Content-month commitment check: changing executionDate never modifies clients.startDate/endDate;
    // flag non-blocking reschedule notice if changed within < rescheduleNoticeDays (default 7d).
    if (updates.executionDate !== undefined && existing.executionDate && updates.executionDate) {
      const oldStr = String(existing.executionDate).slice(0, 10);
      const newStr = String(updates.executionDate).slice(0, 10);
      if (oldStr !== newStr) {
        const policy = resolveClientProductionPolicy(
          existingRecord.clientPlanTier,
          existingRecord.clientProductionPolicy
        );
        const oldMs = parseYmdUtcMs(oldStr);
        const todayYmd = new Date().toISOString().slice(0, 10);
        const todayMs = parseYmdUtcMs(todayYmd);
        const noticeDays = policy.rescheduleNoticeDays;
        const underNotice =
          body.rescheduleUnder7Days === true ||
          (oldMs !== null &&
            todayMs !== null &&
            (oldMs - todayMs) / 86_400_000 < noticeDays);
        if (underNotice) {
          const currentFlags =
            updates.outOfScopeFlags ?? existing.outOfScopeFlags ?? [];
          if (!currentFlags.some((f) => f.code === "LATE_RESCHEDULE_UNDER_7D")) {
            const optionMeta = OUT_OF_SCOPE_OPTIONS.find(
              (o) => o.code === "LATE_RESCHEDULE_UNDER_7D"
            );
            updates.outOfScopeFlags = [
              ...currentFlags,
              {
                code: "LATE_RESCHEDULE_UNDER_7D",
                label: optionMeta?.label ?? "Reschedule < 7 Days Notice",
                notes: `Shoot date shifted (${oldStr} → ${newStr}); Content Month window remains fixed.`,
                flaggedAt: new Date().toISOString(),
              },
            ];
          }
        }
        if (updates.exceptionStatus === undefined) {
          updates.exceptionStatus = "RESCHEDULED";
        }
      }
    }

    if (typeof body.isClientVisible === "boolean") {
      const effectivePieceWork =
        updates.isPieceWork !== undefined
          ? updates.isPieceWork
          : existing.isPieceWork;
      updates.isClientVisible = effectivePieceWork ? false : body.isClientVisible;
    }

    if (typeof body.finalOutAssetUrl === "string" || body.finalOutAssetUrl === null) {
      updates.finalOutAssetUrl =
        typeof body.finalOutAssetUrl === "string" && body.finalOutAssetUrl.trim()
          ? body.finalOutAssetUrl.trim()
          : null;
    }

    if (typeof body.platform === "string" || body.platform === null) {
      updates.platform =
        typeof body.platform === "string" && body.platform.trim()
          ? body.platform.trim()
          : null;
    }

    if (typeof body.contentType === "string" || body.contentType === null) {
      updates.contentType =
        typeof body.contentType === "string" && body.contentType.trim()
          ? body.contentType.trim()
          : null;
    }

    const requestedAction =
      typeof body.action === "string" ? body.action.trim().toUpperCase() : "";

    if (requestedAction === "START_TASK") {
      updates.executionStatus = "IN_PROGRESS";
      updates.calendarColorState = "PENDING";
    } else if (requestedAction === "SEND_FOR_REVIEW") {
      updates.executionStatus = "SENT_FOR_REVIEW";
      updates.calendarColorState = "PENDING";
      updates.finalOutStatus = "PENDING_ADMIN_APPROVAL";
      updates.exceptionStatus = "AWAITING_INTERNAL_REVIEW";
      updates.isAdminVerified = false;
    } else if (
      typeof body.executionStatus === "string" &&
      VALID_EXECUTION.has(body.executionStatus)
    ) {
      updates.executionStatus =
        body.executionStatus as typeof calendarTasks.$inferInsert.executionStatus;
      if (body.executionStatus === "IN_PROGRESS") {
        if (updates.calendarColorState === undefined) {
          updates.calendarColorState = "PENDING";
        }
      } else if (
        body.executionStatus === "SENT_FOR_REVIEW" ||
        body.executionStatus === "IN_REVIEW"
      ) {
        updates.calendarColorState = "PENDING";
        updates.finalOutStatus = "PENDING_ADMIN_APPROVAL";
        if (updates.exceptionStatus === undefined) {
          updates.exceptionStatus = "AWAITING_INTERNAL_REVIEW";
        }
        if (updates.isAdminVerified === undefined) {
          updates.isAdminVerified = false;
        }
      } else if (body.executionStatus === "COMPLETE") {
        updates.calendarColorState = "COMPLETE";
      } else if (body.executionStatus === "HAVENT_INITIATED") {
        updates.calendarColorState = "HAVENT_INITIATED";
      }
    }

    if (
      typeof body.calendarColorState === "string" &&
      VALID_COLOR.has(body.calendarColorState)
    ) {
      updates.calendarColorState =
        body.calendarColorState as typeof calendarTasks.$inferInsert.calendarColorState;
    }

    if (body.assignedUserId === null || body.assignedUserId === "") {
      updates.assignedUserId = null;
    } else if (body.assignedUserId !== undefined) {
      const uid = Number(body.assignedUserId);
      if (!Number.isInteger(uid) || uid <= 0) {
        return NextResponse.json(
          { error: "Invalid assignedUserId." },
          { status: 400 }
        );
      }
      const [userRow] = await db
        .select({
          id: users.id,
          role: users.role,
          accountStatus: users.accountStatus,
        })
        .from(users)
        .where(eq(users.id, uid))
        .limit(1);
      if (!userRow) {
        return NextResponse.json(
          { error: "Assigned user not found." },
          { status: 404 }
        );
      }
      if (userRow.accountStatus !== "ACTIVE" || userRow.role === "CLIENT") {
        return NextResponse.json(
          { error: "Tasks can only be assigned to active internal staff." },
          { status: 400 }
        );
      }
      updates.assignedUserId = uid;
    }

    const nextProdDeadline =
      updates.productionDeadline !== undefined
        ? updates.productionDeadline
        : existing.productionDeadline;
    const nextExecDate =
      updates.executionDate !== undefined
        ? updates.executionDate
        : existing.executionDate;
    const nextApprovalDue =
      updates.approvalDueDate !== undefined
        ? updates.approvalDueDate
        : existing.approvalDueDate;
    const nextPublishDate =
      updates.publishDate !== undefined
        ? updates.publishDate
        : existing.publishDate;
    const nextAssignedUserId =
      updates.assignedUserId !== undefined
        ? updates.assignedUserId
        : existing.assignedUserId;
    const nextShootLocation =
      updates.shootLocation !== undefined
        ? updates.shootLocation
        : existing.shootLocation;
    const nextProdCategory =
      updates.productionCategory !== undefined
        ? updates.productionCategory
        : existing.productionCategory;
    const nextEstimatedHours =
      updates.estimatedHours !== undefined
        ? updates.estimatedHours
        : existing.estimatedHours;

    const shouldEvaluateConflicts =
      updates.productionDeadline !== undefined ||
      updates.executionDate !== undefined ||
      updates.approvalDueDate !== undefined ||
      updates.publishDate !== undefined ||
      updates.assignedUserId !== undefined ||
      updates.shootLocation !== undefined ||
      updates.productionCategory !== undefined ||
      updates.estimatedHours !== undefined;

    const nextRequiredRole = getRequiredRoleForTask({
      cycleType:
        updates.cycleType !== undefined ? updates.cycleType : existing.cycleType,
      requiredRole:
        updates.requiredRole !== undefined
          ? updates.requiredRole
          : existing.requiredRole,
      stageKey:
        updates.stageKey !== undefined ? updates.stageKey : existing.stageKey,
      operationalTrack:
        updates.operationalTrack !== undefined
          ? updates.operationalTrack
          : existing.operationalTrack,
      contentType:
        updates.contentType !== undefined
          ? updates.contentType
          : existing.contentType,
      cadenceSlot:
        updates.cadenceSlot !== undefined
          ? updates.cadenceSlot
          : existing.cadenceSlot,
      approverRole:
        updates.approverRole !== undefined
          ? updates.approverRole
          : existing.approverRole,
      title: updates.title !== undefined ? updates.title : existing.title,
      productionCategory: nextProdCategory,
      isPieceWork:
        updates.isPieceWork !== undefined
          ? updates.isPieceWork
          : existing.isPieceWork,
    });

    let evaluation = null;
    if (shouldEvaluateConflicts) {
      evaluation = await evaluateTaskSchedulingConflicts({
        clientId: existing.clientId,
        excludeTaskId: taskId,
        assignedUserId: nextAssignedUserId,
        requiredRole: nextRequiredRole,
        productionDeadline: nextProdDeadline ? String(nextProdDeadline).slice(0, 10) : null,
        executionDate: nextExecDate ? String(nextExecDate).slice(0, 10) : null,
        approvalDueDate: nextApprovalDue ? String(nextApprovalDue).slice(0, 10) : null,
        publishDate: nextPublishDate ? String(nextPublishDate).slice(0, 10) : null,
        estimatedHours: nextEstimatedHours,
        productionCategory: nextProdCategory,
        shootLocation: nextShootLocation,
        contentType:
          updates.contentType !== undefined
            ? updates.contentType
            : existing.contentType,
        stageKey:
          updates.stageKey !== undefined ? updates.stageKey : existing.stageKey,
      });

      if (evaluation.hasConflicts && body.acknowledgeConflicts !== true) {
        return NextResponse.json(
          {
            error:
              evaluation.conflicts[0]?.message ??
              "Scheduling or capacity conflict detected.",
            evaluation,
            requiresConfirmation: true,
          },
          { status: 409 }
        );
      }
    }

    const datesChanged =
      String(nextProdDeadline ?? "") !== String(existing.productionDeadline ?? "") ||
      String(nextExecDate ?? "") !== String(existing.executionDate ?? "") ||
      String(nextApprovalDue ?? "") !== String(existing.approvalDueDate ?? "") ||
      String(nextPublishDate ?? "") !== String(existing.publishDate ?? "");

    // Keep scheduleDate synchronized on this single task if dates or role changed without explicit scheduleDate
    if (
      (datesChanged || updates.requiredRole !== undefined) &&
      !(typeof body.scheduleDate === "string" && body.scheduleDate.trim())
    ) {
      updates.scheduleDate =
        getCalendarDisplayDateForTask(
          {
            cycleType:
              updates.cycleType !== undefined ? updates.cycleType : existing.cycleType,
            requiredRole: nextRequiredRole,
            stageKey: updates.stageKey !== undefined ? updates.stageKey : existing.stageKey,
            operationalTrack:
              updates.operationalTrack !== undefined
                ? updates.operationalTrack
                : existing.operationalTrack,
            contentType:
              updates.contentType !== undefined ? updates.contentType : existing.contentType,
            cadenceSlot:
              updates.cadenceSlot !== undefined ? updates.cadenceSlot : existing.cadenceSlot,
            approvalType:
              updates.approvalType !== undefined ? updates.approvalType : existing.approvalType,
            approverRole:
              updates.approverRole !== undefined ? updates.approverRole : existing.approverRole,
            title: updates.title !== undefined ? updates.title : existing.title,
            productionCategory: nextProdCategory,
            isPieceWork:
              updates.isPieceWork !== undefined ? updates.isPieceWork : existing.isPieceWork,
            productionDeadline: nextProdDeadline ? String(nextProdDeadline).slice(0, 10) : null,
            executionDate: nextExecDate ? String(nextExecDate).slice(0, 10) : null,
            approvalDueDate: nextApprovalDue ? String(nextApprovalDue).slice(0, 10) : null,
            publishDate: nextPublishDate ? String(nextPublishDate).slice(0, 10) : null,
            scheduleDate: String(existing.scheduleDate).slice(0, 10),
          },
          "INTERNAL"
        ) || existing.scheduleDate;
    }

    const assigneeChanged =
      updates.assignedUserId !== undefined &&
      updates.assignedUserId !== existing.assignedUserId;
    const statusChanged =
      updates.executionStatus !== undefined &&
      updates.executionStatus !== existing.executionStatus;

    if (
      datesChanged ||
      assigneeChanged ||
      statusChanged ||
      updates.exceptionStatus !== undefined ||
      updates.delayAttribution !== undefined ||
      updates.requiredRole !== undefined ||
      updates.isPieceWork !== undefined
    ) {
      const priorLog = Array.isArray(existing.activityLog)
        ? existing.activityLog
        : [];
      const derivedAction =
        updates.executionStatus === "IN_PROGRESS" &&
        existing.executionStatus === "HAVENT_INITIATED"
          ? "TASK_STARTED"
          : updates.executionStatus === "SENT_FOR_REVIEW"
            ? "SENT_FOR_REVIEW"
            : datesChanged
              ? "SCHEDULE_UPDATED"
              : assigneeChanged || updates.requiredRole !== undefined
                ? "TASK_EDITED"
                : "STATUS_UPDATED";
      const auditEntry: TaskAuditEntry = {
        at: new Date().toISOString(),
        actorUsername: actor.username,
        actorRole: actor.role,
        action: derivedAction,
        previousDates: {
          productionDeadline: existing.productionDeadline
            ? String(existing.productionDeadline).slice(0, 10)
            : null,
          executionDate: existing.executionDate
            ? String(existing.executionDate).slice(0, 10)
            : null,
          approvalDueDate: existing.approvalDueDate
            ? String(existing.approvalDueDate).slice(0, 10)
            : null,
          publishDate: existing.publishDate
            ? String(existing.publishDate).slice(0, 10)
            : null,
        },
        newDates: {
          productionDeadline: nextProdDeadline
            ? String(nextProdDeadline).slice(0, 10)
            : null,
          executionDate: nextExecDate ? String(nextExecDate).slice(0, 10) : null,
          approvalDueDate: nextApprovalDue
            ? String(nextApprovalDue).slice(0, 10)
            : null,
          publishDate: nextPublishDate
            ? String(nextPublishDate).slice(0, 10)
            : null,
        },
        reason:
          typeof body.rescheduleReason === "string" &&
          body.rescheduleReason.trim()
            ? body.rescheduleReason.trim()
            : typeof body.remarks === "string" && body.remarks.trim()
              ? body.remarks.trim()
              : null,
        delayAttribution: ((updates.delayAttribution ??
          existing.delayAttribution ??
          "NONE") as DelayAttribution),
      };
      updates.activityLog = [...priorLog, auditEntry];
    }

    const [updated] = await db
      .update(calendarTasks)
      .set(updates)
      .where(eq(calendarTasks.id, taskId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    // Trigger review notifications on SENT_FOR_REVIEW or Admin status review transitions
    const isContentCycleHandover =
      updated.cadenceSlot === "CONTENT_CYCLE_HANDOVER" ||
      (updated.cycleType === "CONTENT_CYCLE" &&
        updated.stageKey === "PRE_PRODUCTION");

    if (
      statusChanged &&
      (updated.executionStatus === "SENT_FOR_REVIEW" ||
        updated.executionStatus === "IN_REVIEW")
    ) {
      if (isContentCycleHandover) {
        await notifyDownstreamProductionHandover({
          actorId: actor.id,
          actorUsername: actor.username,
          clientId: updated.clientId,
          clientName: existingRecord.clientName,
          taskId: updated.id,
          taskTitle: updated.title,
          eventKind: "SUBMITTED",
          remarks:
            typeof body.remarks === "string" ? body.remarks.trim() : null,
        });
      } else {
        await notifyAdminsForTaskReview({
          actorId: actor.id,
          actorUsername: actor.username,
          clientId: updated.clientId,
          clientName: existingRecord.clientName,
          taskId: updated.id,
          taskTitle: updated.title,
          remarks:
            typeof body.remarks === "string" ? body.remarks.trim() : null,
        });
      }
    } else if (
      isAdmin &&
      statusChanged &&
      (updated.executionStatus === "COMPLETE" ||
        (existing.executionStatus === "SENT_FOR_REVIEW" &&
          updated.executionStatus === "IN_PROGRESS"))
    ) {
      const isComplete = updated.executionStatus === "COMPLETE";
      await notifyStaffForReviewDecision({
        actorId: actor.id,
        actorUsername: actor.username,
        clientId: updated.clientId,
        clientName: existingRecord.clientName,
        taskId: updated.id,
        taskTitle: updated.title,
        assignedUserId: updated.assignedUserId,
        requiredRole: updated.requiredRole,
        stageKey: updated.stageKey,
        type: isComplete ? "REVIEW_APPROVED" : "TASK_STATUS_UPDATED",
        title: isComplete
          ? `Task completed: ${updated.title}`
          : `Status updated: ${updated.title}`,
        message: `${actor.username} updated "${updated.title}" (${existingRecord.clientName}) to ${updated.executionStatus}.`,
      });
      if (isComplete && isContentCycleHandover) {
        await notifyDownstreamProductionHandover({
          actorId: actor.id,
          actorUsername: actor.username,
          clientId: updated.clientId,
          clientName: existingRecord.clientName,
          taskId: updated.id,
          taskTitle: updated.title,
          eventKind: "COMPLETED",
          remarks:
            typeof body.remarks === "string" ? body.remarks.trim() : null,
        });
      }
    }

    const handoffs =
      updates.executionStatus !== undefined ||
      updates.exceptionStatus !== undefined ||
      updates.finalOutStatus !== undefined ||
      updates.isAdminVerified !== undefined
        ? await syncDownstreamHandoffs({
            clientId: existing.clientId,
            actorUsername: actor.username,
            actorRole: actor.role,
            apply: true,
          })
        : [];

    return NextResponse.json({ task: updated, evaluation, handoffs });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("PATCH /api/tasks/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update task." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireActiveUser("ADMIN");

    const { id } = await context.params;
    const taskId = Number(id);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
    }

    const [deleted] = await db
      .delete(calendarTasks)
      .where(eq(calendarTasks.id, taskId))
      .returning({ id: calendarTasks.id });

    if (!deleted) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    return NextResponse.json({ deletedId: deleted.id });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("DELETE /api/tasks/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete task." },
      { status: 500 }
    );
  }
}
