import { NextRequest, NextResponse, connection } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, clients, issues, users } from "@/db/schema";
import { canAccessClientId, getInternalScope } from "@/lib/internal-scope";
import { AuthGuardError, requireInternalUser } from "@/lib/session-guard";

export async function GET() {
  await connection();

  try {
    const actor = await requireInternalUser();
    const scope = await getInternalScope(actor);

    if (!scope.isAdmin && (scope.accessibleClientIds ?? []).length === 0) {
      return NextResponse.json({ issues: [] });
    }

    const rows = await db
      .select({
        id: issues.id,
        clientId: issues.clientId,
        clientName: clients.name,
        taskId: issues.taskId,
        taskTitle: calendarTasks.title,
        raisedBy: issues.raisedBy,
        raisedByUsername: users.username,
        title: issues.title,
        remarks: issues.remarks,
        status: issues.status,
        resolutionRemarks: issues.resolutionRemarks,
        createdAt: issues.createdAt,
        resolvedAt: issues.resolvedAt,
      })
      .from(issues)
      .innerJoin(clients, eq(issues.clientId, clients.id))
      .innerJoin(users, eq(issues.raisedBy, users.id))
      .leftJoin(calendarTasks, eq(issues.taskId, calendarTasks.id))
      .where(
        scope.isAdmin
          ? undefined
          : inArray(issues.clientId, scope.accessibleClientIds!)
      )
      .orderBy(desc(issues.id));

    return NextResponse.json({ issues: rows });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/issues error:", error);
    return NextResponse.json(
      { error: "Failed to load issues." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireInternalUser();

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const clientId = Number(body.clientId);
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const remarks = typeof body.remarks === "string" ? body.remarks.trim() : "";
    const taskId =
      body.taskId !== undefined && body.taskId !== null && body.taskId !== ""
        ? Number(body.taskId)
        : null;

    if (!Number.isInteger(clientId) || clientId <= 0) {
      return NextResponse.json({ error: "Valid clientId is required." }, { status: 400 });
    }
    if (!title) {
      return NextResponse.json({ error: "Issue title is required." }, { status: 400 });
    }
    if (!remarks) {
      return NextResponse.json({ error: "Issue remarks are required." }, { status: 400 });
    }

    const [clientRow] = await db
      .select({ id: clients.id })
      .from(clients)
      .where(eq(clients.id, clientId))
      .limit(1);
    if (!clientRow) {
      return NextResponse.json({ error: "Client not found." }, { status: 404 });
    }

    const scope = await getInternalScope(actor);
    if (!canAccessClientId(scope, clientId)) {
      return NextResponse.json(
        { error: "Forbidden: You are not assigned to this client." },
        { status: 403 }
      );
    }

    const [created] = await db
      .insert(issues)
      .values({
        clientId,
        taskId: taskId && Number.isInteger(taskId) && taskId > 0 ? taskId : null,
        raisedBy: actor.id,
        title,
        remarks,
        status: "OPEN",
      })
      .returning();

    return NextResponse.json({ issue: created }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/issues error:", error);
    return NextResponse.json(
      { error: "Failed to raise issue." },
      { status: 500 }
    );
  }
}
