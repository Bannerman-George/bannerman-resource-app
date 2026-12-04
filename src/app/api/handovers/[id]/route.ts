import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, handoverRequests } from "@/db/schema";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireActiveUser("ADMIN");
    const { id } = await context.params;
    const handoverId = Number(id);

    if (!Number.isInteger(handoverId) || handoverId <= 0) {
      return NextResponse.json(
        { error: "Invalid handover ID." },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const decision = typeof body.status === "string" ? body.status.trim() : "";
    if (decision !== "APPROVED" && decision !== "REJECTED") {
      return NextResponse.json(
        { error: "status must be APPROVED or REJECTED." },
        { status: 400 }
      );
    }

    const decisionRemarks =
      typeof body.decisionRemarks === "string" && body.decisionRemarks.trim()
        ? body.decisionRemarks.trim()
        : null;

    const [existing] = await db
      .select()
      .from(handoverRequests)
      .where(eq(handoverRequests.id, handoverId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Handover request not found." },
        { status: 404 }
      );
    }

    const [updated] = await db
      .update(handoverRequests)
      .set({
        status: decision,
        decisionRemarks,
        decidedBy: admin.id,
        decidedAt: new Date(),
      })
      .where(eq(handoverRequests.id, handoverId))
      .returning();

    if (decision === "APPROVED" && existing.targetUserId) {
      await db
        .update(calendarTasks)
        .set({
          assignedUserId: existing.targetUserId,
          updatedAt: new Date(),
        })
        .where(eq(calendarTasks.id, existing.taskId));
    }

    return NextResponse.json({ handover: updated });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("PATCH /api/handovers/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to decide handover request." },
      { status: 500 }
    );
  }
}