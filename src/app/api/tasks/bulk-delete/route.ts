import { NextRequest, NextResponse } from "next/server";
import { count, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  calendarTasks,
  clients,
  finalOutApprovals,
  handoverRequests,
  issues,
  notifications,
  statusUpdates,
} from "@/db/schema";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";

function parseIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .map((id) => Number(id))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  );
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireActiveUser("ADMIN");

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const taskIds = parseIds((body as Record<string, unknown>).taskIds);
    if (taskIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one valid task ID to delete." },
        { status: 400 }
      );
    }

    const preview = (body as Record<string, unknown>).preview === true;

    const taskRows = await db
      .select({
        id: calendarTasks.id,
        title: calendarTasks.title,
        clientId: calendarTasks.clientId,
        clientName: clients.name,
        scheduleDate: calendarTasks.scheduleDate,
        executionStatus: calendarTasks.executionStatus,
        isPieceWork: calendarTasks.isPieceWork,
      })
      .from(calendarTasks)
      .innerJoin(clients, eq(calendarTasks.clientId, clients.id))
      .where(inArray(calendarTasks.id, taskIds));

    if (taskRows.length === 0) {
      return NextResponse.json(
        { error: "No matching tasks found for deletion." },
        { status: 404 }
      );
    }

    const foundIds = taskRows.map((t) => t.id);

    const [
      approvalCountRows,
      statusUpdateCountRows,
      handoverCountRows,
      issueCountRows,
      notificationCountRows,
    ] = await Promise.all([
      db
        .select({ value: count() })
        .from(finalOutApprovals)
        .where(inArray(finalOutApprovals.taskId, foundIds)),
      db
        .select({ value: count() })
        .from(statusUpdates)
        .where(inArray(statusUpdates.taskId, foundIds)),
      db
        .select({ value: count() })
        .from(handoverRequests)
        .where(inArray(handoverRequests.taskId, foundIds)),
      db
        .select({ value: count() })
        .from(issues)
        .where(inArray(issues.taskId, foundIds)),
      db
        .select({ value: count() })
        .from(notifications)
        .where(inArray(notifications.taskId, foundIds)),
    ]);

    const summary = {
      taskCount: taskRows.length,
      approvalsCount: approvalCountRows[0]?.value ?? 0,
      statusUpdatesCount: statusUpdateCountRows[0]?.value ?? 0,
      handoversCount: handoverCountRows[0]?.value ?? 0,
      unlinkedIssuesCount: issueCountRows[0]?.value ?? 0,
      notificationsCount: notificationCountRows[0]?.value ?? 0,
    };

    const entities = taskRows.map((t) => ({
      ...t,
      scheduleDate: String(t.scheduleDate).slice(0, 10),
    }));

    if (preview) {
      return NextResponse.json({
        preview: true,
        tasks: entities,
        summary,
      });
    }

    const deletedRows = await db.transaction(async (tx) => {
      // Clear prerequisiteTaskId pointers referencing tasks being deleted
      await tx
        .update(calendarTasks)
        .set({ prerequisiteTaskId: null })
        .where(inArray(calendarTasks.prerequisiteTaskId, foundIds));

      return tx
        .delete(calendarTasks)
        .where(inArray(calendarTasks.id, foundIds))
        .returning({ id: calendarTasks.id, title: calendarTasks.title });
    });

    const auditSummary = {
      action: "BULK_HARD_DELETE_TASKS",
      at: new Date().toISOString(),
      actorUsername: admin.username,
      deletedCount: deletedRows.length,
      deletedIds: deletedRows.map((d) => d.id),
      deletedTitles: deletedRows.map((d) => d.title),
      cascaded: summary,
    };
    console.info("[AUDIT] Bulk task hard-delete:", JSON.stringify(auditSummary));

    return NextResponse.json({
      deletedIds: auditSummary.deletedIds,
      deletedCount: auditSummary.deletedCount,
      tasks: entities,
      summary,
      auditSummary,
    });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("POST /api/tasks/bulk-delete error:", error);
    return NextResponse.json(
      { error: "Failed to bulk delete tasks." },
      { status: 500 }
    );
  }
}
