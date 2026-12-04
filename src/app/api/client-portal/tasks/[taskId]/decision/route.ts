import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, finalOutApprovals } from "@/db/schema";
import { OUT_OF_SCOPE_OPTIONS } from "@/lib/content-rollout";
import { AuthGuardError, requireClientTenant } from "@/lib/session-guard";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ taskId: string }> }
) {
  try {
    const tenant = await requireClientTenant();
    const { taskId: rawTaskId } = await context.params;
    const taskId = Number(rawTaskId);

    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const decision = typeof body.decision === "string" ? body.decision.trim() : "";
    if (decision !== "APPROVED" && decision !== "CHANGES_REQUESTED") {
      return NextResponse.json(
        { error: "decision must be APPROVED or CHANGES_REQUESTED." },
        { status: 400 }
      );
    }

    const remarks =
      typeof body.remarks === "string" && body.remarks.trim()
        ? body.remarks.trim()
        : null;

    if (decision === "CHANGES_REQUESTED" && !remarks) {
      return NextResponse.json(
        { error: "Please provide feedback when requesting edits." },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(calendarTasks)
      .where(
        and(
          eq(calendarTasks.id, taskId),
          eq(calendarTasks.clientId, tenant.clientId),
          eq(calendarTasks.isClientVisible, true)
        )
      )
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Deliverable not found in your workspace." },
        { status: 404 }
      );
    }

    // Strict rule: End-client approval is ONLY allowed after Admin approval
    if (existing.finalOutStatus !== "PENDING_CLIENT_APPROVAL") {
      return NextResponse.json(
        {
          error:
            "This deliverable must be approved by an Admin before client sign-off.",
          finalOutStatus: existing.finalOutStatus,
        },
        { status: 403 }
      );
    }

    const historyRows = await db
      .select({
        roundNumber: finalOutApprovals.roundNumber,
        stageScope: finalOutApprovals.stageScope,
        action: finalOutApprovals.action,
      })
      .from(finalOutApprovals)
      .where(eq(finalOutApprovals.taskId, taskId))
      .orderBy(desc(finalOutApprovals.roundNumber), desc(finalOutApprovals.id));

    const roundNumber = historyRows[0]?.roundNumber ?? 1;
    const priorClientRevisions = historyRows.filter(
      (h) =>
        h.stageScope === "CLIENT_REVIEW" && h.action === "CHANGES_REQUESTED"
    ).length;

    const isApproved = decision === "APPROVED";
    const now = new Date();
    const nextClientRevisionCount = isApproved
      ? priorClientRevisions
      : priorClientRevisions + 1;
    const overRevisionLimit =
      !isApproved &&
      nextClientRevisionCount > tenant.productionPolicy.includedRevisionRounds;

    let nextOutOfScopeFlags = existing.outOfScopeFlags ?? [];
    if (
      overRevisionLimit &&
      !nextOutOfScopeFlags.some((f) => f.code === "EXTRA_REVISION_ROUND")
    ) {
      const meta = OUT_OF_SCOPE_OPTIONS.find(
        (o) => o.code === "EXTRA_REVISION_ROUND"
      );
      nextOutOfScopeFlags = [
        ...nextOutOfScopeFlags,
        {
          code: "EXTRA_REVISION_ROUND",
          label: meta?.label ?? "Extra Revision Round",
          notes: `Client revision #${nextClientRevisionCount} exceeds included ${tenant.productionPolicy.includedRevisionRounds} review rounds.`,
          flaggedAt: now.toISOString(),
        },
      ];
    }

    const [updatedTask] = await db
      .update(calendarTasks)
      .set({
        finalOutStatus: isApproved ? "APPROVED" : "CLIENT_CHANGES_REQUESTED",
        executionStatus: isApproved ? "COMPLETE" : "PENDING",
        calendarColorState: isApproved ? "COMPLETE" : "PENDING",
        approvedAt: isApproved ? now : null,
        outOfScopeFlags:
          nextOutOfScopeFlags.length > 0 ? nextOutOfScopeFlags : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(calendarTasks.id, taskId),
          eq(calendarTasks.clientId, tenant.clientId)
        )
      )
      .returning();

    const [approvalEvent] = await db
      .insert(finalOutApprovals)
      .values({
        taskId,
        clientId: tenant.clientId,
        roundNumber,
        actorUserId: tenant.userId,
        actorRole: "CLIENT",
        action: decision,
        stageScope: "CLIENT_REVIEW",
        assetUrl: existing.finalOutAssetUrl,
        remarks: remarks ?? (isApproved ? "Approved by client." : null),
      })
      .returning();

    return NextResponse.json({
      task: updatedTask,
      approvalEvent,
      clientRevisionCount: nextClientRevisionCount,
      includedRevisionRounds: tenant.productionPolicy.includedRevisionRounds,
      overRevisionLimit,
    });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/client-portal/tasks/[taskId]/decision error:", error);
    return NextResponse.json(
      { error: "Failed to record client deliverable decision." },
      { status: 500 }
    );
  }
}
