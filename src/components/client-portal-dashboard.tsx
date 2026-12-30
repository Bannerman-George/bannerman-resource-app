"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BannermanLogo } from "@/components/app-navbar";
import {
  DayItineraryOverlay,
  useDayItineraryOverlay,
} from "@/components/day-itinerary-overlay";
import { InactivityGuard } from "@/components/inactivity-guard";
import { SignOutButton } from "@/components/sign-out-button";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  buildCrossMonthCycleDates,
  buildSixMonthRollingCycles,
  formatContentMilestoneTitle,
  formatGroupSlotLabel,
  formatShortDateLabel,
  formatShortGroupSlotTag,
  getExceptionStatusMeta,
  getProductionCategoryLabel,
  getShortAbstractPhaseLabel,
  getWeekdayNameUtc,
  isContentCycleTask,
  isContentPreparationTask,
  isOperationalDate,
  resolveClientProductionPolicy,
  resolveClientProductionWeekNumber,
  type ClientPlanTier,
  type ClientProductionPolicy,
  type ProjectedRollingCycle,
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
  slotCode?: string | null;
  clientGroup?: string | null;
  operationalFocus?: string | null;
  productionPolicy?: ClientProductionPolicy;
  startDate?: string | null;
  endDate?: string | null;
  sundayExceptionAllowed?: boolean;
  holidayDates?: string[];
  cycleStatus?: string | null;
  isPortalVisible?: boolean;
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
  cycleType?: string | null;
  cadenceSlot?: string | null;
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
  portalDisabledByAdmin?: boolean;
  sixMonthProjection?: ProjectedRollingCycle[];
  contentCycle?: {
    hasExplicitRange: boolean;
    startDate: string | null;
    endDate: string | null;
    timelineLabel: string;
    week3HandoverWindow: { startDate: string; endDate: string } | null;
    prepWindow?: {
      startDate: string;
      endDate: string;
      label: string;
      productionWeekNumber: 1 | 2 | 3 | 4;
      productionWeekStartDate: string;
      productionWeekEndDate: string;
    } | null;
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
const CYCLE_WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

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
  const [calendarMode, setCalendarMode] = useState<
    "production_cycle" | "content_cycle" | "month"
  >(hasInitialCycle ? "production_cycle" : "month");
  const [selectedCycleMonthIdx, setSelectedCycleMonthIdx] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    if (hasInitialCycle && initialClient.startDate) {
      return initialClient.startDate;
    }
    return `${initialYear}-${pad2(initialMonth)}-01`;
  });
  const [isNextPlanModalOpen, setIsNextPlanModalOpen] = useState(false);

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

  const sixMonthCycles = useMemo(() => {
    if (overview?.portalDisabledByAdmin || client.isPortalVisible === false) {
      return [];
    }
    if (overview?.sixMonthProjection && overview.sixMonthProjection.length > 0) {
      return overview.sixMonthProjection;
    }
    return buildSixMonthRollingCycles(
      overview?.contentCycle?.startDate ?? client.startDate,
      {
        clientGroup: client.clientGroup,
        rolloutWeekSlot: client.rolloutWeekSlot,
        slotCode: client.slotCode,
        planTier: client.planTier,
        sundayExceptionAllowed: Boolean(client.sundayExceptionAllowed),
        holidayDates: client.holidayDates ?? [],
        months: 6,
      }
    );
  }, [overview, client]);

  const activeProjectedCycle =
    sixMonthCycles[selectedCycleMonthIdx] ?? sixMonthCycles[0] ?? null;

  const hasExplicitCycle = Boolean(
    overview?.contentCycle?.hasExplicitRange ||
      (client.startDate && client.endDate)
  );
  const effectiveCycleStart =
    activeProjectedCycle?.startDate ??
    overview?.contentCycle?.startDate ??
    client.startDate ??
    null;
  const effectiveCycleEnd =
    activeProjectedCycle?.endDate ??
    overview?.contentCycle?.endDate ??
    client.endDate ??
    null;

  const handleSwitchCalendarMode = useCallback(
    (nextMode: "production_cycle" | "content_cycle" | "month") => {
      routerOverlay.closeOverlay();
      setCalendarMode(nextMode);
      if (nextMode === "content_cycle") {
        if (activeProjectedCycle?.t1StartDate) {
          setSelectedDate(activeProjectedCycle.t1StartDate);
        } else if (overview?.contentCycle?.prepWindow?.startDate) {
          setSelectedDate(overview.contentCycle.prepWindow.startDate);
        }
        return;
      }
      if (nextMode === "production_cycle") {
        if (effectiveCycleStart) {
          setSelectedDate(effectiveCycleStart);
        }
        return;
      }
      const targetMonthPrefix = `${year}-${pad2(month)}`;
      if (!selectedDate.startsWith(targetMonthPrefix)) {
        setSelectedDate(`${targetMonthPrefix}-01`);
      }
    },
    [
      routerOverlay,
      activeProjectedCycle,
      overview,
      effectiveCycleStart,
      year,
      month,
      selectedDate,
    ]
  );

  const projectedMarkersByDate = useMemo(() => {
    const map = new Map<
      string,
      Array<{ label: string; phase: "CONTENT" | "PRODUCTION"; cycleNumber: number }>
    >();
    const seenKeys = new Set<string>();
    for (const cyc of sixMonthCycles) {
      if (calendarMode === "content_cycle") {
        for (const m of cyc.contentMilestones) {
          const dedupKey = `${m.date}::CONTENT::${cyc.cycleNumber}::${m.label}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);
          const list = map.get(m.date) ?? [];
          list.push({
            label: m.label,
            phase: "CONTENT",
            cycleNumber: cyc.cycleNumber,
          });
          map.set(m.date, list);
        }
      } else {
        // Strict isolation: Calendar Month & Production & Scheduling Cycle project only non-piecework PRODUCTION milestones
        for (const pm of cyc.productionMilestones) {
          if (pm.isPieceWork) continue;
          const dedupKey = `${pm.date}::PRODUCTION::${cyc.cycleNumber}::${pm.label}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);
          const list = map.get(pm.date) ?? [];
          list.push({
            label: pm.label,
            phase: "PRODUCTION",
            cycleNumber: cyc.cycleNumber,
          });
          map.set(pm.date, list);
        }
      }
    }
    return map;
  }, [sixMonthCycles, calendarMode]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, ContentItem[]>();
    const activeItems =
      calendarMode !== "month" && hasExplicitCycle
        ? overview?.contentCycle?.items ?? []
        : overview?.viewedMonth.items ?? [];
    for (const item of activeItems) {
      if (item.isPieceWork || item.productionCategory === "PIECE_WORK") {
        continue;
      }
      const isContentItem = isContentCycleTask(item);
      if (calendarMode === "content_cycle") {
        if (!isContentItem) continue;
      } else if (isContentItem || isContentPreparationTask(item)) {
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
      calendarMode !== "production_cycle" ||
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

  const contentCycleDays = useMemo(() => {
    if (calendarMode !== "content_cycle") return [];
    const t1Start =
      activeProjectedCycle?.t1StartDate ??
      overview?.contentCycle?.prepWindow?.startDate ??
      null;
    if (!t1Start) return [];
    const clientData = overview?.client ?? initialClient;
    const holidays = clientData.holidayDates ?? [];
    const allowSun = Boolean(clientData.sundayExceptionAllowed);
    // T-1 Content Week runs Mon..Sun (6 op days + Sunday boundary)
    const dates = buildCrossMonthCycleDates(
      t1Start,
      activeProjectedCycle?.t1EndDate ?? t1Start
    );
    return dates.map((ymd) => ({
      ymd,
      shortLabel: formatShortDateLabel(ymd),
      weekday: getWeekdayNameUtc(ymd),
      isHoliday: holidays.includes(ymd),
      isNonOperational: !isOperationalDate(ymd, {
        sundayExceptionAllowed: allowSun,
        holidayDates: holidays,
      }).operational,
    }));
  }, [calendarMode, activeProjectedCycle, overview, initialClient]);

  const monthAbstractsByDate = useMemo(() => {
    interface PortalMonthAbstract {
      key: string;
      dateKey: string;
      phase: "PRODUCTION" | "CONTENT";
      shortLabel: string;
      count: number;
      isProjected: boolean;
      cycleMonthIndex: number;
    }
    const map = new Map<string, PortalMonthAbstract[]>();
    if (calendarMode !== "month") return map;

    const targetMonthPrefix = `${year}-${pad2(month)}`;
    const bucketMap = new Map<string, PortalMonthAbstract>();
    const coveredByRealKey = new Set<string>();
    const viewedItems = overview?.viewedMonth.items ?? [];

    for (const item of viewedItems) {
      if (item.isPieceWork || item.productionCategory === "PIECE_WORK") {
        continue;
      }
      if (isContentCycleTask(item) || isContentPreparationTask(item)) {
        continue;
      }
      if (!item.scheduledDate.startsWith(targetMonthPrefix)) continue;

      const shortLabel = getShortAbstractPhaseLabel(item);
      const bucketKey = `${item.scheduledDate}::PRODUCTION::${shortLabel}`;
      coveredByRealKey.add(bucketKey);
      const cycIdx = sixMonthCycles.findIndex(
        (cyc) =>
          item.scheduledDate >= cyc.startDate && item.scheduledDate <= cyc.endDate
      );
      const existing = bucketMap.get(bucketKey);
      if (existing) {
        existing.count += 1;
      } else {
        bucketMap.set(bucketKey, {
          key: bucketKey,
          dateKey: item.scheduledDate,
          phase: "PRODUCTION",
          shortLabel,
          count: 1,
          isProjected: false,
          cycleMonthIndex: cycIdx >= 0 ? cycIdx : 0,
        });
      }
    }

    for (const cyc of sixMonthCycles) {
      const cycleIdx = Math.max(0, cyc.cycleNumber - 1);
      for (const pm of cyc.productionMilestones) {
        if (pm.isPieceWork) continue;
        if (!pm.date.startsWith(targetMonthPrefix)) continue;
        const shortLabel =
          pm.key === "S1_SHOOT" || pm.key === "S2_SHOOT"
            ? "Shoot"
            : pm.key === "S1_EDIT" || pm.key === "S2_EDIT"
              ? "Edit"
              : "Rollout";
        const realKey = `${pm.date}::PRODUCTION::${shortLabel}`;
        if (coveredByRealKey.has(realKey)) continue;
        const bucketKey = `${realKey}::proj`;
        if (bucketMap.has(bucketKey)) continue;
        bucketMap.set(bucketKey, {
          key: bucketKey,
          dateKey: pm.date,
          phase: "PRODUCTION",
          shortLabel,
          count: 1,
          isProjected: true,
          cycleMonthIndex: cycleIdx,
        });
      }

      for (const cm of cyc.contentMilestones) {
        if (!cm.date.startsWith(targetMonthPrefix)) continue;
        const bucketKey = `${cm.date}::CONTENT::T-1 Plan::proj`;
        if (bucketMap.has(bucketKey)) continue;
        bucketMap.set(bucketKey, {
          key: bucketKey,
          dateKey: cm.date,
          phase: "CONTENT",
          shortLabel: "T-1 Plan",
          count: 1,
          isProjected: true,
          cycleMonthIndex: cycleIdx,
        });
      }
    }

    for (const entry of bucketMap.values()) {
      const list = map.get(entry.dateKey) ?? [];
      list.push(entry);
      map.set(entry.dateKey, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        if (a.isProjected !== b.isProjected) return a.isProjected ? 1 : -1;
        if (a.phase !== b.phase) return a.phase === "PRODUCTION" ? -1 : 1;
        return a.shortLabel.localeCompare(b.shortLabel);
      });
    }
    return map;
  }, [calendarMode, year, month, overview, sixMonthCycles]);

  const selectedMonthAbstracts = useMemo(
    () => monthAbstractsByDate.get(selectedDate) ?? [],
    [monthAbstractsByDate, selectedDate]
  );

  const selectedDateItems = useMemo(
    () => itemsByDate.get(selectedDate) ?? [],
    [itemsByDate, selectedDate]
  );

  const overlayMonthAbstracts = routerOverlay.activeDay
    ? monthAbstractsByDate.get(routerOverlay.activeDay.dateKey) ?? []
    : [];

  const handlePrevMonth = () => {
    routerOverlay.closeOverlay();
    const prevM = month === 1 ? 12 : month - 1;
    const prevY = month === 1 ? year - 1 : year;
    setLoadingOverview(true);
    setYear(prevY);
    setMonth(prevM);
    setSelectedDate(`${prevY}-${pad2(prevM)}-01`);
  };

  const handleNextMonth = () => {
    routerOverlay.closeOverlay();
    const nextM = month === 12 ? 1 : month + 1;
    const nextY = month === 12 ? year + 1 : year;
    setLoadingOverview(true);
    setYear(nextY);
    setMonth(nextM);
    setSelectedDate(`${nextY}-${pad2(nextM)}-01`);
  };

  const handleToday = () => {
    routerOverlay.closeOverlay();
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = now.getUTCMonth() + 1;
    const d = now.getUTCDate();
    setLoadingOverview(true);
    setYear(y);
    setMonth(m);
    setSelectedDate(`${y}-${pad2(m)}-${pad2(d)}`);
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
              <span className="inline-flex items-center dark:rounded-lg dark:bg-white/95 dark:px-2 dark:py-0.5">
                <BannermanLogo className="h-8 w-auto" />
              </span>
              <span className="rounded-full bg-[#4C499E] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                Client Portal
              </span>
              <span className="rounded-full border border-[#D8BE18]/60 bg-[#D8BE18]/15 px-2.5 py-0.5 text-xs font-semibold text-[#7A6600]">
                {client.planMeta.label}
                {/* Pricing hidden in client portal: · ₹{client.monthlyPriceInr.toLocaleString("en-IN")}/mo */}
              </span>
              {(client.cycleRangeLabel || client.timelineLabel) && (
                <span className="rounded-full border border-slate-200 bg-[#F8F9FC] px-2.5 py-0.5 text-xs font-semibold text-[#4C499E]">
                  Production &amp; Scheduling Cycle: {client.cycleRangeLabel ?? client.timelineLabel}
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
                  setIsNextPlanModalOpen(true);
                }}
                className={`rounded-full px-4 py-2 text-xs font-bold shadow-xs transition ${
                  nextPlan.status === "APPROVED"
                    ? "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                    : "bg-[#FACC15] text-[#1E293B] hover:bg-[#EAB308]"
                }`}
              >
                {nextPlan.status === "APPROVED"
                  ? `✓ ${nextPeriodLabel} Plan Ready`
                  : `View ${nextPeriodLabel} Plan`}
              </button>
            )}
            <ThemeToggle />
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
        {(overview?.portalDisabledByAdmin || client.isPortalVisible === false) && (
          <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-xs text-amber-950">
            <p className="font-bold">Client Portal View Paused by Account Admin</p>
            <p className="mt-1">
              Your workspace schedule and deliverable visibility are currently hidden by your Bannerman account administrator.
            </p>
          </section>
        )}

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
                  {calendarMode === "production_cycle" && hasExplicitCycle
                    ? `Production & Scheduling Cycle: ${
                        activeProjectedCycle?.timelineLabel ??
                        overview?.contentCycle?.timelineLabel ??
                        client.cycleRangeLabel ??
                        client.timelineLabel
                      }`
                    : calendarMode === "content_cycle" && hasExplicitCycle
                      ? `Content Cycle (T-1 Wk): ${
                          activeProjectedCycle?.t1Label ??
                          overview?.contentCycle?.prepWindow?.label ??
                          client.timelineLabel
                        }`
                      : `${formatMonthTitle(year, month)} Content Timeline`}
                </h2>
                <p className="mt-0.5 text-xs text-[#525B6E]">
                  {calendarMode === "production_cycle" && hasExplicitCycle
                    ? `Allocated Slot: ${
                        formatGroupSlotLabel(
                          client.clientGroup,
                          client.slotCode,
                          client.planTier
                        ) ?? `Week ${client.rolloutWeekSlot}`
                      } · 28-day Production & Scheduling Cycle across 6 months.`
                    : calendarMode === "content_cycle" && hasExplicitCycle
                      ? "T-1 Content Prep Week anchored 1 week before your allocated Production Week (Content Prep, Approval, Final Approval, Handover)."
                      : (
                      <>
                        Click any date for deliverables, or click the{" "}
                        <span className="font-semibold text-[#9A6B00]">
                          last day of the month
                        </span>{" "}
                        to view next month&apos;s plan.
                      </>
                    )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {hasExplicitCycle && (
                  <div className="inline-flex flex-wrap rounded-full border border-slate-200 bg-[#F8F9FC] p-0.5 mr-1">
                    <button
                      type="button"
                      onClick={() => handleSwitchCalendarMode("production_cycle")}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        calendarMode === "production_cycle"
                          ? "bg-[#4C499E] text-white"
                          : "text-[#525B6E] hover:text-[#4C499E]"
                      }`}
                    >
                      Production &amp; Scheduling Cycle
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchCalendarMode("content_cycle")}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        calendarMode === "content_cycle"
                          ? "bg-violet-700 text-white"
                          : "text-[#525B6E] hover:text-violet-700"
                      }`}
                    >
                      Content Cycle
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchCalendarMode("month")}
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

            {calendarMode !== "month" && hasExplicitCycle ? (
              <div className="mt-4 space-y-3">
                {sixMonthCycles.length > 0 && (
                  <div className="rounded-xl border border-[#4C499E]/20 bg-[#F8F9FC] p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
                        6-Month Rolling Schedule ({sixMonthCycles.length} Cycles ·{" "}
                        {formatShortGroupSlotTag(
                          client.clientGroup,
                          client.slotCode,
                          client.planTier
                        ) ?? `Week ${client.rolloutWeekSlot}`}
                        )
                      </span>
                      <span className="text-[11px] text-[#525B6E]">
                        Includes T-1 Content Cycle prep before your Production Week
                      </span>
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
                      {sixMonthCycles.map((cyc, idx) => {
                        const isActive = idx === selectedCycleMonthIdx;
                        return (
                          <button
                            key={cyc.cycleNumber}
                            type="button"
                            onClick={() => {
                              routerOverlay.closeOverlay();
                              setSelectedCycleMonthIdx(idx);
                              setSelectedDate(
                                calendarMode === "content_cycle"
                                  ? cyc.t1StartDate
                                  : cyc.startDate
                              );
                            }}
                            className={`rounded-lg border px-2 py-1.5 text-left text-[10px] transition ${
                              isActive
                                ? calendarMode === "content_cycle"
                                  ? "border-violet-700 bg-violet-700 text-white"
                                  : "border-[#4C499E] bg-[#4C499E] text-white"
                                : "border-slate-200 bg-white text-[#1E2433] hover:border-[#4C499E]/50"
                            }`}
                          >
                            <div className="font-bold">Month {cyc.cycleNumber}</div>
                            <div className="truncate">{cyc.timelineLabel}</div>
                            <div className="truncate text-[9px] opacity-80">
                              T-1 (W{cyc.productionWeekNumber}): {cyc.t1Label}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {calendarMode === "content_cycle" ? (
                  <>
                    {activeProjectedCycle && (
                      <div className="rounded-xl border border-violet-200 bg-violet-50/70 p-3 text-xs text-violet-900">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong>
                              T-1 Content Cycle (Month {activeProjectedCycle.cycleNumber} ·{" "}
                              {formatShortGroupSlotTag(
                                client.clientGroup,
                                client.slotCode,
                                client.planTier
                              ) ?? `Week ${activeProjectedCycle.productionWeekNumber}`}
                              ):
                            </strong>{" "}
                            {activeProjectedCycle.t1Label}
                          </span>
                          <span className="text-[11px] font-semibold">
                            1 week before Week {activeProjectedCycle.productionWeekNumber}{" "}
                            Production (
                            {formatShortDateLabel(
                              activeProjectedCycle.productionWeekStartDate
                            )}{" "}
                            –{" "}
                            {formatShortDateLabel(
                              activeProjectedCycle.productionWeekEndDate
                            )}
                            )
                          </span>
                        </div>
                        <div className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
                          {activeProjectedCycle.contentMilestones.map((m) => (
                            <div
                              key={m.key}
                              className="rounded-lg border border-violet-200 bg-white px-2.5 py-1.5 text-[11px]"
                            >
                              <div className="font-bold text-violet-900">
                                {m.label}
                              </div>
                              <div className="text-[#525B6E]">
                                {m.weekday} · {formatShortDateLabel(m.date)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="hidden grid-cols-7 gap-1.5 px-1 text-center text-[10px] font-bold uppercase tracking-wider text-[#64748B] md:grid">
                      {CYCLE_WEEKDAYS.map((day) => (
                        <div key={day} className="py-1">
                          {day}
                        </div>
                      ))}
                    </div>

                    <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-violet-900">
                          Content Prep Week (T-1)
                        </span>
                        <span className="text-[11px] font-semibold text-violet-700">
                          {activeProjectedCycle?.t1Label}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 md:grid-cols-7">
                        {contentCycleDays.map((cell) => {
                          const dayItems = itemsByDate.get(cell.ymd) ?? [];
                          const projectedDay = (
                            projectedMarkersByDate.get(cell.ymd) ?? []
                          ).filter((pm) => pm.phase === "CONTENT");
                          const isSelected = selectedDate === cell.ymd;
                          return (
                            <button
                              key={cell.ymd}
                              type="button"
                              {...routerOverlay.getCellInteractionProps(
                                cell.ymd,
                                () => setSelectedDate(cell.ymd)
                              )}
                              className={`min-h-[86px] rounded-xl border p-2 text-left transition flex flex-col justify-between ${
                                isSelected
                                  ? "border-violet-600 bg-violet-100/80 shadow-xs"
                                  : cell.isNonOperational
                                    ? "border-dashed border-slate-300 bg-slate-100/80 text-slate-500"
                                    : "border-violet-200 bg-white hover:border-violet-400"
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
                                {(dayItems.length > 0 || projectedDay.length > 0) && (
                                  <span className="rounded-full bg-violet-200 px-1.5 py-0.5 text-[10px] font-bold text-violet-900">
                                    {dayItems.length > 0
                                      ? dayItems.length
                                      : projectedDay.length}
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 space-y-1">
                                {dayItems.slice(0, 2).map((item) => (
                                  <div
                                    key={item.id}
                                    className="truncate rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-800"
                                  >
                                    {item.title}
                                  </div>
                                ))}
                                {dayItems.length === 0 &&
                                  projectedDay.slice(0, 2).map((pm, idx) => (
                                    <div
                                      key={`${pm.label}-${idx}`}
                                      className="truncate rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-800"
                                    >
                                      {pm.label}
                                    </div>
                                  ))}
                                {dayItems.length > 2 && (
                                  <div className="text-[10px] font-semibold text-violet-700">
                                    +{dayItems.length - 2} more
                                  </div>
                                )}
                                {cell.isNonOperational &&
                                  dayItems.length === 0 &&
                                  projectedDay.length === 0 && (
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
                  </>
                ) : (
                  <>
                    {(activeProjectedCycle?.week3HandoverWindow ??
                      overview?.contentCycle?.week3HandoverWindow) && (
                      <div className="rounded-xl border border-[#D8BE18]/50 bg-[#D8BE18]/10 px-3.5 py-2 text-xs text-[#7A6600]">
                        <strong>Week 3 Milestone:</strong> Monthly Performance
                        Analytical Report &amp; Upcoming Monthly Content Plan
                        Handover (
                        {formatShortDateLabel(
                          (
                            activeProjectedCycle?.week3HandoverWindow ??
                            overview!.contentCycle!.week3HandoverWindow!
                          ).startDate
                        )}{" "}
                        –{" "}
                        {formatShortDateLabel(
                          (
                            activeProjectedCycle?.week3HandoverWindow ??
                            overview!.contentCycle!.week3HandoverWindow!
                          ).endDate
                        )}
                        )
                      </div>
                    )}

                    <div className="hidden grid-cols-7 gap-1.5 px-1 text-center text-[10px] font-bold uppercase tracking-wider text-[#64748B] md:grid">
                      {CYCLE_WEEKDAYS.map((day) => (
                        <div key={day} className="py-1">
                          {day}
                        </div>
                      ))}
                    </div>

                    {cycleWeeks.map((wk) => {
                      const clientWeekNum = resolveClientProductionWeekNumber({
                        clientGroup: client.clientGroup,
                        rolloutWeekSlot: client.rolloutWeekSlot,
                      });
                      const isYourProductionWeek = wk.weekNumber === clientWeekNum;
                      return (
                        <div
                          key={wk.weekNumber}
                          className={`rounded-xl border p-3 ${
                            isYourProductionWeek
                              ? "border-[#4C499E] bg-[#EEF2FF]/60 ring-1 ring-[#4C499E]/20"
                              : wk.weekNumber === 3
                                ? "border-[#D8BE18] bg-[#D8BE18]/8"
                                : "border-slate-200 bg-[#F8F9FC]/60"
                          }`}
                        >
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-[#4C499E]">
                              Week {wk.weekNumber}
                              {isYourProductionWeek && (
                                <span className="ml-2 rounded-full bg-[#4C499E] px-2 py-0.5 text-[10px] font-bold text-white">
                                  Your Production Week (
                                  {formatShortGroupSlotTag(
                                    client.clientGroup,
                                    client.slotCode,
                                    client.planTier
                                  ) ?? `Week ${wk.weekNumber}`}
                                  )
                                </span>
                              )}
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
                              const projectedDay = (
                                projectedMarkersByDate.get(cell.ymd) ?? []
                              ).filter((pm) => pm.phase === "PRODUCTION");
                              const isSelected = selectedDate === cell.ymd;
                              return (
                                <button
                                  key={cell.ymd}
                                  type="button"
                                  {...routerOverlay.getCellInteractionProps(
                                    cell.ymd,
                                    () => setSelectedDate(cell.ymd)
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
                                    {(dayItems.length > 0 ||
                                      projectedDay.length > 0) && (
                                      <span className="rounded-full bg-[#F2B705]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#9A6B00]">
                                        {dayItems.length > 0
                                          ? dayItems.length
                                          : projectedDay.length}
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
                                        {formatContentMilestoneTitle(item.title)}
                                      </div>
                                    ))}
                                    {dayItems.length === 0 &&
                                      projectedDay.slice(0, 2).map((pm, idx) => (
                                        <div
                                          key={`${pm.label}-${idx}`}
                                          className="truncate rounded-md bg-[#EEF2FF] px-1.5 py-0.5 text-[10px] font-medium text-[#4C499E]"
                                        >
                                          {pm.label}
                                        </div>
                                      ))}
                                    {dayItems.length > 2 && (
                                      <div className="text-[10px] font-semibold text-[#4C499E]">
                                        +{dayItems.length - 2} more
                                      </div>
                                    )}
                                    {cell.isNonOperational &&
                                      dayItems.length === 0 &&
                                      projectedDay.length === 0 && (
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
                      );
                    })}
                  </>
                )}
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

                const dayAbstracts = monthAbstractsByDate.get(cell.ymd) ?? [];
                const dayTotalCount = dayAbstracts.reduce((sum, a) => sum + a.count, 0);
                const clientTag = formatShortGroupSlotTag(
                  client.clientGroup,
                  client.slotCode,
                  client.planTier
                );
                const isSelected = selectedDate === cell.ymd;

                return (
                  <button
                    key={cell.ymd}
                    type="button"
                    {...routerOverlay.getCellInteractionProps(cell.ymd, () => {
                      setSelectedDate(cell.ymd!);
                      if (cell.isLastDayOfMonth) {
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
                      {dayTotalCount > 0 && (
                        <span className="rounded-full bg-[#F2B705]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#9A6B00]">
                          {dayTotalCount}
                        </span>
                      )}
                    </div>

                    <div className="mt-1 space-y-1">
                      {dayAbstracts.slice(0, 2).map((abs) => (
                        <div
                          key={abs.key}
                          className={`truncate rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                            abs.phase === "CONTENT"
                              ? "bg-violet-50 text-violet-700"
                              : abs.isProjected
                                ? "bg-[#EEF2FF] text-[#4C499E]"
                                : isSelected
                                  ? "bg-white/90 text-[#4C499E]"
                                  : "bg-[#F8F9FC] text-[#525B6E]"
                          }`}
                        >
                          {clientTag ? `[${clientTag}] ` : ""}
                          {abs.shortLabel}
                          {abs.count > 1 ? ` (${abs.count})` : ""}
                        </div>
                      ))}
                      {dayAbstracts.length > 2 && (
                        <div className="text-[10px] font-semibold text-[#4C499E]">
                          +{dayAbstracts.length - 2} more
                        </div>
                      )}

                      {cell.isLastDayOfMonth && (
                        <div
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-tight ${anchorBadgeStyle}`}
                        >
                          {nextPlan?.status === "APPROVED"
                            ? "Next Plan: Ready"
                            : nextPlan
                            ? "View Next Plan"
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

              {calendarMode === "month" ? (
                selectedMonthAbstracts.length === 0 ? (
                  <p className="mt-4 text-xs text-[#64748B]">
                    No content drops scheduled on this date.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {selectedMonthAbstracts.map((abs) => {
                      const cTag = formatShortGroupSlotTag(
                        client.clientGroup,
                        client.slotCode,
                        client.planTier
                      );
                      return (
                        <li
                          key={abs.key}
                          className="rounded-xl border border-slate-200 bg-[#F8F9FC] p-3.5 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold text-[#1E2433]">
                                {client.name}
                              </span>
                              {cTag && (
                                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-[#4C499E]">
                                  [{cTag}]
                                </span>
                              )}
                            </div>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                abs.phase === "CONTENT"
                                  ? "border-violet-200 bg-violet-50 text-violet-800"
                                  : "border-[#4C499E]/25 bg-[#EEF2FF] text-[#4C499E]"
                              }`}
                            >
                              {abs.shortLabel} ({abs.count})
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                            <span>
                              {abs.isProjected ? "Projected Schedule" : "Scheduled"}
                            </span>
                            {hasExplicitCycle && (
                              <button
                                type="button"
                                onClick={() => {
                                  routerOverlay.closeOverlay();
                                  setSelectedCycleMonthIdx(abs.cycleMonthIndex);
                                  setCalendarMode(
                                    abs.phase === "CONTENT"
                                      ? "content_cycle"
                                      : "production_cycle"
                                  );
                                  setSelectedDate(abs.dateKey);
                                }}
                                className="rounded-full border border-[#4C499E]/30 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#4C499E] hover:bg-[#4C499E] hover:text-white"
                              >
                                {abs.phase === "CONTENT"
                                  ? "Inspect Content Cycle →"
                                  : "Inspect Production Cycle →"}
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )
              ) : selectedDateItems.length === 0 ? (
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
                      (Production &amp; Scheduling Cycle stays fixed).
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

                <div className="rounded-xl border border-slate-200 bg-[#F8F9FC] px-4 py-3 text-xs text-[#525B6E]">
                  Final plan sign-off and production approvals are managed internally by Bannerman Admin &amp; production leads so scheduled work proceeds uninterrupted. For questions or feedback on scheduled items, please submit a query in{" "}
                  <strong className="text-[#1E2433]">Questions &amp; Queries</strong>.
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
        itemCount={
          calendarMode === "month"
            ? overlayMonthAbstracts.reduce((sum, a) => sum + a.count, 0)
            : overlayItems.length
        }
        onClose={routerOverlay.closeOverlay}
        onMouseEnter={routerOverlay.onPopoverMouseEnter}
        onMouseLeave={routerOverlay.onPopoverMouseLeave}
      >
        {calendarMode === "month" ? (
          overlayMonthAbstracts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-[#F8F9FC] px-3 py-4 text-center text-xs text-[#64748B]">
              No client-facing items scheduled on this date.
            </div>
          ) : (
            overlayMonthAbstracts.map((abs) => (
              <div
                key={abs.key}
                className="rounded-xl border border-slate-200 bg-[#F8F9FC] p-3 text-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#1E2433]">{client.name}</span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      abs.phase === "CONTENT"
                        ? "border-violet-200 bg-violet-50 text-violet-800"
                        : "border-[#4C499E]/25 bg-white text-[#4C499E]"
                    }`}
                  >
                    {abs.shortLabel} ({abs.count})
                  </span>
                </div>
                {hasExplicitCycle && (
                  <button
                    type="button"
                    onClick={() => {
                      routerOverlay.closeOverlay();
                      setSelectedCycleMonthIdx(abs.cycleMonthIndex);
                      setCalendarMode(
                        abs.phase === "CONTENT"
                          ? "content_cycle"
                          : "production_cycle"
                      );
                      setSelectedDate(abs.dateKey);
                    }}
                    className="rounded-full border border-[#4C499E]/30 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#4C499E] hover:bg-[#4C499E] hover:text-white"
                  >
                    {abs.phase === "CONTENT"
                      ? "Inspect Content Cycle →"
                      : "Inspect Production Cycle →"}
                  </button>
                )}
              </div>
            ))
          )
        ) : overlayItems.length === 0 ? (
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