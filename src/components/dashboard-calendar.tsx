"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addDaysYmd,
  buildCrossMonthCycleDates,
  buildSixMonthRollingCycles,
  EMPLOYEE_ROLE_SCOPE_OPTIONS,
  formatContentCycleRange,
  formatContentMilestoneTitle,
  formatGroupSlotLabel,
  formatShortDateLabel,
  formatShortGroupSlotTag,
  getCalendarDisplayDateForTask,
  getContentPrepCycleWindow,
  getCycleTypeMeta,
  getEmployeeRoleScopeMeta,
  getExceptionStatusMeta,
  getExecutionStatusMeta,
  getOperationalTrackMeta,
  getProductionCategoryLabel,
  getShortAbstractPhaseLabel,
  getUtcDayOfWeek,
  getWeek3HandoverWindow,
  getWeekdayNameUtc,
  isContentCycleTask,
  isContentPreparationTask,
  isOperationalDate,
  resolveClientProductionWeekNumber,
  resolveTaskCycleType,
  type EmployeeRoleScope,
} from "@/lib/content-rollout";
import {
  DayItineraryOverlay,
  useDayItineraryOverlay,
} from "@/components/day-itinerary-overlay";

export interface DashboardCalendarClient {
  id: number;
  name: string;
  timelineLabel: string;
  startDate: string | null;
  endDate: string | null;
  contentCycleStartDate?: string | null;
  contentCycleEndDate?: string | null;
  clientGroup?: string | null;
  rolloutWeekSlot?: number | null;
  planTier?: string | null;
  slotCode?: string | null;
  sundayExceptionAllowed?: boolean;
  holidayDates?: string[];
  cycleStatus?: string | null;
}

export interface DashboardCalendarTask {
  id: number;
  clientId: number;
  clientName: string;
  clientPlanTier?: string | null;
  clientGroup?: string | null;
  clientSlotCode?: string | null;
  assignedUsername: string | null;
  title: string;
  description?: string | null;
  contentDetails?: string | null;
  weekNumber: number | null;
  platform: string | null;
  contentType: string | null;
  stageKey?: string | null;
  cycleType?: string | null;
  operationalTrack?: string | null;
  cadenceSlot?: string | null;
  productionCategory?: string | null;
  requiredRole?: string | null;
  assignedUserId?: number | null;
  isPieceWork?: boolean;
  finalOutStatus?: string | null;
  scheduleDate: string; // YYYY-MM-DD
  productionDeadline?: string | null;
  executionDate?: string | null;
  approvalDueDate?: string | null;
  approvalType?: string | null;
  publishDate?: string | null;
  approvedAt?: string | null;
  exceptionStatus?: string | null;
  isAtRisk?: boolean;
  isAdminVerified?: boolean;
  versionNumber?: number;
  calendarColorState: string;
  executionStatus: string;
}

interface DashboardCalendarProps {
  tasks: DashboardCalendarTask[];
  clients?: DashboardCalendarClient[];
  isAdmin?: boolean;
  userRoleScopes?: EmployeeRoleScope[];
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const CYCLE_WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function toDateKey(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

function getTodayKey(): string {
  const now = new Date();
  return toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
}

function normalizeTaskDate(raw: unknown): string {
  if (typeof raw === "string") return raw.slice(0, 10);
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  return String(raw ?? "").slice(0, 10);
}

function resolveInitialFocusDate(tasks: DashboardCalendarTask[]): Date {
  const todayKey = getTodayKey();
  const displayDates = tasks.map((t) => ({
    task: t,
    date: getCalendarDisplayDateForTask(t, "INTERNAL"),
  }));
  const match =
    displayDates.find((item) => item.date >= todayKey) ?? displayDates[0];
  if (match?.date) {
    const [y, m, d] = match.date.split("-").map(Number);
    if (y && m && d) {
      return new Date(y, m - 1, d);
    }
  }
  return new Date();
}

function getTodaySopSummary(day: number): string {
  switch (day) {
    case 1:
    case 2:
      return "Mon–Tue SOP: Wave 1 prep (Tue for next week) + permanent client shoots & same-day edit init.";
    case 3:
      return "Wednesday SOP: Mid-week edits, Wave 1 follow-ups, & Wave 2 strategy prep.";
    case 4:
      return "Thursday SOP: Prepare Wave 2 + Friday piece-work scripts & pre-prod (due Tue Wk N+1).";
    case 5:
      return "Friday SOP: Execute Friday piece-work shoots; Wave 1 client approvals due today.";
    case 6:
      return "Saturday SOP: Week 3 analytics / Week 4 cycle closeout & reporting (Mon–Sat op week).";
    default:
      return "Sunday (Non-Operational by default): Rollout pause unless Sunday exception is enabled.";
  }
}

export function DashboardCalendar({
  tasks,
  clients = [],
  isAdmin = false,
  userRoleScopes = [],
}: DashboardCalendarProps) {
  const router = useRouter();
  const overlay = useDayItineraryOverlay();
  const [prevTasksProp, setPrevTasksProp] = useState(tasks);
  const [liveTasks, setLiveTasks] = useState<DashboardCalendarTask[]>(tasks);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingTaskId, setDeletingTaskId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<number | null>(null);
  const [calendarFeedback, setCalendarFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [quickEditDraft, setQuickEditDraft] = useState<{
    title: string;
    description: string;
    requiredRole: string;
    isPieceWork: boolean;
    productionDeadline: string;
    executionDate: string;
    approvalDueDate: string;
    publishDate: string;
  } | null>(null);

  const cycleClients = useMemo(
    () => clients.filter((c) => Boolean(c.startDate && c.endDate)),
    [clients]
  );
  const clientMetaMap = useMemo(() => {
    const map = new Map<number, DashboardCalendarClient>();
    for (const c of clients) {
      map.set(c.id, c);
    }
    return map;
  }, [clients]);
  const getTaskGroupSlotTag = useCallback(
    (task: DashboardCalendarTask): string | null => {
      const cMeta = clientMetaMap.get(task.clientId);
      return formatShortGroupSlotTag(
        task.clientGroup ?? cMeta?.clientGroup,
        task.clientSlotCode ?? cMeta?.slotCode,
        task.clientPlanTier ?? cMeta?.planTier
      );
    },
    [clientMetaMap]
  );

  const [viewMode, setViewMode] = useState<
    "month" | "production_cycle" | "content_cycle"
  >("month");
  const [selectedCycleClientId, setSelectedCycleClientId] = useState<
    number | "ALL"
  >(cycleClients.length > 1 ? "ALL" : cycleClients[0]?.id ?? 0);
  const [projectedCycleIndex, setProjectedCycleIndex] = useState<number>(0);

  const effectiveCycleClient = useMemo(() => {
    if (selectedCycleClientId === "ALL") return null;
    return (
      cycleClients.find((c) => c.id === selectedCycleClientId) ??
      (cycleClients.length === 1 ? cycleClients[0] : null)
    );
  }, [cycleClients, selectedCycleClientId]);

  const anchorCycleClient = useMemo(
    () => effectiveCycleClient ?? cycleClients[0] ?? null,
    [effectiveCycleClient, cycleClients]
  );

  const sixMonthCycles = useMemo(() => {
    if (!anchorCycleClient?.startDate) return [];
    return buildSixMonthRollingCycles(anchorCycleClient.startDate, {
      clientGroup: anchorCycleClient.clientGroup,
      rolloutWeekSlot: anchorCycleClient.rolloutWeekSlot,
      slotCode: anchorCycleClient.slotCode,
      planTier: anchorCycleClient.planTier,
      sundayExceptionAllowed: Boolean(anchorCycleClient.sundayExceptionAllowed),
      holidayDates: anchorCycleClient.holidayDates ?? [],
      months: 6,
    });
  }, [anchorCycleClient]);

  const activeProjectedCycle =
    sixMonthCycles[projectedCycleIndex] ?? sixMonthCycles[0] ?? null;

  if (prevTasksProp !== tasks) {
    setPrevTasksProp(tasks);
    setLiveTasks(tasks);
  }

  const [initialFocus] = useState<Date>(() => resolveInitialFocusDate(tasks));
  const [todayWeekday] = useState<number>(() => new Date().getDay());
  const [viewYear, setViewYear] = useState<number>(initialFocus.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(initialFocus.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(
    toDateKey(
      initialFocus.getFullYear(),
      initialFocus.getMonth(),
      initialFocus.getDate()
    )
  );

  const fetchLatestTasks = useCallback(async () => {
    const res = await fetch("/api/tasks?scope=calendar", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.tasks)) {
      setLiveTasks(
        data.tasks.map((t: DashboardCalendarTask) => ({
          ...t,
          scheduleDate: normalizeTaskDate(t.scheduleDate),
        }))
      );
    }
  }, []);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const res = await fetch("/api/tasks?scope=calendar", { cache: "no-store" });
        if (!active || !res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data.tasks)) {
          setLiveTasks(
            data.tasks.map((t: DashboardCalendarTask) => ({
              ...t,
              scheduleDate: normalizeTaskDate(t.scheduleDate),
            }))
          );
        }
      } catch {
        // Keep existing list if offline/transient error
      }
    };

    void sync();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void sync();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    return () => {
      active = false;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, []);

  async function handleManualRefresh() {
    setRefreshing(true);
    try {
      await fetchLatestTasks();
      router.refresh();
    } catch {
      // Keep existing list if offline/transient error
    } finally {
      setRefreshing(false);
    }
  }

  async function handleDeleteScheduledTask(taskId: number) {
    if (!isAdmin) return;
    setDeletingTaskId(taskId);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(data.error || "Failed to delete scheduled task.");
        return;
      }
      setLiveTasks((prev) => prev.filter((t) => t.id !== taskId));
      setConfirmDeleteId(null);
      router.refresh();
    } catch {
      setDeleteError("Network error while deleting task.");
    } finally {
      setDeletingTaskId(null);
    }
  }

  async function handleQuickTaskStatus(
    taskId: number,
    action: "START_TASK" | "SEND_FOR_REVIEW"
  ) {
    setActionBusyId(taskId);
    setCalendarFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCalendarFeedback({
          type: "error",
          text: data.error || "Failed to update task status.",
        });
        return;
      }
      await fetchLatestTasks();
      setCalendarFeedback({
        type: "success",
        text:
          action === "START_TASK"
            ? "Task started (IN PROGRESS)."
            : "Task sent for review (SENT FOR REVIEW).",
      });
      router.refresh();
    } catch {
      setCalendarFeedback({
        type: "error",
        text: "Network error updating task status.",
      });
    } finally {
      setActionBusyId(null);
    }
  }

  function openQuickEdit(task: DashboardCalendarTask) {
    if (editingTaskId === task.id) {
      setEditingTaskId(null);
      setQuickEditDraft(null);
      return;
    }
    setEditingTaskId(task.id);
    setQuickEditDraft({
      title: task.title,
      description: task.description ?? "",
      requiredRole: task.requiredRole ?? "",
      isPieceWork: Boolean(task.isPieceWork),
      productionDeadline: task.productionDeadline ?? "",
      executionDate: task.executionDate ?? "",
      approvalDueDate: task.approvalDueDate ?? "",
      publishDate: task.publishDate ?? task.scheduleDate ?? "",
    });
  }

  async function handleSaveQuickEdit(task: DashboardCalendarTask) {
    if (!quickEditDraft) return;
    setActionBusyId(task.id);
    setCalendarFeedback(null);
    try {
      const payload = isAdmin
        ? {
            title: quickEditDraft.title.trim() || task.title,
            description: quickEditDraft.description,
            requiredRole: quickEditDraft.requiredRole || null,
            isPieceWork: quickEditDraft.isPieceWork,
            productionDeadline: quickEditDraft.productionDeadline || null,
            executionDate: quickEditDraft.executionDate || null,
            approvalDueDate: quickEditDraft.approvalDueDate || null,
            publishDate: quickEditDraft.publishDate || null,
            acknowledgeConflicts: true,
          }
        : {
            description: quickEditDraft.description,
          };

      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCalendarFeedback({
          type: "error",
          text: data.error || "Failed to save task edit.",
        });
        return;
      }
      await fetchLatestTasks();
      setEditingTaskId(null);
      setQuickEditDraft(null);
      setCalendarFeedback({
        type: "success",
        text: `Updated "${task.title}" (single-task edit).`,
      });
      router.refresh();
    } catch {
      setCalendarFeedback({
        type: "error",
        text: "Network error saving task edit.",
      });
    } finally {
      setActionBusyId(null);
    }
  }

  const handleSwitchViewMode = useCallback(
    (nextMode: "month" | "production_cycle" | "content_cycle") => {
      overlay.closeOverlay();
      setEditingTaskId(null);
      setQuickEditDraft(null);
      setViewMode(nextMode);
      if (nextMode === "content_cycle") {
        if (effectiveCycleClient && activeProjectedCycle) {
          setSelectedDateKey(activeProjectedCycle.t1StartDate);
        } else if (anchorCycleClient?.startDate) {
          setSelectedDateKey(addDaysYmd(anchorCycleClient.startDate, -7));
        }
        return;
      }
      if (nextMode === "production_cycle") {
        if (activeProjectedCycle?.startDate) {
          setSelectedDateKey(activeProjectedCycle.startDate);
        } else if (anchorCycleClient?.startDate) {
          setSelectedDateKey(anchorCycleClient.startDate);
        }
        return;
      }
      // Switching to Calendar Month: keep selected date inside the viewed calendar month
      const targetMonthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;
      if (!selectedDateKey.startsWith(targetMonthPrefix)) {
        const now = new Date();
        const nowYmd = toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
        setSelectedDateKey(
          nowYmd.startsWith(targetMonthPrefix) ? nowYmd : `${targetMonthPrefix}-01`
        );
      }
    },
    [
      overlay,
      effectiveCycleClient,
      activeProjectedCycle,
      anchorCycleClient,
      viewYear,
      viewMonth,
      selectedDateKey,
    ]
  );

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;

  const monthAbstractsByDate = useMemo(() => {
    interface MonthAbstractEntry {
      key: string;
      dateKey: string;
      clientId: number;
      clientName: string;
      groupSlotTag: string | null;
      phase: "PRODUCTION" | "CONTENT";
      shortLabel: string;
      count: number;
      isPieceWork: boolean;
      hasRisk: boolean;
      isProjected: boolean;
      cycleMonthIndex: number;
    }
    const map = new Map<string, MonthAbstractEntry[]>();
    if (viewMode !== "month") return map;

    const bucketMap = new Map<string, MonthAbstractEntry>();
    const coveredByRealKey = new Set<string>();

    const sourceClients = effectiveCycleClient
      ? [effectiveCycleClient]
      : cycleClients;
    const allowedClientIds = effectiveCycleClient
      ? new Set([effectiveCycleClient.id])
      : null;

    const resolveCycleIdxForDate = (
      clientId: number,
      dateKey: string
    ): number => {
      const cMeta = clientMetaMap.get(clientId);
      if (!cMeta?.startDate) return 0;
      const cycles = buildSixMonthRollingCycles(cMeta.startDate, {
        clientGroup: cMeta.clientGroup,
        rolloutWeekSlot: cMeta.rolloutWeekSlot,
        slotCode: cMeta.slotCode,
        planTier: cMeta.planTier,
        sundayExceptionAllowed: Boolean(cMeta.sundayExceptionAllowed),
        holidayDates: cMeta.holidayDates ?? [],
        months: 6,
      });
      const idx = cycles.findIndex(
        (cyc) =>
          (dateKey >= cyc.startDate && dateKey <= cyc.endDate) ||
          (dateKey >= cyc.t1StartDate && dateKey <= cyc.t1EndDate)
      );
      return idx >= 0 ? idx : 0;
    };

    for (const task of liveTasks) {
      if (allowedClientIds && !allowedClientIds.has(task.clientId)) continue;
      if (isContentPreparationTask(task) && !isContentCycleTask(task)) {
        continue;
      }
      const dateKey = getCalendarDisplayDateForTask(task, "INTERNAL").slice(0, 10);
      if (!dateKey.startsWith(monthPrefix)) continue;

      const isContent = isContentCycleTask(task);
      const phase: "PRODUCTION" | "CONTENT" = isContent ? "CONTENT" : "PRODUCTION";
      const shortLabel = isContent
        ? "T-1 Plan"
        : getShortAbstractPhaseLabel(task);
      const bucketKey = `${dateKey}::${task.clientId}::${phase}::${shortLabel}`;
      coveredByRealKey.add(`${dateKey}::${task.clientId}::${phase}::${shortLabel}`);
      if (phase === "CONTENT") {
        coveredByRealKey.add(`${dateKey}::${task.clientId}::CONTENT::T-1 Plan`);
      }

      const existing = bucketMap.get(bucketKey);
      const taskRisk = Boolean(
        task.isAtRisk || task.exceptionStatus === "OVERDUE"
      );
      const taskPw = Boolean(task.isPieceWork);
      if (existing) {
        existing.count += 1;
        existing.hasRisk = existing.hasRisk || taskRisk;
        existing.isPieceWork = existing.isPieceWork || taskPw;
      } else {
        bucketMap.set(bucketKey, {
          key: bucketKey,
          dateKey,
          clientId: task.clientId,
          clientName: task.clientName,
          groupSlotTag: getTaskGroupSlotTag(task),
          phase,
          shortLabel,
          count: 1,
          isPieceWork: taskPw,
          hasRisk: taskRisk,
          isProjected: false,
          cycleMonthIndex: resolveCycleIdxForDate(task.clientId, dateKey),
        });
      }
    }

    const seenClientIds = new Set<number>();
    for (const c of sourceClients) {
      if (seenClientIds.has(c.id)) continue;
      seenClientIds.add(c.id);
      const gsTag = formatShortGroupSlotTag(c.clientGroup, c.slotCode, c.planTier);
      const cycles = buildSixMonthRollingCycles(c.startDate, {
        clientGroup: c.clientGroup,
        rolloutWeekSlot: c.rolloutWeekSlot,
        slotCode: c.slotCode,
        planTier: c.planTier,
        sundayExceptionAllowed: Boolean(c.sundayExceptionAllowed),
        holidayDates: c.holidayDates ?? [],
        months: 6,
      });

      for (const cyc of cycles) {
        const cycleIdx = Math.max(0, cyc.cycleNumber - 1);
        for (const pm of cyc.productionMilestones) {
          if (!pm.date.startsWith(monthPrefix)) continue;
          const shortLabel =
            pm.key === "S1_SHOOT" || pm.key === "S2_SHOOT"
              ? "Shoot"
              : pm.key === "S1_EDIT" || pm.key === "S2_EDIT"
                ? "Edit"
                : pm.key === "FRI_PW" || pm.key === "SAT_PW"
                  ? "Piece-Work"
                  : "Rollout";
          if (
            coveredByRealKey.has(`${pm.date}::${c.id}::PRODUCTION::${shortLabel}`)
          ) {
            continue;
          }
          const bucketKey = `${pm.date}::${c.id}::PRODUCTION::${shortLabel}::proj`;
          if (bucketMap.has(bucketKey)) continue;
          bucketMap.set(bucketKey, {
            key: bucketKey,
            dateKey: pm.date,
            clientId: c.id,
            clientName: c.name,
            groupSlotTag: gsTag,
            phase: "PRODUCTION",
            shortLabel,
            count: 1,
            isPieceWork: pm.isPieceWork,
            hasRisk: false,
            isProjected: true,
            cycleMonthIndex: cycleIdx,
          });
        }

        for (const cm of cyc.contentMilestones) {
          if (!cm.date.startsWith(monthPrefix)) continue;
          if (coveredByRealKey.has(`${cm.date}::${c.id}::CONTENT::T-1 Plan`)) {
            continue;
          }
          const bucketKey = `${cm.date}::${c.id}::CONTENT::T-1 Plan::proj`;
          if (bucketMap.has(bucketKey)) continue;
          bucketMap.set(bucketKey, {
            key: bucketKey,
            dateKey: cm.date,
            clientId: c.id,
            clientName: c.name,
            groupSlotTag: gsTag,
            phase: "CONTENT",
            shortLabel: "T-1 Plan",
            count: 1,
            isPieceWork: false,
            hasRisk: false,
            isProjected: true,
            cycleMonthIndex: cycleIdx,
          });
        }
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
        if (a.isPieceWork !== b.isPieceWork) return a.isPieceWork ? 1 : -1;
        return a.clientName.localeCompare(b.clientName);
      });
    }

    return map;
  }, [
    viewMode,
    monthPrefix,
    liveTasks,
    effectiveCycleClient,
    cycleClients,
    clientMetaMap,
    getTaskGroupSlotTag,
  ]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, DashboardCalendarTask[]>();
    const filteredForCycle = liveTasks.filter((t) => {
      const isContentTask = isContentCycleTask(t);
      const isContentPrep = isContentPreparationTask(t);
      if (viewMode === "month") {
        // Strict isolation: Main Calendar ("Calendar Month") excludes all Content Cycle & Content Preparation tasks
        if (isContentTask || isContentPrep) return false;
        if (effectiveCycleClient && t.clientId !== effectiveCycleClient.id) {
          return false;
        }
        return true;
      }
      if (viewMode === "production_cycle") {
        // Strict isolation: Production & Scheduling Cycle excludes all Content Cycle & Content Preparation tasks
        if (isContentTask || isContentPrep) return false;
        if (effectiveCycleClient && t.clientId !== effectiveCycleClient.id) {
          return false;
        }
        return true;
      }
      // "content_cycle": Content Writer T-1 planning view shows strictly CONTENT_CYCLE tasks
      if (!isContentTask) return false;
      if (effectiveCycleClient && t.clientId !== effectiveCycleClient.id) {
        return false;
      }
      return true;
    });
    for (const task of filteredForCycle) {
      const key = getCalendarDisplayDateForTask(task, "INTERNAL").slice(0, 10);
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(task);
      map.set(key, list);
    }
    return map;
  }, [liveTasks, viewMode, effectiveCycleClient]);

  const clientCycleCards = useMemo(() => {
    const sourceClients = effectiveCycleClient
      ? [effectiveCycleClient]
      : cycleClients;
    return sourceClients
      .map((c) => {
        const cycles = buildSixMonthRollingCycles(c.startDate, {
          clientGroup: c.clientGroup,
          rolloutWeekSlot: c.rolloutWeekSlot,
          slotCode: c.slotCode,
          planTier: c.planTier,
          sundayExceptionAllowed: Boolean(c.sundayExceptionAllowed),
          holidayDates: c.holidayDates ?? [],
          months: 6,
        });
        const cyc = cycles[projectedCycleIndex] ?? cycles[0] ?? null;
        if (!cyc) return null;
        return {
          client: c,
          groupSlotTag: formatShortGroupSlotTag(
            c.clientGroup,
            c.slotCode,
            c.planTier
          ),
          groupSlotLabel: formatGroupSlotLabel(
            c.clientGroup,
            c.slotCode,
            c.planTier
          ),
          cycle: cyc,
        };
      })
      .filter(
        (
          entry
        ): entry is NonNullable<typeof entry> => entry !== null
      );
  }, [effectiveCycleClient, cycleClients, projectedCycleIndex]);

  const projectedMarkersByDate = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        label: string;
        phase: "CONTENT" | "PRODUCTION";
        cycleNumber: number;
        clientName: string;
        groupSlotTag: string | null;
        isPieceWork?: boolean;
      }>
    >();
    const seenKeys = new Set<string>();
    const rawClients =
      viewMode !== "month" && effectiveCycleClient
        ? [effectiveCycleClient]
        : cycleClients;
    const seenClientIds = new Set<number>();
    const sourceClients = rawClients.filter((c) => {
      if (seenClientIds.has(c.id)) return false;
      seenClientIds.add(c.id);
      return true;
    });
    for (const c of sourceClients) {
      const tag = formatShortGroupSlotTag(c.clientGroup, c.slotCode, c.planTier);
      const cycles = buildSixMonthRollingCycles(c.startDate, {
        clientGroup: c.clientGroup,
        rolloutWeekSlot: c.rolloutWeekSlot,
        slotCode: c.slotCode,
        planTier: c.planTier,
        sundayExceptionAllowed: Boolean(c.sundayExceptionAllowed),
        holidayDates: c.holidayDates ?? [],
        months: 6,
      });
      for (const cyc of cycles) {
        if (viewMode === "content_cycle") {
          for (const m of cyc.contentMilestones) {
            const dedupKey = `${m.date}::${c.id}::${cyc.cycleNumber}::CONTENT::${m.label}`;
            if (seenKeys.has(dedupKey)) continue;
            seenKeys.add(dedupKey);
            const list = map.get(m.date) ?? [];
            list.push({
              label: m.label,
              phase: "CONTENT",
              cycleNumber: cyc.cycleNumber,
              clientName: c.name,
              groupSlotTag: tag,
            });
            map.set(m.date, list);
          }
        } else {
          // Strict isolation: Calendar Month & Production & Scheduling Cycle project only PRODUCTION milestones
          for (const pm of cyc.productionMilestones) {
            const dedupKey = `${pm.date}::${c.id}::${cyc.cycleNumber}::PRODUCTION::${pm.label}`;
            if (seenKeys.has(dedupKey)) continue;
            seenKeys.add(dedupKey);
            const list = map.get(pm.date) ?? [];
            list.push({
              label: pm.label,
              phase: "PRODUCTION",
              cycleNumber: cyc.cycleNumber,
              clientName: c.name,
              groupSlotTag: tag,
              isPieceWork: pm.isPieceWork,
            });
            map.set(pm.date, list);
          }
        }
      }
    }
    return map;
  }, [viewMode, effectiveCycleClient, cycleClients]);

  const cycleWeeks = useMemo(() => {
    if (viewMode !== "production_cycle" || !anchorCycleClient) {
      return [];
    }
    const targetStart =
      activeProjectedCycle?.startDate ?? anchorCycleClient.startDate;
    const targetEnd =
      activeProjectedCycle?.endDate ?? anchorCycleClient.endDate;
    if (!targetStart || !targetEnd) {
      return [];
    }
    const allDates = buildCrossMonthCycleDates(targetStart, targetEnd);
    const holidays = anchorCycleClient.holidayDates ?? [];
    const allowSun = Boolean(anchorCycleClient.sundayExceptionAllowed);
    const weeks: Array<{
      weekNumber: number;
      groupCode: string;
      days: Array<{
        dateKey: string;
        shortLabel: string;
        weekday: string;
        isFriday: boolean;
        isNonOperational: boolean;
        isHoliday: boolean;
        dayTasks: DashboardCalendarTask[];
      }>;
    }> = [];
    const groupNames = ["Group A", "Group B", "Group C", "Group D"];
    for (let i = 0; i < allDates.length; i += 7) {
      const chunk = allDates.slice(i, i + 7);
      const weekNum = Math.floor(i / 7) + 1;
      weeks.push({
        weekNumber: weekNum,
        groupCode: groupNames[weekNum - 1] ?? `Week ${weekNum}`,
        days: chunk.map((dateKey) => {
          const isHoliday = holidays.includes(dateKey);
          const opCheck = isOperationalDate(dateKey, {
            sundayExceptionAllowed: allowSun,
            holidayDates: holidays,
          });
          return {
            dateKey,
            shortLabel: formatShortDateLabel(dateKey),
            weekday: getWeekdayNameUtc(dateKey),
            isFriday: getUtcDayOfWeek(dateKey) === 5,
            isNonOperational: !opCheck.operational,
            isHoliday,
            dayTasks: tasksByDate.get(dateKey) ?? [],
          };
        }),
      });
    }
    return weeks;
  }, [viewMode, anchorCycleClient, activeProjectedCycle, tasksByDate]);

  const contentCycleWeeks = useMemo(() => {
    if (viewMode !== "content_cycle" || !anchorCycleClient) {
      return [];
    }
    const targetStart =
      activeProjectedCycle?.startDate ?? anchorCycleClient.startDate;
    if (!targetStart) return [];
    const windowStart = effectiveCycleClient
      ? activeProjectedCycle?.t1StartDate ??
        getContentPrepCycleWindow(targetStart, {
          clientGroup: effectiveCycleClient.clientGroup,
          rolloutWeekSlot: effectiveCycleClient.rolloutWeekSlot,
          sundayExceptionAllowed: Boolean(
            effectiveCycleClient.sundayExceptionAllowed
          ),
          holidayDates: effectiveCycleClient.holidayDates ?? [],
        })?.startDate ??
        addDaysYmd(targetStart, -7)
      : addDaysYmd(targetStart, -7);
    const windowEnd = effectiveCycleClient
      ? addDaysYmd(windowStart, 6)
      : addDaysYmd(targetStart, 20);
    const allDates = buildCrossMonthCycleDates(windowStart, windowEnd);
    const holidays = anchorCycleClient.holidayDates ?? [];
    const allowSun = Boolean(anchorCycleClient.sundayExceptionAllowed);
    const targetProdLabels = [
      "T-1 Week · Content Prep for Group A (Week 1)",
      "Week 1 · Content Prep for Group B (Week 2)",
      "Week 2 · Content Prep for Group C (Week 3)",
      "Week 3 · Content Prep for Group D (Week 4)",
    ];
    const singleWeekLabel = effectiveCycleClient
      ? `T-1 Content Week (1 Wk Before ${
          formatGroupSlotLabel(
            effectiveCycleClient.clientGroup,
            effectiveCycleClient.slotCode,
            effectiveCycleClient.planTier
          ) ?? effectiveCycleClient.name
        })`
      : null;
    const weeks: Array<{
      index: number;
      label: string;
      days: Array<{
        dateKey: string;
        shortLabel: string;
        weekday: string;
        isNonOperational: boolean;
        isHoliday: boolean;
        dayTasks: DashboardCalendarTask[];
      }>;
    }> = [];
    for (let i = 0; i < allDates.length; i += 7) {
      const chunk = allDates.slice(i, i + 7);
      const weekIdx = Math.floor(i / 7);
      weeks.push({
        index: weekIdx,
        label:
          singleWeekLabel ??
          targetProdLabels[weekIdx] ??
          `Content Prep Week ${weekIdx + 1}`,
        days: chunk.map((dateKey) => {
          const isHoliday = holidays.includes(dateKey);
          const opCheck = isOperationalDate(dateKey, {
            sundayExceptionAllowed: allowSun,
            holidayDates: holidays,
          });
          return {
            dateKey,
            shortLabel: formatShortDateLabel(dateKey),
            weekday: getWeekdayNameUtc(dateKey),
            isNonOperational: !opCheck.operational,
            isHoliday,
            dayTasks: tasksByDate.get(dateKey) ?? [],
          };
        }),
      });
    }
    return weeks;
  }, [
    viewMode,
    anchorCycleClient,
    effectiveCycleClient,
    activeProjectedCycle,
    tasksByDate,
  ]);

  const week3Window = useMemo(
    () =>
      activeProjectedCycle
        ? activeProjectedCycle.week3HandoverWindow
        : anchorCycleClient?.startDate
          ? getWeek3HandoverWindow(anchorCycleClient.startDate)
          : null,
    [activeProjectedCycle, anchorCycleClient]
  );

  const clientsInWeek3Today = useMemo(() => {
    const today = getTodayKey();
    return cycleClients.filter((c) => {
      const w3 = getWeek3HandoverWindow(c.startDate);
      return w3 ? today >= w3.startDate && today <= w3.endDate : false;
    });
  }, [cycleClients]);

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{
      day: number | null;
      dateKey: string | null;
      dayTasks: DashboardCalendarTask[];
    }> = [];

    for (let i = 0; i < firstDayOfMonth; i++) {
      cells.push({ day: null, dateKey: null, dayTasks: [] });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = toDateKey(viewYear, viewMonth, day);
      cells.push({
        day,
        dateKey,
        dayTasks: tasksByDate.get(dateKey) ?? [],
      });
    }

    return cells;
  }, [viewYear, viewMonth, tasksByDate]);

  const selectedTasks = tasksByDate.get(selectedDateKey) ?? [];
  const selectedMonthAbstracts = monthAbstractsByDate.get(selectedDateKey) ?? [];
  const selectedMonthAbstractCount = selectedMonthAbstracts.reduce(
    (sum, item) => sum + item.count,
    0
  );
  const overlayTasks = overlay.activeDay
    ? tasksByDate.get(overlay.activeDay.dateKey) ?? []
    : [];
  const overlayMonthAbstracts = overlay.activeDay
    ? monthAbstractsByDate.get(overlay.activeDay.dateKey) ?? []
    : [];
  const overlayMonthAbstractCount = overlayMonthAbstracts.reduce(
    (sum, item) => sum + item.count,
    0
  );
  const todayKey = getTodayKey();

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(
    "en-US",
    { month: "long", year: "numeric" }
  );

  function goToPrevMonth() {
    overlay.closeOverlay();
    setEditingTaskId(null);
    setQuickEditDraft(null);
    const nextYear = viewMonth === 0 ? viewYear - 1 : viewYear;
    const nextMonth = viewMonth === 0 ? 11 : viewMonth - 1;
    setViewYear(nextYear);
    setViewMonth(nextMonth);
    setSelectedDateKey(toDateKey(nextYear, nextMonth, 1));
  }

  function goToNextMonth() {
    overlay.closeOverlay();
    setEditingTaskId(null);
    setQuickEditDraft(null);
    const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
    const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
    setViewYear(nextYear);
    setViewMonth(nextMonth);
    setSelectedDateKey(toDateKey(nextYear, nextMonth, 1));
  }

  function jumpToToday() {
    overlay.closeOverlay();
    setEditingTaskId(null);
    setQuickEditDraft(null);
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDateKey(toDateKey(now.getFullYear(), now.getMonth(), now.getDate()));
  }

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#4C499E]">
              Schedule Overview
            </p>
            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[10px] font-semibold text-[#4C499E]">
              {isAdmin
                ? "Admin · All Active Companies"
                : userRoleScopes.length > 0
                  ? `Staff Scopes · ${userRoleScopes
                      .map((scope) => getEmployeeRoleScopeMeta(scope)?.shortLabel ?? scope)
                      .join(", ")}`
                  : "Staff · Assigned Tasks"}
            </span>
          </div>
          <h2 className="mt-1 text-lg font-bold tracking-tight text-[#1E2433]">
            {viewMode !== "month" && anchorCycleClient
              ? `${
                  effectiveCycleClient
                    ? effectiveCycleClient.name
                    : `All Active Clients (${cycleClients.length})`
                } · ${
                  viewMode === "content_cycle"
                    ? "T-1 Content Cycle"
                    : "Production & Scheduling Cycle"
                } (${
                  activeProjectedCycle?.timelineLabel ??
                  formatContentCycleRange(
                    anchorCycleClient.startDate,
                    anchorCycleClient.endDate,
                    anchorCycleClient.timelineLabel
                  )
                })`
              : monthLabel}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {cycleClients.length > 0 && (
            <div className="inline-flex flex-wrap rounded-full border border-slate-200 bg-[#F8F9FC] p-0.5">
              <button
                type="button"
                onClick={() => handleSwitchViewMode("month")}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  viewMode === "month"
                    ? "bg-[#4C499E] text-white"
                    : "text-[#525B6E] hover:text-[#4C499E]"
                }`}
              >
                Calendar Month
              </button>
              <button
                type="button"
                onClick={() => handleSwitchViewMode("production_cycle")}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  viewMode === "production_cycle"
                    ? "bg-[#4C499E] text-white"
                    : "text-[#525B6E] hover:text-[#4C499E]"
                }`}
              >
                Production &amp; Scheduling Cycle
              </button>
              <button
                type="button"
                onClick={() => handleSwitchViewMode("content_cycle")}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  viewMode === "content_cycle"
                    ? "bg-violet-700 text-white"
                    : "text-[#525B6E] hover:text-violet-700"
                }`}
              >
                Content Cycle
              </button>
            </div>
          )}
          {cycleClients.length > 0 && (
            <select
              aria-label="Select client content cycle"
              value={selectedCycleClientId}
              onChange={(e) => {
                overlay.closeOverlay();
                setEditingTaskId(null);
                setQuickEditDraft(null);
                const rawVal = e.target.value;
                if (rawVal === "ALL") {
                  setSelectedCycleClientId("ALL");
                  if (viewMode !== "month" && cycleClients[0]?.startDate) {
                    setSelectedDateKey(
                      viewMode === "content_cycle"
                        ? addDaysYmd(cycleClients[0].startDate, -7)
                        : cycleClients[0].startDate
                    );
                  }
                  return;
                }
                const nextId = Number(rawVal);
                setSelectedCycleClientId(nextId);
                const nextClient = cycleClients.find((c) => c.id === nextId);
                if (viewMode !== "month" && nextClient?.startDate) {
                  if (viewMode === "content_cycle") {
                    const prep = getContentPrepCycleWindow(nextClient.startDate, {
                      clientGroup: nextClient.clientGroup,
                      rolloutWeekSlot: nextClient.rolloutWeekSlot,
                      sundayExceptionAllowed: Boolean(nextClient.sundayExceptionAllowed),
                      holidayDates: nextClient.holidayDates ?? [],
                    });
                    setSelectedDateKey(prep?.startDate ?? nextClient.startDate);
                  } else {
                    setSelectedDateKey(nextClient.startDate);
                  }
                }
              }}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#1E2433] outline-none focus:border-[#4C499E]"
            >
              {cycleClients.length > 1 && (
                <option value="ALL">
                  All Active Companies ({cycleClients.length} · Group A–D)
                </option>
              )}
              {cycleClients.map((c) => {
                const shortTag = formatShortGroupSlotTag(
                  c.clientGroup,
                  c.slotCode,
                  c.planTier
                );
                return (
                  <option key={c.id} value={c.id}>
                    {shortTag ? `[${shortTag}] ` : ""}
                    {c.name} (
                    {formatContentCycleRange(c.startDate, c.endDate, c.timelineLabel)}
                    )
                  </option>
                );
              })}
            </select>
          )}
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:border-[#4C499E] hover:bg-slate-50 hover:text-[#4C499E] disabled:opacity-50"
          >
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
          {viewMode === "month" && (
            <>
              <button
                type="button"
                onClick={jumpToToday}
                className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:border-[#4C499E] hover:bg-slate-50 hover:text-[#4C499E]"
              >
                Today
              </button>
              <button
                type="button"
                onClick={goToPrevMonth}
                aria-label="Previous month"
                className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:border-[#4C499E] hover:bg-slate-50 hover:text-[#4C499E]"
              >
                ←
              </button>
              <button
                type="button"
                onClick={goToNextMonth}
                aria-label="Next month"
                className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:border-[#4C499E] hover:bg-slate-50 hover:text-[#4C499E]"
              >
                →
              </button>
            </>
          )}
          <Link
            href="/tasks"
            className="ml-1 rounded-full bg-[#4C499E] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#3F3C87]"
          >
            Full Board →
          </Link>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#4C499E]/15 bg-[#EEF2FF]/60 px-3.5 py-2 text-xs text-[#1E2433]">
        <span>
          <strong className="text-[#4C499E]">Weekly Rhythm:</strong>{" "}
          {getTodaySopSummary(todayWeekday)}
        </span>
        {clientsInWeek3Today.length > 0 && (
          <span className="rounded-full bg-[#FACC15] px-2.5 py-0.5 text-[11px] font-bold text-[#1E293B]">
            Week 3 Handover Due:{" "}
            {clientsInWeek3Today.map((c) => c.name).join(", ")}
          </span>
        )}
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-3">
        {/* Calendar View: Month Grid OR Production & Scheduling Cycle OR Content Cycle */}
        <div className="lg:col-span-2">
          {viewMode !== "month" && anchorCycleClient ? (
            <div className="space-y-3">
              {sixMonthCycles.length > 0 && (
                <div className="rounded-xl border border-[#4C499E]/20 bg-[#F8F9FC] p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
                      6-Month Rolling Projection (
                      {effectiveCycleClient
                        ? `${effectiveCycleClient.name} · ${
                            formatShortGroupSlotTag(
                              effectiveCycleClient.clientGroup,
                              effectiveCycleClient.slotCode,
                              effectiveCycleClient.planTier
                            ) ?? activeProjectedCycle?.slotTag ?? "S1"
                          }`
                        : `All Clients · Anchor Boundary`}
                      )
                    </span>
                    <span className="text-[11px] text-[#525B6E]">
                      28-day Mon–Sun boundary · Group A–D T-1 Content Weeks linked
                    </span>
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
                    {sixMonthCycles.map((cyc, idx) => {
                      const active =
                        idx ===
                        (activeProjectedCycle
                          ? cyc.cycleNumber === activeProjectedCycle.cycleNumber
                            ? idx
                            : -1
                          : 0);
                      return (
                        <button
                          key={cyc.cycleNumber}
                          type="button"
                          onClick={() => {
                            overlay.closeOverlay();
                            setProjectedCycleIndex(idx);
                            setSelectedDateKey(
                              viewMode === "content_cycle" && effectiveCycleClient
                                ? cyc.t1StartDate
                                : cyc.startDate
                            );
                          }}
                          className={`rounded-lg border px-2 py-1.5 text-left text-[10px] transition ${
                            active
                              ? viewMode === "content_cycle"
                                ? "border-violet-700 bg-violet-700 text-white shadow-xs"
                                : "border-[#4C499E] bg-[#4C499E] text-white shadow-xs"
                              : "border-slate-200 bg-white text-[#1E2433] hover:border-[#4C499E]/50"
                          }`}
                        >
                          <div className="font-bold">Month {cyc.cycleNumber}</div>
                          <div className="truncate opacity-90">
                            {cyc.timelineLabel}
                          </div>
                          <div className="truncate text-[9px] opacity-80">
                            {effectiveCycleClient
                              ? `T-1 (W${cyc.productionWeekNumber}): ${cyc.t1Label}`
                              : `Anchor W1–W4`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {viewMode === "production_cycle" ? (
                <>
                  {week3Window && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D8BE18]/50 bg-[#D8BE18]/10 px-3.5 py-2 text-xs text-[#7A6600]">
                      <span>
                        <strong>
                          Production &amp; Scheduling Cycle
                          {activeProjectedCycle
                            ? ` (Month ${activeProjectedCycle.cycleNumber})`
                            : ""}
                          :
                        </strong>{" "}
                        {formatShortDateLabel(
                          activeProjectedCycle?.startDate ?? anchorCycleClient.startDate
                        )}{" "}
                        –{" "}
                        {formatShortDateLabel(
                          activeProjectedCycle?.endDate ?? anchorCycleClient.endDate
                        )}
                      </span>
                      <span>
                        <strong>Week 3 Analytics &amp; Monthly Plan Handover:</strong>{" "}
                        {formatShortDateLabel(week3Window.startDate)} –{" "}
                        {formatShortDateLabel(week3Window.endDate)}
                      </span>
                    </div>
                  )}

                  <div className="hidden grid-cols-7 gap-1.5 px-1 text-center text-[10px] font-bold uppercase tracking-wider text-[#64748B] md:grid">
                    {CYCLE_WEEKDAYS.map((dayName) => (
                      <div key={dayName} className="py-1">
                        {dayName}
                      </div>
                    ))}
                  </div>

                  {cycleWeeks.map((wk) => {
                    const isAllocatedClientWeek =
                      effectiveCycleClient !== null &&
                      resolveClientProductionWeekNumber({
                        clientGroup: effectiveCycleClient.clientGroup,
                        rolloutWeekSlot: effectiveCycleClient.rolloutWeekSlot,
                      }) === wk.weekNumber;
                    return (
                      <div
                        key={wk.weekNumber}
                        className={`rounded-xl border p-3 ${
                          isAllocatedClientWeek
                            ? "border-[#4C499E] bg-[#EEF2FF]/60 ring-1 ring-[#4C499E]/20"
                            : wk.weekNumber === 3
                              ? "border-[#D8BE18] bg-[#D8BE18]/8"
                              : "border-slate-200 bg-[#F8F9FC]/60"
                        }`}
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-[#4C499E]">
                            Week {wk.weekNumber} · {wk.groupCode}
                            {isAllocatedClientWeek && effectiveCycleClient && (
                              <span className="ml-2 rounded-full bg-[#4C499E] px-2 py-0.5 text-[10px] font-bold text-white">
                                {effectiveCycleClient.name} Slot (
                                {formatShortGroupSlotTag(
                                  effectiveCycleClient.clientGroup,
                                  effectiveCycleClient.slotCode,
                                  effectiveCycleClient.planTier
                                ) ?? wk.groupCode}
                                )
                              </span>
                            )}
                            {wk.weekNumber === 3 && (
                              <span className="ml-2 rounded-full bg-[#FACC15] px-2 py-0.5 text-[10px] font-bold text-[#1E293B]">
                                Week 3: Monthly Report &amp; Plan Handover
                              </span>
                            )}
                          </span>
                          <span className="text-[11px] text-[#64748B]">
                            {wk.days[0]?.shortLabel} –{" "}
                            {wk.days[wk.days.length - 1]?.shortLabel}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 md:grid-cols-7">
                          {wk.days.map((dayCell) => {
                            const isSelected = dayCell.dateKey === selectedDateKey;
                            const isToday = dayCell.dateKey === todayKey;
                            const hasPieceWork = dayCell.dayTasks.some(
                              (t) => t.isPieceWork
                            );
                            const hasRisk = dayCell.dayTasks.some(
                              (t) =>
                                t.isAtRisk || t.exceptionStatus === "OVERDUE"
                            );
                            const projectedForDay = (
                              projectedMarkersByDate.get(dayCell.dateKey) ?? []
                            ).filter((m) => m.phase === "PRODUCTION");
                            return (
                              <button
                                key={dayCell.dateKey}
                                type="button"
                                {...overlay.getCellInteractionProps(
                                  dayCell.dateKey,
                                  () => setSelectedDateKey(dayCell.dateKey)
                                )}
                                className={`flex min-h-[88px] flex-col justify-between rounded-xl border p-2 text-left transition ${
                                  isSelected
                                    ? "border-[#4C499E] bg-[#EEF2FF] shadow-xs"
                                    : dayCell.isNonOperational
                                      ? "border-dashed border-slate-300 bg-slate-100/80 text-slate-500"
                                      : isToday
                                        ? "border-[#4C499E]/50 bg-white ring-1 ring-[#4C499E]/30"
                                        : dayCell.isFriday
                                          ? "border-amber-200 bg-amber-50/50 hover:border-[#4C499E]/40"
                                          : "border-slate-200 bg-white hover:border-[#4C499E]/40"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <div>
                                    <span className="block text-[10px] font-semibold uppercase text-[#64748B]">
                                      {dayCell.weekday}
                                    </span>
                                    <span className="text-xs font-bold text-[#1E2433]">
                                      {dayCell.shortLabel}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    {hasPieceWork && (
                                      <span
                                        title="Includes piece-work"
                                        className="h-1.5 w-1.5 rounded-full bg-amber-500"
                                      />
                                    )}
                                    {hasRisk && (
                                      <span
                                        title="At-risk or overdue item"
                                        className="h-1.5 w-1.5 rounded-full bg-rose-500"
                                      />
                                    )}
                                    {dayCell.dayTasks.length > 0 && (
                                      <span className="rounded-full bg-[#F2B705]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#9A6B00]">
                                        {dayCell.dayTasks.length}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="mt-1 space-y-0.5 overflow-hidden">
                                  {dayCell.dayTasks.slice(0, 2).map((task) => {
                                    const gsTag = getTaskGroupSlotTag(task);
                                    return (
                                      <div
                                        key={task.id}
                                        className={`truncate rounded-md px-1 py-0.5 text-[10px] font-medium ${
                                          task.isAtRisk ||
                                          task.exceptionStatus === "OVERDUE"
                                            ? "bg-rose-50 text-rose-700"
                                            : task.isPieceWork
                                              ? "bg-amber-50 text-amber-800"
                                              : "bg-[#F8F9FC] text-[#525B6E]"
                                        }`}
                                      >
                                        {gsTag ? `[${gsTag}] ` : ""}
                                        {task.isPieceWork ? "[PW] " : ""}
                                        {formatContentMilestoneTitle(task.title)} · {task.clientName}
                                      </div>
                                    );
                                  })}
                                  {dayCell.dayTasks.length === 0 &&
                                    projectedForDay.slice(0, 2).map((m, idx) => (
                                      <div
                                        key={`${m.clientName}-${idx}`}
                                        className={`truncate rounded-md px-1 py-0.5 text-[10px] font-medium ${
                                          m.isPieceWork
                                            ? "bg-amber-50 text-amber-800"
                                            : "bg-[#EEF2FF] text-[#4C499E]"
                                        }`}
                                      >
                                        {m.groupSlotTag ? `[${m.groupSlotTag}] ` : ""}
                                        {m.label} · {m.clientName}
                                      </div>
                                    ))}
                                  {dayCell.dayTasks.length > 2 && (
                                    <div className="text-[10px] font-semibold text-[#4C499E]">
                                      +{dayCell.dayTasks.length - 2} more
                                    </div>
                                  )}
                                  {dayCell.isNonOperational &&
                                    dayCell.dayTasks.length === 0 &&
                                    projectedForDay.length === 0 && (
                                      <span className="block text-[9px] font-semibold text-slate-500">
                                        {dayCell.isHoliday ? "Holiday" : "Sun Non-Op"}
                                      </span>
                                    )}
                                  {dayCell.isFriday &&
                                    !dayCell.isNonOperational &&
                                    dayCell.dayTasks.length === 0 &&
                                    projectedForDay.length === 0 && (
                                      <span className="block text-[9px] font-semibold text-amber-700">
                                        Piece Work Slot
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
              ) : (
                <>
                  {/* Content Cycle Switcher View: T-1 Weeks anchored 1 week before each client's Production Week */}
                  <div className="rounded-xl border border-violet-300 bg-violet-50/70 p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-violet-900">
                        Content Cycle (T-1 Week per Client Group · Content Writer Only)
                      </span>
                      <span className="text-[11px] text-violet-700">
                        4 Milestones: Content Preparation → Internal Approval → Content Final Approval → Handover and Preproduction
                      </span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {clientCycleCards.map(
                        ({ client: c, groupSlotTag, groupSlotLabel, cycle }) => (
                          <div
                            key={c.id}
                            className="rounded-lg border border-violet-200 bg-white p-2.5 text-xs shadow-2xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="font-bold text-[#1E2433]">
                                {c.name}
                              </span>
                              <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                                {groupSlotLabel ?? groupSlotTag ?? "Allocated Slot"}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] font-semibold text-violet-800">
                              T-1 Content Week: {cycle.t1Label} (for Week{" "}
                              {cycle.productionWeekNumber} Prod)
                            </p>
                            <div className="mt-1.5 grid grid-cols-2 gap-1 text-[10px] text-[#525B6E]">
                              {cycle.contentMilestones.map((m) => (
                                <div
                                  key={`${c.id}-${m.key}`}
                                  className="rounded-md bg-violet-50/70 px-1.5 py-1"
                                >
                                  <span className="block font-bold text-violet-900">
                                    {m.label}
                                  </span>
                                  <span>
                                    {m.weekday} · {formatShortDateLabel(m.date)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  </div>

                  <div className="hidden grid-cols-7 gap-1.5 px-1 text-center text-[10px] font-bold uppercase tracking-wider text-[#64748B] md:grid">
                    {CYCLE_WEEKDAYS.map((dayName) => (
                      <div key={dayName} className="py-1">
                        {dayName}
                      </div>
                    ))}
                  </div>

                  {contentCycleWeeks.map((wk) => (
                    <div
                      key={wk.index}
                      className="rounded-xl border border-violet-200 bg-violet-50/40 p-3"
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-violet-900">
                          {wk.label}
                        </span>
                        <span className="text-[11px] font-semibold text-violet-700">
                          {wk.days[0]?.shortLabel} –{" "}
                          {wk.days[wk.days.length - 1]?.shortLabel}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 md:grid-cols-7">
                        {wk.days.map((dayCell) => {
                          const isSelected = dayCell.dateKey === selectedDateKey;
                          const projectedContentForDay = (
                            projectedMarkersByDate.get(dayCell.dateKey) ?? []
                          ).filter((m) => m.phase === "CONTENT");
                          return (
                            <button
                              key={dayCell.dateKey}
                              type="button"
                              {...overlay.getCellInteractionProps(
                                dayCell.dateKey,
                                () => setSelectedDateKey(dayCell.dateKey)
                              )}
                              className={`flex min-h-[84px] flex-col justify-between rounded-xl border p-2 text-left transition ${
                                isSelected
                                  ? "border-violet-600 bg-violet-100/80 shadow-xs"
                                  : dayCell.isNonOperational
                                    ? "border-dashed border-slate-300 bg-slate-100/80 text-slate-500"
                                    : "border-violet-200 bg-white hover:border-violet-400"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <div>
                                  <span className="block text-[10px] font-semibold uppercase text-[#64748B]">
                                    {dayCell.weekday}
                                  </span>
                                  <span className="text-xs font-bold text-[#1E2433]">
                                    {dayCell.shortLabel}
                                  </span>
                                </div>
                                {(dayCell.dayTasks.length > 0 ||
                                  projectedContentForDay.length > 0) && (
                                  <span className="rounded-full bg-violet-200 px-1.5 py-0.5 text-[10px] font-bold text-violet-900">
                                    {dayCell.dayTasks.length > 0
                                      ? dayCell.dayTasks.length
                                      : projectedContentForDay.length}
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 space-y-0.5 overflow-hidden">
                                {dayCell.dayTasks.slice(0, 2).map((task) => {
                                  const gsTag = getTaskGroupSlotTag(task);
                                  return (
                                    <div
                                      key={task.id}
                                      className="truncate rounded-md bg-violet-50 px-1 py-0.5 text-[10px] font-medium text-violet-800"
                                    >
                                      {gsTag ? `[${gsTag}] ` : ""}
                                      {formatContentMilestoneTitle(task.title)} · {task.clientName}
                                    </div>
                                  );
                                })}
                                {dayCell.dayTasks.length === 0 &&
                                  projectedContentForDay
                                    .slice(0, 2)
                                    .map((m, idx) => (
                                      <div
                                        key={`${m.clientName}-${idx}`}
                                        className="truncate rounded-md bg-violet-50 px-1 py-0.5 text-[10px] font-medium text-violet-800"
                                      >
                                        {m.groupSlotTag ? `[${m.groupSlotTag}] ` : ""}
                                        {m.label} · {m.clientName}
                                      </div>
                                    ))}
                                {dayCell.dayTasks.length > 2 && (
                                  <div className="text-[10px] font-semibold text-violet-700">
                                    +{dayCell.dayTasks.length - 2} more
                                  </div>
                                )}
                                {dayCell.isNonOperational &&
                                  dayCell.dayTasks.length === 0 &&
                                  projectedContentForDay.length === 0 && (
                                    <span className="block text-[9px] font-semibold text-slate-500">
                                      {dayCell.isHoliday ? "Holiday" : "Sun Non-Op"}
                                    </span>
                                  )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                {WEEKDAYS.map((dayName) => (
                  <div key={dayName} className="py-1.5">
                    {dayName}
                  </div>
                ))}
              </div>

              <div className="mt-1.5 grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.day || !cell.dateKey) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="h-22 rounded-xl border border-transparent bg-[#F8F9FC]/60"
                  />
                );
              }

              const dayAbstracts = monthAbstractsByDate.get(cell.dateKey) ?? [];
              const dayTotalCount = dayAbstracts.reduce((sum, a) => sum + a.count, 0);
              const isSelected = cell.dateKey === selectedDateKey;
              const isToday = cell.dateKey === todayKey;
              const hasTasks = dayTotalCount > 0;
              const hasPieceWork = dayAbstracts.some((a) => a.isPieceWork);
              const hasRisk = dayAbstracts.some((a) => a.hasRisk);

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  {...overlay.getCellInteractionProps(cell.dateKey, () =>
                    setSelectedDateKey(cell.dateKey!)
                  )}
                  className={`flex h-22 flex-col justify-between rounded-xl border p-2 text-left transition ${
                    isSelected
                      ? "border-[#4C499E] bg-[#EEF2FF] shadow-xs"
                      : isToday
                        ? "border-[#4C499E]/50 bg-white ring-1 ring-[#4C499E]/30 hover:bg-[#F8F9FC]"
                        : "border-slate-200 bg-white hover:border-[#4C499E]/40 hover:bg-[#F8F9FC]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold ${
                        isToday
                          ? "bg-[#4C499E] text-white"
                          : isSelected
                            ? "text-[#4C499E]"
                            : "text-[#1E2433]"
                      }`}
                    >
                      {cell.day}
                    </span>
                    <div className="flex items-center gap-1">
                      {hasPieceWork && (
                        <span
                          title="Includes piece-work"
                          className="h-1.5 w-1.5 rounded-full bg-amber-500"
                        />
                      )}
                      {hasRisk && (
                        <span
                          title="At-risk or overdue item"
                          className="h-1.5 w-1.5 rounded-full bg-rose-500"
                        />
                      )}
                      {hasTasks && (
                        <span className="rounded-full bg-[#F2B705]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#9A6B00]">
                          {dayTotalCount}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-0.5 overflow-hidden">
                    {dayAbstracts.slice(0, 2).map((abs) => (
                      <div
                        key={abs.key}
                        className={`truncate rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                          abs.hasRisk
                            ? "bg-rose-50 text-rose-700"
                            : abs.isPieceWork
                              ? "bg-amber-50 text-amber-800"
                              : abs.phase === "CONTENT"
                                ? "bg-violet-50 text-violet-700"
                                : abs.isProjected
                                  ? "bg-[#EEF2FF]/80 text-[#4C499E]"
                                  : isSelected
                                    ? "bg-white/90 text-[#4C499E]"
                                    : "bg-[#F8F9FC] text-[#525B6E]"
                        }`}
                      >
                        {abs.groupSlotTag ? `[${abs.groupSlotTag}] ` : ""}
                        {abs.isPieceWork ? "[PW] " : ""}
                        {abs.shortLabel}
                        {abs.count > 1 ? ` (${abs.count})` : ""} · {abs.clientName}
                      </div>
                    ))}
                    {dayAbstracts.length > 2 && (
                      <div className="text-[10px] font-semibold text-[#4C499E]">
                        +{dayAbstracts.length - 2} more
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
            </>
          )}
        </div>

        {/* Selected Date Agenda */}
        <div className="rounded-2xl border border-slate-200 bg-[#F8F9FC] p-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                Selected Date
              </p>
              <h3 className="text-sm font-bold text-[#1E2433]">
                {selectedDateKey}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => overlay.openPinnedDay(selectedDateKey)}
                className="rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#4C499E] transition hover:bg-indigo-50"
              >
                Full Itinerary
              </button>
              <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-[#4C499E]">
                {viewMode === "month"
                  ? `${selectedMonthAbstractCount} ${
                      selectedMonthAbstractCount === 1 ? "item" : "items"
                    }`
                  : `${selectedTasks.length} ${
                      selectedTasks.length === 1 ? "task" : "tasks"
                    }`}
              </span>
            </div>
          </div>

          <div className="mt-3 space-y-2.5">
            {deleteError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {deleteError}
              </div>
            )}
            {calendarFeedback && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  calendarFeedback.type === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {calendarFeedback.text}
              </div>
            )}
            {viewMode === "month" ? (
              selectedMonthAbstracts.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#64748B]">
                  No scheduled tasks on this date.
                </p>
              ) : (
                <>
                  <p className="text-[11px] text-[#64748B]">
                    Read-only month abstract. Switch to a cycle tab to start, review, or edit tasks.
                  </p>
                  {selectedMonthAbstracts.map((abs) => (
                    <div
                      key={abs.key}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-[#1E2433]">
                            {abs.clientName}
                          </span>
                          {abs.groupSlotTag && (
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-[#4C499E]">
                              [{abs.groupSlotTag}]
                            </span>
                          )}
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            abs.phase === "CONTENT"
                              ? "border-violet-200 bg-violet-50 text-violet-800"
                              : abs.isPieceWork
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : "border-[#4C499E]/25 bg-[#EEF2FF] text-[#4C499E]"
                          }`}
                        >
                          {abs.shortLabel}
                          {abs.count > 1 ? ` · ${abs.count} items` : " · 1 item"}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                        <span>
                          {abs.isProjected ? "Projected Schedule" : "Scheduled"}
                          {abs.hasRisk ? " · At-Risk/Overdue" : ""}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            overlay.closeOverlay();
                            setSelectedCycleClientId(abs.clientId);
                            setProjectedCycleIndex(abs.cycleMonthIndex);
                            setViewMode(
                              abs.phase === "CONTENT"
                                ? "content_cycle"
                                : "production_cycle"
                            );
                            setSelectedDateKey(abs.dateKey);
                          }}
                          className="rounded-full border border-[#4C499E]/30 bg-[#EEF2FF]/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#4C499E] transition hover:bg-[#4C499E] hover:text-white"
                        >
                          {abs.phase === "CONTENT"
                            ? "Open in Content Cycle →"
                            : "Open in Production & Scheduling Cycle →"}
                        </button>
                      </div>
                    </div>
                  ))}
                </>
              )
            ) : selectedTasks.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#64748B]">
                No scheduled tasks on this date.
              </p>
            ) : (
              selectedTasks.map((task) => {
                const execMeta = getExecutionStatusMeta(task.executionStatus);
                const isEditingHere = editingTaskId === task.id && quickEditDraft;
                return (
                <div
                  key={task.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-[#1E2433]">
                      {formatContentMilestoneTitle(task.title)}
                    </p>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${execMeta.badgeStyle}`}
                    >
                      {execMeta.label}
                    </span>
                  </div>

                  <p className="mt-1 text-xs text-[#525B6E]">
                    Client:{" "}
                    <span className="font-semibold text-[#1E2433]">
                      {task.clientName}
                    </span>
                    {getTaskGroupSlotTag(task) ? (
                      <span className="ml-1.5 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-[#4C499E]">
                        {getTaskGroupSlotTag(task)}
                      </span>
                    ) : null}
                    {task.platform ? ` · ${task.platform}` : ""}
                    {task.contentType ? ` · ${task.contentType}` : ""}
                  </p>

                  {task.assignedUsername && (
                    <p className="mt-1 text-[11px] font-medium text-[#64748B]">
                      Assignee: {task.assignedUsername}
                    </p>
                  )}

                  {task.description && (
                    <p className="mt-1 text-[11px] text-[#525B6E]">
                      {task.description}
                    </p>
                  )}

                  {(task.productionDeadline ||
                    task.executionDate ||
                    task.approvalDueDate ||
                    task.publishDate ||
                    task.approvedAt) && (
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[#525B6E]">
                      {task.productionDeadline && (
                        <span>Prod Due: {task.productionDeadline}</span>
                      )}
                      {task.executionDate && (
                        <span>Shoot/Exec: {task.executionDate}</span>
                      )}
                      {task.approvalDueDate && (
                        <span>Approval Due: {task.approvalDueDate}</span>
                      )}
                      {task.publishDate && (
                        <span>Publish: {task.publishDate}</span>
                      )}
                      {task.approvedAt && (
                        <span>Approved: {task.approvedAt.slice(0, 10)}</span>
                      )}
                    </div>
                  )}

                  {(task.cycleType ||
                    task.stageKey ||
                    task.operationalTrack ||
                    task.productionCategory ||
                    task.exceptionStatus ||
                    task.isAtRisk ||
                    task.isPieceWork ||
                    (task.versionNumber ?? 1) > 1 ||
                    (task.finalOutStatus && task.finalOutStatus !== "NOT_READY")) && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(() => {
                        const cMeta = getCycleTypeMeta(resolveTaskCycleType(task));
                        return (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${cMeta.badgeStyle}`}
                          >
                            {cMeta.shortLabel}
                          </span>
                        );
                      })()}
                      {task.productionCategory && (
                        <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold text-[#4C499E]">
                          {getProductionCategoryLabel(task.productionCategory)}
                        </span>
                      )}
                      {(task.versionNumber ?? 1) > 1 && (
                        <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Rev v{task.versionNumber}
                        </span>
                      )}
                      {task.exceptionStatus && (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            getExceptionStatusMeta(task.exceptionStatus)
                              ?.badgeStyle ?? "border-slate-200 bg-slate-100 text-slate-700"
                          }`}
                        >
                          {getExceptionStatusMeta(task.exceptionStatus)?.label ??
                            task.exceptionStatus}
                        </span>
                      )}
                      {task.isAtRisk && (
                        <span className="rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                          At Risk
                        </span>
                      )}
                      {task.stageKey && (
                        <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-semibold text-[#4C499E]">
                          {task.stageKey.replaceAll("_", " ")}
                        </span>
                      )}
                      {task.operationalTrack && (
                        <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#525B6E]">
                          {getOperationalTrackMeta(task.operationalTrack)?.shortLabel ??
                            task.operationalTrack}
                        </span>
                      )}
                      {task.isPieceWork && (
                        <span className="rounded-full border border-[#D8BE18] bg-[#D8BE18]/20 px-2 py-0.5 text-[10px] font-bold text-[#7A6600]">
                          Friday Piece Work
                        </span>
                      )}
                      {task.finalOutStatus && task.finalOutStatus !== "NOT_READY" && (
                        <span className="rounded-full border border-slate-200 bg-[#F8F9FC] px-2 py-0.5 text-[10px] font-semibold text-[#525B6E]">
                          Final Out: {task.finalOutStatus.replaceAll("_", " ")}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Quick Initiation, Review & Single-Task Edit */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {execMeta.canonical === "HAVENT_INITIATED" && (
                        <button
                          type="button"
                          disabled={actionBusyId === task.id}
                          onClick={() =>
                            handleQuickTaskStatus(task.id, "START_TASK")
                          }
                          className="rounded-full bg-[#4C499E] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#3F3C87] disabled:opacity-50"
                        >
                          {actionBusyId === task.id ? "Starting..." : "Start Task"}
                        </button>
                      )}
                      {execMeta.canonical === "IN_PROGRESS" && (
                        <button
                          type="button"
                          disabled={actionBusyId === task.id}
                          onClick={() =>
                            handleQuickTaskStatus(task.id, "SEND_FOR_REVIEW")
                          }
                          className="rounded-full bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          {actionBusyId === task.id
                            ? "Sending..."
                            : "Send for Review"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openQuickEdit(task)}
                        className="rounded-full border border-slate-200 bg-[#F8F9FC] px-2.5 py-1 text-[11px] font-semibold text-[#1E2433] hover:border-[#4C499E]"
                      >
                        {isEditingHere ? "Close Edit" : "Edit Task"}
                      </button>
                      <Link
                        href={`/tasks?clientId=${task.clientId}&taskId=${task.id}`}
                        className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4C499E] hover:border-[#4C499E]"
                      >
                        Details
                      </Link>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1.5">
                        {confirmDeleteId === task.id ? (
                          <>
                            <button
                              type="button"
                              disabled={deletingTaskId === task.id}
                              onClick={() => handleDeleteScheduledTask(task.id)}
                              className="rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                            >
                              {deletingTaskId === task.id ? "Deleting..." : "Confirm Delete"}
                            </button>
                            <button
                              type="button"
                              disabled={deletingTaskId === task.id}
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#525B6E] hover:bg-slate-100 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={deletingTaskId === task.id}
                            onClick={() => setConfirmDeleteId(task.id)}
                            className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {isEditingHere && (
                    <div className="mt-2.5 space-y-2 rounded-lg border border-slate-200 bg-[#F8F9FC] p-2.5 text-[11px]">
                      <p className="font-bold text-[#4C499E]">
                        Single-Task Edit (does not alter other scheduled tasks)
                      </p>
                      {isAdmin && (
                        <input
                          type="text"
                          value={quickEditDraft.title}
                          onChange={(e) =>
                            setQuickEditDraft({
                              ...quickEditDraft,
                              title: e.target.value,
                            })
                          }
                          placeholder="Task title"
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                      )}
                      <textarea
                        rows={2}
                        value={quickEditDraft.description}
                        onChange={(e) =>
                          setQuickEditDraft({
                            ...quickEditDraft,
                            description: e.target.value,
                          })
                        }
                        placeholder="Production notes / brief..."
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      />
                      {isAdmin && (
                        <>
                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              aria-label="Required Role"
                              value={quickEditDraft.requiredRole}
                              onChange={(e) =>
                                setQuickEditDraft({
                                  ...quickEditDraft,
                                  requiredRole: e.target.value,
                                })
                              }
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              <option value="">Auto Role</option>
                              {EMPLOYEE_ROLE_SCOPE_OPTIONS.map((opt) => (
                                <option key={opt.code} value={opt.code}>
                                  {opt.shortLabel}
                                </option>
                              ))}
                            </select>
                            <label className="inline-flex items-center gap-1.5 px-1 text-[11px] font-semibold text-[#7A6600]">
                              <input
                                type="checkbox"
                                checked={quickEditDraft.isPieceWork}
                                onChange={(e) =>
                                  setQuickEditDraft({
                                    ...quickEditDraft,
                                    isPieceWork: e.target.checked,
                                  })
                                }
                              />
                              Piece-Work
                            </label>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="block">
                              <span className="text-[10px] text-[#64748B]">Prod Due</span>
                              <input
                                type="date"
                                value={quickEditDraft.productionDeadline}
                                onChange={(e) =>
                                  setQuickEditDraft({
                                    ...quickEditDraft,
                                    productionDeadline: e.target.value,
                                  })
                                }
                                className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs"
                              />
                            </label>
                            <label className="block">
                              <span className="text-[10px] text-[#64748B]">Exec Date</span>
                              <input
                                type="date"
                                value={quickEditDraft.executionDate}
                                onChange={(e) =>
                                  setQuickEditDraft({
                                    ...quickEditDraft,
                                    executionDate: e.target.value,
                                  })
                                }
                                className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs"
                              />
                            </label>
                            <label className="block">
                              <span className="text-[10px] text-[#64748B]">Approval Due</span>
                              <input
                                type="date"
                                value={quickEditDraft.approvalDueDate}
                                onChange={(e) =>
                                  setQuickEditDraft({
                                    ...quickEditDraft,
                                    approvalDueDate: e.target.value,
                                  })
                                }
                                className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs"
                              />
                            </label>
                            <label className="block">
                              <span className="text-[10px] text-[#64748B]">Publish Date</span>
                              <input
                                type="date"
                                value={quickEditDraft.publishDate}
                                onChange={(e) =>
                                  setQuickEditDraft({
                                    ...quickEditDraft,
                                    publishDate: e.target.value,
                                  })
                                }
                                className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs"
                              />
                            </label>
                          </div>
                        </>
                      )}
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTaskId(null);
                            setQuickEditDraft(null);
                          }}
                          className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#525B6E]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={actionBusyId === task.id}
                          onClick={() => handleSaveQuickEdit(task)}
                          className="rounded-full bg-[#4C499E] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#3F3C87] disabled:opacity-50"
                        >
                          {actionBusyId === task.id ? "Saving..." : "Save Edit"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <DayItineraryOverlay
        activeDay={overlay.activeDay}
        popoverRef={overlay.popoverRef}
        title={overlay.activeDay ? formatShortDateLabel(overlay.activeDay.dateKey) : ""}
        subtitle={
          overlay.activeDay
            ? `${getWeekdayNameUtc(overlay.activeDay.dateKey)} · ${overlay.activeDay.dateKey}`
            : undefined
        }
        itemCount={
          viewMode === "month" ? overlayMonthAbstractCount : overlayTasks.length
        }
        onClose={overlay.closeOverlay}
        onMouseEnter={overlay.onPopoverMouseEnter}
        onMouseLeave={overlay.onPopoverMouseLeave}
      >
        {viewMode === "month" ? (
          overlayMonthAbstracts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-[#F8F9FC] px-3 py-4 text-center text-xs text-[#64748B]">
              No scheduled items for this date within your visible scope.
            </div>
          ) : (
            overlayMonthAbstracts.map((abs) => (
              <div
                key={abs.key}
                className="rounded-xl border border-slate-200 bg-[#F8F9FC] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-[#1E2433]">
                      {abs.clientName}
                    </span>
                    {abs.groupSlotTag && (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-[#4C499E]">
                        [{abs.groupSlotTag}]
                      </span>
                    )}
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      abs.phase === "CONTENT"
                        ? "border-violet-200 bg-violet-50 text-violet-800"
                        : abs.isPieceWork
                          ? "border-amber-200 bg-amber-50 text-amber-800"
                          : "border-[#4C499E]/25 bg-white text-[#4C499E]"
                    }`}
                  >
                    {abs.shortLabel} ({abs.count})
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#64748B]">
                  <span>
                    {abs.isProjected ? "Projected Milestone" : "Scheduled Work"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      overlay.closeOverlay();
                      setSelectedCycleClientId(abs.clientId);
                      setProjectedCycleIndex(abs.cycleMonthIndex);
                      setViewMode(
                        abs.phase === "CONTENT"
                          ? "content_cycle"
                          : "production_cycle"
                      );
                      setSelectedDateKey(abs.dateKey);
                    }}
                    className="rounded-full border border-[#4C499E]/30 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#4C499E] hover:bg-[#4C499E] hover:text-white"
                  >
                    {abs.phase === "CONTENT"
                      ? "Inspect Content Cycle →"
                      : "Inspect Production Cycle →"}
                  </button>
                </div>
              </div>
            ))
          )
        ) : overlayTasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-[#F8F9FC] px-3 py-4 text-center text-xs text-[#64748B]">
            No tasks scheduled for this date within your visible scope.
          </div>
        ) : (
          overlayTasks.map((task) => {
            const trackMeta = getOperationalTrackMeta(task.operationalTrack);
            const exMeta = getExceptionStatusMeta(task.exceptionStatus);
            const execMeta = getExecutionStatusMeta(task.executionStatus);
            return (
              <div
                key={task.id}
                className="rounded-xl border border-slate-200 bg-[#F8F9FC] p-3 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-bold text-[#1E2433]">
                    {formatContentMilestoneTitle(task.title)}
                  </p>
                  <div className="flex flex-wrap items-center gap-1">
                    {(() => {
                      const cMeta = getCycleTypeMeta(resolveTaskCycleType(task));
                      return (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${cMeta.badgeStyle}`}
                        >
                          {cMeta.shortLabel}
                        </span>
                      );
                    })()}
                    {task.isPieceWork && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        Piece-Work
                      </span>
                    )}
                    {task.requiredRole && (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-[#4C499E]">
                        {getEmployeeRoleScopeMeta(task.requiredRole)?.shortLabel ??
                          task.requiredRole}
                      </span>
                    )}
                    {trackMeta && (
                      <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#525B6E]">
                        {trackMeta.shortLabel}
                      </span>
                    )}
                  </div>
                </div>
                <p className="mt-1 font-medium text-[#4C499E]">
                  {task.clientName}
                  {getTaskGroupSlotTag(task) ? ` · [${getTaskGroupSlotTag(task)}]` : ""}
                  {task.platform ? ` · ${task.platform}` : ""}
                  {task.contentType ? ` · ${task.contentType}` : ""}
                  {task.productionCategory
                    ? ` · ${getProductionCategoryLabel(task.productionCategory)}`
                    : ""}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[#64748B]">
                  <span
                    className={`rounded-full border px-2 py-0.5 font-semibold ${execMeta.badgeStyle}`}
                  >
                    {execMeta.label}
                  </span>
                  {task.exceptionStatus && task.exceptionStatus !== "NONE" && exMeta && (
                    <span
                      className={`rounded-full border px-2 py-0.5 font-semibold ${exMeta.badgeStyle}`}
                    >
                      {exMeta.label}
                    </span>
                  )}
                  <span>
                    {task.assignedUsername
                      ? `Assignee: @${task.assignedUsername}`
                      : "Unassigned (Role Pool)"}
                  </span>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-1 text-[10px] text-[#64748B]">
                  <span>Prod: {task.productionDeadline ?? "—"}</span>
                  <span>Exec: {task.executionDate ?? "—"}</span>
                  <span>Appr: {task.approvalDueDate ?? "—"}</span>
                  <span>Pub: {task.publishDate ?? task.scheduleDate}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-2">
                  {execMeta.canonical === "HAVENT_INITIATED" && (
                    <button
                      type="button"
                      disabled={actionBusyId === task.id}
                      onClick={() =>
                        handleQuickTaskStatus(task.id, "START_TASK")
                      }
                      className="rounded-full bg-[#4C499E] px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-[#3F3C87] disabled:opacity-50"
                    >
                      Start Task
                    </button>
                  )}
                  {execMeta.canonical === "IN_PROGRESS" && (
                    <button
                      type="button"
                      disabled={actionBusyId === task.id}
                      onClick={() =>
                        handleQuickTaskStatus(task.id, "SEND_FOR_REVIEW")
                      }
                      className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      Send for Review
                    </button>
                  )}
                  <Link
                    href={`/tasks?clientId=${task.clientId}&taskId=${task.id}`}
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#4C499E] hover:border-[#4C499E]"
                  >
                    Open Task →
                  </Link>
                </div>
              </div>
            );
          })
        )}
      </DayItineraryOverlay>
    </section>
  );
}
