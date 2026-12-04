import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, clients, users } from "@/db/schema";
import {
  DEFAULT_CONTENT_PREP_SUBACTIVITIES,
  OUT_OF_SCOPE_OPTIONS,
  parseYmdUtcMs,
  resolveClientProductionPolicy,
  STANDARD_WORKFLOW_STAGES,
  type OutOfScopeFlag,
} from "@/lib/content-rollout";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";

const VALID_EXECUTION = new Set([
  "HAVENT_INITIATED",
  "PENDING",
  "IN_REVIEW",
  "COMPLETE",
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
    await requireActiveUser("ADMIN");

    const { id } = await context.params;
    const taskId = Number(id);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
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

    if (body.publishDate === null || typeof body.publishDate === "string") {
      updates.publishDate =
        typeof body.publishDate === "string" && body.publishDate.trim()
          ? body.publishDate.trim()
          : null;
      if (updates.publishDate && !updates.scheduleDate) {
        updates.scheduleDate = updates.publishDate;
      }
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
    if (updates.executionDate !== undefined) {
      const [existingTask] = await db
        .select({
          executionDate: calendarTasks.executionDate,
          outOfScopeFlags: calendarTasks.outOfScopeFlags,
          planTier: clients.planTier,
          productionPolicy: clients.productionPolicy,
        })
        .from(calendarTasks)
        .innerJoin(clients, eq(calendarTasks.clientId, clients.id))
        .where(eq(calendarTasks.id, taskId))
        .limit(1);

      if (existingTask?.executionDate && updates.executionDate) {
        const oldStr = String(existingTask.executionDate).slice(0, 10);
        const newStr = String(updates.executionDate).slice(0, 10);
        if (oldStr !== newStr) {
          const policy = resolveClientProductionPolicy(
            existingTask.planTier,
            existingTask.productionPolicy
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
              updates.outOfScopeFlags ?? existingTask.outOfScopeFlags ?? [];
            if (
              !currentFlags.some((f) => f.code === "LATE_RESCHEDULE_UNDER_7D")
            ) {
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
        }
      }
    }

    if (typeof body.isClientVisible === "boolean") {
      updates.isClientVisible = body.isClientVisible;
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

    if (
      typeof body.executionStatus === "string" &&
      VALID_EXECUTION.has(body.executionStatus)
    ) {
      updates.executionStatus =
        body.executionStatus as typeof calendarTasks.$inferInsert.executionStatus;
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

    const [updated] = await db
      .update(calendarTasks)
      .set(updates)
      .where(eq(calendarTasks.id, taskId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    return NextResponse.json({ task: updated });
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
