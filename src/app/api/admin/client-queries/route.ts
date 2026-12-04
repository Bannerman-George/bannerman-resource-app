import { NextResponse, connection } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clientQueries, clients } from "@/db/schema";
import { getInternalScope } from "@/lib/internal-scope";
import { AuthGuardError, requireInternalUser } from "@/lib/session-guard";

export async function GET() {
  await connection();

  try {
    const actor = await requireInternalUser();
    const scope = await getInternalScope(actor);

    if (!scope.isAdmin && (scope.accessibleClientIds ?? []).length === 0) {
      return NextResponse.json({ queries: [] });
    }

    const rows = await db
      .select({
        id: clientQueries.id,
        clientId: clientQueries.clientId,
        clientName: clients.name,
        planId: clientQueries.planId,
        contentItemId: clientQueries.contentItemId,
        subject: clientQueries.subject,
        message: clientQueries.message,
        status: clientQueries.status,
        adminReply: clientQueries.adminReply,
        repliedAt: clientQueries.repliedAt,
        createdAt: clientQueries.createdAt,
      })
      .from(clientQueries)
      .innerJoin(clients, eq(clientQueries.clientId, clients.id))
      .where(
        scope.isAdmin
          ? undefined
          : inArray(clientQueries.clientId, scope.accessibleClientIds!)
      )
      .orderBy(desc(clientQueries.createdAt));

    return NextResponse.json({ queries: rows });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/admin/client-queries error:", error);
    return NextResponse.json(
      { error: "Failed to load client queries." },
      { status: 500 }
    );
  }
}
