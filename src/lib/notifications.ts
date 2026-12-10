import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { clientAssignments, notifications, users } from "@/db/schema";
import {
  getRequiredRoleForTask,
  normalizeEmployeeRoleScopes,
} from "@/lib/content-rollout";

export type NotificationType =
  | "SENT_FOR_REVIEW"
  | "REVIEW_APPROVED"
  | "CHANGES_REQUESTED"
  | "TASK_STATUS_UPDATED";

/**
 * Alerts all active ADMIN users when a task or Final Out is moved to SENT_FOR_REVIEW.
 */
export async function notifyAdminsForTaskReview(params: {
  actorId: number;
  actorUsername: string;
  clientId: number;
  clientName?: string | null;
  taskId: number;
  taskTitle: string;
  remarks?: string | null;
}): Promise<void> {
  const adminRows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.accountStatus, "ACTIVE"), eq(users.role, "ADMIN")));

  if (adminRows.length === 0) return;

  const clientLabel = params.clientName?.trim() || `Client #${params.clientId}`;
  const noteSuffix = params.remarks?.trim() ? ` — "${params.remarks.trim()}"` : "";

  await db.insert(notifications).values(
    adminRows.map((admin) => ({
      recipientUserId: admin.id,
      actorUserId: params.actorId,
      clientId: params.clientId,
      taskId: params.taskId,
      type: "SENT_FOR_REVIEW" as const,
      title: `Review requested: ${params.taskTitle}`,
      message: `${params.actorUsername} moved "${params.taskTitle}" (${clientLabel}) to SENT_FOR_REVIEW.${noteSuffix}`,
      linkHref: `/tasks?clientId=${params.clientId}&taskId=${params.taskId}`,
      isRead: false,
    }))
  );
}

/**
 * Alerts authorized staff (direct assignee, or unassigned role-pool staff assigned to the clientId)
 * and optionally admins when a review decision or task status change occurs.
 */
export async function notifyStaffForReviewDecision(params: {
  actorId: number;
  actorUsername: string;
  clientId: number;
  clientName?: string | null;
  taskId: number;
  taskTitle: string;
  assignedUserId: number | null;
  requiredRole?: string | null;
  stageKey?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  includeAdmins?: boolean;
}): Promise<void> {
  const recipientIds = new Set<number>();

  if (params.assignedUserId) {
    const [assignee] = await db
      .select({
        id: users.id,
        role: users.role,
        accountStatus: users.accountStatus,
      })
      .from(users)
      .where(eq(users.id, params.assignedUserId))
      .limit(1);
    if (assignee && assignee.accountStatus === "ACTIVE" && assignee.role !== "CLIENT") {
      recipientIds.add(assignee.id);
    }
  } else {
    // Pool task: notify staff explicitly assigned to this clientId whose roleScopes match
    const effectiveRole = getRequiredRoleForTask({
      requiredRole: params.requiredRole,
      stageKey: params.stageKey,
      title: params.taskTitle,
    });
    const assignedClientUsers = await db
      .select({
        id: users.id,
        role: users.role,
        accountStatus: users.accountStatus,
        roleScopes: users.roleScopes,
        staffTrack: users.staffTrack,
      })
      .from(clientAssignments)
      .innerJoin(users, eq(clientAssignments.userId, users.id))
      .where(
        and(
          eq(clientAssignments.clientId, params.clientId),
          eq(users.accountStatus, "ACTIVE"),
          ne(users.role, "CLIENT")
        )
      );

    for (const u of assignedClientUsers) {
      const scopes = normalizeEmployeeRoleScopes(u.roleScopes, u.staffTrack);
      if (scopes.includes(effectiveRole)) {
        recipientIds.add(u.id);
      }
    }
  }

  if (params.includeAdmins) {
    const admins = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.accountStatus, "ACTIVE"), eq(users.role, "ADMIN")));
    for (const a of admins) {
      recipientIds.add(a.id);
    }
  }

  if (recipientIds.size === 0) return;

  await db.insert(notifications).values(
    Array.from(recipientIds).map((recipientUserId) => ({
      recipientUserId,
      actorUserId: params.actorId,
      clientId: params.clientId,
      taskId: params.taskId,
      type: params.type,
      title: params.title,
      message: params.message,
      linkHref: `/tasks?clientId=${params.clientId}&taskId=${params.taskId}`,
      isRead: false,
    }))
  );
}
