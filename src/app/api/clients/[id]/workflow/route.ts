import { NextRequest, NextResponse, connection } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  calendarTasks,
  clients,
  clientWorkflowStages,
} from "@/db/schema";
import {
  buildStarterTasksForStages,
  DEFAULT_CONTENT_PREP_SUBACTIVITIES,
  getNextMondayYmd,
  STANDARD_WORKFLOW_STAGES,
} from "@/lib/content-rollout";
import { canAccessClientId, getInternalScope } from "@/lib/internal-scope";
import {
  runMultiClientAutoScheduler,
  wireClientStageDependencies,
} from "@/lib/auto-scheduler";
import {
  AuthGuardError,
  requireActiveUser,
  requireInternalUser,
} from "@/lib/session-guard";

function slugifyStageKey(label: string, index: number): string {
  const cleaned = label
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned ? `CUSTOM_${cleaned}` : `CUSTOM_STAGE_${index + 1}`;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();

  try {
    const actor = await requireInternalUser();
    const { id } = await context.params;
    const clientId = Number(id);

    if (!Number.isInteger(clientId) || clientId <= 0) {
      return NextResponse.json({ error: "Invalid client ID." }, { status: 400 });
    }

    const scope = await getInternalScope(actor);
    if (!canAccessClientId(scope, clientId)) {
      return NextResponse.json(
        { error: "Forbidden: You are not assigned to this client." },
        { status: 403 }
      );
    }

    const [clientRow] = await db
      .select()
      .from(clients)
      .where(eq(clients.id, clientId))
      .limit(1);

    if (!clientRow) {
      return NextResponse.json({ error: "Client not found." }, { status: 404 });
    }

    const stages = await db
      .select()
      .from(clientWorkflowStages)
      .where(eq(clientWorkflowStages.clientId, clientId))
      .orderBy(asc(clientWorkflowStages.sortOrder), asc(clientWorkflowStages.id));

    return NextResponse.json({ client: clientRow, stages });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/clients/[id]/workflow error:", error);
    return NextResponse.json(
      { error: "Failed to load client workflow." },
      { status: 500 }
    );
  }
}

export async function POST(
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

    const [clientRow] = await db
      .select()
      .from(clients)
      .where(eq(clients.id, clientId))
      .limit(1);

    if (!clientRow) {
      return NextResponse.json({ error: "Client not found." }, { status: 404 });
    }

    const mode =
      body.workflowMode === "CUSTOM" ||
      (body.workflowMode === undefined && clientRow.planTier === "CUSTOM")
        ? ("CUSTOM" as const)
        : ("STANDARD_8_STAGE" as const);

    const selectedStandardKeys: string[] = Array.isArray(
      body.selectedStandardStages
    )
      ? body.selectedStandardStages.filter(
          (k: unknown): k is string => typeof k === "string"
        )
      : [];

    const customStageLabels: string[] = Array.isArray(body.customStages)
      ? body.customStages
          .map((s: unknown) => (typeof s === "string" ? s.trim() : ""))
          .filter(Boolean)
      : [];

    const createStarterTasks = body.createStarterTasks === true;
    const defaultDate =
      typeof body.defaultDate === "string" && body.defaultDate.trim()
        ? body.defaultDate.trim().slice(0, 10)
        : clientRow.startDate ??
          getNextMondayYmd(new Date().toISOString().slice(0, 10));

    const nextStages: Array<{
      clientId: number;
      stageKey: string;
      label: string;
      sortOrder: number;
      isStandard: boolean;
      isEnabled: boolean;
    }> = [];

    if (mode === "STANDARD_8_STAGE") {
      for (const s of STANDARD_WORKFLOW_STAGES) {
        nextStages.push({
          clientId,
          stageKey: s.key,
          label: s.label,
          sortOrder: s.order,
          isStandard: true,
          isEnabled: true,
        });
      }
    } else {
      let order = 1;
      for (const s of STANDARD_WORKFLOW_STAGES) {
        if (selectedStandardKeys.includes(s.key)) {
          nextStages.push({
            clientId,
            stageKey: s.key,
            label: s.label,
            sortOrder: order++,
            isStandard: true,
            isEnabled: true,
          });
        }
      }
      const usedKeys = new Set(nextStages.map((s) => s.stageKey));
      customStageLabels.forEach((label, idx) => {
        let key = slugifyStageKey(label, idx);
        while (usedKeys.has(key)) {
          key = `${key}_${idx + 2}`;
        }
        usedKeys.add(key);
        nextStages.push({
          clientId,
          stageKey: key,
          label,
          sortOrder: order++,
          isStandard: false,
          isEnabled: true,
        });
      });
    }

    await db
      .delete(clientWorkflowStages)
      .where(eq(clientWorkflowStages.clientId, clientId));

    const insertedStages =
      nextStages.length > 0
        ? await db.insert(clientWorkflowStages).values(nextStages).returning()
        : [];

    const [updatedClient] = await db
      .update(clients)
      .set({
        workflowMode: mode,
        isWorkflowInitialized: true,
        updatedAt: new Date(),
      })
      .where(eq(clients.id, clientId))
      .returning();

    if (createStarterTasks && insertedStages.length > 0) {
      const starterTasks = buildStarterTasksForStages({
        clientId,
        clientName: clientRow.name,
        planTier: clientRow.planTier,
        clientGroup: clientRow.clientGroup,
        rolloutWeekSlot: clientRow.rolloutWeekSlot,
        slotCode: clientRow.slotCode,
        stages: insertedStages,
        baseStartDate: defaultDate,
        assignedUserId: null,
        createdBy: admin.id,
        defaultContentPrepSubActivities: DEFAULT_CONTENT_PREP_SUBACTIVITIES,
        sundayExceptionAllowed: clientRow.sundayExceptionAllowed,
        holidayDates: clientRow.holidayDates,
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

    return NextResponse.json({
      client: updatedClient,
      stages: insertedStages,
    });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/clients/[id]/workflow error:", error);
    return NextResponse.json(
      { error: "Failed to initialize client workflow." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireActiveUser("ADMIN");
    const { id } = await context.params;
    const clientId = Number(id);

    if (!Number.isInteger(clientId) || clientId <= 0) {
      return NextResponse.json({ error: "Invalid client ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const action = typeof body.action === "string" ? body.action : "";

    if (action === "ADD_STAGE") {
      const label = typeof body.label === "string" ? body.label.trim() : "";
      if (!label) {
        return NextResponse.json(
          { error: "Stage label is required." },
          { status: 400 }
        );
      }

      const existing = await db
        .select()
        .from(clientWorkflowStages)
        .where(eq(clientWorkflowStages.clientId, clientId))
        .orderBy(asc(clientWorkflowStages.sortOrder));

      const maxOrder = existing.reduce(
        (max, s) => (s.sortOrder > max ? s.sortOrder : max),
        0
      );
      const usedKeys = new Set(existing.map((s) => s.stageKey));

      const standardKey =
        typeof body.standardKey === "string" ? body.standardKey.trim() : "";
      const isStandard = STANDARD_WORKFLOW_STAGES.some(
        (s) => s.key === standardKey
      );

      let stageKey = isStandard
        ? standardKey
        : slugifyStageKey(label, existing.length);
      let suffix = 2;
      while (usedKeys.has(stageKey)) {
        stageKey = `${isStandard ? standardKey : slugifyStageKey(label, existing.length)}_${suffix++}`;
      }

      const [created] = await db
        .insert(clientWorkflowStages)
        .values({
          clientId,
          stageKey,
          label,
          sortOrder: maxOrder + 1,
          isStandard,
          isEnabled: true,
        })
        .returning();

      await db
        .update(clients)
        .set({ isWorkflowInitialized: true, updatedAt: new Date() })
        .where(eq(clients.id, clientId));

      return NextResponse.json({ stage: created }, { status: 201 });
    }

    if (action === "TOGGLE_STAGE") {
      const stageId = Number(body.stageId);
      const isEnabled = Boolean(body.isEnabled);
      if (!Number.isInteger(stageId) || stageId <= 0) {
        return NextResponse.json({ error: "Invalid stageId." }, { status: 400 });
      }
      const [updated] = await db
        .update(clientWorkflowStages)
        .set({ isEnabled, updatedAt: new Date() })
        .where(
          and(
            eq(clientWorkflowStages.id, stageId),
            eq(clientWorkflowStages.clientId, clientId)
          )
        )
        .returning();

      if (!updated) {
        return NextResponse.json({ error: "Stage not found." }, { status: 404 });
      }
      return NextResponse.json({ stage: updated });
    }

    if (action === "DELETE_STAGE") {
      const stageId = Number(body.stageId);
      if (!Number.isInteger(stageId) || stageId <= 0) {
        return NextResponse.json({ error: "Invalid stageId." }, { status: 400 });
      }
      const [deleted] = await db
        .delete(clientWorkflowStages)
        .where(
          and(
            eq(clientWorkflowStages.id, stageId),
            eq(clientWorkflowStages.clientId, clientId)
          )
        )
        .returning({ id: clientWorkflowStages.id });

      if (!deleted) {
        return NextResponse.json({ error: "Stage not found." }, { status: 404 });
      }
      return NextResponse.json({ deletedId: deleted.id });
    }

    return NextResponse.json(
      { error: "Unsupported workflow action." },
      { status: 400 }
    );
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("PATCH /api/clients/[id]/workflow error:", error);
    return NextResponse.json(
      { error: "Failed to update client workflow." },
      { status: 500 }
    );
  }
}
