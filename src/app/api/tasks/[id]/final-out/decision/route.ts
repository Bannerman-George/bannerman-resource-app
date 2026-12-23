import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, clients, finalOutApprovals } from "@/db/schema";
import { addDaysYmd, resolveClientProductionPolicy } from "@/lib/content-rollout";
import {
  runMultiClientAutoScheduler,
  syncDownstreamHandoffs,
} from "@/lib/auto-scheduler";
import {
  notifyDownstreamProductionHandover,
  notifyStaffForReviewDecision,
} from "@/lib/notifications";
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
        clientName: clients.name,
        title: calendarTasks.title,
        assignedUserId: calendarTasks.assignedUserId,
        requiredRole: calendarTasks.requiredRole,
        stageKey: calendarTasks.stageKey,
        cycleType: calendarTasks.cycleType,
        cadenceSlot: calendarTasks.cadenceSlot,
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
    void policy;
    void addDaysYmd;

    const [updatedTask] = await db
      .update(calendarTasks)
      .set({
        finalOutStatus: isApproved ? "APPROVED" : "ADMIN_CHANGES_REQUESTED",
        isAdminVerified: isApproved,
        exceptionStatus: isApproved ? null : "AWAITING_INTERNAL_REVIEW",
        delayAttribution: isApproved ? "NONE" : "INTERNAL_DELAY",
        isAtRisk: false,
        reminderStage: "NONE",
        executionStatus: isApproved ? "COMPLETE" : "IN_PROGRESS",
        calendarColorState: isApproved ? "COMPLETE" : "PENDING",
        approvedAt: isApproved ? now : null,
        approverRole: isApproved ? "ADMIN" : null,
        submittedForClientAt: isApproved ? now : null,
        approvalDueAt: null,
        approvalDueDate: existing.approvalDueDate,
        noResponseAdvancedAt: null,
        activityLog: [
          ...priorLog,
          {
            at: now.toISOString(),
            actorUsername: admin.username,
            actorRole: "ADMIN",
            action: isApproved ? "ADMIN_FINAL_OUT_APPROVED" : "ADMIN_REJECTED",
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
            ? "Admin approved Final Out (internal sign-off complete; ready for publishing)."
            : null),
      })
      .returning();

    await notifyStaffForReviewDecision({
      actorId: admin.id,
      actorUsername: admin.username,
      clientId: existing.clientId,
      clientName: existing.clientName,
      taskId,
      taskTitle: existing.title,
      assignedUserId: existing.assignedUserId,
      requiredRole: existing.requiredRole,
      stageKey: existing.stageKey,
      type: isApproved ? "REVIEW_APPROVED" : "CHANGES_REQUESTED",
      title: isApproved
        ? `Approved: ${existing.title}`
        : `Changes requested: ${existing.title}`,
      message: isApproved
        ? `${admin.username} approved "${existing.title}" (${existing.clientName}). Ready for rollout.${remarks ? ` Note: "${remarks}"` : ""}`
        : `${admin.username} requested changes on "${existing.title}" (${existing.clientName}): "${remarks}"`,
    });

    if (
      isApproved &&
      (existing.cadenceSlot === "CONTENT_CYCLE_HANDOVER" ||
        (existing.cycleType === "CONTENT_CYCLE" &&
          existing.stageKey === "PRE_PRODUCTION"))
    ) {
      await notifyDownstreamProductionHandover({
        actorId: admin.id,
        actorUsername: admin.username,
        clientId: existing.clientId,
        clientName: existing.clientName,
        taskId,
        taskTitle: existing.title,
        eventKind: "COMPLETED",
        remarks,
      });
    }

    const handoffs = await syncDownstreamHandoffs({
      clientId: existing.clientId,
      actorUsername: admin.username,
      actorRole: admin.role,
      apply: true,
    });

    if (isApproved) {
      await runMultiClientAutoScheduler({
        mode: "APPLY",
        action: "AUTO_ASSIGN_PENDING",
        clientIds: [existing.clientId],
        actorId: admin.id,
        actorUsername: admin.username,
        actorRole: admin.role,
      });
    }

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
