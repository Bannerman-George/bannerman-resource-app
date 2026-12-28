import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthGuardError, requireClientTenant } from "@/lib/session-guard";
import { formatContentCycleRange, PLAN_TIER_META } from "@/lib/content-rollout";
import ClientPortalDashboard from "@/components/client-portal-dashboard";

async function ClientPortalContent() {
  await connection();

  let tenant;
  try {
    tenant = await requireClientTenant();
  } catch (err) {
    if (err instanceof AuthGuardError) {
      if (err.status === 401) {
        redirect("/login");
      }
      redirect("/dashboard");
    }
    redirect("/login");
  }

  const now = new Date();
  const todayYmd = now.toISOString().slice(0, 10);
  const useCycleStartMonth =
    Boolean(tenant.startDate) &&
    (todayYmd < tenant.startDate! ||
      Boolean(tenant.endDate && todayYmd > tenant.endDate));
  const initialYear = useCycleStartMonth
    ? Number(tenant.startDate!.slice(0, 4))
    : now.getUTCFullYear();
  const initialMonth = useCycleStartMonth
    ? Number(tenant.startDate!.slice(5, 7))
    : now.getUTCMonth() + 1;

  return (
    <ClientPortalDashboard
      initialClient={{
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
        startDate: tenant.startDate,
        endDate: tenant.endDate,
        sundayExceptionAllowed: tenant.sundayExceptionAllowed,
        holidayDates: tenant.holidayDates,
        cycleStatus: tenant.cycleStatus,
        isPortalVisible: tenant.isPortalVisible,
      }}
      initialYear={initialYear}
      initialMonth={initialMonth}
    />
  );
}

export default function ClientPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8F9FC] text-[#525B6E] flex items-center justify-center">
          <p className="text-sm font-medium">Loading client workspace...</p>
        </div>
      }
    >
      <ClientPortalContent />
    </Suspense>
  );
}