import { eq, inArray, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, clientAssignments } from "@/db/schema";
import {
  getRequiredRoleForTask,
  normalizeEmployeeRoleScopes,
  type EmployeeRoleScope,
} from "@/lib/content-rollout";
import type { ActiveSessionUser } from "@/lib/session-guard";

export interface InternalScope {
  isAdmin: boolean;
  /** Client IDs explicitly assigned via client_assignments. null for ADMIN (unrestricted). */
  assignmentClientIds: number[] | null;
  /** Union of assignmentClientIds and clientIds of calendarTasks directly assigned to this user. null for ADMIN. */
  accessibleClientIds: number[] | null;
}

/**
 * Resolves consistent data-access scope for internal staff (ADMIN or USER).
 * A USER can access:
 *  - Any client/task linked via client_assignments for their userId, AND
 *  - Any task where calendarTasks.assignedUserId === userId (plus its parent client).
 */
export async function getInternalScope(
  actor: ActiveSessionUser & { role: "ADMIN" | "USER" }
): Promise<InternalScope> {
  if (actor.role === "ADMIN") {
    return {
      isAdmin: true,
      assignmentClientIds: null,
      accessibleClientIds: null,
    };
  }

  const [assignmentRows, directTaskClientRows] = await Promise.all([
    db
      .select({ clientId: clientAssignments.clientId })
      .from(clientAssignments)
      .where(eq(clientAssignments.userId, actor.id)),
    db
      .selectDistinct({ clientId: calendarTasks.clientId })
      .from(calendarTasks)
      .where(eq(calendarTasks.assignedUserId, actor.id)),
  ]);

  const assignmentClientIds = Array.from(
    new Set(assignmentRows.map((row) => row.clientId))
  );
  const accessibleClientIds = Array.from(
    new Set([
      ...assignmentClientIds,
      ...directTaskClientRows.map((row) => row.clientId),
    ])
  );

  return {
    isAdmin: false,
    assignmentClientIds,
    accessibleClientIds,
  };
}

/**
 * Builds the Drizzle WHERE condition for calendarTasks visible to the actor.
 * Returns undefined for ADMIN (all tasks).
 */
export function buildTaskAccessCondition(
  actorId: number,
  scope: InternalScope
): SQL | undefined {
  if (scope.isAdmin) return undefined;

  const assignedClients = scope.assignmentClientIds ?? [];
  if (assignedClients.length > 0) {
    return or(
      inArray(calendarTasks.clientId, assignedClients),
      eq(calendarTasks.assignedUserId, actorId)
    );
  }
  return eq(calendarTasks.assignedUserId, actorId);
}

/**
 * Checks whether an internal actor can access/act on a specific task.
 */
export function canAccessTaskRecord(
  actorId: number,
  scope: InternalScope,
  task: { clientId: number; assignedUserId: number | null }
): boolean {
  if (scope.isAdmin) return true;
  if (task.assignedUserId === actorId) return true;
  return (scope.assignmentClientIds ?? []).includes(task.clientId);
}

/**
 * Checks whether an internal actor can access/act on a specific client.
 */
export function canAccessClientId(
  scope: InternalScope,
  clientId: number
): boolean {
  if (scope.isAdmin) return true;
  return (scope.accessibleClientIds ?? []).includes(clientId);
}

/**
 * Filters and deduplicates calendar tasks for a staff user's calendar/feed:
 * - Admin sees all passed tasks across active companies.
 * - Staff sees tasks directly assigned to them (assignedUserId === actorId) OR
 *   tasks within their assigned client scope whose requiredRole matches one of their
 *   assigned multi-role scopes, deduplicated by task ID.
 */
export function filterTasksForStaffCalendar<
  T extends {
    id: number;
    assignedUserId: number | null;
    requiredRole?: string | null;
    stageKey?: string | null;
    operationalTrack?: string | null;
    contentType?: string | null;
    cadenceSlot?: string | null;
    approverRole?: string | null;
    title?: string | null;
    productionCategory?: string | null;
    isPieceWork?: boolean | null;
  },
>(
  rows: readonly T[],
  actor: Pick<ActiveSessionUser, "id" | "role" | "roleScopes" | "staffTrack">
): T[] {
  if (actor.role === "ADMIN") {
    const seen = new Set<number>();
    const out: T[] = [];
    for (const row of rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      out.push(row);
    }
    return out;
  }

  const userScopes = new Set<EmployeeRoleScope>(
    actor.roleScopes ??
      normalizeEmployeeRoleScopes(undefined, actor.staffTrack)
  );

  const seen = new Set<number>();
  const filtered: T[] = [];
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    const isDirectAssignee = row.assignedUserId === actor.id;
    const taskRole = getRequiredRoleForTask(row);
    const matchesMultiRole =
      row.assignedUserId === null && userScopes.has(taskRole);

    // If assigned to this user directly OR matches one of the staff user's multi-role scopes
    // (when unassigned or within their client scope and not exclusively assigned to a different staff user)
    if (isDirectAssignee || matchesMultiRole) {
      seen.add(row.id);
      filtered.push(row);
    }
  }
  return filtered;
}
