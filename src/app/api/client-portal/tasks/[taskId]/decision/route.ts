import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks } from "@/db/schema";
import { AuthGuardError, requireClientTenant } from "@/lib/session-guard";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ taskId: string }> }
) {
  try {
    const tenant = await requireClientTenant();
    const { taskId: rawTaskId } = await context.params;
    const taskId = Number(rawTaskId);

    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
    }

    const [existing] = await db
      .select({
        id: calendarTasks.id,
        isPieceWork: calendarTasks.isPieceWork,
        productionCategory: calendarTasks.productionCategory,
      })
      .from(calendarTasks)
      .where(
        and(
          eq(calendarTasks.id, taskId),
          eq(calendarTasks.clientId, tenant.clientId),
          eq(calendarTasks.isClientVisible, true),
          eq(calendarTasks.isPieceWork, false)
        )
      )
      .limit(1);

    if (
      !existing ||
      existing.isPieceWork ||
      existing.productionCategory === "PIECE_WORK"
    ) {
      return NextResponse.json(
        { error: "Deliverable not found in your workspace." },
        { status: 404 }
      );
    }

    // End-Client final approval gate disabled: internal Admin/lead review handles sign-off
    // so client delays never block production continuity.
    return NextResponse.json(
      {
        error:
          "Final deliverable approval is managed internally by Admin & production leads. Client portal final approval gates are disabled.",
      },
      { status: 403 }
    );
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/client-portal/tasks/[taskId]/decision error:", error);
    return NextResponse.json(
      { error: "Deliverable approval actions are disabled in the client portal." },
      { status: 500 }
    );
  }
}
