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
        status: monthlyContentPlans.status,
        overviewNotes: monthlyContentPlans.overviewNotes,
        clientFeedback: monthlyContentPlans.clientFeedback,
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
    const approvalDueAt = isSubmittedForApproval
      ? new Date(now.getTime() + policy.approvalWindowHours * 3600_000)
      : null;

    let plan;
    if (existing) {
      [plan] = await db
        .update(monthlyContentPlans)
        .set({
          overviewNotes: overviewNotes ?? existing.overviewNotes,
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
    if (action !== "LOG_FOLLOW_UP" && action !== "ADVANCE_NO_RESPONSE") {
      return NextResponse.json(
        { error: "action must be LOG_FOLLOW_UP or ADVANCE_NO_RESPONSE." },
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
    if (action === "LOG_FOLLOW_UP") {
      const [plan] = await db
        .update(monthlyContentPlans)
        .set({
          followUpCount: existing.followUpCount + 1,
          lastFollowUpAt: now,
          updatedAt: now,
        })
        .where(eq(monthlyContentPlans.id, planId))
        .returning();
      return NextResponse.json({ plan });
    }

    if (existing.status !== "PENDING_APPROVAL") {
      return NextResponse.json(
        { error: "Only pending monthly plans can be advanced for continuity." },
        { status: 400 }
      );
    }

    const windowElapsed =
      existing.approvalDueAt !== null && existing.approvalDueAt <= now;
    if (existing.followUpCount === 0 && !windowElapsed) {
      return NextResponse.json(
        {
          error:
            "Log at least one follow-up or wait until the 1-day approval window elapses first.",
        },
        { status: 400 }
      );
    }

    const [plan] = await db
      .update(monthlyContentPlans)
      .set({
        status: "APPROVED",
        approvedByUserId: admin.id,
        approvedAt: now,
        noResponseAdvancedAt: now,
        clientFeedback:
          existing.clientFeedback ||
          "Advanced by Admin for workflow continuity after 1-day approval window & follow-up.",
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
