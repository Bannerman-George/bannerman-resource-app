import { NextRequest, NextResponse, connection } from "next/server";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import {
  calendarTasks,
  clientWorkflowStages,
  contentItems,
  finalOutApprovals,
  monthlyContentPlans,
} from "@/db/schema";
import { AuthGuardError, requireClientTenant } from "@/lib/session-guard";
import {
  buildSixMonthRollingCycles,
  formatContentCycleRange,
  formatDateYmd,
  getApprovalAnchorDateForTargetMonth,
  getCalendarDisplayDateForTask,
  getContentCycleWeekNumber,
  getContentPrepCycleWindow,
  getDaysInMonth,
  getLastDayOfMonthYmd,
  getNextMonthPeriod,
  getStageLabel,
  getWeek3HandoverWindow,
  PLAN_TIER_META,
  STANDARD_WORKFLOW_STAGES,
} from "@/lib/content-rollout";

function parseYearMonth(req: NextRequest): { year: number; month: number } {
  const now = new Date();
  const sp = req.nextUrl.searchParams;
  const rawYear = Number(sp.get("year"));
  const rawMonth = Number(sp.get("month"));

  const year =
    Number.isInteger(rawYear) && rawYear >= 2020 && rawYear <= 2100
      ? rawYear
      : now.getUTCFullYear();
  const month =
    Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12
      ? rawMonth
      : now.getUTCMonth() + 1;

  return { year, month };
}

function normalizeDateYmd(value: unknown): string {
  if (typeof value === "string") return value.slice(0, 10);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value ?? "").slice(0, 10);
}

function normalizeOptionalYmd(value: unknown): string | null {
  if (!value) return null;
  const s = normalizeDateYmd(value);
  return s || null;
}

function mapTaskToPortalItem(
  t: typeof calendarTasks.$inferSelect,
  planId: number,
  cycleStartDate: string | null
) {
  const scheduledDate = getCalendarDisplayDateForTask(
    {
      cycleType: t.cycleType,
      requiredRole: t.requiredRole,
      stageKey: t.stageKey,
      operationalTrack: t.operationalTrack,
      contentType: t.contentType,
      cadenceSlot: t.cadenceSlot,
      approvalType: t.approvalType,
      approverRole: t.approverRole,
      title: t.title,
      productionCategory: t.productionCategory,
      isPieceWork: t.isPieceWork,
      productionDeadline: normalizeOptionalYmd(t.productionDeadline),
      executionDate: normalizeOptionalYmd(t.executionDate),
      approvalDueDate: normalizeOptionalYmd(t.approvalDueDate),
      publishDate: normalizeOptionalYmd(t.publishDate),
      scheduleDate: normalizeDateYmd(t.scheduleDate),
    },
    "CLIENT"
  );
  return {
    id: 1_000_000 + t.id,
    taskId: t.id,
    source: "CALENDAR_TASK" as const,
    planId,
    clientId: t.clientId,
    scheduledDate,
    productionDeadline: normalizeOptionalYmd(t.productionDeadline),
    executionDate: normalizeOptionalYmd(t.executionDate),
    approvalDueDate: normalizeOptionalYmd(t.approvalDueDate),
    approvalType: t.approvalType ?? null,
    approverRole: t.approverRole ?? null,
    publishDate: normalizeOptionalYmd(t.publishDate) ?? scheduledDate,
    approvedAt: t.approvedAt ? t.approvedAt.toISOString() : null,
    weekNumber:
      t.weekNumber ??
      getContentCycleWeekNumber(scheduledDate, cycleStartDate),
    title: t.title,
    channel: t.platform ?? "Schedule",
    contentFormat: t.contentType ?? "Deliverable",
    briefOrCaption: t.description ?? t.contentDetails ?? null,
    assetUrl:
      t.finalOutStatus === "ADMIN_CHANGES_REQUESTED"
        ? null
        : (t.finalOutAssetUrl ?? null),
    stageKey: t.stageKey ?? null,
    stageLabel: t.stageKey ? getStageLabel(t.stageKey) : null,
    cycleType: t.cycleType ?? "PRODUCTION_SCHEDULING_CYCLE",
    operationalTrack: t.operationalTrack ?? null,
    productionCategory: t.productionCategory ?? null,
    waveType: t.waveType ?? null,
    exceptionStatus: t.exceptionStatus ?? null,
    delayAttribution: t.delayAttribution ?? null,
    isAtRisk: t.isAtRisk,
    versionNumber: t.versionNumber,
    reminderStage: t.reminderStage ?? "NONE",
    writtenClientExceptionNote: t.writtenClientExceptionNote ?? null,
    isPieceWork: t.isPieceWork,
    finalOutStatus: t.finalOutStatus,
    isAdminVerified: t.isAdminVerified,
    submittedForClientAt: t.submittedForClientAt
      ? t.submittedForClientAt.toISOString()
      : null,
    approvalDueAt: t.approvalDueAt ? t.approvalDueAt.toISOString() : null,
    followUpCount: t.followUpCount,
    noResponseAdvancedAt: t.noResponseAdvancedAt
      ? t.noResponseAdvancedAt.toISOString()
      : null,
    outOfScopeFlags: t.outOfScopeFlags ?? null,
    status:
      t.executionStatus === "COMPLETE"
        ? ("PUBLISHED" as const)
        : t.executionStatus === "SENT_FOR_REVIEW" ||
            t.executionStatus === "IN_REVIEW"
          ? ("READY_FOR_REVIEW" as const)
          : t.executionStatus === "IN_PROGRESS" ||
              t.executionStatus === "PENDING"
            ? ("IN_PROGRESS" as const)
            : ("PLANNED" as const),
    sortOrder: t.id,
  };
}

function mapContentItemToPortalItem(
  item: typeof contentItems.$inferSelect,
  cycleStartDate: string | null
) {
  const scheduledDate = normalizeDateYmd(item.scheduledDate);
  return {
    ...item,
    taskId: null as number | null,
    source: "CONTENT_ITEM" as const,
    stageKey: null as string | null,
    stageLabel: null as string | null,
    cycleType: "PRODUCTION_SCHEDULING_CYCLE" as const,
    finalOutStatus: null as string | null,
    productionDeadline: null as string | null,
    executionDate: null as string | null,
    publishDate: scheduledDate,
    approvedAt: null as string | null,
    operationalTrack: null as string | null,
    isPieceWork: false,
    weekNumber: getContentCycleWeekNumber(scheduledDate, cycleStartDate),
    scheduledDate,
  };
}

export async function GET(req: NextRequest) {
  await connection();

  try {
    const tenant = await requireClientTenant();
    const { year, month } = parseYearMonth(req);

    const monthStart = formatDateYmd(year, month, 1);
    const monthEnd = formatDateYmd(year, month, getDaysInMonth(year, month));
    const lastDayOfViewedMonth = getLastDayOfMonthYmd(year, month);
    const nextPeriod = getNextMonthPeriod(year, month);
    const nextMonthStart = formatDateYmd(nextPeriod.year, nextPeriod.month, 1);
    const nextMonthEnd = formatDateYmd(
      nextPeriod.year,
      nextPeriod.month,
      getDaysInMonth(nextPeriod.year, nextPeriod.month)
    );
    const expectedAnchorDate = getApprovalAnchorDateForTargetMonth(
      nextPeriod.year,
      nextPeriod.month
    );

    const [verifiedPlans, currentMonthItems, allClientTasks, configuredStages] =
      await Promise.all([
        db
          .select({ id: monthlyContentPlans.id })
          .from(monthlyContentPlans)
          .where(
            and(
              eq(monthlyContentPlans.clientId, tenant.clientId),
              eq(monthlyContentPlans.isAdminVerified, true)
            )
          ),
        db
          .select()
          .from(contentItems)
          .where(eq(contentItems.clientId, tenant.clientId))
          .orderBy(
            asc(contentItems.scheduledDate),
            asc(contentItems.sortOrder),
            asc(contentItems.id)
          ),
        db
          .select()
          .from(calendarTasks)
          .where(
            and(
              eq(calendarTasks.clientId, tenant.clientId),
              or(
                eq(calendarTasks.isPieceWork, false),
                isNull(calendarTasks.isPieceWork)
              )
            )
          )
          .orderBy(asc(calendarTasks.scheduleDate), asc(calendarTasks.id)),
        db
          .select()
          .from(clientWorkflowStages)
          .where(
            and(
              eq(clientWorkflowStages.clientId, tenant.clientId),
              eq(clientWorkflowStages.isEnabled, true)
            )
          )
          .orderBy(asc(clientWorkflowStages.sortOrder), asc(clientWorkflowStages.id)),
      ]);

    const verifiedPlanIds = new Set(verifiedPlans.map((p) => p.id));
    const verifiedCurrentMonthItems = currentMonthItems.filter((item) =>
      verifiedPlanIds.has(item.planId)
    );
    // Strict rule: Client Portal never exposes piece-work items (isPieceWork === true or productionCategory === "PIECE_WORK")
    // or internal T-1 week Content Cycle milestones (CONTENT_CYCLE — Content Writer only).
    // Non-piece-work Production & Scheduling Cycle deliverables populate Stage 1–8 progress and the Rollout calendar.
    const clientTasks = allClientTasks.filter((t) => {
      if (t.isPieceWork || t.productionCategory === "PIECE_WORK") {
        return false;
      }
      if (t.cycleType === "CONTENT_CYCLE" || t.cadenceSlot?.startsWith("CONTENT_CYCLE_")) {
        return false;
      }
      if (t.isClientVisible === true || t.isClientVisible === null || t.isClientVisible === undefined) {
        return true;
      }
      return Boolean(
        t.stageKey &&
          Array.isArray(t.activityLog) &&
          t.activityLog.some((entry) => entry.action === "CYCLE_GENERATED")
      );
    });

    const effectiveStages =
      configuredStages.length > 0
        ? configuredStages.map((s) => ({
            stageKey: s.stageKey,
            label: s.label,
            sortOrder: s.sortOrder,
          }))
        : tenant.planTier === "CUSTOM"
          ? []
          : STANDARD_WORKFLOW_STAGES.map((s) => ({
              stageKey: s.key,
              label: s.label,
              sortOrder: s.order,
            }));

    const mappedCurrentTasks = clientTasks
      .map((t) => mapTaskToPortalItem(t, 0, tenant.startDate))
      .filter(
        (item) => item.scheduledDate >= monthStart && item.scheduledDate <= monthEnd
      );

    const filteredMonthItems = [
      ...verifiedCurrentMonthItems
        .map((item) => mapContentItemToPortalItem(item, tenant.startDate))
        .filter(
          (item) =>
            item.scheduledDate >= monthStart && item.scheduledDate <= monthEnd
        ),
      ...mappedCurrentTasks,
    ].sort((a, b) =>
      a.scheduledDate === b.scheduledDate
        ? a.sortOrder - b.sortOrder
        : a.scheduledDate.localeCompare(b.scheduledDate)
    );

    const hasExplicitCycle = Boolean(tenant.startDate && tenant.endDate);
    const cycleItems = hasExplicitCycle
      ? [
          ...verifiedCurrentMonthItems
            .map((item) => mapContentItemToPortalItem(item, tenant.startDate))
            .filter(
              (item) =>
                item.scheduledDate >= tenant.startDate! &&
                item.scheduledDate <= tenant.endDate!
            ),
          ...clientTasks
            .map((t) => mapTaskToPortalItem(t, 0, tenant.startDate))
            .filter(
              (item) =>
                item.scheduledDate >= tenant.startDate! &&
                item.scheduledDate <= tenant.endDate!
            ),
        ].sort((a, b) =>
          a.scheduledDate === b.scheduledDate
            ? a.sortOrder - b.sortOrder
            : a.scheduledDate.localeCompare(b.scheduledDate)
        )
      : [];

    const [nextMonthPlan] = await db
      .select()
      .from(monthlyContentPlans)
      .where(
        and(
          eq(monthlyContentPlans.clientId, tenant.clientId),
          eq(monthlyContentPlans.targetYear, nextPeriod.year),
          eq(monthlyContentPlans.targetMonth, nextPeriod.month),
          eq(monthlyContentPlans.isAdminVerified, true)
        )
      )
      .limit(1);

    const nextMonthPlanItems = nextMonthPlan
      ? await db
          .select()
          .from(contentItems)
          .where(
            and(
              eq(contentItems.planId, nextMonthPlan.id),
              eq(contentItems.clientId, tenant.clientId)
            )
          )
          .orderBy(
            asc(contentItems.scheduledDate),
            asc(contentItems.sortOrder),
            asc(contentItems.id)
          )
      : [];

    const mappedNextTasks = clientTasks
      .map((t) =>
        mapTaskToPortalItem(t, nextMonthPlan?.id ?? 0, tenant.startDate)
      )
      .filter(
        (item) =>
          item.scheduledDate >= nextMonthStart &&
          item.scheduledDate <= nextMonthEnd
      );

    const nextMonthItems = [
      ...nextMonthPlanItems.map((item) =>
        mapContentItemToPortalItem(item, tenant.startDate)
      ),
      ...mappedNextTasks,
    ].sort((a, b) =>
      a.scheduledDate === b.scheduledDate
        ? a.sortOrder - b.sortOrder
        : a.scheduledDate.localeCompare(b.scheduledDate)
    );

    // High-level production progress by stage across Production & Scheduling Cycle deliverables
    const productionStageTasks = clientTasks.filter(
      (t) => t.cycleType !== "CONTENT_CYCLE"
    );
    const stageProgress = effectiveStages.map((stage) => {
      const stageTasks = productionStageTasks.filter(
        (t) => t.stageKey === stage.stageKey
      );
      const completedCount = stageTasks.filter(
        (t) => t.executionStatus === "COMPLETE" || t.finalOutStatus === "APPROVED"
      ).length;
      const inProgressCount = stageTasks.filter(
        (t) =>
          t.executionStatus === "IN_PROGRESS" ||
          t.executionStatus === "SENT_FOR_REVIEW" ||
          t.executionStatus === "PENDING" ||
          t.executionStatus === "IN_REVIEW"
      ).length;

      return {
        stageKey: stage.stageKey,
        label: stage.label,
        sortOrder: stage.sortOrder,
        totalTasks: stageTasks.length,
        completedTasks: completedCount,
        inProgressTasks: inProgressCount,
      };
    });

    const pendingClientApprovalTasks: typeof clientTasks = [];
    void finalOutApprovals;
    void inArray;
    void getStageLabel;
    const pendingTaskIds = pendingClientApprovalTasks.map((t) => t.id);
    const pendingRevisionRows =
      pendingTaskIds.length === 0
        ? []
        : await db
            .select({
              taskId: finalOutApprovals.taskId,
              stageScope: finalOutApprovals.stageScope,
              action: finalOutApprovals.action,
            })
            .from(finalOutApprovals)
            .where(inArray(finalOutApprovals.taskId, pendingTaskIds));

    const revisionCountByTask = new Map<number, number>();
    for (const r of pendingRevisionRows) {
      if (r.stageScope === "CLIENT_REVIEW" && r.action === "CHANGES_REQUESTED") {
        revisionCountByTask.set(
          r.taskId,
          (revisionCountByTask.get(r.taskId) ?? 0) + 1
        );
      }
    }

    const nowMs = Date.now();
    const todayYmd = new Date().toISOString().slice(0, 10);
    const pendingClientApprovals = pendingClientApprovalTasks.map((t) => {
      const dueDateStr = t.approvalDueDate
        ? String(t.approvalDueDate).slice(0, 10)
        : null;
      const isOverdue = Boolean(
        t.exceptionStatus === "OVERDUE" ||
          (t.approvalDueAt && t.approvalDueAt.getTime() < nowMs) ||
          (dueDateStr && dueDateStr < todayYmd)
      );
      return {
        taskId: t.id,
        title: t.title,
        stageLabel: getStageLabel(t.stageKey),
        platform: t.platform,
        contentType: t.contentType,
        publishDate: normalizeDateYmd(t.publishDate ?? t.scheduleDate),
        approvalDueDate: dueDateStr,
        approvalType: t.approvalType ?? null,
        versionNumber: t.versionNumber,
        assetUrl: t.finalOutAssetUrl,
        description: t.description,
        finalOutStatus: t.finalOutStatus,
        exceptionStatus: t.exceptionStatus ?? null,
        isApprovalOverdue: isOverdue,
        isAtRisk: t.isAtRisk,
        submittedForClientAt: t.submittedForClientAt
          ? t.submittedForClientAt.toISOString()
          : null,
        approvalDueAt: t.approvalDueAt ? t.approvalDueAt.toISOString() : null,
        followUpCount: t.followUpCount,
        reminderStage: t.reminderStage ?? "NONE",
        writtenClientExceptionNote: t.writtenClientExceptionNote ?? null,
        clientRevisionCount: revisionCountByTask.get(t.id) ?? 0,
        outOfScopeFlags: t.outOfScopeFlags ?? [],
      };
    });

    const totalTasks = productionStageTasks.length;
    const completedTasks = productionStageTasks.filter(
      (t) => t.executionStatus === "COMPLETE" || t.finalOutStatus === "APPROVED"
    ).length;

    const sixMonthProjection = tenant.isPortalVisible
      ? buildSixMonthRollingCycles(tenant.startDate, {
          clientGroup: tenant.clientGroup,
          rolloutWeekSlot: tenant.rolloutWeekSlot,
          slotCode: tenant.slotCode,
          planTier: tenant.planTier,
          sundayExceptionAllowed: tenant.sundayExceptionAllowed,
          holidayDates: tenant.holidayDates,
          months: 6,
        })
      : [];
    const ownPrepWindow = getContentPrepCycleWindow(tenant.startDate, {
      sundayExceptionAllowed: tenant.sundayExceptionAllowed,
      holidayDates: tenant.holidayDates,
      clientGroup: tenant.clientGroup,
      rolloutWeekSlot: tenant.rolloutWeekSlot,
    });

    if (!tenant.isPortalVisible) {
      return NextResponse.json({
        client: {
          id: tenant.clientId,
          name: tenant.clientName,
          timelineLabel: tenant.timelineLabel,
          cycleRangeLabel: formatContentCycleRange(
            tenant.startDate,
            tenant.endDate,
            tenant.timelineLabel
          ),
          planTier: tenant.planTier,
          planMeta: PLAN_TIER_META[tenant.planTier],
          monthlyPriceInr: tenant.monthlyPriceInr,
          rolloutWeekSlot: tenant.rolloutWeekSlot,
          slotCode: tenant.slotCode,
          clientGroup: tenant.clientGroup,
          operationalFocus: tenant.operationalFocus,
          productionPolicy: tenant.productionPolicy,
          sundayExceptionAllowed: tenant.sundayExceptionAllowed,
          holidayDates: tenant.holidayDates,
          cycleStatus: tenant.cycleStatus,
          startDate: tenant.startDate,
          endDate: tenant.endDate,
          isPortalVisible: false,
        },
        portalDisabledByAdmin: true,
        sixMonthProjection: [],
        contentCycle: {
          hasExplicitRange: hasExplicitCycle,
          startDate: tenant.startDate,
          endDate: tenant.endDate,
          timelineLabel: formatContentCycleRange(
            tenant.startDate,
            tenant.endDate,
            tenant.timelineLabel
          ),
          week3HandoverWindow: getWeek3HandoverWindow(tenant.startDate),
          items: [],
        },
        viewedMonth: {
          year,
          month,
          lastDayAnchorDate: lastDayOfViewedMonth,
          items: [],
        },
        nextMonthPlan: {
          targetYear: nextPeriod.year,
          targetMonth: nextPeriod.month,
          expectedAnchorDate,
          plan: null,
          items: [],
        },
        productionProgress: {
          totalTasks: 0,
          completedTasks: 0,
          stages: [],
          pendingClientApprovals: 0,
        },
      });
    }

    return NextResponse.json({
      client: {
        id: tenant.clientId,
        name: tenant.clientName,
        timelineLabel: tenant.timelineLabel,
        cycleRangeLabel: formatContentCycleRange(
          tenant.startDate,
          tenant.endDate,
          tenant.timelineLabel
        ),
        planTier: tenant.planTier,
        planMeta: PLAN_TIER_META[tenant.planTier],
        monthlyPriceInr: tenant.monthlyPriceInr,
        rolloutWeekSlot: tenant.rolloutWeekSlot,
        slotCode: tenant.slotCode,
        clientGroup: tenant.clientGroup,
        operationalFocus: tenant.operationalFocus,
        productionPolicy: tenant.productionPolicy,
        sundayExceptionAllowed: tenant.sundayExceptionAllowed,
        holidayDates: tenant.holidayDates,
        cycleStatus: tenant.cycleStatus,
        startDate: tenant.startDate,
        endDate: tenant.endDate,
        isPortalVisible: true,
      },
      portalDisabledByAdmin: false,
      sixMonthProjection,
      contentCycle: {
        hasExplicitRange: hasExplicitCycle,
        startDate: tenant.startDate,
        endDate: tenant.endDate,
        timelineLabel: formatContentCycleRange(
          tenant.startDate,
          tenant.endDate,
          tenant.timelineLabel
        ),
        prepWindow: ownPrepWindow,
        week3HandoverWindow: getWeek3HandoverWindow(tenant.startDate),
        items: cycleItems,
      },
      viewedMonth: {
        year,
        month,
        lastDayAnchorDate: lastDayOfViewedMonth,
        items: filteredMonthItems,
      },
      nextMonthPlan: {
        targetYear: nextPeriod.year,
        targetMonth: nextPeriod.month,
        expectedAnchorDate,
        plan: nextMonthPlan ?? null,
        items: nextMonthItems,
      },
      productionProgress: {
        totalTasks,
        completedTasks,
        stages: stageProgress,
        pendingClientApprovals,
      },
    });
  } catch (err) {
    if (err instanceof AuthGuardError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to load client portal overview." },
      { status: 500 }
    );
  }
}
