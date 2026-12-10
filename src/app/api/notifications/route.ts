import { NextRequest, NextResponse, connection } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { calendarTasks, clients, notifications, users } from "@/db/schema";
import { canAccessClientId, getInternalScope } from "@/lib/internal-scope";
import { AuthGuardError, requireInternalUser } from "@/lib/session-guard";

export async function GET() {
  await connection();

  try {
    const actor = await requireInternalUser();
    const scope = await getInternalScope(actor);
    const actorUser = alias(users, "actor_user");

    const rows = await db
      .select({
        id: notifications.id,
        recipientUserId: notifications.recipientUserId,
        actorUserId: notifications.actorUserId,
        actorUsername: actorUser.username,
        clientId: notifications.clientId,
        clientName: clients.name,
        taskId: notifications.taskId,
        taskTitle: calendarTasks.title,
        type: notifications.type,
        title: notifications.title,
        message: notifications.message,
        linkHref: notifications.linkHref,
        isRead: notifications.isRead,
        readAt: notifications.readAt,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .leftJoin(actorUser, eq(notifications.actorUserId, actorUser.id))
      .leftJoin(clients, eq(notifications.clientId, clients.id))
      .leftJoin(calendarTasks, eq(notifications.taskId, calendarTasks.id))
      .where(eq(notifications.recipientUserId, actor.id))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(50);

    // Strictly enforce clientId scope for non-admin staff
    const scopedRows = rows.filter(
      (n) =>
        scope.isAdmin ||
        n.clientId === null ||
        canAccessClientId(scope, n.clientId)
    );

    const serialized = scopedRows.map((r) => ({
      ...r,
      readAt: r.readAt ? r.readAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    }));

    const unreadCount = serialized.filter((n) => !n.isRead).length;

    return NextResponse.json({
      notifications: serialized,
      unreadCount,
    });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("GET /api/notifications error:", error);
    return NextResponse.json(
      { error: "Failed to load notifications." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const actor = await requireInternalUser();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const now = new Date();
    if (body.action === "MARK_ALL_READ") {
      await db
        .update(notifications)
        .set({ isRead: true, readAt: now })
        .where(
          and(
            eq(notifications.recipientUserId, actor.id),
            eq(notifications.isRead, false)
          )
        );
      return NextResponse.json({ success: true });
    }

    if (body.action === "MARK_READ") {
      const notifId = Number(body.id);
      if (!Number.isInteger(notifId) || notifId <= 0) {
        return NextResponse.json(
          { error: "Valid notification id is required." },
          { status: 400 }
        );
      }

      const [updated] = await db
        .update(notifications)
        .set({ isRead: true, readAt: now })
        .where(
          and(
            eq(notifications.id, notifId),
            eq(notifications.recipientUserId, actor.id)
          )
        )
        .returning({ id: notifications.id, isRead: notifications.isRead });

      if (!updated) {
        return NextResponse.json(
          { error: "Notification not found." },
          { status: 404 }
        );
      }

      return NextResponse.json({ notification: updated });
    }

    return NextResponse.json(
      { error: "action must be MARK_READ or MARK_ALL_READ." },
      { status: 400 }
    );
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("PATCH /api/notifications error:", error);
    return NextResponse.json(
      { error: "Failed to update notifications." },
      { status: 500 }
    );
  }
}
