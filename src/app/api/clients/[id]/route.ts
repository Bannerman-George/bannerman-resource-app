import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, users } from "@/db/schema";
import {
  resolveClientProductionPolicy,
  type ClientPlanTier,
  type ClientProductionPolicy,
} from "@/lib/content-rollout";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";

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
      updates.startDate =
        typeof body.startDate === "string" && body.startDate.trim()
          ? body.startDate.trim()
          : null;
    }

    if (body.endDate === null || typeof body.endDate === "string") {
      updates.endDate =
        typeof body.endDate === "string" && body.endDate.trim()
          ? body.endDate.trim()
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

    if (body.clientGroup === null || typeof body.clientGroup === "string") {
      updates.clientGroup =
        typeof body.clientGroup === "string" && body.clientGroup.trim()
          ? body.clientGroup.trim().toUpperCase()
          : null;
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

    const [updated] = await db
      .update(clients)
      .set(updates)
      .where(eq(clients.id, clientId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Client not found." }, { status: 404 });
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
