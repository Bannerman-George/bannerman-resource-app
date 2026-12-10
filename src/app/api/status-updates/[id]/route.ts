import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, clients, statusUpdates } from "@/db/schema";
import { notifyStaffForReviewDecision } from "@/lib/notifications";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireActiveUser("ADMIN");
    const { id } = await context.params;
    const updateId = Number(id);

    if (!Number.isInteger(updateId) || updateId <= 0) {
      return NextResponse.json(
        { error: "Invalid status update ID." },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const decision =
      typeof body.reviewStatus === "string" ? body.reviewStatus.trim() : "";
    if (decision !== "APPROVED" && decision !== "REJECTED") {
      return NextResponse.json(
        { error: "reviewStatus must be APPROVED or REJECTED." },
        { status: 400 }
      );
    }

    const adminRemarks =
      typeof body.adminRemarks === "string" && body.adminRemarks.trim()
        ? body.adminRemarks.trim()
        : null;

    const [existing] = await db
      .select()
      .from(statusUpdates)
      .where(eq(statusUpdates.id, updateId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Status update not found." },
        { status: 404 }
      );
    }

    const [updated] = await db
      .update(statusUpdates)
      .set({
        reviewStatus: decision,
        adminRemarks,
        reviewedBy: admin.id,
        reviewedAt: new Date(),
      })
      .where(eq(statusUpdates.id, updateId))
      .returning();

    const [taskContext] = await db
      .select({
        id: calendarTasks.id,
        title: calendarTasks.title,
        clientId: calendarTasks.clientId,
        clientName: clients.name,
        assignedUserId: calendarTasks.assignedUserId,
        requiredRole: calendarTasks.requiredRole,
        stageKey: calendarTasks.stageKey,
      })
      .from(calendarTasks)
      .innerJoin(clients, eq(calendarTasks.clientId, clients.id))
      .where(eq(calendarTasks.id, existing.taskId))
      .limit(1);

    if (decision === "APPROVED") {
      const nextColor: typeof calendarTasks.$inferInsert.calendarColorState =
        existing.proposedStatus === "COMPLETE"
          ? "COMPLETE"
          : existing.proposedStatus === "HAVENT_INITIATED"
          ? "HAVENT_INITIATED"
          : "PENDING";

      await db
        .update(calendarTasks)
        .set({
          executionStatus: existing.proposedStatus,
          calendarColorState: nextColor,
          updatedAt: new Date(),
        })
        .where(eq(calendarTasks.id, existing.taskId));
    }

    if (taskContext) {
      const isApproved = decision === "APPROVED";
      await notifyStaffForReviewDecision({
        actorId: admin.id,
        actorUsername: admin.username,
        clientId: taskContext.clientId,
        clientName: taskContext.clientName,
        taskId: taskContext.id,
        taskTitle: taskContext.title,
        assignedUserId: taskContext.assignedUserId ?? existing.submittedBy,
        requiredRole: taskContext.requiredRole,
        stageKey: taskContext.stageKey,
        type: isApproved ? "REVIEW_APPROVED" : "CHANGES_REQUESTED",
        title: isApproved
          ? `Status update approved: ${taskContext.title}`
          : `Status update rejected: ${taskContext.title}`,
        message: isApproved
          ? `${admin.username} approved status update (${existing.proposedStatus}) for "${taskContext.title}" (${taskContext.clientName}).`
          : `${admin.username} rejected status update for "${taskContext.title}" (${taskContext.clientName}).${adminRemarks ? ` Note: "${adminRemarks}"` : ""}`,
      });
    }

    return NextResponse.json({ statusUpdate: updated });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("PATCH /api/status-updates/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to review status update." },
      { status: 500 }
    );
  }
}