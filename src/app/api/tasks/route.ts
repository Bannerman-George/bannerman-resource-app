import { NextRequest, NextResponse, connection } from "next/server";
import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import {
  calendarTasks,
  clients,
  finalOutApprovals,
  users,
} from "@/db/schema";
import {
  addDaysYmd,
  DEFAULT_CONTENT_PREP_SUBACTIVITIES,
  getContentCycleWeekNumber,
  getPreferredPieceWorkFridayDate,
  getRequiredRoleForTask,
  isValidOrLegacyRoleScope,
  normalizeCycleType,
  OUT_OF_SCOPE_OPTIONS,
  resolveClientProductionPolicy,
  resolveTaskCycleType,
  STANDARD_WORKFLOW_STAGES,
  type OutOfScopeFlag,
  type SubActivityItem,
  type TaskAuditEntry,
} from "@/lib/content-rollout";
import { runMultiClientAutoScheduler } from "@/lib/auto-scheduler";
import {
  buildTaskAccessCondition,
  filterTasksForStaffCalendar,
  getInternalScope,
} from "@/lib/internal-scope";
import { evaluateTaskSchedulingConflicts } from "@/lib/scheduling-conflicts";
import {
  AuthGuardError,
  requireActiveUser,
  requireInternalUser,
} from "@/lib/session-guard";

export async function GET(request: NextRequest) {
  await connection();

  try {
    const actor = await requireInternalUser();
    const clientIdParam = request.nextUrl.searchParams.get("clientId");
    const clientIdFilter = clientIdParam ? Number(clientIdParam) : null;
    const startDateFilter = request.nextUrl.searchParams.get("startDate")?.trim() || null;
    const endDateFilter = request.nextUrl.searchParams.get("endDate")?.trim() || null;
    const trackFilter = request.nextUrl.searchParams.get("operationalTrack")?.trim() || null;
    const cycleTypeFilter = request.nextUrl.searchParams.get("cycleType")?.trim() || null;
    const pieceWorkParam = request.nextUrl.searchParams.get("isPieceWork");
    const calendarScopeMode = request.nextUrl.searchParams.get("scope") === "calendar";

    if (
      clientIdParam !== null &&
      (!Number.isInteger(clientIdFilter!) || clientIdFilter! <= 0)
    ) {
      return NextResponse.json(
        { error: "Invalid clientId query parameter." },
        { status: 400 }
      );
    }

    const scope = await getInternalScope(actor);
    const conditions = [];
    const accessCondition = buildTaskAccessCondition(actor.id, scope);
    if (accessCondition) {
      conditions.push(accessCondition);
    }
    if (calendarScopeMode) {
      conditions.push(eq(clients.isArchived, false));
    }

    if (clientIdFilter) {
      conditions.push(eq(calendarTasks.clientId, clientIdFilter));
    }
    if (startDateFilter) {
      conditions.push(gte(calendarTasks.scheduleDate, startDateFilter));
    }
    if (endDateFilter) {
      conditions.push(lte(calendarTasks.scheduleDate, endDateFilter));
    }
    if (trackFilter) {
      conditions.push(eq(calendarTasks.operationalTrack, trackFilter.toUpperCase()));
    }
    if (cycleTypeFilter) {
      conditions.push(eq(calendarTasks.cycleType, normalizeCycleType(cycleTypeFilter)));
    }
    if (pieceWorkParam === "true") {
      conditions.push(eq(calendarTasks.isPieceWork, true));
    } else if (pieceWorkParam === "false") {
      conditions.push(eq(calendarTasks.isPieceWork, false));
    }

    const rows = await db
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
        clientCycleStatus: clients.cycleStatus,
        assignedUserId: calendarTasks.assignedUserId,
        assignedUsername: users.username,
        contentItemId: calendarTasks.contentItemId,
        title: calendarTasks.title,
        description: calendarTasks.description,
        weekNumber: calendarTasks.weekNumber,
        platform: calendarTasks.platform,
        contentType: calendarTasks.contentType,
        contentDetails: calendarTasks.contentDetails,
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
        outOfScopeFlags: calendarTasks.outOfScopeFlags,
        extraScopeNotes: calendarTasks.extraScopeNotes,
        finalOutStatus: calendarTasks.finalOutStatus,
        finalOutAssetUrl: calendarTasks.finalOutAssetUrl,
        isClientVisible: calendarTasks.isClientVisible,
        isAdminVerified: calendarTasks.isAdminVerified,
        exceptionStatus: calendarTasks.exceptionStatus,
        delayAttribution: calendarTasks.delayAttribution,
        isAtRisk: calendarTasks.isAtRisk,
        versionNumber: calendarTasks.versionNumber,
        parentTaskId: calendarTasks.parentTaskId,
        reminderStage: calendarTasks.reminderStage,
        writtenClientExceptionNote: calendarTasks.writtenClientExceptionNote,
        activityLog: calendarTasks.activityLog,
        calendarColorState: calendarTasks.calendarColorState,
        executionStatus: calendarTasks.executionStatus,
        createdBy: calendarTasks.createdBy,
        createdAt: calendarTasks.createdAt,
        updatedAt: calendarTasks.updatedAt,
      })
      .from(calendarTasks)
      .innerJoin(clients, eq(calendarTasks.clientId, clients.id))
      .leftJoin(users, eq(calendarTasks.assignedUserId, users.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(calendarTasks.scheduleDate), asc(calendarTasks.id));

    const taskIds = rows.map((r) => r.id);
    const historyRows =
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

    const historyByTask = new Map<number, typeof historyRows>();
    for (const item of historyRows) {
      const list = historyByTask.get(item.taskId) ?? [];
      list.push(item);
      historyByTask.set(item.taskId, list);
    }

    const enriched = rows.map((row) => {
      const history = historyByTask.get(row.id) ?? [];
      const clientRevisionCount = history.filter(
        (h) => h.stageScope === "CLIENT_REVIEW" && h.action === "CHANGES_REQUESTED"
      ).length;
      const clientPolicy = resolveClientProductionPolicy(
        row.clientPlanTier,
        row.clientProductionPolicy
      );
      return {
        ...row,
        cycleType: resolveTaskCycleType(row),
        requiredRole: getRequiredRoleForTask(row),
        clientRevisionCount,
        clientPolicy,
        finalOutHistory: history,
      };
    });

    const scopedTasks = calendarScopeMode
      ? filterTasksForStaffCalendar(enriched, actor)
      : enriched;

    return NextResponse.json({ tasks: scopedTasks });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/tasks error:", error);
    return NextResponse.json(
      { error: "Failed to fetch tasks." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireActiveUser("ADMIN");

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const clientId = Number(body.clientId);
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const isPieceWorkInput =
      body.isPieceWork === true ||
      (typeof body.productionCategory === "string" &&
        body.productionCategory.trim().toUpperCase() === "PIECE_WORK");
    let publishDate =
      typeof body.publishDate === "string" && body.publishDate.trim()
        ? body.publishDate.trim()
        : null;
    let productionDeadline =
      typeof body.productionDeadline === "string" && body.productionDeadline.trim()
        ? body.productionDeadline.trim()
        : null;
    let executionDate =
      typeof body.executionDate === "string" && body.executionDate.trim()
        ? body.executionDate.trim().slice(0, 10)
        : null;
    const approvalDueDate =
      typeof body.approvalDueDate === "string" && body.approvalDueDate.trim()
        ? body.approvalDueDate.trim().slice(0, 10)
        : null;
    const approvalType =
      typeof body.approvalType === "string" && body.approvalType.trim()
        ? body.approvalType.trim().toUpperCase()
        : null;
    const approverRole =
      typeof body.approverRole === "string" && body.approverRole.trim()
        ? body.approverRole.trim().toUpperCase()
        : "ADMIN_THEN_CLIENT";
    const explicitScheduleDate =
      typeof body.scheduleDate === "string" ? body.scheduleDate.trim() : "";

    if (!Number.isInteger(clientId) || clientId <= 0) {
      return NextResponse.json(
        { error: "Valid clientId is required." },
        { status: 400 }
      );
    }
    if (!title) {
      return NextResponse.json(
        { error: "Task title is required." },
        { status: 400 }
      );
    }

    const [clientRow] = await db
      .select({
        id: clients.id,
        startDate: clients.startDate,
        endDate: clients.endDate,
        sundayExceptionAllowed: clients.sundayExceptionAllowed,
        holidayDates: clients.holidayDates,
      })
      .from(clients)
      .where(eq(clients.id, clientId))
      .limit(1);
    if (!clientRow) {
      return NextResponse.json({ error: "Client not found." }, { status: 404 });
    }

    // Piece-work tasks default/prefer operational Fridays unless explicit executionDate is selected
    if (isPieceWorkInput && !executionDate) {
      const refYmd =
        productionDeadline ||
        publishDate ||
        explicitScheduleDate ||
        (clientRow.startDate ? String(clientRow.startDate).slice(0, 10) : null) ||
        new Date().toISOString().slice(0, 10);
      executionDate = getPreferredPieceWorkFridayDate(refYmd, {
        sundayExceptionAllowed: Boolean(clientRow.sundayExceptionAllowed),
        holidayDates: Array.isArray(clientRow.holidayDates)
          ? clientRow.holidayDates
          : [],
      });
      if (!productionDeadline) {
        productionDeadline = addDaysYmd(executionDate, -1);
      }
      if (!publishDate && !explicitScheduleDate) {
        publishDate = executionDate;
      }
    }

    const scheduleDate =
      explicitScheduleDate ||
      publishDate ||
      productionDeadline ||
      executionDate ||
      approvalDueDate ||
      "";

    if (!scheduleDate) {
      return NextResponse.json(
        {
          error:
            "At least one date (scheduleDate, publishDate, productionDeadline, or executionDate) is required.",
        },
        { status: 400 }
      );
    }

    let assignedUserId: number | null = null;
    if (
      body.assignedUserId !== undefined &&
      body.assignedUserId !== null &&
      body.assignedUserId !== ""
    ) {
      const parsedUserId = Number(body.assignedUserId);
      if (!Number.isInteger(parsedUserId) || parsedUserId <= 0) {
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
        .where(eq(users.id, parsedUserId))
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
      assignedUserId = userRow.id;
    }

    const rawWeekNumber =
      body.weekNumber !== undefined &&
      body.weekNumber !== null &&
      body.weekNumber !== ""
        ? Number(body.weekNumber)
        : null;
    const weekNumber =
      rawWeekNumber !== null && Number.isInteger(rawWeekNumber) && rawWeekNumber >= 1
        ? rawWeekNumber
        : getContentCycleWeekNumber(
            publishDate ?? scheduleDate,
            clientRow.startDate ? String(clientRow.startDate).slice(0, 10) : null
          );

    const operationalTrack =
      typeof body.operationalTrack === "string" && body.operationalTrack.trim()
        ? body.operationalTrack.trim().toUpperCase()
        : null;
    const cadenceSlot =
      typeof body.cadenceSlot === "string" && body.cadenceSlot.trim()
        ? body.cadenceSlot.trim().toUpperCase()
        : null;
    const isPieceWork = body.isPieceWork === true;
    const productionCategory =
      typeof body.productionCategory === "string" &&
      body.productionCategory.trim()
        ? body.productionCategory.trim().toUpperCase()
        : isPieceWork
          ? "PIECE_WORK"
          : "MONTHLY_SHOOT";
    const waveType =
      typeof body.waveType === "string" && body.waveType.trim()
        ? body.waveType.trim().toUpperCase()
        : null;
    const estimatedHours =
      body.estimatedHours !== undefined &&
      body.estimatedHours !== null &&
      body.estimatedHours !== ""
        ? Math.max(0, Number(body.estimatedHours) || 0)
        : 4;
    const shootLocation =
      typeof body.shootLocation === "string" && body.shootLocation.trim()
        ? body.shootLocation.trim()
        : null;
    const equipmentRequired =
      typeof body.equipmentRequired === "string" && body.equipmentRequired.trim()
        ? body.equipmentRequired.trim()
        : null;
    const exceptionStatus =
      typeof body.exceptionStatus === "string" && body.exceptionStatus.trim()
        ? body.exceptionStatus.trim().toUpperCase()
        : null;
    const delayAttribution =
      typeof body.delayAttribution === "string" && body.delayAttribution.trim()
        ? body.delayAttribution.trim().toUpperCase()
        : "NONE";
    const isAdminVerified = body.isAdminVerified === true;
    const validOutOfScopeCodes = new Set(OUT_OF_SCOPE_OPTIONS.map((o) => o.code));
    const outOfScopeFlags: OutOfScopeFlag[] | null = Array.isArray(
      body.outOfScopeFlags
    )
      ? body.outOfScopeFlags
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
            notes: typeof item.notes === "string" ? item.notes.trim() || null : null,
            flaggedAt: item.flaggedAt ?? new Date().toISOString(),
          }))
      : null;
    const extraScopeNotes =
      typeof body.extraScopeNotes === "string" && body.extraScopeNotes.trim()
        ? body.extraScopeNotes.trim()
        : null;

    const stageKey =
      typeof body.stageKey === "string" && body.stageKey.trim()
        ? body.stageKey.trim()
        : null;
    const matchedStage = stageKey
      ? STANDARD_WORKFLOW_STAGES.find((s) => s.key === stageKey)
      : undefined;
    const stageOrder =
      body.stageOrder !== undefined &&
      body.stageOrder !== null &&
      body.stageOrder !== ""
        ? Number(body.stageOrder)
        : matchedStage?.order ?? null;

    let subActivities: SubActivityItem[] | null = null;
    if (Array.isArray(body.subActivities)) {
      subActivities = body.subActivities.filter(
        (item: unknown): item is SubActivityItem =>
          Boolean(
            item &&
              typeof item === "object" &&
              typeof (item as SubActivityItem).key === "string" &&
              typeof (item as SubActivityItem).label === "string"
          )
      );
    } else if (stageKey === "CONTENT_PREPARATION") {
      subActivities = DEFAULT_CONTENT_PREP_SUBACTIVITIES.map((a) => ({
        ...a,
      }));
    }

    if (
      typeof body.requiredRole === "string" &&
      body.requiredRole.trim() &&
      !isValidOrLegacyRoleScope(body.requiredRole)
    ) {
      return NextResponse.json(
        { error: `Invalid requiredRole value: ${body.requiredRole}` },
        { status: 400 }
      );
    }

    const cycleType = resolveTaskCycleType({
      cycleType:
        typeof body.cycleType === "string"
          ? normalizeCycleType(body.cycleType)
          : null,
      cadenceSlot,
      approvalType,
    });
    const requiredRole = getRequiredRoleForTask({
      cycleType,
      requiredRole:
        typeof body.requiredRole === "string" ? body.requiredRole : null,
      stageKey,
      operationalTrack,
      contentType:
        typeof body.contentType === "string" ? body.contentType.trim() : null,
      cadenceSlot,
      approverRole,
      title,
      productionCategory,
      isPieceWork,
    });
    const prerequisiteTaskId =
      body.prerequisiteTaskId !== undefined &&
      body.prerequisiteTaskId !== null &&
      Number.isInteger(Number(body.prerequisiteTaskId)) &&
      Number(body.prerequisiteTaskId) > 0
        ? Number(body.prerequisiteTaskId)
        : null;

    const evaluation = await evaluateTaskSchedulingConflicts({
      clientId,
      assignedUserId,
      requiredRole,
      productionDeadline,
      executionDate,
      approvalDueDate,
      publishDate,
      estimatedHours,
      productionCategory,
      shootLocation,
      contentType:
        typeof body.contentType === "string" ? body.contentType.trim() : null,
      stageKey,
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

    const mergedFlags: OutOfScopeFlag[] = [...(outOfScopeFlags ?? [])];
    for (const code of evaluation.suggestedOutOfScopeCodes) {
      if (!mergedFlags.some((f) => f.code === code)) {
        const meta = OUT_OF_SCOPE_OPTIONS.find((o) => o.code === code);
        mergedFlags.push({
          code,
          label: meta?.label ?? code,
          notes: "Auto-flagged from package scope check.",
          flaggedAt: new Date().toISOString(),
        });
      }
    }

    const initialAuditEntry: TaskAuditEntry = {
      at: new Date().toISOString(),
      actorUsername: admin.username,
      actorRole: admin.role,
      action: "TASK_CREATED",
      newDates: {
        productionDeadline,
        executionDate,
        approvalDueDate,
        publishDate,
      },
      reason:
        evaluation.hasConflicts && body.acknowledgeConflicts === true
          ? "Created with Admin conflict acknowledgment."
          : null,
      delayAttribution: delayAttribution as TaskAuditEntry["delayAttribution"],
    };

    const [created] = await db
      .insert(calendarTasks)
      .values({
        clientId,
        assignedUserId,
        title,
        description:
          typeof body.description === "string" && body.description.trim()
            ? body.description.trim()
            : null,
        weekNumber:
          weekNumber !== null && Number.isInteger(weekNumber) ? weekNumber : null,
        platform:
          typeof body.platform === "string" && body.platform.trim()
            ? body.platform.trim()
            : null,
        contentType:
          typeof body.contentType === "string" && body.contentType.trim()
            ? body.contentType.trim()
            : null,
        contentDetails:
          typeof body.contentDetails === "string" && body.contentDetails.trim()
            ? body.contentDetails.trim()
            : null,
        stageKey,
        stageOrder:
          stageOrder !== null && Number.isInteger(stageOrder) ? stageOrder : null,
        cycleType,
        operationalTrack,
        cadenceSlot,
        requiredRole,
        prerequisiteTaskId,
        productionCategory,
        waveType,
        estimatedHours,
        shootLocation,
        equipmentRequired,
        isPieceWork,
        outOfScopeFlags: mergedFlags.length > 0 ? mergedFlags : null,
        extraScopeNotes,
        subActivities,
        scheduleDate,
        productionDeadline,
        executionDate,
        approvalDueDate,
        approvalType,
        approverRole,
        publishDate,
        finalOutAssetUrl:
          typeof body.finalOutAssetUrl === "string" &&
          body.finalOutAssetUrl.trim()
            ? body.finalOutAssetUrl.trim()
            : null,
        isClientVisible: isPieceWork ? false : body.isClientVisible !== false,
        isAdminVerified,
        exceptionStatus,
        delayAttribution,
        versionNumber: 1,
        activityLog: [initialAuditEntry],
        finalOutStatus: "NOT_READY",
        calendarColorState: "HAVENT_INITIATED",
        executionStatus: "HAVENT_INITIATED",
        createdBy: admin.id,
      })
      .returning();

    if (body.autoAssign === true && assignedUserId === null) {
      const scheduleRes = await runMultiClientAutoScheduler({
        mode: "APPLY",
        clientIds: [clientId],
        actorId: admin.id,
        actorUsername: admin.username,
        actorRole: admin.role,
      });
      const [reloaded] = await db
        .select()
        .from(calendarTasks)
        .where(eq(calendarTasks.id, created.id))
        .limit(1);
      return NextResponse.json(
        {
          task: reloaded ?? created,
          evaluation,
          autoScheduleResult: scheduleRes,
        },
        { status: 201 }
      );
    }

    return NextResponse.json({ task: created, evaluation }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/tasks error:", error);
    return NextResponse.json(
      { error: "Failed to create task." },
      { status: 500 }
    );
  }
}
