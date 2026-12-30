import { NextRequest, NextResponse, connection } from "next/server";
import {
  evaluateSyncHandoffRoleConflicts,
  getSchedulerOverviewSnapshot,
  runMultiClientAutoScheduler,
  syncDownstreamHandoffs,
} from "@/lib/auto-scheduler";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";

export async function GET() {
  await connection();

  try {
    await requireActiveUser("ADMIN");
    const snapshot = await getSchedulerOverviewSnapshot();
    return NextResponse.json(snapshot);
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/scheduler error:", error);
    return NextResponse.json(
      { error: "Failed to load scheduler overview." },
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

    const mode = body.mode === "APPLY" ? "APPLY" : "PREVIEW";
    const action =
      body.action === "GENERATE_CYCLES_AND_ASSIGN" ||
      body.action === "SYNC_HANDOFFS"
        ? body.action
        : "AUTO_ASSIGN_PENDING";

    const clientIds: number[] | undefined = Array.isArray(body.clientIds)
      ? body.clientIds
          .map((id: unknown) => Number(id))
          .filter((n: number) => Number.isInteger(n) && n > 0)
      : undefined;

    if (action === "SYNC_HANDOFFS") {
      const targetClientId =
        clientIds && clientIds.length === 1 ? clientIds[0] : undefined;
      const [handoffs, syncConflicts] = await Promise.all([
        syncDownstreamHandoffs({
          clientId: targetClientId,
          actorUsername: admin.username,
          actorRole: admin.role,
          apply: mode === "APPLY",
        }),
        evaluateSyncHandoffRoleConflicts({
          clientId: targetClientId,
          apply: mode === "APPLY",
          actorUsername: admin.username,
          actorRole: admin.role,
        }),
      ]);
      return NextResponse.json({
        mode,
        action,
        generatedTaskCount: 0,
        assignments: [],
        conflicts: syncConflicts,
        handoffs,
        diagnostics: {
          pendingCandidateCount: syncConflicts.length,
          alreadyAssignedCount: 0,
          activeTaskCount: 0,
          eligibleRoleStaffCount: 0,
          emptyStateReason:
            handoffs.length === 0 && syncConflicts.length === 0
              ? "All upstream prerequisites, Admin gates, and T-1 Content Cycle dates are already in sync (0 handoff changes needed)."
              : syncConflicts.length > 0 && handoffs.length === 0
                ? `${syncConflicts.length} Preproduction role-scope conflict(s) detected: PRODUCTION_MANAGER is required.`
                : null,
        },
      });
    }

    const result = await runMultiClientAutoScheduler({
      mode,
      action,
      clientIds,
      actorId: admin.id,
      actorUsername: admin.username,
      actorRole: admin.role,
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/scheduler error:", error);
    return NextResponse.json(
      { error: "Failed to run multi-client scheduler." },
      { status: 500 }
    );
  }
}
