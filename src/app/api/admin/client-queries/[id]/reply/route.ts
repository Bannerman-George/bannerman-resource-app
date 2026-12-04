import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clientQueries } from "@/db/schema";
import { canAccessClientId, getInternalScope } from "@/lib/internal-scope";
import { AuthGuardError, requireInternalUser } from "@/lib/session-guard";

const VALID_STATUSES = new Set(["OPEN", "IN_REVIEW", "RESOLVED"]);

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireInternalUser();

    const { id } = await context.params;
    const queryId = Number(id);
    if (!Number.isInteger(queryId) || queryId <= 0) {
      return NextResponse.json({ error: "Invalid query ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const replyText =
      typeof body?.reply === "string" ? body.reply.trim() : "";
    const nextStatus =
      typeof body?.status === "string" && VALID_STATUSES.has(body.status)
        ? (body.status as "OPEN" | "IN_REVIEW" | "RESOLVED")
        : "RESOLVED";

    if (!replyText && body?.status === undefined) {
      return NextResponse.json(
        { error: "Provide a reply message or status." },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select({ id: clientQueries.id, clientId: clientQueries.clientId })
      .from(clientQueries)
      .where(eq(clientQueries.id, queryId))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Query not found." }, { status: 404 });
    }

    const scope = await getInternalScope(actor);
    if (!canAccessClientId(scope, existing.clientId)) {
      return NextResponse.json(
        { error: "Forbidden: You are not assigned to this client." },
        { status: 403 }
      );
    }

    const [updated] = await db
      .update(clientQueries)
      .set({
        ...(replyText
          ? {
              adminReply: replyText,
              repliedByUserId: actor.id,
              repliedAt: new Date(),
            }
          : {}),
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(clientQueries.id, queryId))
      .returning();

    return NextResponse.json({ query: updated });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/admin/client-queries/[id]/reply error:", error);
    return NextResponse.json(
      { error: "Failed to update query." },
      { status: 500 }
    );
  }
}
