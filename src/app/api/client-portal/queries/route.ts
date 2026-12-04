import { NextRequest, NextResponse, connection } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientQueries, contentItems, monthlyContentPlans } from "@/db/schema";
import { AuthGuardError, requireClientTenant } from "@/lib/session-guard";

type CreateQueryBody = {
  subject?: string;
  message?: string;
  planId?: number | null;
  contentItemId?: number | null;
};

export async function GET() {
  await connection();

  try {
    const tenant = await requireClientTenant();

    const rows = await db
      .select()
      .from(clientQueries)
      .where(eq(clientQueries.clientId, tenant.clientId))
      .orderBy(desc(clientQueries.createdAt), desc(clientQueries.id));

    return NextResponse.json({ queries: rows });
  } catch (err) {
    if (err instanceof AuthGuardError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to load client queries." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const tenant = await requireClientTenant();
    const body = (await req.json().catch(() => ({}))) as CreateQueryBody;

    const subject = typeof body.subject === "string" ? body.subject.trim() : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";

    if (!subject || !message) {
      return NextResponse.json(
        { error: "Subject and message are required." },
        { status: 400 }
      );
    }

    let validPlanId: number | null = null;
    if (typeof body.planId === "number" && Number.isInteger(body.planId) && body.planId > 0) {
      const [plan] = await db
        .select({ id: monthlyContentPlans.id })
        .from(monthlyContentPlans)
        .where(
          and(
            eq(monthlyContentPlans.id, body.planId),
            eq(monthlyContentPlans.clientId, tenant.clientId)
          )
        )
        .limit(1);
      if (!plan) {
        return NextResponse.json(
          { error: "Referenced plan does not belong to your workspace." },
          { status: 400 }
        );
      }
      validPlanId = plan.id;
    }

    let validContentItemId: number | null = null;
    if (
      typeof body.contentItemId === "number" &&
      Number.isInteger(body.contentItemId) &&
      body.contentItemId > 0
    ) {
      const [item] = await db
        .select({ id: contentItems.id })
        .from(contentItems)
        .where(
          and(
            eq(contentItems.id, body.contentItemId),
            eq(contentItems.clientId, tenant.clientId)
          )
        )
        .limit(1);
      if (!item) {
        return NextResponse.json(
          { error: "Referenced content item does not belong to your workspace." },
          { status: 400 }
        );
      }
      validContentItemId = item.id;
    }

    const [created] = await db
      .insert(clientQueries)
      .values({
        clientId: tenant.clientId,
        createdByUserId: tenant.userId,
        planId: validPlanId,
        contentItemId: validContentItemId,
        subject,
        message,
        status: "OPEN",
      })
      .returning();

    return NextResponse.json({ query: created }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthGuardError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to submit query." },
      { status: 500 }
    );
  }
}