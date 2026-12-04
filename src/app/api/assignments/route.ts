import { NextRequest, NextResponse, connection } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientAssignments, clients, users } from "@/db/schema";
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
        { error: "Invalid clientId query parameter." },
        { status: 400 }
      );
    }

    const conditions = [];
    if (actor.role !== "ADMIN") {
      conditions.push(eq(clientAssignments.userId, actor.id));
      conditions.push(eq(clients.isArchived, false));
    }
    if (clientIdFilter) {
      conditions.push(eq(clientAssignments.clientId, clientIdFilter));
    }

    const rows = await db
      .select({
        id: clientAssignments.id,
        clientId: clientAssignments.clientId,
        clientName: clients.name,
        timelineLabel: clients.timelineLabel,
        userId: clientAssignments.userId,
        username: users.username,
        userRole: users.role,
        accountStatus: users.accountStatus,
        assignedBy: clientAssignments.assignedBy,
        createdAt: clientAssignments.createdAt,
      })
      .from(clientAssignments)
      .innerJoin(clients, eq(clientAssignments.clientId, clients.id))
      .innerJoin(users, eq(clientAssignments.userId, users.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(clientAssignments.id));

    return NextResponse.json({ assignments: rows });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/assignments error:", error);
    return NextResponse.json(
      { error: "Failed to load assignments." },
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
    const userId = Number(body.userId);

    if (!Number.isInteger(clientId) || clientId <= 0) {
      return NextResponse.json({ error: "Valid clientId is required." }, { status: 400 });
    }
    if (!Number.isInteger(userId) || userId <= 0) {
      return NextResponse.json({ error: "Valid userId is required." }, { status: 400 });
    }

    const [clientRow] = await db
      .select({ id: clients.id })
      .from(clients)
      .where(eq(clients.id, clientId))
      .limit(1);
    if (!clientRow) {
      return NextResponse.json({ error: "Client not found." }, { status: 404 });
    }

    const [userRow] = await db
      .select({
        id: users.id,
        username: users.username,
        role: users.role,
        accountStatus: users.accountStatus,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!userRow) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }
    if (userRow.accountStatus !== "ACTIVE" || userRow.role === "CLIENT") {
      return NextResponse.json(
        { error: "Only ACTIVE internal staff can be assigned to clients." },
        { status: 400 }
      );
    }

    await db
      .insert(clientAssignments)
      .values({
        clientId,
        userId,
        assignedBy: admin.id,
      })
      .onConflictDoNothing();

    const [assignment] = await db
      .select()
      .from(clientAssignments)
      .where(
        and(
          eq(clientAssignments.clientId, clientId),
          eq(clientAssignments.userId, userId)
        )
      )
      .limit(1);

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/assignments error:", error);
    return NextResponse.json(
      { error: "Failed to create assignment." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    await requireActiveUser("ADMIN");

    const idParam = request.nextUrl.searchParams.get("id");
    const assignmentId = idParam ? Number(idParam) : NaN;

    if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
      return NextResponse.json(
        { error: "Valid assignment id query parameter is required." },
        { status: 400 }
      );
    }

    const [deleted] = await db
      .delete(clientAssignments)
      .where(eq(clientAssignments.id, assignmentId))
      .returning({ id: clientAssignments.id });

    if (!deleted) {
      return NextResponse.json(
        { error: "Assignment not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deletedId: deleted.id });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("DELETE /api/assignments error:", error);
    return NextResponse.json(
      { error: "Failed to remove assignment." },
      { status: 500 }
    );
  }
}
