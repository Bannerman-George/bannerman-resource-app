import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, clients, finalOutApprovals } from "@/db/schema";
import { addDaysYmd, resolveClientProductionPolicy } from "@/lib/content-rollout";
import { syncDownstreamHandoffs } from "@/lib/auto-scheduler";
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
      decision !== "MARK_OVERDUE" &&
      decision !== "LOG_WRITTEN_EXCEPTION"
    ) {
      return NextResponse.json(
        {
          error:
            "decision must be APPROVED, CHANGES_REQUESTED, LOG_FOLLOW_UP, MARK_OVERDUE, or LOG_WRITTEN_EXCEPTION.",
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

    if (decision === "LOG_WRITTEN_EXCEPTION" && !remarks) {
      return NextResponse.json(
        {
          error:
            "Documented written client exception note is required in remarks.",
        },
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
        approvalDueDate: calendarTasks.approvalDueDate,
        activityLog: calendarTasks.activityLog,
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
    const priorLog = Array.isArray(existing.activityLog)
      ? existing.activityLog
      : [];

    if (decision === "LOG_FOLLOW_UP") {
      const requestedStage =
        typeof body.reminderStage === "string" && body.reminderStage.trim()
          ? body.reminderStage.trim().toUpperCase()
          : existing.followUpCount === 0
            ? "PRIOR_24H"
            : "DUE_DATE";

      const [updatedTask] = await db
        .update(calendarTasks)
        .set({
          followUpCount: existing.followUpCount + 1,
          lastFollowUpAt: now,
          reminderStage: requestedStage,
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
          stageScope: `ADMIN_REMINDER_${requestedStage}`,
          assetUrl: existing.finalOutAssetUrl,
          remarks:
            remarks ??
            `Reminder (${requestedStage}) #${existing.followUpCount + 1} logged for client approval.`,
        })
        .returning();

      return NextResponse.json({ task: updatedTask, approvalEvent });
    }

    if (decision === "MARK_OVERDUE") {
      // 2027 Guide strict no-silence-is-approval rule:
      // Never auto-approve or auto-publish on missed client deadlines.
      const [updatedTask] = await db
        .update(calendarTasks)
        .set({
          exceptionStatus: "OVERDUE",
          delayAttribution: "CLIENT_DELAY",
          isAtRisk: true,
          reminderStage: "OVERDUE",
          activityLog: [
            ...priorLog,
            {
              at: now.toISOString(),
              actorUsername: admin.username,
              actorRole: "ADMIN",
              action: "CLIENT_APPROVAL_OVERDUE",
              reason:
                remarks ??
                "Client approval window elapsed with no response; dependent work flagged at risk (not auto-approved).",
              delayAttribution: "CLIENT_DELAY",
            },
          ],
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
          stageScope: "CLIENT_APPROVAL_OVERDUE",
          assetUrl: existing.finalOutAssetUrl,
          remarks:
            remarks ??
            "Marked Client Approval Overdue — silence is not approval; dependent work flagged at risk.",
        })
        .returning();

      const handoffs = await syncDownstreamHandoffs({
        clientId: existing.clientId,
        actorUsername: admin.username,
        actorRole: admin.role,
        apply: true,
      });

      return NextResponse.json({ task: updatedTask, approvalEvent, handoffs });
    }

    if (decision === "LOG_WRITTEN_EXCEPTION") {
      const [updatedTask] = await db
        .update(calendarTasks)
        .set({
          writtenClientExceptionNote: remarks,
          isAtRisk: false,
          activityLog: [
            ...priorLog,
            {
              at: now.toISOString(),
              actorUsername: admin.username,
              actorRole: "ADMIN",
              action: "WRITTEN_CLIENT_EXCEPTION",
              reason: remarks,
              delayAttribution: "CLIENT_DELAY",
            },
          ],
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
          stageScope: "WRITTEN_CLIENT_EXCEPTION",
          assetUrl: existing.finalOutAssetUrl,
          remarks,
        })
        .returning();

      const handoffs = await syncDownstreamHandoffs({
        clientId: existing.clientId,
        actorUsername: admin.username,
        actorRole: admin.role,
        apply: true,
      });

      return NextResponse.json({ task: updatedTask, approvalEvent, handoffs });
    }

    const isApproved = decision === "APPROVED";
    const approvalDueAt = isApproved
      ? new Date(now.getTime() + policy.approvalWindowHours * 3600_000)
      : null;
    const defaultDueYmd = addDaysYmd(
      now.toISOString().slice(0, 10),
      Math.max(1, Math.ceil(policy.approvalWindowHours / 24))
    );

    const [updatedTask] = await db
      .update(calendarTasks)
      .set({
        finalOutStatus: isApproved
          ? "PENDING_CLIENT_APPROVAL"
          : "ADMIN_CHANGES_REQUESTED",
        isAdminVerified: isApproved,
        exceptionStatus: isApproved
          ? "AWAITING_CLIENT"
          : "AWAITING_INTERNAL_REVIEW",
        delayAttribution: isApproved ? "NONE" : "INTERNAL_DELAY",
        isAtRisk: false,
        reminderStage: isApproved ? "INITIAL_RELEASE" : "NONE",
        executionStatus: isApproved ? "IN_REVIEW" : "PENDING",
        calendarColorState: "PENDING",
        approvedAt: null,
        submittedForClientAt: isApproved ? now : null,
        approvalDueAt,
        approvalDueDate: isApproved
          ? existing.approvalDueDate ?? defaultDueYmd
          : existing.approvalDueDate,
        noResponseAdvancedAt: null,
        activityLog: [
          ...priorLog,
          {
            at: now.toISOString(),
            actorUsername: admin.username,
            actorRole: "ADMIN",
            action: isApproved ? "ADMIN_VERIFIED_FOR_CLIENT" : "ADMIN_REJECTED",
            reason: remarks,
            delayAttribution: isApproved ? "NONE" : "INTERNAL_DELAY",
          },
        ],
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
            ? `Admin verified & released to Client Portal (${policy.approvalWindowHours}h approval window).`
            : null),
      })
      .returning();

    const handoffs = await syncDownstreamHandoffs({
      clientId: existing.clientId,
      actorUsername: admin.username,
      actorRole: admin.role,
      apply: true,
    });

    return NextResponse.json({ task: updatedTask, approvalEvent, handoffs });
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
