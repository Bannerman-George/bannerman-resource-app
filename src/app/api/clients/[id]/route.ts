import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  calendarTasks,
  clients,
  clientWorkflowStages,
  users,
} from "@/db/schema";
import {
  buildStarterTasksForStages,
  DEFAULT_CONTENT_PREP_SUBACTIVITIES,
  evaluateGrowthSlotAllocation,
  evaluateMomentumSlotAllocation,
  formatContentCycleRange,
  getContentCycleEndDate,
  getContentPrepCycleWindow,
  getNextMondayYmd,
  groupCodeToWeekSlot,
  isMondayYmd,
  normalizeSlotCode,
  resolveClientProductionPolicy,
  type ClientPlanTier,
  type ClientProductionPolicy,
  type CycleCloseoutSummary,
  type SlotCode,
} from "@/lib/content-rollout";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";
import {
  runMultiClientAutoScheduler,
  syncDownstreamHandoffs,
  wireClientStageDependencies,
} from "@/lib/auto-scheduler";

const VALID_PLAN_TIERS = new Set<ClientPlanTier>([
  "MOMENTUM",
  "GROWTH",
  "AUTHORITY",
  "CUSTOM",
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireActiveUser("ADMIN");

    const { id } = await context.params;
    const clientId = Number(id);
    if (!Number.isInteger(clientId) || clientId <= 0) {
      return NextResponse.json({ error: "Invalid client ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const [existingClientRow] = await db
      .select()
      .from(clients)
      .where(eq(clients.id, clientId))
      .limit(1);
    if (!existingClientRow) {
      return NextResponse.json({ error: "Client not found." }, { status: 404 });
    }

    const updates: Partial<typeof clients.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (typeof body.name === "string") {
      const trimmed = body.name.trim();
      if (!trimmed) {
        return NextResponse.json(
          { error: "Client name cannot be empty." },
          { status: 400 }
        );
      }
      updates.name = trimmed;
    }

    if (typeof body.timelineLabel === "string") {
      const trimmed = body.timelineLabel.trim();
      if (!trimmed) {
        return NextResponse.json(
          { error: "Timeline label cannot be empty." },
          { status: 400 }
        );
      }
      updates.timelineLabel = trimmed;
    }

    if (typeof body.planTier === "string") {
      const tier = body.planTier.trim().toUpperCase() as ClientPlanTier;
      if (!VALID_PLAN_TIERS.has(tier)) {
        return NextResponse.json({ error: "Invalid planTier." }, { status: 400 });
      }
      updates.planTier = tier;
      if (body.workflowMode === undefined) {
        updates.workflowMode =
          tier === "CUSTOM" ? "CUSTOM" : "STANDARD_8_STAGE";
      }
    }

    if (
      body.workflowMode === "STANDARD_8_STAGE" ||
      body.workflowMode === "CUSTOM"
    ) {
      updates.workflowMode = body.workflowMode;
    }

    if (body.monthlyPriceInr !== undefined) {
      const price = Number(body.monthlyPriceInr);
      if (!Number.isInteger(price) || price < 0) {
        return NextResponse.json(
          { error: "Invalid monthlyPriceInr." },
          { status: 400 }
        );
      }
      updates.monthlyPriceInr = price;
    }

    if (body.rolloutWeekSlot !== undefined) {
      const slot = Number(body.rolloutWeekSlot);
      if (!Number.isInteger(slot) || slot < 1 || slot > 4) {
        return NextResponse.json(
          { error: "rolloutWeekSlot must be between 1 and 4." },
          { status: 400 }
        );
      }
      updates.rolloutWeekSlot = slot;
    }

    if (body.startDate === null || typeof body.startDate === "string") {
      const nextStart =
        typeof body.startDate === "string" && body.startDate.trim()
          ? body.startDate.trim().slice(0, 10)
          : null;
      if (nextStart && !isMondayYmd(nextStart)) {
        const suggested = getNextMondayYmd(nextStart);
        return NextResponse.json(
          {
            error: `Every Content Month must begin on a Monday. Suggested Monday start: ${suggested}.`,
            suggestedStartDate: suggested,
          },
          { status: 400 }
        );
      }
      updates.startDate = nextStart;
      if (nextStart && body.endDate === undefined) {
        updates.endDate = getContentCycleEndDate(nextStart);
      }
      const resolvedGroupForPrep =
        typeof body.clientGroup === "string" && body.clientGroup.trim()
          ? body.clientGroup.trim().toUpperCase()
          : existingClientRow.clientGroup;
      const resolvedSlotForPrep =
        body.rolloutWeekSlot !== undefined
          ? Number(body.rolloutWeekSlot)
          : existingClientRow.rolloutWeekSlot;
      const prepWin = nextStart
        ? getContentPrepCycleWindow(nextStart, {
            sundayExceptionAllowed: body.sundayExceptionAllowed === true,
            holidayDates: Array.isArray(body.holidayDates)
              ? body.holidayDates
              : null,
            clientGroup: resolvedGroupForPrep,
            rolloutWeekSlot: resolvedSlotForPrep,
          })
        : null;
      updates.contentCycleStartDate = prepWin?.startDate ?? null;
      updates.contentCycleEndDate = prepWin?.endDate ?? null;
    }

    if (body.endDate === null || typeof body.endDate === "string") {
      updates.endDate =
        typeof body.endDate === "string" && body.endDate.trim()
          ? body.endDate.trim().slice(0, 10)
          : null;
    }

    if (
      updates.startDate &&
      updates.endDate &&
      String(updates.endDate) < String(updates.startDate)
    ) {
      return NextResponse.json(
        { error: "Content Month endDate cannot be earlier than startDate." },
        { status: 400 }
      );
    }

    if (typeof body.sundayExceptionAllowed === "boolean") {
      updates.sundayExceptionAllowed = body.sundayExceptionAllowed;
    }

    if (
      body.sundayExceptionNote === null ||
      typeof body.sundayExceptionNote === "string"
    ) {
      updates.sundayExceptionNote =
        typeof body.sundayExceptionNote === "string" &&
        body.sundayExceptionNote.trim()
          ? body.sundayExceptionNote.trim()
          : null;
    }

    if (body.holidayDates === null || Array.isArray(body.holidayDates)) {
      updates.holidayDates = Array.isArray(body.holidayDates)
        ? body.holidayDates
            .filter((d: unknown): d is string => typeof d === "string" && Boolean(d.trim()))
            .map((d: string) => d.trim().slice(0, 10))
        : null;
    }

    if (body.clientGroup === null || typeof body.clientGroup === "string") {
      updates.clientGroup =
        typeof body.clientGroup === "string" && body.clientGroup.trim()
          ? body.clientGroup.trim().toUpperCase()
          : null;
    }

    if (body.slotCode === null || typeof body.slotCode === "string") {
      updates.slotCode =
        typeof body.slotCode === "string" && body.slotCode.trim()
          ? normalizeSlotCode(
              body.slotCode,
              updates.planTier ?? existingClientRow.planTier
            )
          : null;
    }

    if (typeof body.isPortalVisible === "boolean") {
      updates.isPortalVisible = body.isPortalVisible;
    }

    if (
      body.action !== "CLOSEOUT_CYCLE" &&
      (updates.planTier !== undefined ||
        updates.clientGroup !== undefined ||
        updates.slotCode !== undefined)
    ) {
      const targetTier = updates.planTier ?? existingClientRow.planTier;
      const targetGroup =
        updates.clientGroup !== undefined
          ? updates.clientGroup
          : existingClientRow.clientGroup;
      const targetSlot =
        updates.slotCode !== undefined
          ? updates.slotCode
          : normalizeSlotCode(existingClientRow.slotCode, targetTier);

      const activePool = await db
        .select({
          id: clients.id,
          name: clients.name,
          planTier: clients.planTier,
          clientGroup: clients.clientGroup,
          slotCode: clients.slotCode,
          rolloutWeekSlot: clients.rolloutWeekSlot,
          isArchived: clients.isArchived,
          cycleStatus: clients.cycleStatus,
        })
        .from(clients)
        .where(eq(clients.isArchived, false));

      if (targetTier === "MOMENTUM") {
        const momEval = evaluateMomentumSlotAllocation(
          activePool,
          targetGroup ?? "GROUP_A",
          (targetSlot === "S2" ? "S2" : "S1") as SlotCode,
          clientId
        );
        if (!momEval.ok) {
          return NextResponse.json(
            { error: momEval.error, slotConflict: true },
            { status: 409 }
          );
        }
        updates.clientGroup = momEval.chosenGroup;
        updates.slotCode = momEval.chosenSlot;
        updates.rolloutWeekSlot = momEval.rolloutWeekSlot;
      } else if (targetTier === "GROWTH") {
        const growthEval = evaluateGrowthSlotAllocation(
          activePool,
          targetGroup,
          clientId
        );
        if (!growthEval.ok || !growthEval.assignedGroup) {
          return NextResponse.json(
            {
              error: growthEval.error,
              blockedContiguousSlots: true,
            },
            { status: 409 }
          );
        }
        updates.clientGroup = growthEval.assignedGroup;
        updates.slotCode = "S1_S2";
        updates.rolloutWeekSlot = growthEval.rolloutWeekSlot;
      } else if (updates.clientGroup !== undefined) {
        updates.rolloutWeekSlot =
          updates.rolloutWeekSlot ?? groupCodeToWeekSlot(updates.clientGroup);
      }
    }

    if (
      body.operationalFocus === null ||
      typeof body.operationalFocus === "string"
    ) {
      updates.operationalFocus =
        typeof body.operationalFocus === "string" &&
        body.operationalFocus.trim()
          ? body.operationalFocus.trim()
          : null;
    }

    if (
      body.productionPolicy &&
      typeof body.productionPolicy === "object"
    ) {
      const [currentClient] = await db
        .select({
          planTier: clients.planTier,
          productionPolicy: clients.productionPolicy,
        })
        .from(clients)
        .where(eq(clients.id, clientId))
        .limit(1);
      if (currentClient) {
        const effectiveTier = updates.planTier ?? currentClient.planTier;
        updates.productionPolicy = resolveClientProductionPolicy(
          effectiveTier,
          {
            ...(currentClient.productionPolicy ?? {}),
            ...(body.productionPolicy as Partial<ClientProductionPolicy>),
          }
        );
      }
    }

    if (body.notes === null || typeof body.notes === "string") {
      updates.notes =
        typeof body.notes === "string" && body.notes.trim()
          ? body.notes.trim()
          : null;
    }

    if (typeof body.isArchived === "boolean") {
      updates.isArchived = body.isArchived;
    }

    if (body.action === "CLOSEOUT_CYCLE") {
      const taskRows = await db
        .select({
          id: calendarTasks.id,
          executionStatus: calendarTasks.executionStatus,
          exceptionStatus: calendarTasks.exceptionStatus,
          delayAttribution: calendarTasks.delayAttribution,
          outOfScopeFlags: calendarTasks.outOfScopeFlags,
        })
        .from(calendarTasks)
        .where(eq(calendarTasks.clientId, clientId));

      const completedTasks = taskRows.filter(
        (t) => t.executionStatus === "COMPLETE"
      ).length;
      const cancelledTasks = taskRows.filter(
        (t) => t.exceptionStatus === "CANCELLED"
      ).length;
      const overdueTasks = taskRows.filter(
        (t) => t.exceptionStatus === "OVERDUE"
      ).length;
      const blockedTasks = taskRows.filter(
        (t) => t.exceptionStatus === "BLOCKED"
      ).length;
      const unfinishedCount = taskRows.filter(
        (t) =>
          t.executionStatus !== "COMPLETE" &&
          t.exceptionStatus !== "CANCELLED"
      ).length;

      const outstandingNotes =
        typeof body.outstandingNotes === "string" &&
        body.outstandingNotes.trim()
          ? body.outstandingNotes.trim()
          : null;

      if (unfinishedCount > 0 && !outstandingNotes && body.acknowledgeOutstanding !== true) {
        return NextResponse.json(
          {
            error: `${unfinishedCount} task(s) are still unfinished (${overdueTasks} overdue, ${blockedTasks} blocked). Document outstanding work notes before closing out the Content Month.`,
            requiresOutstandingAccounting: true,
            unfinishedCount,
          },
          { status: 400 }
        );
      }

      const now = new Date();
      const summary: CycleCloseoutSummary = {
        closedByUsername: admin.username,
        closedAt: now.toISOString(),
        totalTasks: taskRows.length,
        completedTasks,
        overdueTasks,
        blockedTasks,
        cancelledTasks,
        clientDelayCount: taskRows.filter(
          (t) => t.delayAttribution === "CLIENT_DELAY"
        ).length,
        internalDelayCount: taskRows.filter(
          (t) => t.delayAttribution === "INTERNAL_DELAY"
        ).length,
        outOfScopeCount: taskRows.filter(
          (t) => Array.isArray(t.outOfScopeFlags) && t.outOfScopeFlags.length > 0
        ).length,
        outstandingNotes,
      };

      updates.cycleStatus = "CLOSED";
      updates.closedOutAt = now;
      updates.closeoutSummary = summary;
    } else if (body.action === "ACTIVATE_NEW_CYCLE") {
      const nextStart =
        typeof body.startDate === "string" && body.startDate.trim()
          ? body.startDate.trim().slice(0, 10)
          : null;
      if (!nextStart || !isMondayYmd(nextStart)) {
        const suggested = nextStart ? getNextMondayYmd(nextStart) : null;
        return NextResponse.json(
          {
            error: `New Content Month must start on a Monday.${suggested ? ` Suggested: ${suggested}.` : ""}`,
            suggestedStartDate: suggested,
          },
          { status: 400 }
        );
      }
      const nextEnd = getContentCycleEndDate(nextStart);
      const nextPrepWin = getContentPrepCycleWindow(nextStart, {
        sundayExceptionAllowed: body.sundayExceptionAllowed === true,
        holidayDates: Array.isArray(body.holidayDates) ? body.holidayDates : null,
        clientGroup:
          updates.clientGroup !== undefined
            ? updates.clientGroup
            : existingClientRow.clientGroup,
        rolloutWeekSlot:
          updates.rolloutWeekSlot !== undefined
            ? updates.rolloutWeekSlot
            : existingClientRow.rolloutWeekSlot,
      });
      updates.startDate = nextStart;
      updates.endDate = nextEnd;
      updates.contentCycleStartDate = nextPrepWin?.startDate ?? null;
      updates.contentCycleEndDate = nextPrepWin?.endDate ?? null;
      updates.timelineLabel =
        typeof body.timelineLabel === "string" && body.timelineLabel.trim()
          ? body.timelineLabel.trim()
          : formatContentCycleRange(nextStart, nextEnd);
      updates.cycleStatus = "ACTIVE";
      updates.closedOutAt = null;
    }

    const [updated] = await db
      .update(clients)
      .set(updates)
      .where(eq(clients.id, clientId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Client not found." }, { status: 404 });
    }

    if (body.syncContentCycle === true) {
      await syncDownstreamHandoffs({
        clientId,
        actorUsername: admin.username,
        actorRole: admin.role,
        apply: true,
      });
    }

    if (
      body.applyPortalVisibilityToTasks === true &&
      typeof updates.isPortalVisible === "boolean"
    ) {
      await db
        .update(calendarTasks)
        .set({
          isClientVisible: updates.isPortalVisible,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(calendarTasks.clientId, clientId),
            eq(calendarTasks.isPieceWork, false),
            eq(calendarTasks.cycleType, "PRODUCTION_SCHEDULING_CYCLE")
          )
        );
    }

    if (
      body.action === "ACTIVATE_NEW_CYCLE" &&
      body.createStarterTasks === true &&
      updated.startDate
    ) {
      const stages = await db
        .select({
          stageKey: clientWorkflowStages.stageKey,
          label: clientWorkflowStages.label,
          sortOrder: clientWorkflowStages.sortOrder,
        })
        .from(clientWorkflowStages)
        .where(eq(clientWorkflowStages.clientId, clientId))
        .orderBy(asc(clientWorkflowStages.sortOrder));

      if (stages.length > 0) {
        const starterTasks = buildStarterTasksForStages({
          clientId,
          clientName: updated.name,
          planTier: updated.planTier,
          clientGroup: updated.clientGroup,
          rolloutWeekSlot: updated.rolloutWeekSlot,
          slotCode: updated.slotCode,
          stages,
          baseStartDate: String(updated.startDate).slice(0, 10),
          assignedUserId: null,
          createdBy: admin.id,
          defaultContentPrepSubActivities: DEFAULT_CONTENT_PREP_SUBACTIVITIES,
          sundayExceptionAllowed: updated.sundayExceptionAllowed,
          holidayDates: updated.holidayDates,
        });
        if (starterTasks.length > 0) {
          const dbRows = starterTasks.map((item) => {
            const { dependsOnStageKey: _dep, ...rest } = item;
            void _dep;
            return rest;
          });
          await db.insert(calendarTasks).values(dbRows);
          await wireClientStageDependencies(db, clientId);
          if (body.autoAssign === true) {
            await runMultiClientAutoScheduler({
              mode: "APPLY",
              clientIds: [clientId],
              actorId: admin.id,
              actorUsername: admin.username,
              actorRole: admin.role,
            });
          }
        }
      }
    }

    return NextResponse.json({ client: updated });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("PATCH /api/clients/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update client." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireActiveUser("ADMIN");

    const { id } = await context.params;
    const clientId = Number(id);
    if (!Number.isInteger(clientId) || clientId <= 0) {
      return NextResponse.json({ error: "Invalid client ID." }, { status: 400 });
    }

    const deleted = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: clients.id })
        .from(clients)
        .where(eq(clients.id, clientId))
        .limit(1);

      if (!existing) {
        return null;
      }

      // Unlink and revoke any CLIENT portal accounts bound to this workspace before deleting
      // so the users.client_id (onDelete: "restrict") constraint never blocks deletion.
      await tx
        .update(users)
        .set({
          clientId: null,
          accountStatus: "REMOVED",
          updatedAt: new Date(),
        })
        .where(eq(users.clientId, clientId));

      const [removed] = await tx
        .delete(clients)
        .where(eq(clients.id, clientId))
        .returning({ id: clients.id });

      return removed ?? null;
    });

    if (!deleted) {
      return NextResponse.json({ error: "Client not found." }, { status: 404 });
    }

    return NextResponse.json({ deletedId: deleted.id });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("DELETE /api/clients/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete client." },
      { status: 500 }
    );
  }
}
