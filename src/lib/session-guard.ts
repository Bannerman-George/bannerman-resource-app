import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, users } from "@/db/schema";
import { getSessionFromCookies, type SessionRole } from "@/lib/auth";
import {
  normalizeEmployeeRoleScopes,
  resolveClientProductionPolicy,
  type ClientPlanTier,
  type ClientProductionPolicy,
  type EmployeeRoleScope,
} from "@/lib/content-rollout";

export class AuthGuardError extends Error {
  constructor(
    public status: 401 | 403,
    message: string
  ) {
    super(message);
    this.name = "AuthGuardError";
  }
}

export interface ActiveSessionUser {
  id: number;
  username: string;
  role: "ADMIN" | "USER" | "CLIENT";
  accountStatus: "PENDING_APPROVAL" | "ACTIVE" | "REMOVED";
  clientId: number | null;
  staffTrack?: string | null;
  roleScopes?: EmployeeRoleScope[];
}

export interface AuthenticatedClientTenant {
  userId: number;
  username: string;
  clientId: number;
  clientName: string;
  timelineLabel: string;
  planTier: ClientPlanTier;
  monthlyPriceInr: number;
  rolloutWeekSlot: number;
  slotCode: string | null;
  clientGroup: string | null;
  operationalFocus: string | null;
  productionPolicy: ClientProductionPolicy;
  sundayExceptionAllowed: boolean;
  holidayDates: string[];
  cycleStatus: string;
  startDate: string | null;
  endDate: string | null;
  isPortalVisible: boolean;
}

/**
 * Verifies the session cookie and ensures the user exists and has accountStatus === "ACTIVE".
 * Accepts either a single required role or an array of allowed roles.
 */
export async function requireActiveUser(
  allowedRoles?: SessionRole | readonly SessionRole[]
): Promise<ActiveSessionUser> {
  const session = await getSessionFromCookies();
  if (!session) {
    throw new AuthGuardError(401, "Unauthorized.");
  }

  const [dbUser] = await db
    .select({
      id: users.id,
      username: users.username,
      role: users.role,
      accountStatus: users.accountStatus,
      clientId: users.clientId,
      staffTrack: users.staffTrack,
      roleScopes: users.roleScopes,
    })
    .from(users)
    .where(eq(users.id, session.userId))
    .limit(1);

  if (!dbUser || dbUser.accountStatus === "REMOVED") {
    throw new AuthGuardError(401, "Unauthorized: Account not found.");
  }

  if (dbUser.accountStatus !== "ACTIVE") {
    throw new AuthGuardError(403, "Account is not active.");
  }

  if (allowedRoles) {
    const rolesList = Array.isArray(allowedRoles)
      ? allowedRoles
      : [allowedRoles];
    if (!rolesList.includes(dbUser.role)) {
      throw new AuthGuardError(
        403,
        `Forbidden: ${rolesList.join(" or ")} role required.`
      );
    }
  }

  return {
    ...dbUser,
    roleScopes: normalizeEmployeeRoleScopes(dbUser.roleScopes, dbUser.staffTrack),
  };
}

/**
 * Enforces internal workspace access (ADMIN or USER only; blocks CLIENT accounts).
 */
export async function requireInternalUser(): Promise<
  ActiveSessionUser & { role: "ADMIN" | "USER" }
> {
  const actor = await requireActiveUser(["ADMIN", "USER"]);
  return actor as ActiveSessionUser & { role: "ADMIN" | "USER" };
}

/**
 * Enforces strict single-tenant isolation for end-client accounts (role === "CLIENT").
 * Resolves clientId exclusively from the authenticated user's DB record.
 */
export async function requireClientTenant(): Promise<AuthenticatedClientTenant> {
  const actor = await requireActiveUser("CLIENT");

  if (!actor.clientId) {
    throw new AuthGuardError(
      403,
      "Forbidden: Client account is not linked to a company workspace."
    );
  }

  const [tenant] = await db
    .select({
      userId: users.id,
      username: users.username,
      clientId: clients.id,
      clientName: clients.name,
      timelineLabel: clients.timelineLabel,
      planTier: clients.planTier,
      monthlyPriceInr: clients.monthlyPriceInr,
      rolloutWeekSlot: clients.rolloutWeekSlot,
      slotCode: clients.slotCode,
      clientGroup: clients.clientGroup,
      operationalFocus: clients.operationalFocus,
      productionPolicy: clients.productionPolicy,
      sundayExceptionAllowed: clients.sundayExceptionAllowed,
      holidayDates: clients.holidayDates,
      cycleStatus: clients.cycleStatus,
      startDate: clients.startDate,
      endDate: clients.endDate,
      isPortalVisible: clients.isPortalVisible,
      isArchived: clients.isArchived,
    })
    .from(users)
    .innerJoin(clients, eq(users.clientId, clients.id))
    .where(eq(users.id, actor.id))
    .limit(1);

  if (!tenant || tenant.isArchived) {
    throw new AuthGuardError(
      403,
      "Forbidden: Linked client workspace is unavailable or archived."
    );
  }

  return {
    userId: tenant.userId,
    username: tenant.username,
    clientId: tenant.clientId,
    clientName: tenant.clientName,
    timelineLabel: tenant.timelineLabel,
    planTier: tenant.planTier,
    monthlyPriceInr: tenant.monthlyPriceInr,
    rolloutWeekSlot: tenant.rolloutWeekSlot,
    slotCode: tenant.slotCode ?? null,
    clientGroup: tenant.clientGroup ?? null,
    operationalFocus: tenant.operationalFocus ?? null,
    productionPolicy: resolveClientProductionPolicy(
      tenant.planTier,
      tenant.productionPolicy
    ),
    sundayExceptionAllowed: Boolean(tenant.sundayExceptionAllowed),
    holidayDates: tenant.holidayDates ?? [],
    cycleStatus: tenant.cycleStatus ?? "ACTIVE",
    startDate: tenant.startDate ? String(tenant.startDate).slice(0, 10) : null,
    endDate: tenant.endDate ? String(tenant.endDate).slice(0, 10) : null,
    isPortalVisible: Boolean(tenant.isPortalVisible),
  };
}