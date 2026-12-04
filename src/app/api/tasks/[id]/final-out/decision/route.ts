import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, clients, finalOutApprovals } from "@/db/schema";
import { resolveClientProductionPolicy } from "@/lib/content-rollout";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireActiveUser("ADMIN");
    const { id } = await context.params;
    const taskId = Number(id);

    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const decision = typeof body.decision === "string" ? body.decision.trim() : "";
    if (
      decision !== "APPROVED" &&
      decision !== "CHANGES_REQUESTED" &&
      decision !== "LOG_FOLLOW_UP" &&
      decision !== "ADVANCE_NO_RESPONSE"
    ) {
      return NextResponse.json(
        {
          error:
            "decision must be APPROVED, CHANGES_REQUESTED, LOG_FOLLOW_UP, or ADVANCE_NO_RESPONSE.",
        },
        { status: 400 }
      );
    }

    const remarks =
      typeof body.remarks === "string" && body.remarks.trim()
        ? body.remarks.trim()
        : null;

    if (decision === "CHANGES_REQUESTED" && !remarks) {
      return NextResponse.json(
        { error: "Remarks are required when requesting revisions." },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select({
        id: calendarTasks.id,
        clientId: calendarTasks.clientId,
        finalOutStatus: calendarTasks.finalOutStatus,
        finalOutAssetUrl: calendarTasks.finalOutAssetUrl,
        followUpCount: calendarTasks.followUpCount,
        approvalDueAt: calendarTasks.approvalDueAt,
        planTier: clients.planTier,
        productionPolicy: clients.productionPolicy,
      })
      .from(calendarTasks)
      .innerJoin(clients, eq(calendarTasks.clientId, clients.id))
      .where(eq(calendarTasks.id, taskId))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    const [latest] = await db
      .select({ roundNumber: finalOutApprovals.roundNumber })
      .from(finalOutApprovals)
      .where(eq(finalOutApprovals.taskId, taskId))
      .orderBy(desc(finalOutApprovals.roundNumber), desc(finalOutApprovals.id))
      .limit(1);

    const roundNumber = latest?.roundNumber ?? 1;
    const now = new Date();
    const policy = resolveClientProductionPolicy(
      existing.planTier,
      existing.productionPolicy
    );

    if (decision === "LOG_FOLLOW_UP") {
      const [updatedTask] = await db
        .update(calendarTasks)
        .set({
          followUpCount: existing.followUpCount + 1,
          lastFollowUpAt: now,
          updatedAt: now,
        })
        .where(eq(calendarTasks.id, taskId))
        .returning();

      const [approvalEvent] = await db
        .insert(finalOutApprovals)
        .values({
          taskId,
          clientId: existing.clientId,
          roundNumber,
          actorUserId: admin.id,
          actorRole: "ADMIN",
          action: "SUBMITTED",
          stageScope: "ADMIN_FOLLOW_UP",
          assetUrl: existing.finalOutAssetUrl,
          remarks:
            remarks ??
            `Follow-up #${existing.followUpCount + 1} sent to client (${policy.approvalWindowHours}h approval window).`,
        })
        .returning();

      return NextResponse.json({ task: updatedTask, approvalEvent });
    }

    if (decision === "ADVANCE_NO_RESPONSE") {
      if (existing.finalOutStatus !== "PENDING_CLIENT_APPROVAL") {
        return NextResponse.json(
          {
            error:
              "Only Admin-approved items awaiting client response can be advanced for workflow continuity.",
          },
          { status: 400 }
        );
      }

      const windowElapsed =
        existing.approvalDueAt !== null && existing.approvalDueAt <= now;
      if (existing.followUpCount === 0 && !windowElapsed) {
        return NextResponse.json(
          {
            error:
              "Log at least one follow-up or wait until the 1-day approval window elapses before advancing for continuity.",
          },
          { status: 400 }
        );
      }

      const [updatedTask] = await db
        .update(calendarTasks)
        .set({
          finalOutStatus: "APPROVED",
          executionStatus: "COMPLETE",
          calendarColorState: "COMPLETE",
          approvedAt: now,
          noResponseAdvancedAt: now,
          updatedAt: now,
        })
        .where(eq(calendarTasks.id, taskId))
        .returning();

      const [approvalEvent] = await db
        .insert(finalOutApprovals)
        .values({
          taskId,
          clientId: existing.clientId,
          roundNumber,
          actorUserId: admin.id,
          actorRole: "ADMIN",
          action: "APPROVED",
          stageScope: "ADMIN_NO_RESPONSE_CONTINUITY",
          assetUrl: existing.finalOutAssetUrl,
          remarks:
            remarks ??
            "Advanced by Admin for workflow continuity after 1-day approval window & follow-up.",
        })
        .returning();

      return NextResponse.json({ task: updatedTask, approvalEvent });
    }

    const isApproved = decision === "APPROVED";
    const approvalDueAt = isApproved
      ? new Date(now.getTime() + policy.approvalWindowHours * 3600_000)
      : null;

    const [updatedTask] = await db
      .update(calendarTasks)
      .set({
        finalOutStatus: isApproved
          ? "PENDING_CLIENT_APPROVAL"
          : "ADMIN_CHANGES_REQUESTED",
        executionStatus: isApproved ? "IN_REVIEW" : "PENDING",
        calendarColorState: "PENDING",
        approvedAt: null,
        submittedForClientAt: isApproved ? now : null,
        approvalDueAt,
        noResponseAdvancedAt: null,
        updatedAt: now,
      })
      .where(eq(calendarTasks.id, taskId))
      .returning();

    const [approvalEvent] = await db
      .insert(finalOutApprovals)
      .values({
        taskId,
        clientId: existing.clientId,
        roundNumber,
        actorUserId: admin.id,
        actorRole: "ADMIN",
        action: decision,
        stageScope: "ADMIN_REVIEW",
        assetUrl: existing.finalOutAssetUrl,
        remarks:
          remarks ??
          (isApproved
            ? `Admin approved Final Out for client review (${policy.approvalWindowHours}h approval window).`
            : null),
      })
      .returning();

    return NextResponse.json({ task: updatedTask, approvalEvent });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/tasks/[id]/final-out/decision error:", error);
    return NextResponse.json(
      { error: "Failed to record Admin Final Out decision." },
      { status: 500 }
    );
  }
}
