import { NextRequest, NextResponse, connection } from "next/server";
import { alias } from "drizzle-orm/pg-core";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, handoverRequests, users } from "@/db/schema";
import {
  buildTaskAccessCondition,
  canAccessTaskRecord,
  getInternalScope,
} from "@/lib/internal-scope";
import { AuthGuardError, requireInternalUser } from "@/lib/session-guard";

export async function GET() {
  await connection();

  try {
    const actor = await requireInternalUser();
    const requester = alias(users, "requester");
    const targetUser = alias(users, "target_user");
    const scope = await getInternalScope(actor);
    const taskAccessCondition = buildTaskAccessCondition(actor.id, scope);

    const rows = await db
      .select({
        id: handoverRequests.id,
        taskId: handoverRequests.taskId,
        taskTitle: calendarTasks.title,
        clientId: calendarTasks.clientId,
        requestedBy: handoverRequests.requestedBy,
        requestedByUsername: requester.username,
        targetUserId: handoverRequests.targetUserId,
        targetUsername: targetUser.username,
        remarks: handoverRequests.remarks,
        status: handoverRequests.status,
        decisionRemarks: handoverRequests.decisionRemarks,
        createdAt: handoverRequests.createdAt,
        decidedAt: handoverRequests.decidedAt,
      })
      .from(handoverRequests)
      .innerJoin(calendarTasks, eq(handoverRequests.taskId, calendarTasks.id))
      .innerJoin(requester, eq(handoverRequests.requestedBy, requester.id))
      .leftJoin(targetUser, eq(handoverRequests.targetUserId, targetUser.id))
      .where(taskAccessCondition)
      .orderBy(desc(handoverRequests.id));

    return NextResponse.json({ handovers: rows });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/handovers error:", error);
    return NextResponse.json(
      { error: "Failed to load handover requests." },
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
    const remarks = typeof body.remarks === "string" ? body.remarks.trim() : "";
    const targetUserId =
      body.targetUserId !== undefined &&
      body.targetUserId !== null &&
      body.targetUserId !== ""
        ? Number(body.targetUserId)
        : null;

    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Valid taskId is required." }, { status: 400 });
    }
    if (!remarks) {
      return NextResponse.json(
        { error: "Handover remarks are required." },
        { status: 400 }
      );
    }

    const [taskRow] = await db
      .select({
        id: calendarTasks.id,
        clientId: calendarTasks.clientId,
        assignedUserId: calendarTasks.assignedUserId,
      })
      .from(calendarTasks)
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
      .insert(handoverRequests)
      .values({
        taskId,
        requestedBy: actor.id,
        targetUserId:
          targetUserId && Number.isInteger(targetUserId) && targetUserId > 0
            ? targetUserId
            : null,
        remarks,
        status: "PENDING",
      })
      .returning();

    return NextResponse.json({ handover: created }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/handovers error:", error);
    return NextResponse.json(
      { error: "Failed to submit handover request." },
      { status: 500 }
    );
  }
}
