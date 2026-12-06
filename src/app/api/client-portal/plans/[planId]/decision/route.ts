import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { monthlyContentPlans } from "@/db/schema";
import { AuthGuardError, requireClientTenant } from "@/lib/session-guard";

type DecisionPayload = {
  decision?: "APPROVED" | "CHANGES_REQUESTED";
  feedback?: string;
};

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ planId: string }> }
) {
  try {
    const tenant = await requireClientTenant();
    const { planId: rawPlanId } = await context.params;
    const planId = Number(rawPlanId);

    if (!Number.isInteger(planId) || planId <= 0) {
      return NextResponse.json({ error: "Invalid plan ID." }, { status: 400 });
    }

    const body = (await req.json().catch(() => ({}))) as DecisionPayload;
    if (body.decision !== "APPROVED" && body.decision !== "CHANGES_REQUESTED") {
      return NextResponse.json(
        { error: "Decision must be APPROVED or CHANGES_REQUESTED." },
        { status: 400 }
      );
    }

    const trimmedFeedback =
      typeof body.feedback === "string" ? body.feedback.trim() : "";

    if (body.decision === "CHANGES_REQUESTED" && !trimmedFeedback) {
      return NextResponse.json(
        { error: "Please include feedback when requesting changes." },
        { status: 400 }
      );
    }

    const [existingPlan] = await db
      .select()
      .from(monthlyContentPlans)
      .where(
        and(
          eq(monthlyContentPlans.id, planId),
          eq(monthlyContentPlans.clientId, tenant.clientId)
        )
      )
      .limit(1);

    if (!existingPlan) {
      return NextResponse.json(
        { error: "Content plan not found for your workspace." },
        { status: 404 }
      );
    }

    if (!existingPlan.isAdminVerified) {
      return NextResponse.json(
        {
          error:
            "Content plan must be verified by an Admin before client review.",
        },
        { status: 403 }
      );
    }

    const now = new Date();
    const isApproved = body.decision === "APPROVED";
    const nextRevisionCount = isApproved
      ? existingPlan.revisionCount
      : existingPlan.revisionCount + 1;
    const nextVersionNumber = isApproved
      ? existingPlan.versionNumber
      : existingPlan.versionNumber + 1;
    const overRevisionLimit =
      !isApproved &&
      nextRevisionCount > tenant.productionPolicy.includedRevisionRounds;

    const [updatedPlan] = await db
      .update(monthlyContentPlans)
      .set({
        status: isApproved ? "APPROVED" : "CHANGES_REQUESTED",
        isAdminVerified: isApproved,
        clientFeedback: isApproved
          ? trimmedFeedback || existingPlan.clientFeedback
          : trimmedFeedback,
        approvedByUserId: isApproved ? tenant.userId : null,
        approvedAt: isApproved ? now : null,
        noResponseAdvancedAt: null,
        revisionCount: nextRevisionCount,
        versionNumber: nextVersionNumber,
        reminderStage: isApproved ? "NONE" : existingPlan.reminderStage,
        updatedAt: now,
      })
      .where(
        and(
          eq(monthlyContentPlans.id, planId),
          eq(monthlyContentPlans.clientId, tenant.clientId)
        )
      )
      .returning();

    return NextResponse.json({
      plan: updatedPlan,
      revisionCount: nextRevisionCount,
      includedRevisionRounds: tenant.productionPolicy.includedRevisionRounds,
      overRevisionLimit,
    });
  } catch (err) {
    if (err instanceof AuthGuardError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to update plan approval status." },
      { status: 500 }
    );
  }
}