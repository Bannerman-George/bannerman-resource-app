import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  calendarTasks,
  clientAssignments,
  clients,
  finalOutApprovals,
  handoverRequests,
  issues,
  statusUpdates,
  users,
} from "@/db/schema";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";
import type { SessionAccountStatus, SessionRole } from "@/lib/auth";
import {
  expandRoleScopeToken,
  isValidOrLegacyRoleScope,
  normalizeEmployeeRoleScopes,
  roleScopeToLegacyTrack,
  type EmployeeRoleScope,
} from "@/lib/content-rollout";

const VALID_ROLES = new Set<SessionRole>(["ADMIN", "USER", "CLIENT"]);
const VALID_STATUSES = new Set<SessionAccountStatus>([
  "PENDING_APPROVAL",
  "ACTIVE",
  "REMOVED",
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const adminUser = await requireActiveUser("ADMIN");
    const { id } = await context.params;
    const targetUserId = Number(id);

    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const rawBody = body as Record<string, unknown>;
    const nextRole = rawBody.role as SessionRole | undefined;
    const nextStatus = rawBody.accountStatus as SessionAccountStatus | undefined;
    const hasClientIdField = Object.prototype.hasOwnProperty.call(
      rawBody,
      "clientId"
    );
    const hasStaffTrack = Object.prototype.hasOwnProperty.call(
      rawBody,
      "staffTrack"
    );
    const hasRoleScopes = Object.prototype.hasOwnProperty.call(
      rawBody,
      "roleScopes"
    );
    const hasCapacity = Object.prototype.hasOwnProperty.call(
      rawBody,
      "weeklyCapacityHours"
    );
    const hasUnavailableDates = Object.prototype.hasOwnProperty.call(
      rawBody,
      "unavailableDates"
    );

    if (nextRole !== undefined && !VALID_ROLES.has(nextRole)) {
      return NextResponse.json({ error: "Invalid role value." }, { status: 400 });
    }
    if (nextStatus !== undefined && !VALID_STATUSES.has(nextStatus)) {
      return NextResponse.json(
        { error: "Invalid accountStatus value." },
        { status: 400 }
      );
    }

    let parsedClientId: number | null | undefined = undefined;
    if (hasClientIdField) {
      if (rawBody.clientId === null || rawBody.clientId === "") {
        parsedClientId = null;
      } else if (
        typeof rawBody.clientId === "number" &&
        Number.isInteger(rawBody.clientId) &&
        rawBody.clientId > 0
      ) {
        parsedClientId = rawBody.clientId;
      } else {
        return NextResponse.json(
          { error: "Invalid clientId value." },
          { status: 400 }
        );
      }
    }

    let parsedStaffTrack: string | null | undefined = undefined;
    if (hasStaffTrack) {
      parsedStaffTrack =
        typeof rawBody.staffTrack === "string" && rawBody.staffTrack.trim()
          ? rawBody.staffTrack.trim().toUpperCase()
          : null;
    }

    let parsedRoleScopes: EmployeeRoleScope[] | null | undefined = undefined;
    if (hasRoleScopes) {
      if (rawBody.roleScopes === null) {
        parsedRoleScopes = null;
      } else if (Array.isArray(rawBody.roleScopes)) {
        const cleaned = rawBody.roleScopes
          .filter((item: unknown): item is string => typeof item === "string")
          .map((s: string) => s.trim().toUpperCase())
          .filter(Boolean);
        const invalid = cleaned.filter((s) => !isValidOrLegacyRoleScope(s));
        if (invalid.length > 0) {
          return NextResponse.json(
            { error: `Invalid roleScopes value(s): ${invalid.join(", ")}` },
            { status: 400 }
          );
        }
        const normalizedSet = new Set<EmployeeRoleScope>();
        for (const token of cleaned) {
          for (const mapped of expandRoleScopeToken(token)) {
            normalizedSet.add(mapped);
          }
        }
        parsedRoleScopes = Array.from(normalizedSet);
        if (parsedStaffTrack === undefined) {
          parsedStaffTrack =
            parsedRoleScopes.length > 0
              ? roleScopeToLegacyTrack(parsedRoleScopes[0])
              : null;
        }
      } else {
        return NextResponse.json(
          { error: "roleScopes must be an array of valid employee role scopes." },
          { status: 400 }
        );
      }
    } else if (parsedStaffTrack !== undefined) {
      const normalized = normalizeEmployeeRoleScopes(null, parsedStaffTrack);
      parsedRoleScopes = normalized.length > 0 ? normalized : null;
    }

    let parsedWeeklyCapacity: number | undefined = undefined;
    if (hasCapacity) {
      const cap = Number(rawBody.weeklyCapacityHours);
      if (!Number.isInteger(cap) || cap < 0 || cap > 100) {
        return NextResponse.json(
          { error: "weeklyCapacityHours must be an integer between 0 and 100." },
          { status: 400 }
        );
      }
      parsedWeeklyCapacity = cap;
    }

    let parsedUnavailableDates: string[] | null | undefined = undefined;
    if (hasUnavailableDates) {
      if (rawBody.unavailableDates === null) {
        parsedUnavailableDates = null;
      } else if (Array.isArray(rawBody.unavailableDates)) {
        parsedUnavailableDates = rawBody.unavailableDates
          .filter((d: unknown): d is string => typeof d === "string" && Boolean(d.trim()))
          .map((d: string) => d.trim().slice(0, 10));
      } else {
        return NextResponse.json(
          { error: "unavailableDates must be an array of YYYY-MM-DD strings." },
          { status: 400 }
        );
      }
    }

    if (
      nextRole === undefined &&
      nextStatus === undefined &&
      parsedClientId === undefined &&
      parsedStaffTrack === undefined &&
      parsedRoleScopes === undefined &&
      parsedWeeklyCapacity === undefined &&
      parsedUnavailableDates === undefined
    ) {
      return NextResponse.json(
        {
          error:
            "Provide role, accountStatus, clientId, staffTrack, roleScopes, weeklyCapacityHours, or unavailableDates to update.",
        },
        { status: 400 }
      );
    }

    if (targetUserId === adminUser.id) {
      if (nextStatus && nextStatus !== "ACTIVE") {
        return NextResponse.json(
          {
            error: "You cannot deactivate or remove your own active admin account.",
          },
          { status: 400 }
        );
      }
      if (nextRole && nextRole !== "ADMIN") {
        return NextResponse.json(
          { error: "You cannot remove your own ADMIN role." },
          { status: 400 }
        );
      }
      if (parsedClientId !== undefined && parsedClientId !== null) {
        return NextResponse.json(
          { error: "ADMIN accounts cannot be linked to a client workspace." },
          { status: 400 }
        );
      }
    }

    const [existing] = await db
      .select({
        id: users.id,
        role: users.role,
        accountStatus: users.accountStatus,
        clientId: users.clientId,
      })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const effectiveRole: SessionRole = nextRole ?? existing.role;
    const effectiveStatus: SessionAccountStatus =
      nextStatus ?? existing.accountStatus;

    let resolvedClientId: number | null;
    if (effectiveRole !== "CLIENT") {
      resolvedClientId = null;
    } else if (parsedClientId !== undefined) {
      resolvedClientId = parsedClientId;
    } else {
      resolvedClientId = existing.clientId ?? null;
    }

    if (effectiveRole === "CLIENT") {
      if (!resolvedClientId) {
        return NextResponse.json(
          {
            error:
              "A valid linked clientId is required when assigning the CLIENT role.",
          },
          { status: 400 }
        );
      }

      const [clientRecord] = await db
        .select({
          id: clients.id,
          isArchived: clients.isArchived,
        })
        .from(clients)
        .where(eq(clients.id, resolvedClientId))
        .limit(1);

      if (!clientRecord) {
        return NextResponse.json(
          { error: "Linked client workspace does not exist." },
          { status: 404 }
        );
      }

      if (clientRecord.isArchived) {
        return NextResponse.json(
          { error: "Cannot link a user to an archived client workspace." },
          { status: 400 }
        );
      }
    }

    if (
      effectiveRole === "CLIENT" &&
      effectiveStatus === "ACTIVE" &&
      !resolvedClientId
    ) {
      return NextResponse.json(
        {
          error:
            "Cannot activate a CLIENT account without a linked client workspace.",
        },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(users)
      .set({
        ...(nextRole !== undefined ? { role: nextRole } : {}),
        ...(nextStatus !== undefined ? { accountStatus: nextStatus } : {}),
        ...(effectiveRole === "CLIENT" ||
        nextRole !== undefined ||
        hasClientIdField
          ? { clientId: resolvedClientId }
          : {}),
        ...(parsedStaffTrack !== undefined ? { staffTrack: parsedStaffTrack } : {}),
        ...(effectiveRole === "CLIENT"
          ? { roleScopes: null }
          : parsedRoleScopes !== undefined
            ? { roleScopes: parsedRoleScopes }
            : {}),
        ...(parsedWeeklyCapacity !== undefined
          ? { weeklyCapacityHours: parsedWeeklyCapacity }
          : {}),
        ...(parsedUnavailableDates !== undefined
          ? { unavailableDates: parsedUnavailableDates }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, targetUserId))
      .returning({
        id: users.id,
        username: users.username,
        role: users.role,
        accountStatus: users.accountStatus,
        clientId: users.clientId,
        staffTrack: users.staffTrack,
        roleScopes: users.roleScopes,
        weeklyCapacityHours: users.weeklyCapacityHours,
        unavailableDates: users.unavailableDates,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      });

    return NextResponse.json({ user: updated });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("PATCH /api/admin/users/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update user." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const adminUser = await requireActiveUser("ADMIN");
    const { id } = await context.params;
    const targetUserId = Number(id);

    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
    }

    if (targetUserId === adminUser.id) {
      return NextResponse.json(
        { error: "You cannot delete your own active admin account." },
        { status: 400 }
      );
    }

    const deleted = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: users.id, username: users.username })
        .from(users)
        .where(eq(users.id, targetUserId))
        .limit(1);

      if (!existing) {
        return null;
      }

      // Clear nullable reviewer/target references
      await tx
        .update(statusUpdates)
        .set({ reviewedBy: null })
        .where(eq(statusUpdates.reviewedBy, targetUserId));

      await tx
        .update(issues)
        .set({ resolvedBy: null })
        .where(eq(issues.resolvedBy, targetUserId));

      await tx
        .update(handoverRequests)
        .set({ targetUserId: null })
        .where(eq(handoverRequests.targetUserId, targetUserId));

      await tx
        .update(handoverRequests)
        .set({ decidedBy: null })
        .where(eq(handoverRequests.decidedBy, targetUserId));

      // Preserve tasks & team assignments created by this user under the acting admin
      await tx
        .update(calendarTasks)
        .set({ createdBy: adminUser.id })
        .where(eq(calendarTasks.createdBy, targetUserId));

      await tx
        .update(clientAssignments)
        .set({ assignedBy: adminUser.id })
        .where(eq(clientAssignments.assignedBy, targetUserId));

      // Remove user-authored operational submissions & approval logs so FK constraints succeed
      await tx
        .delete(statusUpdates)
        .where(eq(statusUpdates.submittedBy, targetUserId));

      await tx
        .delete(issues)
        .where(eq(issues.raisedBy, targetUserId));

      await tx
        .delete(handoverRequests)
        .where(eq(handoverRequests.requestedBy, targetUserId));

      await tx
        .delete(finalOutApprovals)
        .where(eq(finalOutApprovals.actorUserId, targetUserId));

      const [removed] = await tx
        .delete(users)
        .where(eq(users.id, targetUserId))
        .returning({ id: users.id, username: users.username });

      return removed ?? null;
    });

    if (!deleted) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    return NextResponse.json({ deletedId: deleted.id, username: deleted.username });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("DELETE /api/admin/users/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete user." },
      { status: 500 }
    );
  }
}