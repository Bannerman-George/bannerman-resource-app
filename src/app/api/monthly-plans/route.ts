import { NextRequest, NextResponse, connection } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  contentItems,
  monthlyContentPlans,
} from "@/db/schema";
import {
  getApprovalAnchorDateForTargetMonth,
  getRolloutDateForWeek,
  resolveClientProductionPolicy,
} from "@/lib/content-rollout";
import { canAccessClientId, getInternalScope } from "@/lib/internal-scope";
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

    if (
      clientIdParam !== null &&
      (!Number.isInteger(clientIdFilter!) || clientIdFilter! <= 0)
    ) {
      return NextResponse.json(
        { error: "Invalid clientId parameter." },
        { status: 400 }
      );
    }

    const scope = await getInternalScope(actor);
    if (clientIdFilter && !canAccessClientId(scope, clientIdFilter)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const conditions = [];
    if (!scope.isAdmin) {
      const ids = scope.accessibleClientIds ?? [];
      if (ids.length === 0) {
        return NextResponse.json({ plans: [] });
      }
      conditions.push(inArray(monthlyContentPlans.clientId, ids));
    }
    if (clientIdFilter) {
      conditions.push(eq(monthlyContentPlans.clientId, clientIdFilter));
    }

    const plans = await db
      .select({
        id: monthlyContentPlans.id,
        clientId: monthlyContentPlans.clientId,
        clientName: clients.name,
        targetYear: monthlyContentPlans.targetYear,
        targetMonth: monthlyContentPlans.targetMonth,
        approvalAnchorDate: monthlyContentPlans.approvalAnchorDate,
        planTierSnapshot: monthlyContentPlans.planTierSnapshot,
        waveType: monthlyContentPlans.waveType,
        weekNumber: monthlyContentPlans.weekNumber,
        isAdminVerified: monthlyContentPlans.isAdminVerified,
        adminVerifiedAt: monthlyContentPlans.adminVerifiedAt,
        status: monthlyContentPlans.status,
        overviewNotes: monthlyContentPlans.overviewNotes,
        clientFeedback: monthlyContentPlans.clientFeedback,
        writtenClientExceptionNote: monthlyContentPlans.writtenClientExceptionNote,
        reminderStage: monthlyContentPlans.reminderStage,
        versionNumber: monthlyContentPlans.versionNumber,
        approvedAt: monthlyContentPlans.approvedAt,
        submittedForClientAt: monthlyContentPlans.submittedForClientAt,
        approvalDueAt: monthlyContentPlans.approvalDueAt,
        followUpCount: monthlyContentPlans.followUpCount,
        lastFollowUpAt: monthlyContentPlans.lastFollowUpAt,
        noResponseAdvancedAt: monthlyContentPlans.noResponseAdvancedAt,
        revisionCount: monthlyContentPlans.revisionCount,
      })
      .from(monthlyContentPlans)
      .innerJoin(clients, eq(monthlyContentPlans.clientId, clients.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(
        desc(monthlyContentPlans.targetYear),
        desc(monthlyContentPlans.targetMonth)
      );

    return NextResponse.json({ plans });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/monthly-plans error:", error);
    return NextResponse.json(
      { error: "Failed to load monthly plans." },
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
    const targetYear = Number(body.targetYear);
    const targetMonth = Number(body.targetMonth);

    if (!Number.isInteger(clientId) || clientId <= 0) {
      return NextResponse.json({ error: "Valid clientId required." }, { status: 400 });
    }
    if (
      !Number.isInteger(targetYear) ||
      targetYear < 2020 ||
      targetYear > 2100 ||
      !Number.isInteger(targetMonth) ||
      targetMonth < 1 ||
      targetMonth > 12
    ) {
      return NextResponse.json(
        { error: "Valid targetYear and targetMonth (1..12) required." },
        { status: 400 }
      );
    }

    const [clientRow] = await db
      .select()
      .from(clients)
      .where(eq(clients.id, clientId))
      .limit(1);
    if (!clientRow) {
      return NextResponse.json({ error: "Client not found." }, { status: 404 });
    }

    const approvalAnchorDate = getApprovalAnchorDateForTargetMonth(
      targetYear,
      targetMonth
    );
    const overviewNotes =
      typeof body.overviewNotes === "string" && body.overviewNotes.trim()
        ? body.overviewNotes.trim()
        : null;

    const status =
      body.status === "DRAFT" ||
      body.status === "PENDING_APPROVAL" ||
      body.status === "APPROVED" ||
      body.status === "CHANGES_REQUESTED"
        ? body.status
        : "PENDING_APPROVAL";

    const [existing] = await db
      .select()
      .from(monthlyContentPlans)
      .where(
        and(
          eq(monthlyContentPlans.clientId, clientId),
          eq(monthlyContentPlans.targetYear, targetYear),
          eq(monthlyContentPlans.targetMonth, targetMonth)
        )
      )
      .limit(1);

    const now = new Date();
    const policy = resolveClientProductionPolicy(
      clientRow.planTier,
      clientRow.productionPolicy
    );
    const isSubmittedForApproval = status === "PENDING_APPROVAL";
    const verifyForClientPortal = body.verifyForClientPortal === true;
    const waveType =
      typeof body.waveType === "string" && body.waveType.trim()
        ? body.waveType.trim().toUpperCase()
        : "MONTHLY_PLAN";
    const planWeekNumber =
      body.weekNumber !== undefined &&
      body.weekNumber !== null &&
      body.weekNumber !== ""
        ? Number(body.weekNumber)
        : null;
    const approvalDueAt = isSubmittedForApproval
      ? new Date(now.getTime() + policy.approvalWindowHours * 3600_000)
      : null;

    let plan;
    if (existing) {
      [plan] = await db
        .update(monthlyContentPlans)
        .set({
          overviewNotes: overviewNotes ?? existing.overviewNotes,
          waveType,
          weekNumber:
            planWeekNumber !== null && Number.isInteger(planWeekNumber)
              ? planWeekNumber
              : existing.weekNumber,
          isAdminVerified: verifyForClientPortal
            ? true
            : existing.isAdminVerified,
          adminVerifiedByUserId: verifyForClientPortal
            ? admin.id
            : existing.adminVerifiedByUserId,
          adminVerifiedAt: verifyForClientPortal
            ? now
            : existing.adminVerifiedAt,
          reminderStage:
            verifyForClientPortal && isSubmittedForApproval
              ? "INITIAL_RELEASE"
              : existing.reminderStage,
          status,
          submittedForClientAt: isSubmittedForApproval
            ? now
            : existing.submittedForClientAt,
          approvalDueAt: isSubmittedForApproval
            ? approvalDueAt
            : existing.approvalDueAt,
          noResponseAdvancedAt: isSubmittedForApproval
            ? null
            : existing.noResponseAdvancedAt,
          updatedAt: now,
        })
        .where(eq(monthlyContentPlans.id, existing.id))
        .returning();
    } else {
      [plan] = await db
        .insert(monthlyContentPlans)
        .values({
          clientId,
          targetYear,
          targetMonth,
          approvalAnchorDate,
          planTierSnapshot: clientRow.planTier,
          waveType,
          weekNumber:
            planWeekNumber !== null && Number.isInteger(planWeekNumber)
              ? planWeekNumber
              : null,
          isAdminVerified: verifyForClientPortal,
          adminVerifiedByUserId: verifyForClientPortal ? admin.id : null,
          adminVerifiedAt: verifyForClientPortal ? now : null,
          reminderStage:
            verifyForClientPortal && isSubmittedForApproval
              ? "INITIAL_RELEASE"
              : "NONE",
          status,
          overviewNotes,
          submittedForClientAt: isSubmittedForApproval ? now : null,
          approvalDueAt,
          createdByUserId: admin.id,
        })
        .returning();
    }

    let createdItem = null;
    if (body.item && typeof body.item === "object") {
      const itemTitle =
        typeof body.item.title === "string" ? body.item.title.trim() : "";
      const channel =
        typeof body.item.channel === "string" && body.item.channel.trim()
          ? body.item.channel.trim()
          : "Instagram";
      const contentFormat =
        typeof body.item.contentFormat === "string" &&
        body.item.contentFormat.trim()
          ? body.item.contentFormat.trim()
          : "Reel";
      const weekNumber =
        body.item.weekNumber !== undefined && body.item.weekNumber !== null
          ? Number(body.item.weekNumber)
          : null;
      const scheduledDate =
        typeof body.item.scheduledDate === "string" &&
        body.item.scheduledDate.trim()
          ? body.item.scheduledDate.trim()
          : weekNumber && Number.isInteger(weekNumber)
            ? getRolloutDateForWeek(targetYear, targetMonth, weekNumber)
            : getRolloutDateForWeek(
                targetYear,
                targetMonth,
                clientRow.rolloutWeekSlot ?? 1
              );

      if (itemTitle) {
        [createdItem] = await db
          .insert(contentItems)
          .values({
            planId: plan.id,
            clientId,
            scheduledDate,
            title: itemTitle,
            channel,
            contentFormat,
            briefOrCaption:
              typeof body.item.briefOrCaption === "string" &&
              body.item.briefOrCaption.trim()
                ? body.item.briefOrCaption.trim()
                : null,
            assetUrl:
              typeof body.item.assetUrl === "string" &&
              body.item.assetUrl.trim()
                ? body.item.assetUrl.trim()
                : null,
            status: "PLANNED",
          })
          .returning();
      }
    }

    return NextResponse.json({ plan, item: createdItem }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/monthly-plans error:", error);
    return NextResponse.json(
      { error: "Failed to save monthly plan." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireActiveUser("ADMIN");
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const planId = Number(body.planId);
    const action = typeof body.action === "string" ? body.action.trim() : "";
    if (!Number.isInteger(planId) || planId <= 0) {
      return NextResponse.json({ error: "Valid planId required." }, { status: 400 });
    }
    if (
      action !== "VERIFY_PLAN" &&
      action !== "LOG_FOLLOW_UP" &&
      action !== "MARK_OVERDUE" &&
      action !== "LOG_WRITTEN_EXCEPTION"
    ) {
      return NextResponse.json(
        {
          error:
            "action must be VERIFY_PLAN, LOG_FOLLOW_UP, MARK_OVERDUE, or LOG_WRITTEN_EXCEPTION.",
        },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(monthlyContentPlans)
      .where(eq(monthlyContentPlans.id, planId))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: "Monthly plan not found." }, { status: 404 });
    }

    const now = new Date();
    if (action === "VERIFY_PLAN") {
      const [plan] = await db
        .update(monthlyContentPlans)
        .set({
          isAdminVerified: true,
          adminVerifiedByUserId: admin.id,
          adminVerifiedAt: now,
          reminderStage:
            existing.status === "PENDING_APPROVAL"
              ? "INITIAL_RELEASE"
              : existing.reminderStage,
          updatedAt: now,
        })
        .where(eq(monthlyContentPlans.id, planId))
        .returning();
      return NextResponse.json({ plan });
    }

    if (action === "LOG_FOLLOW_UP") {
      const nextStage =
        typeof body.reminderStage === "string" && body.reminderStage.trim()
          ? body.reminderStage.trim().toUpperCase()
          : existing.followUpCount === 0
            ? "PRIOR_24H"
            : "DUE_DATE";
      const [plan] = await db
        .update(monthlyContentPlans)
        .set({
          followUpCount: existing.followUpCount + 1,
          lastFollowUpAt: now,
          reminderStage: nextStage,
          updatedAt: now,
        })
        .where(eq(monthlyContentPlans.id, planId))
        .returning();
      return NextResponse.json({ plan });
    }

    if (action === "MARK_OVERDUE") {
      // 2027 Guide strict no-silence-is-approval rule: never auto-approve on silence.
      const [plan] = await db
        .update(monthlyContentPlans)
        .set({
          reminderStage: "OVERDUE",
          updatedAt: now,
        })
        .where(eq(monthlyContentPlans.id, planId))
        .returning();
      return NextResponse.json({ plan });
    }

    const exceptionNote =
      typeof body.writtenClientExceptionNote === "string" &&
      body.writtenClientExceptionNote.trim()
        ? body.writtenClientExceptionNote.trim()
        : "";
    if (!exceptionNote) {
      return NextResponse.json(
        { error: "writtenClientExceptionNote is required." },
        { status: 400 }
      );
    }

    const [plan] = await db
      .update(monthlyContentPlans)
      .set({
        writtenClientExceptionNote: exceptionNote,
        updatedAt: now,
      })
      .where(eq(monthlyContentPlans.id, planId))
      .returning();

    return NextResponse.json({ plan });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("PATCH /api/monthly-plans error:", error);
    return NextResponse.json(
      { error: "Failed to update monthly plan." },
      { status: 500 }
    );
  }
}
