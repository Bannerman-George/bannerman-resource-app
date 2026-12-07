import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { calendarTasks, clients, users } from "@/db/schema";
import {
  addDaysYmd,
  getRequiredRoleForTask,
  getUtcDayOfWeek,
  normalizeEmployeeRoleScopes,
  parseYmdUtcMs,
  proposeNextValidOperationalDate,
  resolveClientProductionPolicy,
  type OutOfScopeCode,
} from "@/lib/content-rollout";

export interface SchedulingConflictItem {
  code:
    | "SUNDAY_NON_OPERATIONAL"
    | "HOLIDAY_COLLISION"
    | "EMPLOYEE_UNAVAILABLE"
    | "CAPACITY_EXCEEDED"
    | "CREW_SHOOT_CLASH"
    | "LOCATION_CLASH"
    | "ROLE_SCOPE_MISMATCH"
    | "OUT_OF_SCOPE_SHOOT"
    | "OUT_OF_SCOPE_DELIVERABLES";
  severity: "warning" | "conflict";
  field?: string;
  message: string;
  suggestedDate?: string | null;
  suggestedOutOfScopeCode?: OutOfScopeCode;
}

export interface SchedulingEvaluationResult {
  hasConflicts: boolean;
  hasDateCollisions: boolean;
  conflicts: SchedulingConflictItem[];
  suggestedDates: Partial<
    Record<
      "productionDeadline" | "executionDate" | "approvalDueDate" | "publishDate",
      string
    >
  >;
  suggestedOutOfScopeCodes: OutOfScopeCode[];
  weeklyWorkloadHours: number | null;
  weeklyCapacityHours: number | null;
}

export function getMondayOfWeek(ymd: string): string {
  const clean = ymd.slice(0, 10);
  const dow = getUtcDayOfWeek(clean);
  if (dow === null) return clean;
  const diffFromMon = dow === 0 ? -6 : 1 - dow;
  return addDaysYmd(clean, diffFromMon);
}

export async function evaluateTaskSchedulingConflicts(params: {
  clientId: number;
  assignedUserId?: number | null;
  requiredRole?: string | null;
  excludeTaskId?: number | null;
  productionDeadline?: string | null;
  executionDate?: string | null;
  approvalDueDate?: string | null;
  publishDate?: string | null;
  estimatedHours?: number | null;
  productionCategory?: string | null;
  shootLocation?: string | null;
  contentType?: string | null;
  stageKey?: string | null;
}): Promise<SchedulingEvaluationResult> {
  const conflicts: SchedulingConflictItem[] = [];
  const suggestedDates: SchedulingEvaluationResult["suggestedDates"] = {};
  const suggestedOutOfScope = new Set<OutOfScopeCode>();

  const [clientRow] = await db
    .select({
      id: clients.id,
      planTier: clients.planTier,
      productionPolicy: clients.productionPolicy,
      sundayExceptionAllowed: clients.sundayExceptionAllowed,
      holidayDates: clients.holidayDates,
    })
    .from(clients)
    .where(eq(clients.id, params.clientId))
    .limit(1);

  if (!clientRow) {
    return {
      hasConflicts: false,
      hasDateCollisions: false,
      conflicts: [],
      suggestedDates: {},
      suggestedOutOfScopeCodes: [],
      weeklyWorkloadHours: null,
      weeklyCapacityHours: null,
    };
  }

  const policy = resolveClientProductionPolicy(
    clientRow.planTier,
    clientRow.productionPolicy
  );
  const opOpts = {
    sundayExceptionAllowed: clientRow.sundayExceptionAllowed,
    holidayDates: clientRow.holidayDates,
  };

  // 1. Check Sunday / Holiday collisions on each of the 4 distinct date fields
  const dateFields: Array<
    ["productionDeadline" | "executionDate" | "approvalDueDate" | "publishDate", string | null | undefined]
  > = [
    ["productionDeadline", params.productionDeadline],
    ["executionDate", params.executionDate],
    ["approvalDueDate", params.approvalDueDate],
    ["publishDate", params.publishDate],
  ];

  for (const [field, value] of dateFields) {
    if (!value) continue;
    const clean = value.slice(0, 10);
    const check = proposeNextValidOperationalDate(clean, opOpts);
    if (!check.valid) {
      suggestedDates[field] = check.suggestedDate;
      conflicts.push({
        code:
          check.reason === "HOLIDAY"
            ? "HOLIDAY_COLLISION"
            : "SUNDAY_NON_OPERATIONAL",
        severity: "conflict",
        field,
        message:
          check.reason === "HOLIDAY"
            ? `${field} (${clean}) falls on a configured holiday. Proposed next operational date: ${check.suggestedDate}.`
            : `${field} (${clean}) falls on a non-operational Sunday (no Sunday exception configured). Proposed next operational date: ${check.suggestedDate}.`,
        suggestedDate: check.suggestedDate,
      });
    }
  }

  // 2. Check package scope (shoot days & deliverable volume)
  const clientTasks = await db
    .select({
      id: calendarTasks.id,
      stageKey: calendarTasks.stageKey,
      productionCategory: calendarTasks.productionCategory,
      contentType: calendarTasks.contentType,
      exceptionStatus: calendarTasks.exceptionStatus,
      executionDate: calendarTasks.executionDate,
    })
    .from(calendarTasks)
    .where(
      params.excludeTaskId
        ? and(
            eq(calendarTasks.clientId, params.clientId),
            ne(calendarTasks.id, params.excludeTaskId)
          )
        : eq(calendarTasks.clientId, params.clientId)
    );

  const activeClientTasks = clientTasks.filter(
    (t) => t.exceptionStatus !== "CANCELLED"
  );

  if (params.productionCategory === "EXTRA_SHOOT") {
    suggestedOutOfScope.add("EXTRA_SHOOT_DAY");
    conflicts.push({
      code: "OUT_OF_SCOPE_SHOOT",
      severity: "warning",
      message:
        "Extra Shoot selected — flag for out-of-scope review before confirming assignment.",
      suggestedOutOfScopeCode: "EXTRA_SHOOT_DAY",
    });
  } else if (params.stageKey === "SHOOT") {
    const distinctShootDates = new Set(
      activeClientTasks
        .filter((t) => t.stageKey === "SHOOT" && t.executionDate)
        .map((t) => String(t.executionDate).slice(0, 10))
    );
    const currentExec = params.executionDate?.slice(0, 10);
    if (currentExec) distinctShootDates.add(currentExec);
    if (distinctShootDates.size > policy.shootDaysPerMonth) {
      suggestedOutOfScope.add("EXTRA_SHOOT_DAY");
      conflicts.push({
        code: "OUT_OF_SCOPE_SHOOT",
        severity: "warning",
        message: `Shoot days (${distinctShootDates.size}) exceed package limit (${policy.shootDaysPerMonth}/month).`,
        suggestedOutOfScopeCode: "EXTRA_SHOOT_DAY",
      });
    }
  }

  const normalizedType = (params.contentType ?? "").trim().toLowerCase();
  if (normalizedType.includes("reel") || normalizedType.includes("video")) {
    const reelCount =
      activeClientTasks.filter((t) => {
        const ct = (t.contentType ?? "").toLowerCase();
        return ct.includes("reel") || ct.includes("video");
      }).length + 1;
    if (reelCount > policy.includedReels) {
      suggestedOutOfScope.add("EXTRA_DELIVERABLES");
      conflicts.push({
        code: "OUT_OF_SCOPE_DELIVERABLES",
        severity: "warning",
        message: `Video/reel count (${reelCount}) exceeds included package limit (${policy.includedReels}).`,
        suggestedOutOfScopeCode: "EXTRA_DELIVERABLES",
      });
    }
  } else if (normalizedType.includes("poster")) {
    const posterCount =
      activeClientTasks.filter((t) =>
        (t.contentType ?? "").toLowerCase().includes("poster")
      ).length + 1;
    if (posterCount > policy.includedPosters) {
      suggestedOutOfScope.add("EXTRA_DELIVERABLES");
      conflicts.push({
        code: "OUT_OF_SCOPE_DELIVERABLES",
        severity: "warning",
        message: `Poster count (${posterCount}) exceeds included package limit (${policy.includedPosters}).`,
        suggestedOutOfScopeCode: "EXTRA_DELIVERABLES",
      });
    }
  }

  // 3. Employee availability, weekly capacity, and shoot/location clashes
  let weeklyWorkloadHours: number | null = null;
  let weeklyCapacityHours: number | null = null;

  if (params.assignedUserId) {
    const [assignee] = await db
      .select({
        id: users.id,
        username: users.username,
        role: users.role,
        roleScopes: users.roleScopes,
        staffTrack: users.staffTrack,
        weeklyCapacityHours: users.weeklyCapacityHours,
        unavailableDates: users.unavailableDates,
      })
      .from(users)
      .where(eq(users.id, params.assignedUserId))
      .limit(1);

    if (assignee) {
      weeklyCapacityHours = assignee.weeklyCapacityHours;
      if (params.requiredRole) {
        const effectiveRequiredRole = getRequiredRoleForTask({
          requiredRole: params.requiredRole,
          stageKey: params.stageKey,
          contentType: params.contentType,
          productionCategory: params.productionCategory,
        });
        const scopes = normalizeEmployeeRoleScopes(
          assignee.roleScopes,
          assignee.staffTrack
        );
        const matchesRole = scopes.includes(effectiveRequiredRole);
        if (!matchesRole) {
          conflicts.push({
            code: "ROLE_SCOPE_MISMATCH",
            severity: "warning",
            field: "assignedUserId",
            message: `${assignee.username} does not hold the required role scope (${effectiveRequiredRole}).`,
          });
        }
      }
      const unavailable = new Set(assignee.unavailableDates ?? []);
      const checkDates = [
        params.executionDate?.slice(0, 10),
        params.productionDeadline?.slice(0, 10),
      ].filter((d): d is string => Boolean(d));

      for (const d of checkDates) {
        if (unavailable.has(d)) {
          conflicts.push({
            code: "EMPLOYEE_UNAVAILABLE",
            severity: "conflict",
            field: d === params.executionDate?.slice(0, 10) ? "executionDate" : "productionDeadline",
            message: `${assignee.username} is marked unavailable/on leave on ${d}.`,
          });
        }
      }

      const anchorDate =
        params.executionDate?.slice(0, 10) ||
        params.productionDeadline?.slice(0, 10) ||
        params.publishDate?.slice(0, 10);

      if (anchorDate) {
        const weekMon = getMondayOfWeek(anchorDate);
        const weekSat = addDaysYmd(weekMon, 5);
        const weekMonMs = parseYmdUtcMs(weekMon);
        const weekSatMs = parseYmdUtcMs(weekSat);

        const userTasks = await db
          .select({
            id: calendarTasks.id,
            title: calendarTasks.title,
            estimatedHours: calendarTasks.estimatedHours,
            executionDate: calendarTasks.executionDate,
            scheduleDate: calendarTasks.scheduleDate,
            exceptionStatus: calendarTasks.exceptionStatus,
            stageKey: calendarTasks.stageKey,
            shootLocation: calendarTasks.shootLocation,
          })
          .from(calendarTasks)
          .where(
            params.excludeTaskId
              ? and(
                  eq(calendarTasks.assignedUserId, params.assignedUserId),
                  ne(calendarTasks.id, params.excludeTaskId)
                )
              : eq(calendarTasks.assignedUserId, params.assignedUserId)
          );

        const activeUserTasks = userTasks.filter(
          (t) => t.exceptionStatus !== "CANCELLED"
        );

        let sumHours = Math.max(0, params.estimatedHours ?? 4);
        for (const t of activeUserTasks) {
          const refDate = String(t.executionDate ?? t.scheduleDate).slice(0, 10);
          const refMs = parseYmdUtcMs(refDate);
          if (
            refMs !== null &&
            weekMonMs !== null &&
            weekSatMs !== null &&
            refMs >= weekMonMs &&
            refMs <= weekSatMs
          ) {
            sumHours += t.estimatedHours ?? 4;
          }
        }
        weeklyWorkloadHours = sumHours;
        if (sumHours > assignee.weeklyCapacityHours) {
          conflicts.push({
            code: "CAPACITY_EXCEEDED",
            severity: "warning",
            message: `${assignee.username} weekly workload reaches ${sumHours}h / ${assignee.weeklyCapacityHours}h (${weekMon}–${weekSat}).`,
          });
        }

        if (params.executionDate) {
          const execClean = params.executionDate.slice(0, 10);
          const sameDayShoot = activeUserTasks.find(
            (t) =>
              t.executionDate &&
              String(t.executionDate).slice(0, 10) === execClean &&
              (t.stageKey === "SHOOT" || params.stageKey === "SHOOT")
          );
          if (sameDayShoot) {
            conflicts.push({
              code: "CREW_SHOOT_CLASH",
              severity: "conflict",
              field: "executionDate",
              message: `${assignee.username} already has a shoot ("${sameDayShoot.title}") scheduled on ${execClean}.`,
            });
          }
        }
      }
    }
  }

  // 4. Location clash across tasks on same executionDate
  if (params.executionDate && params.shootLocation?.trim()) {
    const execClean = params.executionDate.slice(0, 10);
    const normalizedLoc = params.shootLocation.trim().toLowerCase();
    const sameDayTasks = await db
      .select({
        id: calendarTasks.id,
        title: calendarTasks.title,
        shootLocation: calendarTasks.shootLocation,
        exceptionStatus: calendarTasks.exceptionStatus,
      })
      .from(calendarTasks)
      .where(
        params.excludeTaskId
          ? and(
              eq(calendarTasks.executionDate, execClean),
              ne(calendarTasks.id, params.excludeTaskId)
            )
          : eq(calendarTasks.executionDate, execClean)
      );

    const locClash = sameDayTasks.find(
      (t) =>
        t.exceptionStatus !== "CANCELLED" &&
        t.shootLocation &&
        t.shootLocation.trim().toLowerCase() === normalizedLoc
    );
    if (locClash) {
      conflicts.push({
        code: "LOCATION_CLASH",
        severity: "warning",
        field: "shootLocation",
        message: `Location "${params.shootLocation.trim()}" is already booked on ${execClean} ("${locClash.title}").`,
      });
    }
  }

  return {
    hasConflicts: conflicts.length > 0,
    hasDateCollisions: Object.keys(suggestedDates).length > 0,
    conflicts,
    suggestedDates,
    suggestedOutOfScopeCodes: Array.from(suggestedOutOfScope),
    weeklyWorkloadHours,
    weeklyCapacityHours,
  };
}
