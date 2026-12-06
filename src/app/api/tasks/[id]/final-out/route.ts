import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, finalOutApprovals } from "@/db/schema";
import { canAccessTaskRecord, getInternalScope } from "@/lib/internal-scope";
import { AuthGuardError, requireInternalUser } from "@/lib/session-guard";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireInternalUser();
    const { id } = await context.params;
    const taskId = Number(id);

    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const assetUrl =
      typeof body?.assetUrl === "string" && body.assetUrl.trim()
        ? body.assetUrl.trim()
        : null;
    const remarks =
      typeof body?.remarks === "string" && body.remarks.trim()
        ? body.remarks.trim()
        : "Submitted Final Out for Admin review.";

    const [existing] = await db
      .select({
        id: calendarTasks.id,
        clientId: calendarTasks.clientId,
        assignedUserId: calendarTasks.assignedUserId,
        finalOutAssetUrl: calendarTasks.finalOutAssetUrl,
        versionNumber: calendarTasks.versionNumber,
        activityLog: calendarTasks.activityLog,
      })
      .from(calendarTasks)
      .where(eq(calendarTasks.id, taskId))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    const scope = await getInternalScope(actor);
    if (!canAccessTaskRecord(actor.id, scope, existing)) {
      return NextResponse.json(
        { error: "Forbidden: You are not assigned to this task." },
        { status: 403 }
      );
    }

    const [latest] = await db
      .select({ roundNumber: finalOutApprovals.roundNumber })
      .from(finalOutApprovals)
      .where(eq(finalOutApprovals.taskId, taskId))
      .orderBy(desc(finalOutApprovals.roundNumber), desc(finalOutApprovals.id))
      .limit(1);

    const nextRound = (latest?.roundNumber ?? 0) + 1;
    const resolvedAssetUrl = assetUrl ?? existing.finalOutAssetUrl;

    const priorLog = Array.isArray(existing.activityLog) ? existing.activityLog : [];
    const [updatedTask] = await db
      .update(calendarTasks)
      .set({
        finalOutStatus: "PENDING_ADMIN_APPROVAL",
        finalOutAssetUrl: resolvedAssetUrl,
        isAdminVerified: false,
        exceptionStatus: "AWAITING_INTERNAL_REVIEW",
        reminderStage: "NONE",
        isAtRisk: false,
        executionStatus: "IN_REVIEW",
        calendarColorState: "PENDING",
        approvedAt: null,
        activityLog: [
          ...priorLog,
          {
            at: new Date().toISOString(),
            actorUsername: actor.username,
            actorRole: actor.role,
            action: `FINAL_OUT_SUBMITTED_V${existing.versionNumber}`,
            reason: remarks,
          },
        ],
        updatedAt: new Date(),
      })
      .where(eq(calendarTasks.id, taskId))
      .returning();

    const [approvalEvent] = await db
      .insert(finalOutApprovals)
      .values({
        taskId,
        clientId: existing.clientId,
        roundNumber: nextRound,
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "SUBMITTED",
        stageScope: "STAFF_SUBMISSION",
        assetUrl: resolvedAssetUrl,
        remarks,
      })
      .returning();

    return NextResponse.json(
      { task: updatedTask, approvalEvent },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/tasks/[id]/final-out error:", error);
    return NextResponse.json(
      { error: "Failed to submit Final Out." },
      { status: 500 }
    );
  }
}
