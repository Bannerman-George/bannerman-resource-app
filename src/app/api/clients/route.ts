import { NextRequest, NextResponse, connection } from "next/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  calendarTasks,
  clientAssignments,
  clients,
  clientWorkflowStages,
  users,
} from "@/db/schema";
import {
  DEFAULT_CONTENT_PREP_SUBACTIVITIES,
  formatContentCycleRange,
  getClientGroupMeta,
  PLAN_TIER_META,
  resolveClientProductionPolicy,
  STANDARD_WORKFLOW_STAGES,
  type ClientPlanTier,
  type ClientProductionPolicy,
} from "@/lib/content-rollout";
import { getInternalScope } from "@/lib/internal-scope";
import {
  AuthGuardError,
  requireActiveUser,
  requireInternalUser,
} from "@/lib/session-guard";

const VALID_PLAN_TIERS = new Set<ClientPlanTier>([
  "MOMENTUM",
  "GROWTH",
  "AUTHORITY",
  "CUSTOM",
]);

function slugifyStageKey(label: string, index: number): string {
  const cleaned = label
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned ? `CUSTOM_${cleaned}` : `CUSTOM_STAGE_${index + 1}`;
}

export async function GET(request: NextRequest) {
  await connection();

  try {
    const actor = await requireInternalUser();
    const includeArchived =
      request.nextUrl.searchParams.get("includeArchived") === "true" &&
      actor.role === "ADMIN";

    if (actor.role === "ADMIN") {
      const rows = await db
        .select()
        .from(clients)
        .where(includeArchived ? undefined : eq(clients.isArchived, false))
        .orderBy(asc(clients.id));

      return NextResponse.json({ clients: rows });
    }

    const scope = await getInternalScope(actor);
    const accessibleIds = scope.accessibleClientIds ?? [];
    if (accessibleIds.length === 0) {
      return NextResponse.json({ clients: [] });
    }

    const rows = await db
      .select()
      .from(clients)
      .where(
        and(inArray(clients.id, accessibleIds), eq(clients.isArchived, false))
      )
      .orderBy(asc(clients.id));

    return NextResponse.json({ clients: rows });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/clients error:", error);
    return NextResponse.json(
      { error: "Failed to fetch clients." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireActiveUser("ADMIN");

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const timelineLabel =
      typeof body.timelineLabel === "string" ? body.timelineLabel.trim() : "";
    const startDate =
      typeof body.startDate === "string" && body.startDate.trim()
        ? body.startDate.trim()
        : null;
    const endDate =
      typeof body.endDate === "string" && body.endDate.trim()
        ? body.endDate.trim()
        : null;
    if (startDate && endDate && endDate < startDate) {
      return NextResponse.json(
        { error: "Content Month endDate cannot be earlier than startDate." },
        { status: 400 }
      );
    }
    const rawName = name;
    const resolvedTimelineLabel =
      timelineLabel ||
      (startDate && endDate
        ? formatContentCycleRange(startDate, endDate)
        : "");
    const clientGroup =
      typeof body.clientGroup === "string" && body.clientGroup.trim()
        ? body.clientGroup.trim().toUpperCase()
        : null;
    const groupMeta = getClientGroupMeta(clientGroup);
    const operationalFocus =
      typeof body.operationalFocus === "string" && body.operationalFocus.trim()
        ? body.operationalFocus.trim()
        : groupMeta?.defaultFocus ?? null;
    const notes =
      typeof body.notes === "string" && body.notes.trim()
        ? body.notes.trim()
        : null;

    const rawPlanTier =
      typeof body.planTier === "string" ? body.planTier.trim().toUpperCase() : "MOMENTUM";
    if (!VALID_PLAN_TIERS.has(rawPlanTier as ClientPlanTier)) {
      return NextResponse.json(
        { error: "Invalid planTier. Must be MOMENTUM, GROWTH, AUTHORITY, or CUSTOM." },
        { status: 400 }
      );
    }
    const planTier = rawPlanTier as ClientPlanTier;
    const rawPolicy =
      body.productionPolicy && typeof body.productionPolicy === "object"
        ? (body.productionPolicy as Partial<ClientProductionPolicy>)
        : null;
    const productionPolicy = resolveClientProductionPolicy(
      planTier,
      rawPolicy
    );

    const workflowMode =
      planTier === "CUSTOM" || body.workflowMode === "CUSTOM"
        ? ("CUSTOM" as const)
        : ("STANDARD_8_STAGE" as const);

    const rawPrice =
      body.monthlyPriceInr !== undefined &&
      body.monthlyPriceInr !== null &&
      body.monthlyPriceInr !== ""
        ? Number(body.monthlyPriceInr)
        : PLAN_TIER_META[planTier].startingPriceInr;
    if (!Number.isInteger(rawPrice) || rawPrice < 0) {
      return NextResponse.json(
        { error: "monthlyPriceInr must be a non-negative integer." },
        { status: 400 }
      );
    }

    const rawSlot =
      body.rolloutWeekSlot !== undefined &&
      body.rolloutWeekSlot !== null &&
      body.rolloutWeekSlot !== ""
        ? Number(body.rolloutWeekSlot)
        : 1;
    if (!Number.isInteger(rawSlot) || rawSlot < 1 || rawSlot > 4) {
      return NextResponse.json(
        { error: "rolloutWeekSlot must be an integer between 1 and 4." },
        { status: 400 }
      );
    }

    if (!rawName) {
      return NextResponse.json(
        { error: "Client name is required." },
        { status: 400 }
      );
    }
    if (!resolvedTimelineLabel) {
      return NextResponse.json(
        { error: "Timeline label or start/end dates are required." },
        { status: 400 }
      );
    }

    const initializeWorkflow = body.initializeWorkflow !== false;
    const createStarterTasks = body.createStarterTasks === true;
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

    const initialAssignedUserId =
      body.assignedUserId !== undefined &&
      body.assignedUserId !== null &&
      body.assignedUserId !== ""
        ? Number(body.assignedUserId)
        : null;

    if (
      initialAssignedUserId !== null &&
      (!Number.isInteger(initialAssignedUserId) || initialAssignedUserId <= 0)
    ) {
      return NextResponse.json(
        { error: "Invalid assignedUserId." },
        { status: 400 }
      );
    }

    let validAssigneeId: number | null = null;
    if (initialAssignedUserId !== null) {
      const [userRow] = await db
        .select({
          id: users.id,
          role: users.role,
          accountStatus: users.accountStatus,
        })
        .from(users)
        .where(eq(users.id, initialAssignedUserId))
        .limit(1);
      if (!userRow || userRow.accountStatus !== "ACTIVE" || userRow.role === "CLIENT") {
        return NextResponse.json(
          { error: "Assigned user must be an active internal staff member." },
          { status: 400 }
        );
      }
      validAssigneeId = userRow.id;
    }

    const [created] = await db
      .insert(clients)
      .values({
        name: rawName,
        timelineLabel: resolvedTimelineLabel,
        planTier,
        workflowMode,
        isWorkflowInitialized: initializeWorkflow,
        monthlyPriceInr: rawPrice,
        rolloutWeekSlot: rawSlot,
        clientGroup,
        operationalFocus,
        productionPolicy,
        startDate,
        endDate,
        notes,
        isArchived: false,
      })
      .returning();

    if (validAssigneeId !== null) {
      await db
        .insert(clientAssignments)
        .values({
          clientId: created.id,
          userId: validAssigneeId,
          assignedBy: admin.id,
        })
        .onConflictDoNothing();
    }

    const stagesToInsert: Array<{
      clientId: number;
      stageKey: string;
      label: string;
      sortOrder: number;
      isStandard: boolean;
      isEnabled: boolean;
    }> = [];

    if (initializeWorkflow) {
      if (workflowMode === "STANDARD_8_STAGE") {
        for (const s of STANDARD_WORKFLOW_STAGES) {
          stagesToInsert.push({
            clientId: created.id,
            stageKey: s.key,
            label: s.label,
            sortOrder: s.order,
            isStandard: true,
            isEnabled: true,
          });
        }
      } else {
        // CUSTOM mode: supports picking subset of standard stages, adding custom stages, or blank start
        let orderCounter = 1;
        for (const s of STANDARD_WORKFLOW_STAGES) {
          if (selectedStandardKeys.includes(s.key)) {
            stagesToInsert.push({
              clientId: created.id,
              stageKey: s.key,
              label: s.label,
              sortOrder: orderCounter++,
              isStandard: true,
              isEnabled: true,
            });
          }
        }
        const usedKeys = new Set(stagesToInsert.map((s) => s.stageKey));
        customStageLabels.forEach((label, idx) => {
          let key = slugifyStageKey(label, idx);
          if (usedKeys.has(key)) {
            key = `${key}_${idx + 1}`;
          }
          usedKeys.add(key);
          stagesToInsert.push({
            clientId: created.id,
            stageKey: key,
            label,
            sortOrder: orderCounter++,
            isStandard: false,
            isEnabled: true,
          });
        });
      }

      if (stagesToInsert.length > 0) {
        await db.insert(clientWorkflowStages).values(stagesToInsert);

        if (createStarterTasks) {
          const baseDate =
            startDate ?? new Date().toISOString().slice(0, 10);
          await db.insert(calendarTasks).values(
            stagesToInsert.map((stage) => ({
              clientId: created.id,
              assignedUserId: validAssigneeId,
              title: `${stage.label} — ${created.name}`,
              description: `${PLAN_TIER_META[planTier].label} stage ${stage.sortOrder}`,
              stageKey: stage.stageKey,
              stageOrder: stage.sortOrder,
              subActivities:
                stage.stageKey === "CONTENT_PREPARATION"
                  ? DEFAULT_CONTENT_PREP_SUBACTIVITIES.map((a) => ({ ...a }))
                  : null,
              scheduleDate: baseDate,
              productionDeadline: baseDate,
              finalOutStatus: "NOT_READY" as const,
              isClientVisible: true,
              calendarColorState: "HAVENT_INITIATED" as const,
              executionStatus: "HAVENT_INITIATED" as const,
              createdBy: admin.id,
            }))
          );
        }
      }
    }

    return NextResponse.json(
      { client: created, stages: stagesToInsert },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/clients error:", error);
    return NextResponse.json(
      { error: "Failed to create client." },
      { status: 500 }
    );
  }
}
