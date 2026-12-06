import { NextResponse, connection } from "next/server";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { AuthGuardError, requireActiveUser } from "@/lib/session-guard";

export async function GET() {
  await connection();

  try {
    await requireActiveUser("ADMIN");

    const rows = await db
      .select({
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
      })
      .from(users)
      .orderBy(asc(users.id));

    return NextResponse.json({ users: rows });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/admin/users error:", error);
    return NextResponse.json(
      { error: "Failed to load users." },
      { status: 500 }
    );
  }
}
