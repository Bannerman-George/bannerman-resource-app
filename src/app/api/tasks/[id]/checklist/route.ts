import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks } from "@/db/schema";
import {
  DEFAULT_CONTENT_PREP_SUBACTIVITIES,
  type SubActivityItem,
} from "@/lib/content-rollout";
import { canAccessTaskRecord, getInternalScope } from "@/lib/internal-scope";
import { AuthGuardError, requireInternalUser } from "@/lib/session-guard";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireInternalUser();
    const { id } = await context.params;
    const taskId = Number(id);

    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const [existing] = await db
      .select({
        id: calendarTasks.id,
        clientId: calendarTasks.clientId,
        assignedUserId: calendarTasks.assignedUserId,
        subActivities: calendarTasks.subActivities,
      })
      .from(calendarTasks)
      .where(eq(calendarTasks.id, taskId))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    const scope = await getInternalScope(actor);
    if (!canAccessTaskRecord(actor.id, scope, existing)) {
      return NextResponse.json(
        { error: "Forbidden: You are not assigned to this task." },
        { status: 403 }
      );
    }

    const currentList: SubActivityItem[] =
      Array.isArray(existing.subActivities) && existing.subActivities.length > 0
        ? existing.subActivities
        : DEFAULT_CONTENT_PREP_SUBACTIVITIES.map((a) => ({ ...a }));

    let nextList: SubActivityItem[];
    if (Array.isArray(body.subActivities)) {
      nextList = body.subActivities.filter(
        (item: unknown): item is SubActivityItem =>
          Boolean(
            item &&
              typeof item === "object" &&
              typeof (item as SubActivityItem).key === "string" &&
              typeof (item as SubActivityItem).label === "string"
          )
      );
    } else if (typeof body.key === "string" && typeof body.done === "boolean") {
      const nowIso = new Date().toISOString();
      nextList = currentList.map((item) =>
        item.key === body.key
          ? { ...item, done: body.done, updatedAt: nowIso }
          : item
      );
    } else if (typeof body.addLabel === "string" && body.addLabel.trim()) {
      const label = body.addLabel.trim();
      const key = `${label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")}_${Date.now()}`;
      nextList = [
        ...currentList,
        { key, label, done: false, updatedAt: new Date().toISOString() },
      ];
    } else {
      return NextResponse.json(
        { error: "Provide key/done, addLabel, or subActivities array." },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(calendarTasks)
      .set({
        subActivities: nextList,
        updatedAt: new Date(),
      })
      .where(eq(calendarTasks.id, taskId))
      .returning();

    return NextResponse.json({ task: updated });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("PATCH /api/tasks/[id]/checklist error:", error);
    return NextResponse.json(
      { error: "Failed to update checklist." },
      { status: 500 }
    );
  }
}
