import { NextRequest, NextResponse, connection } from "next/server";
import { alias } from "drizzle-orm/pg-core";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, clients, statusUpdates, users } from "@/db/schema";
import {
  buildTaskAccessCondition,
  canAccessTaskRecord,
  getInternalScope,
} from "@/lib/internal-scope";
import { notifyAdminsForTaskReview } from "@/lib/notifications";
import { AuthGuardError, requireInternalUser } from "@/lib/session-guard";

const VALID_PROPOSED = new Set([
  "HAVENT_INITIATED",
  "IN_PROGRESS",
  "SENT_FOR_REVIEW",
  "PENDING",
  "IN_REVIEW",
  "COMPLETE",
]);

export async function GET() {
  await connection();

  try {
    const actor = await requireInternalUser();
    const submitter = alias(users, "submitter");
    const scope = await getInternalScope(actor);
    const taskAccessCondition = buildTaskAccessCondition(actor.id, scope);

    const rows = await db
      .select({
        id: statusUpdates.id,
        taskId: statusUpdates.taskId,
        taskTitle: calendarTasks.title,
        clientId: calendarTasks.clientId,
        submittedBy: statusUpdates.submittedBy,
        submittedByUsername: submitter.username,
        proposedStatus: statusUpdates.proposedStatus,
        remarks: statusUpdates.remarks,
        reviewStatus: statusUpdates.reviewStatus,
        adminRemarks: statusUpdates.adminRemarks,
        createdAt: statusUpdates.createdAt,
        reviewedAt: statusUpdates.reviewedAt,
      })
      .from(statusUpdates)
      .innerJoin(calendarTasks, eq(statusUpdates.taskId, calendarTasks.id))
      .innerJoin(submitter, eq(statusUpdates.submittedBy, submitter.id))
      .where(taskAccessCondition)
      .orderBy(desc(statusUpdates.id));

    return NextResponse.json({ statusUpdates: rows });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/status-updates error:", error);
    return NextResponse.json(
      { error: "Failed to load status updates." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireInternalUser();

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const taskId = Number(body.taskId);
    const proposedStatus =
      typeof body.proposedStatus === "string" ? body.proposedStatus.trim() : "";
    const remarks = typeof body.remarks === "string" ? body.remarks.trim() : "";

    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Valid taskId is required." }, { status: 400 });
    }
    if (!VALID_PROPOSED.has(proposedStatus)) {
      return NextResponse.json(
        { error: "Invalid proposedStatus." },
        { status: 400 }
      );
    }
    if (!remarks) {
      return NextResponse.json({ error: "Remarks are required." }, { status: 400 });
    }

    const [taskRow] = await db
      .select({
        id: calendarTasks.id,
        clientId: calendarTasks.clientId,
        clientName: clients.name,
        title: calendarTasks.title,
        assignedUserId: calendarTasks.assignedUserId,
      })
      .from(calendarTasks)
      .innerJoin(clients, eq(calendarTasks.clientId, clients.id))
      .where(eq(calendarTasks.id, taskId))
      .limit(1);

    if (!taskRow) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    const scope = await getInternalScope(actor);
    if (!canAccessTaskRecord(actor.id, scope, taskRow)) {
      return NextResponse.json(
        { error: "Forbidden: You are not assigned to this task or client." },
        { status: 403 }
      );
    }

    const [created] = await db
      .insert(statusUpdates)
      .values({
        taskId,
        submittedBy: actor.id,
        proposedStatus:
          proposedStatus as typeof statusUpdates.$inferInsert.proposedStatus,
        remarks,
        reviewStatus: "PENDING_REVIEW",
      })
      .returning();

    if (
      proposedStatus === "SENT_FOR_REVIEW" ||
      proposedStatus === "IN_REVIEW"
    ) {
      await notifyAdminsForTaskReview({
        actorId: actor.id,
        actorUsername: actor.username,
        clientId: taskRow.clientId,
        clientName: taskRow.clientName,
        taskId,
        taskTitle: taskRow.title,
        remarks,
      });
    }

    return NextResponse.json({ statusUpdate: created }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/status-updates error:", error);
    return NextResponse.json(
      { error: "Failed to submit status update." },
      { status: 500 }
    );
  }
}
