"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BannermanLogo } from "@/components/app-navbar";
import {
  DayItineraryOverlay,
  useDayItineraryOverlay,
} from "@/components/day-itinerary-overlay";
import { InactivityGuard } from "@/components/inactivity-guard";
import { SignOutButton } from "@/components/sign-out-button";
import {
  buildCrossMonthCycleDates,
  formatShortDateLabel,
  getExceptionStatusMeta,
  getProductionCategoryLabel,
  getWeekdayNameUtc,
  isOperationalDate,
  resolveClientProductionPolicy,
  type ClientPlanTier,
  type ClientProductionPolicy,
} from "@/lib/content-rollout";

interface PlanMeta {
  label: string;
  tagline: string;
  idealFor: string;
  deliverables: string;
  deliverableRangeLabel?: string;
  contentFocus: string;
  startingPriceInr: number;
}

interface ClientSummary {
  id: number;
  name: string;
  timelineLabel: string;
  cycleRangeLabel?: string;
  planTier: ClientPlanTier;
  planMeta: PlanMeta;
  monthlyPriceInr: number;
  rolloutWeekSlot: number;
  clientGroup?: string | null;
  operationalFocus?: string | null;
  productionPolicy?: ClientProductionPolicy;
  startDate?: string | null;
  endDate?: string | null;
  sundayExceptionAllowed?: boolean;
  holidayDates?: string[];
  cycleStatus?: string | null;
}

interface ContentItem {
  id: number;
  taskId?: number | null;
  source?: "CONTENT_ITEM" | "CALENDAR_TASK";
  planId: number;
  clientId: number;
  scheduledDate: string;
  productionDeadline?: string | null;
  executionDate?: string | null;
  approvalDueDate?: string | null;
  approvalType?: string | null;
  publishDate?: string | null;
  approvedAt?: string | null;
  weekNumber?: number | null;
  title: string;
  channel: string;
  contentFormat: string;
  briefOrCaption: string | null;
  assetUrl: string | null;
  stageKey?: string | null;
  stageLabel?: string | null;
  operationalTrack?: string | null;
  productionCategory?: string | null;
  isPieceWork?: boolean;
  finalOutStatus?: string | null;
  exceptionStatus?: string | null;
  delayAttribution?: string | null;
  isAtRisk?: boolean;
  versionNumber?: number;
  reminderStage?: string | null;
  status:
    | "PLANNED"
    | "IN_PROGRESS"
    | "READY_FOR_REVIEW"
    | "APPROVED"
    | "PUBLISHED";
  sortOrder: number;
}

interface StageProgressItem {
  stageKey: string;
  label: string;
  sortOrder: number;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
}

interface PendingClientApprovalItem {
  taskId: number;
  title: string;
  stageLabel: string;
  platform: string | null;
  contentType: string | null;
  productionDeadline?: string | null;
  executionDate?: string | null;
  approvalDueDate?: string | null;
  approvalType?: string | null;
  publishDate: string;
  assetUrl: string | null;
  description: string | null;
  finalOutStatus: string;
  submittedForClientAt?: string | null;
  approvalDueAt?: string | null;
  isApprovalOverdue?: boolean;
  exceptionStatus?: string | null;
  isAtRisk?: boolean;
  versionNumber?: number;
  reminderStage?: string | null;
  followUpCount?: number;
  clientRevisionCount?: number;
}

interface MonthlyPlan {
  id: number;
  clientId: number;
  targetYear: number;
  targetMonth: number;
  approvalAnchorDate: string;
  planTierSnapshot: ClientPlanTier;
  waveType?: string | null;
  weekNumber?: number | null;
  versionNumber?: number;
  reminderStage?: string | null;
  isApprovalOverdue?: boolean;
  status: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "CHANGES_REQUESTED";
  overviewNotes: string | null;
  clientFeedback: string | null;
  approvedAt: string | null;
  approvalDueAt?: string | null;
  followUpCount?: number;
  revisionCount?: number;
  noResponseAdvancedAt?: string | null;
}

interface OverviewResponse {
  client: ClientSummary;
  contentCycle?: {
    hasExplicitRange: boolean;
    startDate: string | null;
    endDate: string | null;
    timelineLabel: string;
    week3HandoverWindow: { startDate: string; endDate: string } | null;
    items: ContentItem[];
  };
  viewedMonth: {
    year: number;
    month: number;
    lastDayAnchorDate: string;
    items: ContentItem[];
  };
  nextMonthPlan: {
    targetYear: number;
    targetMonth: number;
    expectedAnchorDate: string;
    plan: MonthlyPlan | null;
    items: ContentItem[];
  };
  productionProgress?: {
    totalTasks: number;
    completedTasks: number;
    stages: StageProgressItem[];
    pendingClientApprovals: PendingClientApprovalItem[];
  };
}

interface ClientQuery {
  id: number;
  subject: string;
  message: string;
  status: "OPEN" | "IN_REVIEW" | "RESOLVED";
  adminReply: string | null;
  repliedAt: string | null;
  createdAt: string;
  planId: number | null;
  contentItemId: number | null;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatMonthTitle(year: number, month1To12: number): string {
  return `${MONTH_NAMES[month1To12 - 1]} ${year}`;
}

function statusBadgeStyle(status: ContentItem["status"]): string {
  switch (status) {
    case "PUBLISHED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "APPROVED":
      return "bg-teal-50 text-teal-700 border-teal-200";
    case "READY_FOR_REVIEW":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "IN_PROGRESS":
      return "bg-[#EEF2FF] text-[#4C499E] border-[#4C499E]/25";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}

export default function ClientPortalDashboard({
  initialClient,
  initialYear,
  initialMonth,
}: {
  initialClient: ClientSummary;
  initialYear: number;
  initialMonth: number;
}) {
  const routerOverlay = useDayItineraryOverlay();
  const [year, setYear] = useState(initialYear);
  const [month, setMonth] = useState(initialMonth);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const hasInitialCycle = Boolean(
    initialClient.startDate && initialClient.endDate
  );
  const [calendarMode, setCalendarMode] = useState<"cycle" | "month">(
    hasInitialCycle ? "cycle" : "month"
  );
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    if (hasInitialCycle && initialClient.startDate) {
      return initialClient.startDate;
    }
    return `${initialYear}-${pad2(initialMonth)}-01`;
  });
  const [isNextPlanModalOpen, setIsNextPlanModalOpen] = useState(false);

  // Plan decision states
  const [feedbackText, setFeedbackText] = useState("");
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [decisionMessage, setDecisionMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Queries states
  const [queries, setQueries] = useState<ClientQuery[]>([]);
  const [loadingQueries, setLoadingQueries] = useState(true);
  const [querySubject, setQuerySubject] = useState("");
  const [queryMessage, setQueryMessage] = useState("");
  const [linkedContentItemId, setLinkedContentItemId] = useState<string>("");
  const [submittingQuery, setSubmittingQuery] = useState(false);
  const [queryAlert, setQueryAlert] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Final Out client deliverable decision states
  const [deliverableRemarkByTask, setDeliverableRemarkByTask] = useState<
    Record<number, string>
  >({});
  const [submittingDeliverableId, setSubmittingDeliverableId] = useState<
    number | null
  >(null);
  const [deliverableAlert, setDeliverableAlert] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadOverview = useCallback(async (targetY: number, targetM: number) => {
    setLoadingOverview(true);
    setOverviewError(null);
    try {
      const res = await fetch(
        `/api/client-portal/overview?year=${targetY}&month=${targetM}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load content calendar.");
      }
      setOverview(data);
      if (data.nextMonthPlan?.plan?.clientFeedback) {
        setFeedbackText(data.nextMonthPlan.plan.clientFeedback);
      } else {
        setFeedbackText("");
      }
    } catch (err) {
      setOverviewError(
        err instanceof Error ? err.message : "Failed to load overview."
      );
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const loadQueries = useCallback(async () => {
    setLoadingQueries(true);
    try {
      const res = await fetch("/api/client-portal/queries", {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.queries)) {
        setQueries(data.queries);
      }
    } finally {
      setLoadingQueries(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const syncOverview = async () => {
      try {
        const res = await fetch(
          `/api/client-portal/overview?year=${year}&month=${month}`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          throw new Error(data.error || "Failed to load content calendar.");
        }
        setOverview(data);
        setOverviewError(null);
        if (data.nextMonthPlan?.plan?.clientFeedback) {
          setFeedbackText(data.nextMonthPlan.plan.clientFeedback);
        } else {
          setFeedbackText("");
        }
      } catch (err) {
        if (active) {
          setOverviewError(
            err instanceof Error ? err.message : "Failed to load overview."
          );
        }
      } finally {
        if (active) setLoadingOverview(false);
      }
    };

    void syncOverview();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void syncOverview();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    return () => {
      active = false;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [year, month]);

  useEffect(() => {
    let active = true;
    const syncQueries = async () => {
      try {
        const res = await fetch("/api/client-portal/queries", {
          cache: "no-store",
        });
        const data = await res.json();
        if (active && res.ok && Array.isArray(data.queries)) {
          setQueries(data.queries);
        }
      } finally {
        if (active) setLoadingQueries(false);
      }
    };

    void syncQueries();
    return () => {
      active = false;
    };
  }, []);

  const client = overview?.client ?? initialClient;

  // Build calendar grid cells
  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const cells: Array<{
      ymd: string | null;
      dayNumber: number | null;
      isLastDayOfMonth: boolean;
    }> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ ymd: null, dayNumber: null, isLastDayOfMonth: false });
    }

    for (let d = 1; d <= totalDays; d++) {
      const ymd = `${year}-${pad2(month)}-${pad2(d)}`;
      cells.push({
        ymd,
        dayNumber: d,
        isLastDayOfMonth: d === totalDays,
      });
    }

    return cells;
  }, [year, month]);

  const hasExplicitCycle = Boolean(
    overview?.contentCycle?.hasExplicitRange ||
      (client.startDate && client.endDate)
  );
  const effectiveCycleStart =
    overview?.contentCycle?.startDate ?? client.startDate ?? null;
  const effectiveCycleEnd =
    overview?.contentCycle?.endDate ?? client.endDate ?? null;

  const itemsByDate = useMemo(() => {
    const map = new Map<string, ContentItem[]>();
    const activeItems =
      calendarMode === "cycle" && hasExplicitCycle
        ? overview?.contentCycle?.items ?? []
        : overview?.viewedMonth.items ?? [];
    for (const item of activeItems) {
      if (item.isPieceWork || item.productionCategory === "PIECE_WORK") {
        continue;
      }
      const existing = map.get(item.scheduledDate) ?? [];
      existing.push(item);
      map.set(item.scheduledDate, existing);
    }
    return map;
  }, [overview, calendarMode, hasExplicitCycle]);

  const overlayItems = routerOverlay.activeDay
    ? itemsByDate.get(routerOverlay.activeDay.dateKey) ?? []
    : [];

  const cycleWeeks = useMemo(() => {
    if (
      calendarMode !== "cycle" ||
      !effectiveCycleStart ||
      !effectiveCycleEnd
    ) {
      return [];
    }
    const dates = buildCrossMonthCycleDates(
      effectiveCycleStart,
      effectiveCycleEnd
    );
    const weeks: Array<{
      weekNumber: number;
      days: Array<{
        ymd: string;
        shortLabel: string;
        weekday: string;
        isNonOperational: boolean;
        isHoliday: boolean;
      }>;
    }> = [];
    const clientData = overview?.client ?? initialClient;
    const holidays = clientData.holidayDates ?? [];
    const allowSun = Boolean(clientData.sundayExceptionAllowed);
    for (let i = 0; i < dates.length; i += 7) {
      const chunk = dates.slice(i, i + 7);
      weeks.push({
        weekNumber: Math.floor(i / 7) + 1,
        days: chunk.map((ymd) => ({
          ymd,
          shortLabel: formatShortDateLabel(ymd),
          weekday: getWeekdayNameUtc(ymd),
          isHoliday: holidays.includes(ymd),
          isNonOperational: !isOperationalDate(ymd, {
            sundayExceptionAllowed: allowSun,
            holidayDates: holidays,
          }).operational,
        })),
      });
    }
    return weeks;
  }, [calendarMode, effectiveCycleStart, effectiveCycleEnd, overview, initialClient]);

  const selectedDateItems = useMemo(
    () => itemsByDate.get(selectedDate) ?? [],
    [itemsByDate, selectedDate]
  );

  const handlePrevMonth = () => {
    const prevM = month === 1 ? 12 : month - 1;
    const prevY = month === 1 ? year - 1 : year;
    setLoadingOverview(true);
    setYear(prevY);
    setMonth(prevM);
    setSelectedDate(`${prevY}-${pad2(prevM)}-01`);
  };

  const handleNextMonth = () => {
    const nextM = month === 12 ? 1 : month + 1;
    const nextY = month === 12 ? year + 1 : year;
    setLoadingOverview(true);
    setYear(nextY);
    setMonth(nextM);
    setSelectedDate(`${nextY}-${pad2(nextM)}-01`);
  };

  const handleToday = () => {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = now.getUTCMonth() + 1;
    const d = now.getUTCDate();
    setLoadingOverview(true);
    setYear(y);
    setMonth(m);
    setSelectedDate(`${y}-${pad2(m)}-${pad2(d)}`);
  };

  const handlePlanDecision = async (
    decision: "APPROVED" | "CHANGES_REQUESTED"
  ) => {
    const plan = overview?.nextMonthPlan.plan;
    if (!plan) return;

    setSubmittingDecision(true);
    setDecisionMessage(null);
    try {
      const res = await fetch(`/api/client-portal/plans/${plan.id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          feedback: feedbackText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to submit decision.");
      }
      setDecisionMessage({
        type: "success",
        text:
          decision === "APPROVED"
            ? "Next month's content itinerary has been approved."
            : data.overRevisionLimit
              ? `Change request sent (revision #${data.revisionCount}; exceeds included ${data.includedRevisionRounds} review rounds — extra-scope policy may apply).`
              : "Change request sent to the Bannerman team.",
      });
      await loadOverview(year, month);
    } catch (err) {
      setDecisionMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Action failed.",
      });
    } finally {
      setSubmittingDecision(false);
    }
  };

  const handleCreateQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!querySubject.trim() || !queryMessage.trim()) return;

    setSubmittingQuery(true);
    setQueryAlert(null);
    try {
      const res = await fetch("/api/client-portal/queries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: querySubject.trim(),
          message: queryMessage.trim(),
          planId: overview?.nextMonthPlan.plan?.id ?? null,
          contentItemId: linkedContentItemId
            ? Number(linkedContentItemId)
            : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to send query.");
      }
      setQuerySubject("");
      setQueryMessage("");
      setLinkedContentItemId("");
      setQueryAlert({
        type: "success",
        text: "Your message has been sent to the Bannerman team.",
      });
      await loadQueries();
    } catch (err) {
      setQueryAlert({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to send query.",
      });
    } finally {
      setSubmittingQuery(false);
    }
  };

  const handleDeliverableDecision = async (
    taskId: number,
    decision: "APPROVED" | "CHANGES_REQUESTED"
  ) => {
    setSubmittingDeliverableId(taskId);
    setDeliverableAlert(null);
    try {
      const res = await fetch(`/api/client-portal/tasks/${taskId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          remarks: deliverableRemarkByTask[taskId] ?? "",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to submit deliverable decision.");
      }
      setDeliverableRemarkByTask((prev) => ({ ...prev, [taskId]: "" }));
      setDeliverableAlert({
        type: "success",
        text:
          decision === "APPROVED"
            ? "Deliverable approved for Scheduling!"
            : data.overRevisionLimit
              ? `Revision request sent (revision #${data.clientRevisionCount}; exceeds included ${data.includedRevisionRounds} review rounds — extra-scope terms apply).`
              : "Revision request sent back to the Bannerman production team.",
      });
      await loadOverview(year, month);
    } catch (err) {
      setDeliverableAlert({
        type: "error",
        text: err instanceof Error ? err.message : "Decision failed.",
      });
    } finally {
      setSubmittingDeliverableId(null);
    }
  };

  const nextPlan = overview?.nextMonthPlan.plan ?? null;
  const nextPeriodLabel = overview
    ? formatMonthTitle(
        overview.nextMonthPlan.targetYear,
        overview.nextMonthPlan.targetMonth
      )
    : "";

  const anchorBadgeStyle =
    nextPlan?.status === "APPROVED"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : nextPlan?.status === "PENDING_APPROVAL" ||
        nextPlan?.status === "CHANGES_REQUESTED"
      ? "bg-amber-50 text-amber-800 border-amber-300"
      : "bg-[#EEF2FF] text-[#4C499E] border-[#4C499E]/25";

  return (
    <div className="min-h-screen bg-[#F8F9FC] text-[#1E2433]">
      <InactivityGuard />
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <BannermanLogo className="h-8 w-auto" />
              <span className="rounded-full bg-[#4C499E] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                Client Portal
              </span>
              <span className="rounded-full border border-[#D8BE18]/60 bg-[#D8BE18]/15 px-2.5 py-0.5 text-xs font-semibold text-[#7A6600]">
                {client.planMeta.label}
                {/* Pricing hidden in client portal: · ₹{client.monthlyPriceInr.toLocaleString("en-IN")}/mo */}
              </span>
              {(client.cycleRangeLabel || client.timelineLabel) && (
                <span className="rounded-full border border-slate-200 bg-[#F8F9FC] px-2.5 py-0.5 text-xs font-semibold text-[#4C499E]">
                  Content Month: {client.cycleRangeLabel ?? client.timelineLabel}
                </span>
              )}
            </div>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#1E2433]">
              {client.name}
            </h1>
            <p className="text-xs text-[#525B6E]">
              {client.planMeta.tagline} — {client.planMeta.deliverables}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {nextPlan && (
              <button
                type="button"
                onClick={() => {
                  setDecisionMessage(null);
                  setIsNextPlanModalOpen(true);
                }}
                className={`rounded-full px-4 py-2 text-xs font-bold shadow-xs transition ${
                  nextPlan.status === "APPROVED"
                    ? "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                    : "bg-[#FACC15] text-[#1E293B] hover:bg-[#EAB308]"
                }`}
              >
                {nextPlan.status === "APPROVED"
                  ? `✓ ${nextPeriodLabel} Plan Approved`
                  : `Review & Approve ${nextPeriodLabel} Plan`}
              </button>
            )}
            <SignOutButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
        {overviewError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
            {overviewError}
          </div>
        )}

        {/* High-Level Production Progress & Admin-Approved Final Out Sign-Off */}
        {overview?.productionProgress && (
          <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
                  Production Pipeline
                </p>
                <h2 className="mt-0.5 text-base font-bold text-[#1E2433]">
                  High-Level Production Progress
                </h2>
              </div>
              <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-bold text-[#4C499E]">
                {overview.productionProgress.completedTasks} /{" "}
                {overview.productionProgress.totalTasks} deliverables completed
              </span>
            </div>

            {overview.productionProgress.stages.length > 0 && (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {overview.productionProgress.stages.map((st) => {
                  const isDone =
                    st.totalTasks > 0 && st.completedTasks === st.totalTasks;
                  const isActive = st.inProgressTasks > 0 && !isDone;
                  return (
                    <div
                      key={st.stageKey}
                      className={`rounded-xl border p-3 transition ${
                        isDone
                          ? "border-emerald-200 bg-emerald-50/70"
                          : isActive
                            ? "border-[#4C499E]/35 bg-[#EEF2FF]/70"
                            : "border-slate-200 bg-[#F8F9FC]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                          Stage {st.sortOrder}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isDone
                              ? "bg-emerald-100 text-emerald-800"
                              : isActive
                                ? "bg-[#4C499E] text-white"
                                : "bg-slate-200/80 text-slate-600"
                          }`}
                        >
                          {isDone
                            ? "Done"
                            : isActive
                              ? "In Progress"
                              : st.totalTasks > 0
                                ? "Queued"
                                : "Upcoming"}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-bold text-[#1E2433]">
                        {st.label}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#525B6E]">
                        {st.totalTasks === 0
                          ? "No tasks yet"
                          : `${st.completedTasks}/${st.totalTasks} complete`}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {deliverableAlert && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                  deliverableAlert.type === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {deliverableAlert.text}
              </div>
            )}

            {overview.productionProgress.pendingClientApprovals.length > 0 && (
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#1E2433]">
                    Final Out Ready for Your Approval (
                    {overview.productionProgress.pendingClientApprovals.length})
                  </h3>
                  <span className="rounded-full bg-[#FACC15] px-2.5 py-0.5 text-[11px] font-bold text-[#1E293B]">
                    Admin Verified
                  </span>
                </div>

                <div className="space-y-2.5">
                  {overview.productionProgress.pendingClientApprovals.map(
                    (item) => {
                      const isBusy = submittingDeliverableId === item.taskId;
                      return (
                        <div
                          key={item.taskId}
                          className="rounded-xl border border-[#4C499E]/25 bg-[#F8F9FC] p-4 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-sm font-bold text-[#1E2433]">
                                  {item.title}
                                </p>
                                {(item.versionNumber ?? 1) > 1 && (
                                  <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                    Rev v{item.versionNumber}
                                  </span>
                                )}
                                {(item.isApprovalOverdue || item.exceptionStatus === "OVERDUE") && (
                                  <span className="rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                    Client Approval Overdue (Action Required — Silence Does Not Approve)
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#525B6E]">
                                {item.stageLabel} · Publish: {item.publishDate}
                                {item.platform ? ` · ${item.platform}` : ""}
                                {item.contentType
                                  ? ` · ${item.contentType}`
                                  : ""}
                              </p>
                              {(item.productionDeadline ||
                                item.executionDate ||
                                item.approvalDueDate) && (
                                <p className="mt-0.5 text-[11px] text-[#525B6E]">
                                  {item.productionDeadline
                                    ? `Prod Due: ${item.productionDeadline} · `
                                    : ""}
                                  {item.executionDate
                                    ? `Exec/Shoot: ${item.executionDate} · `
                                    : ""}
                                  {item.approvalDueDate
                                    ? `Approval Due: ${item.approvalDueDate}`
                                    : ""}
                                </p>
                              )}
                              <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-[#525B6E]">
                                {item.approvalDueAt && (
                                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                                    1-Day Approval Window (Due:{" "}
                                    {item.approvalDueAt.slice(0, 10)})
                                  </span>
                                )}
                                {item.reminderStage && (
                                  <span className="rounded-full border border-amber-200 bg-white px-2 py-0.5 font-semibold text-amber-800">
                                    Reminder: {item.reminderStage}
                                  </span>
                                )}
                                <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 font-semibold text-[#525B6E]">
                                  Revision Rounds Used:{" "}
                                  {item.clientRevisionCount ?? 0} /{" "}
                                  {
                                    resolveClientProductionPolicy(
                                      client.planTier,
                                      client.productionPolicy
                                    ).includedRevisionRounds
                                  }
                                </span>
                              </div>
                            </div>
                            {item.assetUrl && (
                              <a
                                href={item.assetUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-full border border-[#4C499E]/30 bg-white px-3 py-1 text-xs font-semibold text-[#4C499E] hover:bg-[#EEF2FF]"
                              >
                                Preview Final Out ↗
                              </a>
                            )}
                          </div>

                          <div className="flex flex-col gap-2 sm:flex-row">
                            <input
                              type="text"
                              value={deliverableRemarkByTask[item.taskId] ?? ""}
                              onChange={(e) =>
                                setDeliverableRemarkByTask((prev) => ({
                                  ...prev,
                                  [item.taskId]: e.target.value,
                                }))
                              }
                              placeholder="Optional note on approval, or required feedback for edits..."
                              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-[#4C499E]"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleDeliverableDecision(
                                    item.taskId,
                                    "CHANGES_REQUESTED"
                                  )
                                }
                                className="rounded-full border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                              >
                                Request Edits
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleDeliverableDecision(
                                    item.taskId,
                                    "APPROVED"
                                  )
                                }
                                className="rounded-full bg-[#4C499E] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#3F3C87] disabled:opacity-50"
                              >
                                {isBusy ? "Saving..." : "Approve Final Out"}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Calendar + Selected Day Agenda */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Monthly Content Calendar */}
          <section className="lg:col-span-2 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
                  Content Rollout
                </p>
                <h2 className="mt-0.5 text-lg font-bold tracking-tight text-[#1E2433]">
                  {calendarMode === "cycle" && hasExplicitCycle
                    ? `Content Month: ${
                        overview?.contentCycle?.timelineLabel ??
                        client.cycleRangeLabel ??
                        client.timelineLabel
                      }`
                    : `${formatMonthTitle(year, month)} Content Timeline`}
                </h2>
                <p className="mt-0.5 text-xs text-[#525B6E]">
                  {calendarMode === "cycle" && hasExplicitCycle
                    ? "Cross-month Content Cycle timeline (Weeks 1–4) spanning scheduled deliverables across calendar month boundaries."
                    : (
                      <>
                        Click any date for deliverables, or click the{" "}
                        <span className="font-semibold text-[#9A6B00]">
                          last day of the month
                        </span>{" "}
                        to review &amp; approve next month&apos;s plan.
                      </>
                    )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {hasExplicitCycle && (
                  <div className="inline-flex rounded-full border border-slate-200 bg-[#F8F9FC] p-0.5 mr-1">
                    <button
                      type="button"
                      onClick={() => setCalendarMode("cycle")}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        calendarMode === "cycle"
                          ? "bg-[#4C499E] text-white"
                          : "text-[#525B6E] hover:text-[#4C499E]"
                      }`}
                    >
                      Content Cycle
                    </button>
                    <button
                      type="button"
                      onClick={() => setCalendarMode("month")}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        calendarMode === "month"
                          ? "bg-[#4C499E] text-white"
                          : "text-[#525B6E] hover:text-[#4C499E]"
                      }`}
                    >
                      Calendar Month
                    </button>
                  </div>
                )}
                {calendarMode === "month" && (
                  <>
                    <button
                      type="button"
                      onClick={handlePrevMonth}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:border-[#4C499E] hover:bg-slate-50 hover:text-[#4C499E]"
                    >
                      ← Prev
                    </button>
                    <button
                      type="button"
                      onClick={handleToday}
                      className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:border-[#4C499E] hover:bg-slate-50 hover:text-[#4C499E]"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={handleNextMonth}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:border-[#4C499E] hover:bg-slate-50 hover:text-[#4C499E]"
                    >
                      Next →
                    </button>
                  </>
                )}
              </div>
            </div>

            {calendarMode === "cycle" && hasExplicitCycle ? (
              <div className="mt-4 space-y-3">
                {overview?.contentCycle?.week3HandoverWindow && (
                  <div className="rounded-xl border border-[#D8BE18]/50 bg-[#D8BE18]/10 px-3.5 py-2 text-xs text-[#7A6600]">
                    <strong>Week 3 Milestone:</strong> Monthly Performance
                    Analytical Report &amp; Upcoming Monthly Content Plan
                    Handover (
                    {formatShortDateLabel(
                      overview.contentCycle.week3HandoverWindow.startDate
                    )}{" "}
                    –{" "}
                    {formatShortDateLabel(
                      overview.contentCycle.week3HandoverWindow.endDate
                    )}
                    )
                  </div>
                )}

                {cycleWeeks.map((wk) => (
                  <div
                    key={wk.weekNumber}
                    className={`rounded-xl border p-3 ${
                      wk.weekNumber === 3
                        ? "border-[#D8BE18] bg-[#D8BE18]/8"
                        : "border-slate-200 bg-[#F8F9FC]/60"
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#4C499E]">
                        Week {wk.weekNumber}
                        {wk.weekNumber === 3 && (
                          <span className="ml-2 rounded-full bg-[#FACC15] px-2 py-0.5 text-[10px] font-bold text-[#1E293B]">
                            Analytics &amp; Plan Handover
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] text-[#64748B]">
                        {wk.days[0]?.shortLabel} –{" "}
                        {wk.days[wk.days.length - 1]?.shortLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 md:grid-cols-7">
                      {wk.days.map((cell) => {
                        const dayItems = itemsByDate.get(cell.ymd) ?? [];
                        const isSelected = selectedDate === cell.ymd;
                        return (
                          <button
                            key={cell.ymd}
                            type="button"
                            {...routerOverlay.getCellInteractionProps(cell.ymd, () =>
                              setSelectedDate(cell.ymd)
                            )}
                            className={`min-h-[86px] rounded-xl border p-2 text-left transition flex flex-col justify-between ${
                              isSelected
                                ? "border-[#4C499E] bg-[#EEF2FF] shadow-xs"
                                : cell.isNonOperational
                                  ? "border-dashed border-slate-300 bg-slate-100/80 text-slate-500"
                                  : "border-slate-200 bg-white hover:border-[#4C499E]/40 hover:bg-[#F8F9FC]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <div>
                                <span className="block text-[10px] font-semibold uppercase text-[#64748B]">
                                  {cell.weekday}
                                </span>
                                <span className="text-xs font-bold text-[#1E2433]">
                                  {cell.shortLabel}
                                </span>
                              </div>
                              {dayItems.length > 0 && (
                                <span className="rounded-full bg-[#F2B705]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#9A6B00]">
                                  {dayItems.length}
                                </span>
                              )}
                            </div>

                            <div className="mt-1 space-y-1">
                              {dayItems.slice(0, 2).map((item) => (
                                <div
                                  key={item.id}
                                  className={`truncate rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                                    isSelected
                                      ? "bg-white/90 text-[#4C499E]"
                                      : "bg-[#F8F9FC] text-[#525B6E]"
                                  }`}
                                >
                                  {item.title}
                                </div>
                              ))}
                              {dayItems.length > 2 && (
                                <div className="text-[10px] font-semibold text-[#4C499E]">
                                  +{dayItems.length - 2} more
                                </div>
                              )}
                              {cell.isNonOperational && dayItems.length === 0 && (
                                <span className="block text-[9px] font-semibold text-slate-500">
                                  {cell.isHoliday ? "Holiday" : "Sun Non-Op"}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <>
            {/* Weekday Header */}
            <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-1.5">
                  {day}
                </div>
              ))}
            </div>

            {/* Days Grid */}
            <div className="mt-1.5 grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (!cell.ymd || !cell.dayNumber) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[88px] rounded-xl border border-transparent bg-[#F8F9FC]/60"
                    />
                  );
                }

                const dayItems = itemsByDate.get(cell.ymd) ?? [];
                const isSelected = selectedDate === cell.ymd;

                return (
                  <button
                    key={cell.ymd}
                    type="button"
                    {...routerOverlay.getCellInteractionProps(cell.ymd, () => {
                      setSelectedDate(cell.ymd!);
                      if (cell.isLastDayOfMonth) {
                        setDecisionMessage(null);
                        setIsNextPlanModalOpen(true);
                      }
                    })}
                    className={`min-h-[88px] rounded-xl border p-2 text-left transition flex flex-col justify-between ${
                      cell.isLastDayOfMonth
                        ? "border-[#D8BE18] bg-[#D8BE18]/12 hover:bg-[#D8BE18]/20 ring-1 ring-[#D8BE18]/30"
                        : isSelected
                        ? "border-[#4C499E] bg-[#EEF2FF] shadow-xs"
                        : "border-slate-200 bg-white hover:border-[#4C499E]/40 hover:bg-[#F8F9FC]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-xs font-bold ${
                          cell.isLastDayOfMonth
                            ? "text-[#7A6600]"
                            : isSelected
                            ? "text-[#4C499E]"
                            : "text-[#1E2433]"
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                      {dayItems.length > 0 && (
                        <span className="rounded-full bg-[#F2B705]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#9A6B00]">
                          {dayItems.length}
                        </span>
                      )}
                    </div>

                    <div className="mt-1 space-y-1">
                      {dayItems.slice(0, 2).map((item) => (
                        <div
                          key={item.id}
                          className={`truncate rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                            isSelected
                              ? "bg-white/90 text-[#4C499E]"
                              : "bg-[#F8F9FC] text-[#525B6E]"
                          }`}
                        >
                          {item.title}
                        </div>
                      ))}
                      {dayItems.length > 2 && (
                        <div className="text-[10px] font-semibold text-[#4C499E]">
                          +{dayItems.length - 2} more
                        </div>
                      )}

                      {cell.isLastDayOfMonth && (
                        <div
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-tight ${anchorBadgeStyle}`}
                        >
                          {nextPlan?.status === "APPROVED"
                            ? "Next Plan: Approved"
                            : nextPlan
                            ? "Approve Next Plan"
                            : "Next Month Plan"}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
              </>
            )}

            {loadingOverview && (
              <p className="mt-3 text-xs font-medium text-[#64748B]">
                Refreshing schedule...
              </p>
            )}
          </section>

          {/* Selected Date Details + Plan Tier Summary */}
          <aside className="space-y-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                    Selected Date
                  </p>
                  <h3 className="text-sm font-bold text-[#1E2433]">
                    {selectedDate}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => routerOverlay.openPinnedDay(selectedDate)}
                    className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#4C499E] transition hover:bg-indigo-100"
                  >
                    Full Itinerary
                  </button>
                  {selectedDate === overview?.viewedMonth.lastDayAnchorDate && (
                    <button
                      type="button"
                      onClick={() => setIsNextPlanModalOpen(true)}
                      className="text-xs font-bold text-[#4C499E] hover:underline"
                    >
                      Open {nextPeriodLabel} Plan →
                    </button>
                  )}
                </div>
              </div>

              {selectedDateItems.length === 0 ? (
                <p className="mt-4 text-xs text-[#64748B]">
                  No content drops scheduled on this date.
                </p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {selectedDateItems.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-[#F8F9FC] p-3.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-semibold text-[#1E2433]">
                            {item.title}
                          </p>
                          {(item.versionNumber ?? 1) > 1 && (
                            <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Rev v{item.versionNumber}
                            </span>
                          )}
                          {item.exceptionStatus && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                getExceptionStatusMeta(item.exceptionStatus)
                                  ?.badgeStyle ??
                                "border-slate-200 bg-slate-100 text-slate-700"
                              }`}
                            >
                              {getExceptionStatusMeta(item.exceptionStatus)
                                ?.label ?? item.exceptionStatus}
                            </span>
                          )}
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeStyle(
                            item.status
                          )}`}
                        >
                          {item.status.replaceAll("_", " ")}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-[#4C499E]">
                        {item.channel} · {item.contentFormat}
                        {item.productionCategory
                          ? ` · ${getProductionCategoryLabel(item.productionCategory)}`
                          : ""}
                        {item.stageLabel ? ` · ${item.stageLabel}` : ""}
                        {item.weekNumber ? ` · Week ${item.weekNumber}` : ""}
                      </p>
                      {(item.publishDate ||
                        item.productionDeadline ||
                        item.executionDate ||
                        item.approvalDueDate ||
                        item.approvedAt) && (
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[#525B6E]">
                          {item.productionDeadline && (
                            <span>Prod Deadline: {item.productionDeadline}</span>
                          )}
                          {item.executionDate && (
                            <span>Shoot/Exec: {item.executionDate}</span>
                          )}
                          {item.approvalDueDate && (
                            <span>Approval Due: {item.approvalDueDate}</span>
                          )}
                          {item.publishDate && (
                            <span>Publish: {item.publishDate}</span>
                          )}
                          {item.approvedAt && (
                            <span>Approved: {item.approvedAt.slice(0, 10)}</span>
                          )}
                        </div>
                      )}
                      {item.finalOutStatus && item.finalOutStatus !== "NOT_READY" && (
                        <p className="text-[11px] font-semibold text-[#525B6E]">
                          Final Out: {item.finalOutStatus.replaceAll("_", " ")}
                        </p>
                      )}
                      {item.briefOrCaption && (
                        <p className="text-xs text-[#525B6E] whitespace-pre-line">
                          {item.briefOrCaption}
                        </p>
                      )}
                      {item.assetUrl && (
                        <a
                          href={item.assetUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block text-xs font-semibold text-[#4C499E] hover:underline"
                        >
                          Preview Asset ↗
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Active Plan Card — Featured Brand Indigo Callout */}
            <div className="rounded-2xl border border-[#4C499E] bg-[#4C499E] p-5 text-white shadow-[0_8px_24px_rgba(76,73,158,0.22)] space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-200">
                Active Subscription Tier
              </p>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-lg font-bold text-white">
                  {client.planMeta.label}
                </h3>
                {/* Pricing hidden in client portal:
                <span className="rounded-full bg-[#FACC15] px-3 py-0.5 text-xs font-bold text-[#1E293B]">
                  ₹{client.monthlyPriceInr.toLocaleString("en-IN")}/mo
                </span>
                */}
              </div>
              <p className="text-xs text-indigo-100">
                <strong className="text-white">Ideal for:</strong>{" "}
                {client.planMeta.idealFor}
              </p>
              <p className="text-xs text-indigo-100">
                <strong className="text-white">Focus:</strong>{" "}
                {client.planMeta.contentFocus}
              </p>
              {(() => {
                const pol = resolveClientProductionPolicy(
                  client.planTier,
                  client.productionPolicy
                );
                return (
                  <div className="mt-2 space-y-1 border-t border-white/15 pt-2.5 text-[11px] text-indigo-100">
                    <p>
                      <strong className="text-white">Monthly Scope:</strong>{" "}
                      {pol.shootDaysPerMonth} shoot day · {pol.includedReels} Reels +{" "}
                      {pol.includedPosters} Posters · {pol.includedLocations}{" "}
                      location (≤{pol.locationRadiusKm} km) · {pol.baseEquipment}
                    </p>
                    <p>
                      <strong className="text-white">Policy Terms:</strong>{" "}
                      {pol.includedRevisionRounds} included review rounds ·{" "}
                      {pol.approvalWindowHours}h approval window · Shoot
                      reschedules require {pol.rescheduleNoticeDays}+ days notice
                      (Content Month stays fixed).
                    </p>
                  </div>
                );
              })()}
            </div>
          </aside>
        </div>

        {/* Client-to-Admin Queries Section */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-3 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
          <form onSubmit={handleCreateQuery} className="space-y-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
                Direct Concierge
              </p>
              <h2 className="mt-0.5 text-base font-bold text-[#1E2433]">
                Message the Bannerman Team
              </h2>
            </div>
            <p className="text-xs text-[#525B6E]">
              Ask questions or request tweaks on any scheduled deliverable or
              upcoming monthly itinerary.
            </p>

            {queryAlert && (
              <div
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                  queryAlert.type === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {queryAlert.text}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#525B6E] mb-1">
                Subject
              </label>
              <input
                type="text"
                required
                value={querySubject}
                onChange={(e) => setQuerySubject(e.target.value)}
                placeholder="e.g., Caption revision for Week 2 Reel"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              />
            </div>

            {overview &&
              overview.viewedMonth.items.some(
                (item) => item.source !== "CALENDAR_TASK"
              ) && (
              <div>
                <label className="block text-xs font-semibold text-[#525B6E] mb-1">
                  Related Deliverable (Optional)
                </label>
                <select
                  value={linkedContentItemId}
                  onChange={(e) => setLinkedContentItemId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                >
                  <option value="">General / Whole Monthly Plan</option>
                  {overview.viewedMonth.items
                    .filter((item) => item.source !== "CALENDAR_TASK")
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.scheduledDate} — {item.title}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#525B6E] mb-1">
                Message
              </label>
              <textarea
                rows={3}
                required
                value={queryMessage}
                onChange={(e) => setQueryMessage(e.target.value)}
                placeholder="Describe your question or requested update..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              />
            </div>

            <button
              type="submit"
              disabled={submittingQuery}
              className="w-full rounded-full bg-[#4C499E] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#3F3C87] disabled:opacity-50"
            >
              {submittingQuery ? "Sending..." : "Send Query"}
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-sm font-bold text-[#1E2433]">
              Recent Queries &amp; Team Responses
            </h3>

            {loadingQueries ? (
              <p className="text-xs text-[#64748B]">Loading messages...</p>
            ) : queries.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                No messages submitted yet.
              </p>
            ) : (
              <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                {queries.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-xl border border-slate-200 bg-[#F8F9FC] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#1E2433]">
                        {q.subject}
                      </p>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                          q.status === "RESOLVED"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : q.status === "IN_REVIEW"
                            ? "border-[#4C499E]/25 bg-[#EEF2FF] text-[#4C499E]"
                            : "border-amber-200 bg-amber-50 text-amber-800"
                        }`}
                      >
                        {q.status.replaceAll("_", " ")}
                      </span>
                    </div>
                    <p className="text-xs text-[#525B6E] whitespace-pre-line">
                      {q.message}
                    </p>
                    {q.adminReply && (
                      <div className="rounded-xl border border-[#4C499E]/20 bg-[#EEF2FF] p-3">
                        <p className="text-[11px] font-bold text-[#4C499E]">
                          Bannerman Team Reply
                        </p>
                        <p className="mt-1 text-xs text-[#1E2433] whitespace-pre-line">
                          {q.adminReply}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Next-Month Plan Overview & Approval Modal (Triggered by Last Day of Month) */}
      {isNextPlanModalOpen && overview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#9A6B00]">
                  Month-End Checkpoint ({overview.viewedMonth.lastDayAnchorDate})
                </p>
                <h2 className="mt-1 text-lg font-bold text-[#1E2433]">
                  {nextPeriodLabel} Content Itinerary Overview
                </h2>
                <p className="text-xs text-[#525B6E]">
                  Review your upcoming monthly deliverables and approve the plan
                  so production stays on schedule.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsNextPlanModalOpen(false)}
                className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-[#525B6E] hover:border-[#4C499E] hover:text-[#4C499E]"
              >
                Close
              </button>
            </div>

            {!nextPlan ? (
              <div className="rounded-xl border border-slate-200 bg-[#F8F9FC] p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-[#1E2433]">
                  {nextPeriodLabel} itinerary is still being prepared
                </p>
                <p className="text-xs text-[#525B6E]">
                  Your account strategist hasn&apos;t published the{" "}
                  {nextPeriodLabel} content plan yet. You can send a message
                  below if you have specific campaign priorities for next month.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#F8F9FC] px-4 py-3">
                  <div className="text-xs text-[#525B6E] space-y-0.5">
                    <div>
                      <span className="text-[#64748B]">Plan Tier Snapshot:</span>{" "}
                      <strong className="text-[#1E2433]">
                        {nextPlan.planTierSnapshot}
                      </strong>
                      {typeof nextPlan.revisionCount === "number" && (
                        <span className="ml-2 text-[#64748B]">
                          · Revisions: {nextPlan.revisionCount}/
                          {
                            resolveClientProductionPolicy(
                              client.planTier,
                              client.productionPolicy
                            ).includedRevisionRounds
                          }
                        </span>
                      )}
                    </div>
                    {nextPlan.approvalDueAt && nextPlan.status === "PENDING_APPROVAL" && (
                      <div className="text-[11px] font-medium text-amber-800">
                        1-Day Approval Window Target:{" "}
                        {nextPlan.approvalDueAt.slice(0, 16).replace("T", " ")} UTC
                      </div>
                    )}
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${anchorBadgeStyle}`}
                  >
                    Status: {nextPlan.status.replaceAll("_", " ")}
                  </span>
                </div>

                {nextPlan.overviewNotes && (
                  <div className="rounded-xl border border-slate-200 bg-[#F8F9FC] p-3.5">
                    <p className="text-xs font-bold text-[#1E2433]">
                      Strategist Notes for {nextPeriodLabel}
                    </p>
                    <p className="mt-1 text-xs text-[#525B6E] whitespace-pre-line">
                      {nextPlan.overviewNotes}
                    </p>
                  </div>
                )}

                <div className="space-y-2.5">
                  <h3 className="text-sm font-bold text-[#1E2433]">
                    Planned Deliverables ({overview.nextMonthPlan.items.length})
                  </h3>

                  {overview.nextMonthPlan.items.length === 0 ? (
                    <p className="text-xs text-[#64748B]">
                      No individual content items listed yet.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {overview.nextMonthPlan.items.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl border border-slate-200 bg-[#F8F9FC] p-3.5 space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#4C499E]">
                              {item.scheduledDate} · {item.channel} (
                              {item.contentFormat})
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeStyle(
                                item.status
                              )}`}
                            >
                              {item.status.replaceAll("_", " ")}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-[#1E2433]">
                            {item.title}
                          </p>
                          {item.briefOrCaption && (
                            <p className="text-xs text-[#525B6E] whitespace-pre-line">
                              {item.briefOrCaption}
                            </p>
                          )}
                          {item.assetUrl && (
                            <a
                              href={item.assetUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-block text-xs font-semibold text-[#4C499E] hover:underline"
                            >
                              View Draft Asset ↗
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {decisionMessage && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                      decisionMessage.type === "success"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {decisionMessage.text}
                  </div>
                )}

                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#525B6E] mb-1">
                      Approval Notes or Requested Changes
                    </label>
                    <textarea
                      rows={2}
                      value={feedbackText}
                      onChange={(e) => setFeedbackText(e.target.value)}
                      placeholder="Optional note when approving, or required details if requesting changes..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2.5">
                    <button
                      type="button"
                      disabled={submittingDecision}
                      onClick={() => handlePlanDecision("CHANGES_REQUESTED")}
                      className="rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                    >
                      {submittingDecision
                        ? "Submitting..."
                        : "Request Changes"}
                    </button>
                    <button
                      type="button"
                      disabled={submittingDecision}
                      onClick={() => handlePlanDecision("APPROVED")}
                      className="rounded-full bg-[#4C499E] px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#3F3C87] disabled:opacity-50"
                    >
                      {submittingDecision
                        ? "Saving..."
                        : nextPlan.status === "APPROVED"
                        ? "Approved ✓"
                        : `Approve ${nextPeriodLabel} Plan`}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      <DayItineraryOverlay
        activeDay={routerOverlay.activeDay}
        popoverRef={routerOverlay.popoverRef}
        title={
          routerOverlay.activeDay
            ? formatShortDateLabel(routerOverlay.activeDay.dateKey)
            : ""
        }
        subtitle={
          routerOverlay.activeDay
            ? `${getWeekdayNameUtc(routerOverlay.activeDay.dateKey)} · ${routerOverlay.activeDay.dateKey}`
            : undefined
        }
        itemCount={overlayItems.length}
        onClose={routerOverlay.closeOverlay}
        onMouseEnter={routerOverlay.onPopoverMouseEnter}
        onMouseLeave={routerOverlay.onPopoverMouseLeave}
      >
        {overlayItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-[#F8F9FC] px-3 py-4 text-center text-xs text-[#64748B]">
            No client-facing deliverables scheduled on this date.
          </div>
        ) : (
          overlayItems.map((item) => {
            const exMeta = getExceptionStatusMeta(item.exceptionStatus);
            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 bg-[#F8F9FC] p-3 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-bold text-[#1E2433]">{item.title}</p>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeStyle(
                      item.status
                    )}`}
                  >
                    {item.status.replace(/_/g, " ")}
                  </span>
                </div>
                <p className="mt-1 font-medium text-[#4C499E]">
                  {item.channel}
                  {item.contentFormat ? ` · ${item.contentFormat}` : ""}
                  {item.stageLabel ? ` · ${item.stageLabel}` : ""}
                  {item.productionCategory
                    ? ` · ${getProductionCategoryLabel(item.productionCategory)}`
                    : ""}
                </p>
                {item.exceptionStatus && item.exceptionStatus !== "NONE" && exMeta && (
                  <p className="mt-1">
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${exMeta.badgeStyle}`}
                    >
                      {exMeta.label}
                    </span>
                  </p>
                )}
                {item.briefOrCaption && (
                  <p className="mt-1.5 text-[11px] text-[#525B6E]">
                    {item.briefOrCaption}
                  </p>
                )}
                <div className="mt-1.5 grid grid-cols-2 gap-1 text-[10px] text-[#64748B]">
                  <span>Prod: {item.productionDeadline ?? "—"}</span>
                  <span>Exec: {item.executionDate ?? "—"}</span>
                  <span>Appr: {item.approvalDueDate ?? "—"}</span>
                  <span>Pub: {item.publishDate ?? item.scheduledDate}</span>
                </div>
                {item.assetUrl && (
                  <a
                    href={item.assetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1.5 inline-block text-[11px] font-semibold text-[#4C499E] hover:underline"
                  >
                    Open Deliverable Asset →
                  </a>
                )}
              </div>
            );
          })
        )}
      </DayItineraryOverlay>
    </div>
  );
}