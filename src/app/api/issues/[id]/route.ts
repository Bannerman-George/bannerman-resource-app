import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { issues } from "@/db/schema";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";

const VALID_ISSUE_STATUS = new Set(["OPEN", "IN_PROGRESS", "RESOLVED"]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireActiveUser("ADMIN");
    const { id } = await context.params;
    const issueId = Number(id);

    if (!Number.isInteger(issueId) || issueId <= 0) {
      return NextResponse.json({ error: "Invalid issue ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const nextStatus =
      typeof body.status === "string" ? body.status.trim() : "";
    if (!VALID_ISSUE_STATUS.has(nextStatus)) {
      return NextResponse.json(
        { error: "Invalid issue status." },
        { status: 400 }
      );
    }

    const resolutionRemarks =
      typeof body.resolutionRemarks === "string" && body.resolutionRemarks.trim()
        ? body.resolutionRemarks.trim()
        : null;

    const [updated] = await db
      .update(issues)
      .set({
        status: nextStatus as typeof issues.$inferInsert.status,
        resolutionRemarks,
        ...(nextStatus === "RESOLVED"
          ? { resolvedBy: admin.id, resolvedAt: new Date() }
          : {}),
      })
      .where(eq(issues.id, issueId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Issue not found." }, { status: 404 });
    }

    return NextResponse.json({ issue: updated });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("PATCH /api/issues/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update issue." },
      { status: 500 }
    );
  }
}