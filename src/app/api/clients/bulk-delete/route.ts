import { NextRequest, NextResponse } from "next/server";
import { count, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  calendarTasks,
  clientAssignments,
  clientQueries,
  clients,
  clientWorkflowStages,
  contentItems,
  monthlyContentPlans,
  users,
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

    const clientIds = parseIds((body as Record<string, unknown>).clientIds);
    if (clientIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one valid client ID to delete." },
        { status: 400 }
      );
    }

    const preview = (body as Record<string, unknown>).preview === true;

    const clientRows = await db
      .select({
        id: clients.id,
        name: clients.name,
        timelineLabel: clients.timelineLabel,
        planTier: clients.planTier,
      })
      .from(clients)
      .where(inArray(clients.id, clientIds));

    if (clientRows.length === 0) {
      return NextResponse.json(
        { error: "No matching clients found for deletion." },
        { status: 404 }
      );
    }

    const foundIds = clientRows.map((c) => c.id);

    const [
      taskRows,
      planRows,
      itemRows,
      stageRows,
      assignmentRows,
      queryRows,
      portalUserRows,
    ] = await Promise.all([
      db
        .select({ clientId: calendarTasks.clientId, value: count() })
        .from(calendarTasks)
        .where(inArray(calendarTasks.clientId, foundIds))
        .groupBy(calendarTasks.clientId),
      db
        .select({ clientId: monthlyContentPlans.clientId, value: count() })
        .from(monthlyContentPlans)
        .where(inArray(monthlyContentPlans.clientId, foundIds))
        .groupBy(monthlyContentPlans.clientId),
      db
        .select({ clientId: contentItems.clientId, value: count() })
        .from(contentItems)
        .where(inArray(contentItems.clientId, foundIds))
        .groupBy(contentItems.clientId),
      db
        .select({ clientId: clientWorkflowStages.clientId, value: count() })
        .from(clientWorkflowStages)
        .where(inArray(clientWorkflowStages.clientId, foundIds))
        .groupBy(clientWorkflowStages.clientId),
      db
        .select({ clientId: clientAssignments.clientId, value: count() })
        .from(clientAssignments)
        .where(inArray(clientAssignments.clientId, foundIds))
        .groupBy(clientAssignments.clientId),
      db
        .select({ clientId: clientQueries.clientId, value: count() })
        .from(clientQueries)
        .where(inArray(clientQueries.clientId, foundIds))
        .groupBy(clientQueries.clientId),
      db
        .select({ clientId: users.clientId, value: count() })
        .from(users)
        .where(inArray(users.clientId, foundIds))
        .groupBy(users.clientId),
    ]);

    const mapCounts = (
      rows: Array<{ clientId: number | null; value: number }>
    ) => {
      const m = new Map<number, number>();
      for (const r of rows) {
        if (r.clientId !== null) m.set(r.clientId, r.value);
      }
      return m;
    };

    const taskMap = mapCounts(taskRows);
    const planMap = mapCounts(planRows);
    const itemMap = mapCounts(itemRows);
    const stageMap = mapCounts(stageRows);
    const assignmentMap = mapCounts(assignmentRows);
    const queryMap = mapCounts(queryRows);
    const userMap = mapCounts(portalUserRows);

    const affectedClients = clientRows.map((c) => ({
      id: c.id,
      name: c.name,
      timelineLabel: c.timelineLabel,
      planTier: c.planTier,
      cascadedCounts: {
        tasks: taskMap.get(c.id) ?? 0,
        monthlyPlans: planMap.get(c.id) ?? 0,
        contentItems: itemMap.get(c.id) ?? 0,
        workflowStages: stageMap.get(c.id) ?? 0,
        assignments: assignmentMap.get(c.id) ?? 0,
        queries: queryMap.get(c.id) ?? 0,
        portalUsersRevoked: userMap.get(c.id) ?? 0,
      },
    }));

    const totals = affectedClients.reduce(
      (acc, c) => ({
        clients: acc.clients + 1,
        tasks: acc.tasks + c.cascadedCounts.tasks,
        monthlyPlans: acc.monthlyPlans + c.cascadedCounts.monthlyPlans,
        contentItems: acc.contentItems + c.cascadedCounts.contentItems,
        workflowStages: acc.workflowStages + c.cascadedCounts.workflowStages,
        assignments: acc.assignments + c.cascadedCounts.assignments,
        queries: acc.queries + c.cascadedCounts.queries,
        portalUsersRevoked:
          acc.portalUsersRevoked + c.cascadedCounts.portalUsersRevoked,
      }),
      {
        clients: 0,
        tasks: 0,
        monthlyPlans: 0,
        contentItems: 0,
        workflowStages: 0,
        assignments: 0,
        queries: 0,
        portalUsersRevoked: 0,
      }
    );

    if (preview) {
      return NextResponse.json({
        preview: true,
        clients: affectedClients,
        totals,
      });
    }

    const deletedRows = await db.transaction(async (tx) => {
      // Unlink and revoke bound CLIENT users so onDelete: "restrict" never fails
      await tx
        .update(users)
        .set({
          clientId: null,
          accountStatus: "REMOVED",
          updatedAt: new Date(),
        })
        .where(inArray(users.clientId, foundIds));

      // Clear cross-client prerequisite pointers referencing tasks under deleted clients
      const clientTaskSubquery = tx
        .select({ id: calendarTasks.id })
        .from(calendarTasks)
        .where(inArray(calendarTasks.clientId, foundIds));

      await tx
        .update(calendarTasks)
        .set({ prerequisiteTaskId: null })
        .where(inArray(calendarTasks.prerequisiteTaskId, clientTaskSubquery));

      return tx
        .delete(clients)
        .where(inArray(clients.id, foundIds))
        .returning({ id: clients.id, name: clients.name });
    });

    const auditSummary = {
      action: "BULK_HARD_DELETE_CLIENTS",
      at: new Date().toISOString(),
      actorUsername: admin.username,
      deletedCount: deletedRows.length,
      deletedIds: deletedRows.map((d) => d.id),
      deletedNames: deletedRows.map((d) => d.name),
      totals,
    };
    console.info("[AUDIT] Bulk client hard-delete:", JSON.stringify(auditSummary));

    return NextResponse.json({
      deletedIds: auditSummary.deletedIds,
      deletedCount: auditSummary.deletedCount,
      clients: affectedClients,
      totals,
      auditSummary,
    });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("POST /api/clients/bulk-delete error:", error);
    return NextResponse.json(
      { error: "Failed to bulk delete clients." },
      { status: 500 }
    );
  }
}
