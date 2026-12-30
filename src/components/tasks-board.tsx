"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  addDaysYmd,
  CYCLE_TYPE_OPTIONS,
  DELAY_ATTRIBUTION_OPTIONS,
  EMPLOYEE_ROLE_SCOPE_OPTIONS,
  EXCEPTION_STATUS_OPTIONS,
  formatContentCycleRange,
  formatContentMilestoneTitle,
  formatGroupSlotLabel,
  formatShortDateLabel,
  getCadenceSlotMeta,
  getContentCycleWeekNumber,
  getContentPrepCycleWindow,
  getCycleTypeMeta,
  getEmployeeRoleScopeMeta,
  getExceptionStatusMeta,
  getExecutionStatusMeta,
  getOperationalTrackMeta,
  getPreferredPieceWorkFridayDate,
  getProductionCategoryLabel,
  getRecommendedWeeklyScheduleDate,
  getRolloutDateForWeek,
  getStageLabel,
  getWeek3HandoverWindow,
  normalizeEmployeeRoleScopes,
  OPERATIONAL_TRACKS,
  OUT_OF_SCOPE_OPTIONS,
  PRODUCTION_CATEGORY_OPTIONS,
  resolveClientProductionPolicy,
  resolveTaskCycleType,
  SOP_WEEKLY_CADENCE,
  STANDARD_WORKFLOW_STAGES,
  type ClientPlanTier,
  type ClientProductionPolicy,
  type CycleType,
  type DelayAttribution,
  type EmployeeRoleScope,
  type OutOfScopeFlag,
  type ProductionCategory,
  type ReminderStage,
  type SubActivityItem,
  type TaskAuditEntry,
  type TaskExceptionStatus,
  type WaveType,
} from "@/lib/content-rollout";

export type FinalOutStatus =
  | "NOT_READY"
  | "PENDING_ADMIN_APPROVAL"
  | "ADMIN_CHANGES_REQUESTED"
  | "PENDING_CLIENT_APPROVAL"
  | "CLIENT_CHANGES_REQUESTED"
  | "APPROVED";

export interface FinalOutHistoryEntry {
  id: number;
  taskId: number;
  roundNumber: number;
  actorUsername: string;
  actorRole: "ADMIN" | "USER" | "CLIENT";
  action: "SUBMITTED" | "APPROVED" | "CHANGES_REQUESTED";
  stageScope: string;
  assetUrl: string | null;
  remarks: string | null;
  createdAt: string;
}

export interface TaskRow {
  id: number;
  clientId: number;
  clientName: string;
  clientPlanTier?: ClientPlanTier;
  clientTimelineLabel?: string | null;
  clientStartDate?: string | null;
  clientEndDate?: string | null;
  clientGroup?: string | null;
  clientSlotCode?: string | null;
  assignedUserId: number | null;
  assignedUsername: string | null;
  title: string;
  description: string | null;
  contentDetails?: string | null;
  weekNumber: number | null;
  platform: string | null;
  contentType: string | null;
  stageKey?: string | null;
  stageOrder?: number | null;
  cycleType?: CycleType | string | null;
  operationalTrack?: string | null;
  cadenceSlot?: string | null;
  requiredRole?: EmployeeRoleScope | null;
  prerequisiteTaskId?: number | null;
  autoAssignmentNote?: string | null;
  productionCategory?: ProductionCategory | null;
  waveType?: WaveType | null;
  estimatedHours?: number | null;
  shootLocation?: string | null;
  equipmentRequired?: string | null;
  isPieceWork?: boolean;
  subActivities?: SubActivityItem[] | null;
  scheduleDate: string;
  productionDeadline?: string | null;
  executionDate?: string | null;
  approvalDueDate?: string | null;
  approvalType?: string | null;
  approverRole?: string | null;
  publishDate?: string | null;
  approvedAt?: string | null;
  submittedForClientAt?: string | null;
  approvalDueAt?: string | null;
  followUpCount?: number;
  lastFollowUpAt?: string | null;
  noResponseAdvancedAt?: string | null;
  isAdminVerified?: boolean;
  exceptionStatus?: TaskExceptionStatus | null;
  delayAttribution?: DelayAttribution | null;
  isAtRisk?: boolean;
  versionNumber?: number;
  parentTaskId?: number | null;
  reminderStage?: ReminderStage | null;
  writtenClientExceptionNote?: string | null;
  activityLog?: TaskAuditEntry[] | null;
  outOfScopeFlags?: OutOfScopeFlag[] | null;
  extraScopeNotes?: string | null;
  clientRevisionCount?: number;
  clientPolicy?: ClientProductionPolicy;
  finalOutStatus?: FinalOutStatus;
  finalOutAssetUrl?: string | null;
  isClientVisible?: boolean;
  finalOutHistory?: FinalOutHistoryEntry[];
  calendarColorState:
    | "COMPLETE"
    | "PENDING"
    | "DEADLINE_MISSED"
    | "HAVENT_INITIATED";
  executionStatus:
    | "HAVENT_INITIATED"
    | "IN_PROGRESS"
    | "PENDING"
    | "SENT_FOR_REVIEW"
    | "IN_REVIEW"
    | "COMPLETE";
}

interface ClientOption {
  id: number;
  name: string;
  timelineLabel: string;
  planTier?: ClientPlanTier;
  rolloutWeekSlot?: number;
  slotCode?: string | null;
  clientGroup?: string | null;
  operationalFocus?: string | null;
  productionPolicy?: ClientProductionPolicy | null;
  startDate?: string | null;
  endDate?: string | null;
  contentCycleStartDate?: string | null;
  contentCycleEndDate?: string | null;
  sundayExceptionAllowed?: boolean;
  holidayDates?: string[] | null;
}

interface StageOption {
  id: number;
  clientId: number;
  stageKey: string;
  label: string;
  sortOrder: number;
  isEnabled: boolean;
}

interface UserOption {
  id: number;
  username: string;
  staffTrack?: string | null;
  roleScopes?: EmployeeRoleScope[] | null;
  weeklyCapacityHours?: number;
}

interface TasksBoardProps {
  initialTasks: TaskRow[];
  clients: ClientOption[];
  clientStages?: StageOption[];
  activeUsers: UserOption[];
  isAdmin: boolean;
}

const FINAL_OUT_BADGE: Record<FinalOutStatus, { label: string; style: string }> = {
  NOT_READY: {
    label: "Not Submitted",
    style: "border-slate-200 bg-slate-100 text-slate-600",
  },
  PENDING_ADMIN_APPROVAL: {
    label: "Pending Admin Approval",
    style: "border-amber-200 bg-amber-50 text-amber-800",
  },
  ADMIN_CHANGES_REQUESTED: {
    label: "Admin Revision Requested",
    style: "border-[#E06D53]/40 bg-[#E06D53]/10 text-[#B5472F]",
  },
  PENDING_CLIENT_APPROVAL: {
    label: "Admin Verified · Internal Ready",
    style: "border-[#4C499E]/30 bg-[#EEF2FF] text-[#4C499E]",
  },
  CLIENT_CHANGES_REQUESTED: {
    label: "Client Revision Requested",
    style: "border-[#E06D53]/40 bg-[#E06D53]/10 text-[#B5472F]",
  },
  APPROVED: {
    label: "Final Out Approved",
    style: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
};

function normalizeDateYmd(raw: unknown): string {
  if (typeof raw === "string") return raw.slice(0, 10);
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  return String(raw ?? "").slice(0, 10);
}

function normalizeOptDate(raw: unknown): string | null {
  if (!raw) return null;
  return normalizeDateYmd(raw);
}

export function TasksBoard({
  initialTasks,
  clients,
  clientStages = [],
  activeUsers,
  isAdmin,
}: TasksBoardProps) {
  const router = useRouter();
  const [prevInitialTasks, setPrevInitialTasks] = useState(initialTasks);
  const [tasks, setTasks] = useState<TaskRow[]>(initialTasks);
  const [clientList, setClientList] = useState<ClientOption[]>(clients);
  const [prevClientsProp, setPrevClientsProp] = useState(clients);
  const [clientFilter, setClientFilter] = useState<string>("ALL");
  const [trackFilter, setTrackFilter] = useState<string>("ALL");
  const [cycleTypeFilter, setCycleTypeFilter] = useState<
    "ALL" | "CONTENT_CYCLE" | "PRODUCTION_SCHEDULING_CYCLE"
  >("ALL");
  const [pieceWorkFilter, setPieceWorkFilter] = useState<
    "ALL" | "PIECE_WORK" | "PERMANENT"
  >("ALL");
  const [filterByActiveCycle, setFilterByActiveCycle] = useState(false);

  if (prevInitialTasks !== initialTasks) {
    setPrevInitialTasks(initialTasks);
    setTasks(initialTasks);
  }
  if (prevClientsProp !== clients) {
    setPrevClientsProp(clients);
    setClientList(clients);
  }

  const [clientId, setClientId] = useState<number>(clients[0]?.id ?? 0);
  const effectiveClientId = clientList.some((c) => c.id === clientId)
    ? clientId
    : (clientList[0]?.id ?? 0);

  const availableStagesForSelectedClient = useMemo(() => {
    const customList = clientStages.filter(
      (s) => s.clientId === effectiveClientId && s.isEnabled
    );
    if (customList.length > 0) {
      return customList.map((s) => ({
        key: s.stageKey,
        label: s.label,
        order: s.sortOrder,
      }));
    }
    return STANDARD_WORKFLOW_STAGES.map((s) => ({
      key: s.key,
      label: s.label,
      order: s.order,
    }));
  }, [clientStages, effectiveClientId]);

  const [stageKey, setStageKey] = useState<string>(
    availableStagesForSelectedClient[0]?.key ?? "CONTENT_PREPARATION"
  );
  const effectiveStageKey = availableStagesForSelectedClient.some(
    (s) => s.key === stageKey
  )
    ? stageKey
    : (availableStagesForSelectedClient[0]?.key ?? "");

  const [assignedUserId, setAssignedUserId] = useState<string>("");
  const [requiredRole, setRequiredRole] = useState<string>("");
  const [autoAssignOnCreate, setAutoAssignOnCreate] = useState<boolean>(true);
  const [schedulerReport, setSchedulerReport] = useState<{
    mode: "PREVIEW" | "APPLY";
    generatedTaskCount?: number;
    assignments?: Array<{
      taskId: number;
      clientName: string;
      title: string;
      requiredRole: string;
      assignedUsername: string;
      weekStart: string;
      utilizationBeforePct: number;
      utilizationAfterPct: number;
      reason: string;
    }>;
    conflicts?: Array<{
      taskId: number;
      clientName: string;
      title: string;
      requiredRole: string;
      reason: string;
      recommendedAction: string;
    }>;
    handoffs?: Array<{
      taskId: number;
      clientName: string;
      title: string;
      action: string;
      detail: string;
    }>;
    diagnostics?: {
      pendingCandidateCount: number;
      alreadyAssignedCount: number;
      activeTaskCount: number;
      eligibleRoleStaffCount: number;
      emptyStateReason: string | null;
    };
  } | null>(null);
  const [title, setTitle] = useState("");
  const [productionDeadline, setProductionDeadline] = useState("");
  const [executionDate, setExecutionDate] = useState("");
  const [approvalDueDate, setApprovalDueDate] = useState("");
  const [approvalType, setApprovalType] = useState("CLIENT_PLAN_WAVE_1");
  const [approverRole, setApproverRole] = useState("CLIENT");
  const [publishDate, setPublishDate] = useState("");
  const [productionCategory, setProductionCategory] =
    useState<ProductionCategory>("MONTHLY_SHOOT");
  const [waveType, setWaveType] = useState<WaveType>("WAVE_1");
  const [estimatedHours, setEstimatedHours] = useState<string>("4");
  const [shootLocation, setShootLocation] = useState("");
  const [equipmentRequired, setEquipmentRequired] = useState(
    "Camera + Microphone"
  );
  const [pendingCreateEvaluation, setPendingCreateEvaluation] = useState<{
    conflicts: Array<{ code: string; severity: string; message: string }>;
    suggestedDates: Record<string, string>;
  } | null>(null);
  const [weekNumber, setWeekNumber] = useState("");
  const [platform, setPlatform] = useState("");
  const [contentType, setContentType] = useState("");
  const [description, setDescription] = useState("");
  const [operationalTrack, setOperationalTrack] = useState("");
  const [cadenceSlot, setCadenceSlot] = useState("");
  const [isPieceWork, setIsPieceWork] = useState(false);
  const [isClientVisible, setIsClientVisible] = useState(true);

  // Expanded task detail / Final Out panel
  const [expandedTaskId, setExpandedTaskId] = useState<number | null>(null);
  const [finalOutAssetDraft, setFinalOutAssetDraft] = useState<
    Record<number, string>
  >({});
  const [finalOutRemarkDraft, setFinalOutRemarkDraft] = useState<
    Record<number, string>
  >({});
  const [adminReviewRemarkDraft, setAdminReviewRemarkDraft] = useState<
    Record<number, string>
  >({});
  const [reminderStageDraft, setReminderStageDraft] = useState<
    Record<number, ReminderStage>
  >({});
  const [taskEditDraft, setTaskEditDraft] = useState<
    Record<
      number,
      {
        title: string;
        description: string;
        contentDetails: string;
        assignedUserId: string;
        platform: string;
        contentType: string;
        estimatedHours: string;
        shootLocation: string;
        equipmentRequired: string;
        productionDeadline: string;
        executionDate: string;
        approvalDueDate: string;
        publishDate: string;
        approvalType: string;
        approverRole: string;
        exceptionStatus: TaskExceptionStatus | "";
        delayAttribution: DelayAttribution;
        isAtRisk: boolean;
        isAdminVerified: boolean;
        isPieceWork: boolean;
        requiredRole: string;
        rescheduleReason: string;
      }
    >
  >({});
  const [selectedTaskIds, setSelectedTaskIds] = useState<number[]>([]);
  const [bulkDeleteBusy, setBulkDeleteBusy] = useState(false);
  const [bulkDeleteModal, setBulkDeleteModal] = useState<{
    tasks: Array<{
      id: number;
      title: string;
      clientId: number;
      clientName: string;
      scheduleDate: string;
      executionStatus: string;
      isPieceWork: boolean;
    }>;
    summary: {
      taskCount: number;
      approvalsCount: number;
      statusUpdatesCount: number;
      handoversCount: number;
      unlinkedIssuesCount: number;
      notificationsCount: number;
    };
  } | null>(null);
  const [taskPatchConflicts, setTaskPatchConflicts] = useState<
    Record<
      number,
      {
        conflicts: Array<{ code: string; severity: string; message: string }>;
        suggestedDates: Record<string, string>;
      }
    >
  >({});
  const [extraScopeNoteDraft, setExtraScopeNoteDraft] = useState<
    Record<number, string>
  >({});

  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<number | null>(
    null
  );
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const selectedFilterClient = useMemo(
    () =>
      clientFilter === "ALL"
        ? null
        : clientList.find((c) => c.id === Number(clientFilter)) ?? null,
    [clientFilter, clientList]
  );

  const visibleTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (clientFilter !== "ALL" && t.clientId !== Number(clientFilter)) {
        return false;
      }
      if (trackFilter !== "ALL" && t.operationalTrack !== trackFilter) {
        return false;
      }
      if (
        cycleTypeFilter !== "ALL" &&
        resolveTaskCycleType(t) !== cycleTypeFilter
      ) {
        return false;
      }
      if (pieceWorkFilter === "PIECE_WORK" && !t.isPieceWork) {
        return false;
      }
      if (pieceWorkFilter === "PERMANENT" && t.isPieceWork) {
        return false;
      }
      if (
        filterByActiveCycle &&
        selectedFilterClient?.startDate &&
        selectedFilterClient?.endDate
      ) {
        const key = (t.publishDate || t.scheduleDate).slice(0, 10);
        if (
          key < selectedFilterClient.startDate.slice(0, 10) ||
          key > selectedFilterClient.endDate.slice(0, 10)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    tasks,
    clientFilter,
    trackFilter,
    cycleTypeFilter,
    pieceWorkFilter,
    filterByActiveCycle,
    selectedFilterClient,
  ]);

  const tasksGroupedByClient = useMemo(() => {
    const map = new Map<
      number,
      {
        clientId: number;
        clientName: string;
        clientMeta: ClientOption | null;
        tasks: TaskRow[];
        notStartedCount: number;
        inProgressCount: number;
        reviewCount: number;
        completeCount: number;
      }
    >();

    for (const t of visibleTasks) {
      let group = map.get(t.clientId);
      if (!group) {
        group = {
          clientId: t.clientId,
          clientName: t.clientName,
          clientMeta: clientList.find((c) => c.id === t.clientId) ?? null,
          tasks: [],
          notStartedCount: 0,
          inProgressCount: 0,
          reviewCount: 0,
          completeCount: 0,
        };
        map.set(t.clientId, group);
      }
      group.tasks.push(t);
      const code = getExecutionStatusMeta(t.executionStatus).canonical;
      if (code === "COMPLETE") group.completeCount += 1;
      else if (code === "SENT_FOR_REVIEW") group.reviewCount += 1;
      else if (code === "IN_PROGRESS") group.inProgressCount += 1;
      else group.notStartedCount += 1;
    }

    return Array.from(map.values());
  }, [visibleTasks, clientList]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const qClient = params.get("clientId");
    const qTask = params.get("taskId");
    const timer = window.setTimeout(() => {
      if (qClient && clientList.some((c) => String(c.id) === qClient)) {
        setClientFilter(qClient);
      }
      if (qTask) {
        const parsedId = Number(qTask);
        if (Number.isInteger(parsedId) && parsedId > 0) {
          setExpandedTaskId(parsedId);
          window.setTimeout(() => {
            document
              .getElementById(`task-card-${parsedId}`)
              ?.scrollIntoView({ behavior: "smooth", block: "center" });
          }, 120);
        }
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [clientList]);

  const normalizeTasksResponse = useCallback(
    (rawTasks: TaskRow[]): TaskRow[] =>
      rawTasks.map((t) => ({
        ...t,
        scheduleDate: normalizeDateYmd(t.scheduleDate),
        productionDeadline: normalizeOptDate(t.productionDeadline),
        executionDate: normalizeOptDate(t.executionDate),
        publishDate: normalizeOptDate(t.publishDate),
      })),
    []
  );

  const fetchLatestTasksAndClients = useCallback(async () => {
    const [tasksRes, clientsRes] = await Promise.all([
      fetch("/api/tasks", { cache: "no-store" }),
      fetch("/api/clients", { cache: "no-store" }),
    ]);

    if (tasksRes.ok) {
      const data = await tasksRes.json();
      if (Array.isArray(data.tasks)) {
        setTasks(normalizeTasksResponse(data.tasks));
      }
    }

    if (clientsRes.ok) {
      const data = await clientsRes.json();
      if (Array.isArray(data.clients)) {
        setClientList(data.clients);
      }
    }
  }, [normalizeTasksResponse]);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const [tasksRes, clientsRes] = await Promise.all([
          fetch("/api/tasks", { cache: "no-store" }),
          fetch("/api/clients", { cache: "no-store" }),
        ]);
        if (!active) return;
        if (tasksRes.ok) {
          const data = await tasksRes.json();
          if (active && Array.isArray(data.tasks)) {
            setTasks(normalizeTasksResponse(data.tasks));
          }
        }
        if (clientsRes.ok) {
          const data = await clientsRes.json();
          if (active && Array.isArray(data.clients)) {
            setClientList(data.clients);
          }
        }
      } catch {
        // Keep current tasks on transient network error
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
  }, [normalizeTasksResponse]);

  async function handleManualRefresh() {
    setRefreshing(true);
    try {
      await fetchLatestTasksAndClients();
      router.refresh();
    } finally {
      setRefreshing(false);
    }
  }

  function handleSuggestRolloutDate() {
    const wk = Number(weekNumber) || 1;
    const activeClientObj = clientList.find((c) => c.id === effectiveClientId);
    const base =
      publishDate ||
      productionDeadline ||
      (activeClientObj?.startDate
        ? String(activeClientObj.startDate).slice(0, 10)
        : "");
    const now = new Date();
    const year = base ? Number(base.slice(0, 4)) : now.getUTCFullYear();
    const month = base ? Number(base.slice(5, 7)) : now.getUTCMonth() + 1;
    const suggested = getRolloutDateForWeek(year, month, wk);
    setPublishDate(suggested);
  }

  function applySopTemplate(
    preset: (typeof SOP_WEEKLY_CADENCE)[number]
  ) {
    const activeClientObj = clientList.find((c) => c.id === effectiveClientId);
    const baseStart =
      activeClientObj?.startDate?.slice(0, 10) ||
      new Date().toISOString().slice(0, 10);
    const targetWeek =
      preset.slot === "WEEK3_ANALYTICS_HANDOVER"
        ? 3
        : Number(weekNumber) || 1;

    setOperationalTrack(preset.track);
    setCadenceSlot(preset.slot);
    setIsPieceWork(preset.isPieceWork);
    if (
      availableStagesForSelectedClient.some(
        (s) => s.key === preset.recommendedStage
      )
    ) {
      setStageKey(preset.recommendedStage);
    }
    if (!title.trim()) {
      setTitle(
        activeClientObj
          ? `${preset.title} — ${activeClientObj.name}`
          : preset.title
      );
    }
    if (!description.trim()) {
      setDescription(preset.description);
    }
    if (!weekNumber) {
      setWeekNumber(String(targetWeek));
    }

    if (preset.slot === "WEEK3_ANALYTICS_HANDOVER") {
      setWeekNumber("3");
      const w3 = getWeek3HandoverWindow(baseStart);
      if (w3) {
        if (!productionDeadline) setProductionDeadline(w3.startDate);
        if (!executionDate) setExecutionDate(w3.startDate);
        if (!publishDate) setPublishDate(w3.endDate);
      }
      return;
    }

    const weekdayBySlot: Record<string, number> = {
      MON_TUE_PERMANENT_SHOOT: 1,
      WED_PLAN_INITIATION: 3,
      THU_PIECE_WORK_PREP: 4,
      THU_PRIMARY_EDIT_EOD: 4,
      FRI_PIECE_WORK_SHOOT: 5,
      SAT_DELIVERY_REPORT_EOD: 6,
    };
    const slotWeekday = weekdayBySlot[preset.slot] ?? 5;
    const execYmd = getRecommendedWeeklyScheduleDate(
      baseStart,
      slotWeekday,
      targetWeek
    );
    if (!executionDate) setExecutionDate(execYmd);
    if (!productionDeadline) {
      setProductionDeadline(
        preset.slot === "FRI_PIECE_WORK_SHOOT"
          ? addDaysYmd(execYmd, -1)
          : execYmd
      );
    }
    if (!publishDate) {
      setPublishDate(
        preset.slot === "MON_TUE_PERMANENT_SHOOT"
          ? addDaysYmd(execYmd, 3)
          : preset.slot === "FRI_PIECE_WORK_SHOOT"
            ? addDaysYmd(execYmd, 1)
            : execYmd
      );
    }
  }

  function applyBasicDesigningPreset() {
    const activeClientObj = clientList.find((c) => c.id === effectiveClientId);
    setOperationalTrack("BASIC_DESIGNING");
    setRequiredRole("DESIGNER_L1");
    setCadenceSlot("");
    setIsPieceWork(false);
    if (
      availableStagesForSelectedClient.some(
        (s) => s.key === "CONTENT_PREPARATION"
      )
    ) {
      setStageKey("CONTENT_PREPARATION");
    }
    if (!contentType.trim()) {
      setContentType("Poster");
    }
    if (!title.trim()) {
      setTitle(
        activeClientObj
          ? `Poster Works & Visual Design — ${activeClientObj.name}`
          : "Poster Works & Visual Design"
      );
    }
    if (!description.trim()) {
      setDescription("Basic Designing track: poster works & visual delivery.");
    }
  }

  async function submitCreateTask(acknowledgeConflicts: boolean) {
    const resolvedSchedule =
      publishDate || productionDeadline || executionDate || approvalDueDate;
    if (!effectiveClientId || !title.trim() || !resolvedSchedule) return;

    const selectedStageObj = availableStagesForSelectedClient.find(
      (s) => s.key === effectiveStageKey
    );

    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: effectiveClientId,
          assignedUserId: assignedUserId ? Number(assignedUserId) : null,
          title: title.trim(),
          stageKey: effectiveStageKey || null,
          stageOrder: selectedStageObj?.order ?? null,
          operationalTrack: operationalTrack || null,
          cadenceSlot: cadenceSlot || null,
          requiredRole: requiredRole || undefined,
          autoAssign: !assignedUserId && autoAssignOnCreate,
          productionCategory,
          waveType: waveType || null,
          estimatedHours: estimatedHours ? Number(estimatedHours) : 4,
          shootLocation: shootLocation.trim() || null,
          equipmentRequired: equipmentRequired.trim() || null,
          isPieceWork,
          scheduleDate: resolvedSchedule,
          productionDeadline: productionDeadline || null,
          executionDate: executionDate || null,
          approvalDueDate: approvalDueDate || null,
          approvalType: approvalType || null,
          approverRole: approverRole || null,
          publishDate: publishDate || null,
          weekNumber: weekNumber ? Number(weekNumber) : null,
          platform: platform.trim() || null,
          contentType: contentType.trim() || null,
          description: description.trim() || null,
          isClientVisible,
          acknowledgeConflicts,
        }),
      });
      const data = await res.json();
      if (res.status === 409 && data.requiresConfirmation && data.evaluation) {
        setPendingCreateEvaluation({
          conflicts: data.evaluation.conflicts ?? [],
          suggestedDates: data.evaluation.suggestedDates ?? {},
        });
        return;
      }
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error || "Failed to create task." });
        return;
      }

      setPendingCreateEvaluation(null);
      await fetchLatestTasksAndClients();
      setTitle("");
      setRequiredRole("");
      setProductionDeadline("");
      setExecutionDate("");
      setApprovalDueDate("");
      setPublishDate("");
      setShootLocation("");
      setWeekNumber("");
      setPlatform("");
      setContentType("");
      setDescription("");
      setOperationalTrack("");
      setCadenceSlot("");
      setIsPieceWork(false);
      setFeedback({ type: "success", text: `Created task "${data.task.title}".` });
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error creating task." });
    } finally {
      setBusy(false);
    }
  }

  async function runSchedulerAction(
    mode: "PREVIEW" | "APPLY",
    action: "AUTO_ASSIGN_PENDING" | "GENERATE_CYCLES_AND_ASSIGN" | "SYNC_HANDOFFS"
  ) {
    if (!isAdmin) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/scheduler", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          action,
          clientIds: clientFilter !== "ALL" ? [Number(clientFilter)] : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Scheduler execution failed.",
        });
        return;
      }
      setSchedulerReport(data);
      if (mode === "APPLY") {
        await fetchLatestTasksAndClients();
        router.refresh();
      }
      const emptyNote = data.diagnostics?.emptyStateReason;
      setFeedback({
        type:
          (data.assignments ?? []).length === 0 &&
          (data.handoffs ?? []).length === 0 &&
          emptyNote
            ? "success"
            : "success",
        text:
          action === "SYNC_HANDOFFS"
            ? emptyNote
              ? `Sync Downstream Handoffs: ${emptyNote}`
              : `Synced downstream handoffs (${(data.handoffs ?? []).length} updates).`
            : (data.assignments ?? []).length === 0 && emptyNote
              ? `${mode === "PREVIEW" ? "Preview" : "Scheduler"}: ${emptyNote}`
              : `${mode === "PREVIEW" ? "Previewed" : "Applied"} auto-scheduler: ${(data.assignments ?? []).length} assignments, ${(data.conflicts ?? []).length} conflicts, ${(data.handoffs ?? []).length} handoffs.`,
      });
    } catch {
      setFeedback({ type: "error", text: "Network error running scheduler." });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    await submitCreateTask(false);
  }

  function getTaskDraft(t: TaskRow) {
    return (
      taskEditDraft[t.id] ?? {
        title: t.title,
        description: t.description ?? "",
        contentDetails: t.contentDetails ?? "",
        assignedUserId: t.assignedUserId ? String(t.assignedUserId) : "",
        platform: t.platform ?? "",
        contentType: t.contentType ?? "",
        estimatedHours: t.estimatedHours ? String(t.estimatedHours) : "",
        shootLocation: t.shootLocation ?? "",
        equipmentRequired: t.equipmentRequired ?? "",
        productionDeadline: t.productionDeadline ?? "",
        executionDate: t.executionDate ?? "",
        approvalDueDate: t.approvalDueDate ?? "",
        publishDate: t.publishDate ?? "",
        approvalType: t.approvalType ?? "CLIENT_FINAL_OUT",
        approverRole: t.approverRole ?? "ADMIN",
        exceptionStatus: t.exceptionStatus ?? "",
        delayAttribution: t.delayAttribution ?? "NONE",
        isAtRisk: Boolean(t.isAtRisk),
        isAdminVerified: Boolean(t.isAdminVerified),
        isPieceWork: Boolean(t.isPieceWork),
        requiredRole: t.requiredRole ?? "",
        rescheduleReason: "",
      }
    );
  }

  async function handleSaveTaskScheduleAndExceptions(
    t: TaskRow,
    acknowledgeConflicts: boolean
  ) {
    const draft = getTaskDraft(t);
    setBusy(true);
    setFeedback(null);
    try {
      const payload = isAdmin
        ? {
            title: draft.title.trim() || t.title,
            description: draft.description,
            contentDetails: draft.contentDetails,
            assignedUserId: draft.assignedUserId
              ? Number(draft.assignedUserId)
              : null,
            platform: draft.platform || null,
            contentType: draft.contentType || null,
            estimatedHours: draft.estimatedHours
              ? Number(draft.estimatedHours)
              : null,
            shootLocation: draft.shootLocation || null,
            equipmentRequired: draft.equipmentRequired || null,
            productionDeadline: draft.productionDeadline || null,
            executionDate: draft.executionDate || null,
            approvalDueDate: draft.approvalDueDate || null,
            publishDate: draft.publishDate || null,
            approvalType: draft.approvalType || null,
            approverRole: draft.approverRole || null,
            exceptionStatus: draft.exceptionStatus || null,
            delayAttribution: draft.delayAttribution,
            isAtRisk: draft.isAtRisk,
            isAdminVerified: draft.isAdminVerified,
            isPieceWork: draft.isPieceWork,
            requiredRole: draft.requiredRole || null,
            rescheduleReason: draft.rescheduleReason.trim() || undefined,
            acknowledgeConflicts,
          }
        : {
            description: draft.description,
            contentDetails: draft.contentDetails,
            shootLocation: draft.shootLocation || null,
            equipmentRequired: draft.equipmentRequired || null,
          };

      const res = await fetch(`/api/tasks/${t.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.status === 409 && data.requiresConfirmation && data.evaluation) {
        setTaskPatchConflicts((prev) => ({
          ...prev,
          [t.id]: {
            conflicts: data.evaluation.conflicts ?? [],
            suggestedDates: data.evaluation.suggestedDates ?? {},
          },
        }));
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Failed to update task.",
        });
        return;
      }
      setTaskPatchConflicts((prev) => {
        const next = { ...prev };
        delete next[t.id];
        return next;
      });
      await fetchLatestTasksAndClients();
      setFeedback({
        type: "success",
        text: `Updated "${draft.title.trim() || t.title}" in place (single-task scope).`,
      });
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error saving task." });
    } finally {
      setBusy(false);
    }
  }

  async function handleTaskQuickAction(
    task: TaskRow,
    action: "START_TASK" | "SEND_FOR_REVIEW"
  ) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          remarks: finalOutRemarkDraft[task.id]?.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Failed to update task status.",
        });
        return;
      }
      setTasks((prev) =>
        prev.map((row) =>
          row.id === task.id
            ? {
                ...row,
                executionStatus: data.task.executionStatus,
                calendarColorState: data.task.calendarColorState,
                finalOutStatus: data.task.finalOutStatus ?? row.finalOutStatus,
              }
            : row
        )
      );
      setFeedback({
        type: "success",
        text:
          action === "START_TASK"
            ? `Started "${task.title}" (IN PROGRESS).`
            : `Submitted "${task.title}" for review (SENT FOR REVIEW).`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error updating task status.",
      });
    } finally {
      setBusy(false);
    }
  }

  function toggleTaskSelected(taskId: number) {
    setSelectedTaskIds((prev) =>
      prev.includes(taskId)
        ? prev.filter((id) => id !== taskId)
        : [...prev, taskId]
    );
  }

  function toggleSelectTasksGroup(groupTasks: TaskRow[]) {
    const groupIds = groupTasks.map((t) => t.id);
    const allSelected =
      groupIds.length > 0 && groupIds.every((id) => selectedTaskIds.includes(id));
    setSelectedTaskIds((prev) => {
      if (allSelected) {
        return prev.filter((id) => !groupIds.includes(id));
      }
      return Array.from(new Set([...prev, ...groupIds]));
    });
  }

  async function handlePreviewBulkDeleteTasks() {
    if (!isAdmin || selectedTaskIds.length === 0) return;
    setBulkDeleteBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/tasks/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskIds: selectedTaskIds, preview: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Failed to load task deletion preview.",
        });
        return;
      }
      setBulkDeleteModal(data);
    } catch {
      setFeedback({
        type: "error",
        text: "Network error loading task deletion preview.",
      });
    } finally {
      setBulkDeleteBusy(false);
    }
  }

  async function handleConfirmBulkDeleteTasks() {
    if (!isAdmin || !bulkDeleteModal) return;
    const targetIds = bulkDeleteModal.tasks.map((t) => t.id);
    if (targetIds.length === 0) return;
    setBulkDeleteBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/tasks/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskIds: targetIds, preview: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Failed to hard-delete selected tasks.",
        });
        return;
      }
      setTasks((prev) => prev.filter((t) => !targetIds.includes(t.id)));
      setSelectedTaskIds((prev) => prev.filter((id) => !targetIds.includes(id)));
      setBulkDeleteModal(null);
      setFeedback({
        type: "success",
        text: `Hard-deleted ${data.deletedCount ?? targetIds.length} task(s).`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error hard-deleting selected tasks.",
      });
    } finally {
      setBulkDeleteBusy(false);
    }
  }

  async function handleStatusUpdate(
    taskId: number,
    executionStatus: TaskRow["executionStatus"],
    calendarColorState: TaskRow["calendarColorState"]
  ) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ executionStatus, calendarColorState }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error || "Failed to update task." });
        return;
      }

      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                executionStatus: data.task.executionStatus,
                calendarColorState: data.task.calendarColorState,
              }
            : t
        )
      );
      setFeedback({ type: "success", text: "Task status updated." });
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error updating task." });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleSubActivity(
    taskId: number,
    item: SubActivityItem
  ) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}/checklist`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: item.key, done: !item.done }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Failed to update activity.",
        });
        return;
      }
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? { ...t, subActivities: data.task.subActivities }
            : t
        )
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitFinalOut(task: TaskRow) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}/final-out`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetUrl:
            finalOutAssetDraft[task.id] ?? task.finalOutAssetUrl ?? undefined,
          remarks: finalOutRemarkDraft[task.id] || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Failed to submit Final Out.",
        });
        return;
      }
      await fetchLatestTasksAndClients();
      setFinalOutRemarkDraft((prev) => ({ ...prev, [task.id]: "" }));
      setFeedback({
        type: "success",
        text: `Submitted "${task.title}" Final Out for Admin approval.`,
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminFinalOutDecision(
    taskId: number,
    decision:
      | "APPROVED"
      | "CHANGES_REQUESTED"
      | "LOG_FOLLOW_UP"
      | "MARK_OVERDUE"
      | "LOG_WRITTEN_EXCEPTION"
  ) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}/final-out/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          remarks: adminReviewRemarkDraft[taskId] ?? "",
          reminderStage:
            decision === "LOG_FOLLOW_UP"
              ? (reminderStageDraft[taskId] ?? "DUE_DATE")
              : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Failed to record decision.",
        });
        return;
      }
      await fetchLatestTasksAndClients();
      setAdminReviewRemarkDraft((prev) => ({ ...prev, [taskId]: "" }));
      setFeedback({
        type: "success",
        text:
          decision === "APPROVED"
            ? "Admin verified Final Out — 24h client approval window started."
            : decision === "LOG_FOLLOW_UP"
              ? "Client approval reminder logged."
              : decision === "MARK_OVERDUE"
                ? "Marked Client Approval Overdue (client silence does not auto-approve)."
                : decision === "LOG_WRITTEN_EXCEPTION"
                  ? "Documented written client exception logged."
                  : "Revision request sent back to production team.",
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleOutOfScopeFlag(
    task: TaskRow,
    code: OutOfScopeFlag["code"],
    label: string
  ) {
    if (!isAdmin) return;
    setBusy(true);
    setFeedback(null);
    try {
      const current = task.outOfScopeFlags ?? [];
      const exists = current.some((f) => f.code === code);
      const nextFlags: OutOfScopeFlag[] = exists
        ? current.filter((f) => f.code !== code)
        : [
            ...current,
            {
              code,
              label,
              flaggedAt: new Date().toISOString(),
            },
          ];
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          outOfScopeFlags: nextFlags,
          extraScopeNotes:
            extraScopeNoteDraft[task.id] ?? task.extraScopeNotes ?? null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Failed to update out-of-scope flags.",
        });
        return;
      }
      await fetchLatestTasksAndClients();
      setFeedback({
        type: "success",
        text: "Updated scope / extra-charge tracking.",
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveExtraScopeNotes(task: TaskRow) {
    if (!isAdmin) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          extraScopeNotes:
            extraScopeNoteDraft[task.id] ?? task.extraScopeNotes ?? "",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Failed to save scope notes.",
        });
        return;
      }
      await fetchLatestTasksAndClients();
      setFeedback({ type: "success", text: "Saved extra-scope notes." });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTask(taskId: number) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error || "Failed to delete task." });
        return;
      }

      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      setConfirmDeleteTaskId(null);
      if (expandedTaskId === taskId) {
        setExpandedTaskId(null);
      }
      setFeedback({ type: "success", text: "Task removed." });
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error removing task." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {isAdmin && (
        <form
          onSubmit={handleCreateTask}
          className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]"
        >
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
              Production Planner · Weekly SOP Cadence
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-[#1E2433]">
              Schedule Task
            </h2>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F8F9FC] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                SOP Quick Presets (Optional)
              </p>
              {(() => {
                const selectedClient = clientList.find(
                  (c) => c.id === effectiveClientId
                );
                return selectedClient?.planTier === "GROWTH" ? (
                  <span className="rounded-full bg-[#D8BE18]/20 px-2.5 py-0.5 text-[10px] font-bold text-[#7A6600]">
                    GROWTH Client · Dedicated Weekly Allocation + Friday Piece Work
                  </span>
                ) : null;
              })()}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SOP_WEEKLY_CADENCE.map((preset) => (
                <button
                  key={preset.slot}
                  type="button"
                  onClick={() => applySopTemplate(preset)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                    cadenceSlot === preset.slot
                      ? "border-[#4C499E] bg-[#4C499E] text-white"
                      : "border-slate-200 bg-white text-[#525B6E] hover:border-[#4C499E] hover:text-[#4C499E]"
                  }`}
                >
                  {preset.dayLabel}: {preset.isPieceWork ? "Piece Work" : preset.recommendedStage.replaceAll("_", " ")}
                </button>
              ))}
              <button
                type="button"
                onClick={applyBasicDesigningPreset}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  operationalTrack === "BASIC_DESIGNING" && !cadenceSlot
                    ? "border-[#4C499E] bg-[#4C499E] text-white"
                    : "border-slate-200 bg-white text-[#525B6E] hover:border-[#4C499E] hover:text-[#4C499E]"
                }`}
              >
                Basic Designing: Poster Works
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Client
              </label>
              <select
                value={effectiveClientId}
                onChange={(e) => setClientId(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              >
                {clientList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.timelineLabel})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Workflow Stage
              </label>
              <select
                value={effectiveStageKey}
                onChange={(e) => setStageKey(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              >
                {availableStagesForSelectedClient.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.order}. {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Assignee
              </label>
              <select
                value={assignedUserId}
                onChange={(e) => setAssignedUserId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              >
                <option value="">Unassigned / Auto-Assign</option>
                {activeUsers.map((u) => {
                  const scopes = normalizeEmployeeRoleScopes(
                    u.roleScopes,
                    u.staffTrack
                  );
                  return (
                    <option key={u.id} value={u.id}>
                      {u.username}
                      {scopes.length > 0
                        ? ` (${scopes.map((s) => getEmployeeRoleScopeMeta(s)?.shortLabel ?? s).join(", ")})`
                        : ""}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Week #
              </label>
              <div className="mt-1.5 flex gap-1.5">
                <input
                  type="number"
                  min={1}
                  value={weekNumber}
                  onChange={(e) => setWeekNumber(e.target.value)}
                  placeholder="e.g., 1"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E]"
                />
                <button
                  type="button"
                  onClick={handleSuggestRolloutDate}
                  title="Suggest publish date using normal weekly rollout progression (Sat → Sun → Mon → Tue)"
                  className="shrink-0 rounded-xl border border-[#4C499E]/30 bg-[#EEF2FF] px-2.5 py-2 text-[11px] font-bold text-[#4C499E] hover:bg-[#4C499E] hover:text-white"
                >
                  Rollout
                </button>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Production Deadline
              </label>
              <input
                type="date"
                value={productionDeadline}
                onChange={(e) => setProductionDeadline(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Execution / Shoot Date
              </label>
              <input
                type="date"
                value={executionDate}
                onChange={(e) => setExecutionDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Approval Due Date
              </label>
              <input
                type="date"
                value={approvalDueDate}
                onChange={(e) => setApprovalDueDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Content Publish Date *
              </label>
              <input
                type="date"
                required={!productionDeadline && !executionDate && !approvalDueDate}
                value={publishDate}
                onChange={(e) => setPublishDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Production Category
              </label>
              <select
                value={productionCategory}
                onChange={(e) =>
                  setProductionCategory(e.target.value as ProductionCategory)
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              >
                {PRODUCTION_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Rolling Wave
              </label>
              <select
                value={waveType}
                onChange={(e) => setWaveType(e.target.value as WaveType)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              >
                <option value="WAVE_1">Wave 1 (Tue Prep → Fri Due)</option>
                <option value="WAVE_2">Wave 2 (Thu Prep → Tue Due)</option>
                <option value="MILESTONE">Milestone / Cycle Checkpoint</option>
                <option value="MONTHLY_PLAN">Monthly Plan</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Shoot Location
              </label>
              <input
                type="text"
                value={shootLocation}
                onChange={(e) => setShootLocation(e.target.value)}
                placeholder="e.g., Studio A / Client HQ"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Est. Hours
                </label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={estimatedHours}
                  onChange={(e) => setEstimatedHours(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Approver
                </label>
                <select
                  value={approverRole}
                  onChange={(e) => {
                    setApproverRole(e.target.value);
                    setApprovalType(
                      e.target.value === "ADMIN"
                        ? "INTERNAL_ADMIN"
                        : waveType === "WAVE_2"
                          ? "CLIENT_PLAN_WAVE_2"
                          : "CLIENT_PLAN_WAVE_1"
                    );
                  }}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
                >
                  <option value="CLIENT">CLIENT</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Equipment Required
              </label>
              <input
                type="text"
                value={equipmentRequired}
                onChange={(e) => setEquipmentRequired(e.target.value)}
                placeholder="Camera + Microphone (Standard)"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              />
            </div>
            <div className="flex items-end text-[11px] text-[#64748B] pb-2">
              Sunday non-operational by default unless Sunday exception is enabled for this client.
            </div>
          </div>

          {pendingCreateEvaluation && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 space-y-2.5">
              <p className="font-bold text-amber-900">
                Scheduling Conflict / Operational Calendar Warning
              </p>
              <ul className="list-disc pl-4 space-y-1">
                {pendingCreateEvaluation.conflicts.map((c, idx) => (
                  <li key={idx}>
                    <strong>[{c.severity}]</strong> {c.message}
                  </li>
                ))}
              </ul>
              {Object.keys(pendingCreateEvaluation.suggestedDates).length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="font-semibold">Proposed next valid operational dates:</span>
                  {Object.entries(pendingCreateEvaluation.suggestedDates).map(
                    ([field, ymd]) => (
                      <span
                        key={field}
                        className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 font-semibold"
                      >
                        {field}: {ymd}
                      </span>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const s = pendingCreateEvaluation.suggestedDates;
                      if (s.productionDeadline) setProductionDeadline(s.productionDeadline);
                      if (s.executionDate) setExecutionDate(s.executionDate);
                      if (s.approvalDueDate) setApprovalDueDate(s.approvalDueDate);
                      if (s.publishDate) setPublishDate(s.publishDate);
                      setPendingCreateEvaluation(null);
                    }}
                    className="rounded-full bg-[#4C499E] px-3 py-1 text-[11px] font-bold text-white"
                  >
                    Apply Proposed Dates
                  </button>
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => submitCreateTask(true)}
                  className="rounded-full bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
                >
                  Confirm &amp; Schedule Anyway
                </button>
                <button
                  type="button"
                  onClick={() => setPendingCreateEvaluation(null)}
                  className="rounded-full border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Task Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Launch Reel Campaign"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Platform
              </label>
              <input
                type="text"
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                placeholder="e.g., Instagram, YouTube"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Content Type
              </label>
              <input
                type="text"
                value={contentType}
                onChange={(e) => setContentType(e.target.value)}
                placeholder="e.g., Short Video, Poster"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Role / Operational Track
              </label>
              <select
                value={operationalTrack}
                onChange={(e) => setOperationalTrack(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              >
                <option value="">General / Unspecified</option>
                {OPERATIONAL_TRACKS.map((tr) => (
                  <option key={tr.key} value={tr.key}>
                    {tr.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Weekly SOP Checkpoint
              </label>
              <select
                value={cadenceSlot}
                onChange={(e) => setCadenceSlot(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              >
                <option value="">Standard Deliverable</option>
                {SOP_WEEKLY_CADENCE.map((c) => (
                  <option key={c.slot} value={c.slot}>
                    {c.dayLabel} — {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col justify-end gap-1 pb-1">
              <label className="inline-flex items-center gap-2 rounded-xl border border-[#D8BE18]/50 bg-[#D8BE18]/10 px-3 py-2 text-xs font-semibold text-[#7A6600]">
                <input
                  type="checkbox"
                  checked={isPieceWork}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsPieceWork(checked);
                    if (checked) {
                      setProductionCategory("PIECE_WORK");
                      setIsClientVisible(false);
                      const activeClientObj = clientList.find(
                        (c) => c.id === effectiveClientId
                      );
                      const refDate =
                        executionDate ||
                        productionDeadline ||
                        publishDate ||
                        activeClientObj?.startDate ||
                        new Date().toISOString().slice(0, 10);
                      const fri = getPreferredPieceWorkFridayDate(refDate, {
                        sundayExceptionAllowed:
                          activeClientObj?.sundayExceptionAllowed,
                        holidayDates: activeClientObj?.holidayDates,
                      });
                      if (!executionDate) setExecutionDate(fri);
                      if (!productionDeadline) {
                        setProductionDeadline(addDaysYmd(fri, -1));
                      }
                      if (!publishDate) {
                        setPublishDate(addDaysYmd(fri, 1));
                      }
                    } else {
                      if (productionCategory === "PIECE_WORK") {
                        setProductionCategory("MONTHLY_SHOOT");
                      }
                      setIsClientVisible(true);
                    }
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-[#4C499E] focus:ring-[#4C499E]"
                />
                Piece-Work Custom Task (Friday Preferred · Internal Only)
              </label>
              {isPieceWork && (
                <button
                  type="button"
                  onClick={() => {
                    const activeClientObj = clientList.find(
                      (c) => c.id === effectiveClientId
                    );
                    const refDate =
                      executionDate ||
                      productionDeadline ||
                      activeClientObj?.startDate ||
                      new Date().toISOString().slice(0, 10);
                    const fri = getPreferredPieceWorkFridayDate(refDate, {
                      sundayExceptionAllowed:
                        activeClientObj?.sundayExceptionAllowed,
                      holidayDates: activeClientObj?.holidayDates,
                    });
                    setExecutionDate(fri);
                    setProductionDeadline(addDaysYmd(fri, -1));
                    setPublishDate(addDaysYmd(fri, 1));
                  }}
                  className="w-fit text-[11px] font-semibold text-[#4C499E] hover:underline"
                >
                  Snap dates to nearest operational Friday
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#525B6E]">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional notes or deliverable summary"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
            />
          </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Required Employee Role Scope
                </label>
                <select
                  value={requiredRole}
                  onChange={(e) => setRequiredRole(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
                >
                  <option value="">Auto-detect from Stage / Content Type</option>
                  {EMPLOYEE_ROLE_SCOPE_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end pb-2">
                {!assignedUserId ? (
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#4C499E]">
                    <input
                      type="checkbox"
                      checked={autoAssignOnCreate}
                      onChange={(e) => setAutoAssignOnCreate(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#4C499E]"
                    />
                    Auto-assign best available staff by role &amp; capacity
                  </label>
                ) : (
                  <span className="text-[11px] text-[#64748B]">
                    Manual assignee selected; conflict &amp; role scope check runs on save.
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#525B6E]">
              <input
                type="checkbox"
                disabled={isPieceWork}
                checked={isPieceWork ? false : isClientVisible}
                onChange={(e) => setIsClientVisible(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#4C499E] focus:ring-[#4C499E] disabled:opacity-50"
              />
              {isPieceWork
                ? "Piece-work tasks are strictly hidden from End Clients (Admin & Staff only)"
                : "Surface production progress & Final Out on Client Portal"}
            </label>

            <button
              type="submit"
              disabled={busy || clientList.length === 0}
              className="rounded-full bg-[#4C499E] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#3F3C87] disabled:opacity-50"
            >
              Add Task
            </button>
          </div>
        </form>
      )}

      {isAdmin && (
        <section className="rounded-2xl border border-[#4C499E]/25 bg-white p-5 shadow-[0_4px_20px_rgba(15,23,42,0.05)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
                Multi-Client Automation · Role &amp; Capacity Balancing
              </p>
              <h2 className="text-base font-bold text-[#1E2433]">
                Automated Scheduler &amp; Downstream Handoffs
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => runSchedulerAction("PREVIEW", "AUTO_ASSIGN_PENDING")}
                className="rounded-full border border-[#4C499E]/30 bg-[#EEF2FF] px-3.5 py-1.5 text-xs font-semibold text-[#4C499E] hover:bg-[#4C499E] hover:text-white disabled:opacity-50"
              >
                Preview Auto-Assign
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => runSchedulerAction("APPLY", "AUTO_ASSIGN_PENDING")}
                className="rounded-full bg-[#4C499E] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#3F3C87] disabled:opacity-50"
              >
                Run Auto-Assign
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => runSchedulerAction("APPLY", "GENERATE_CYCLES_AND_ASSIGN")}
                className="rounded-full bg-[#FACC15] px-4 py-1.5 text-xs font-bold text-[#1E293B] hover:bg-[#EAB308] disabled:opacity-50"
              >
                Generate &amp; Assign Cycles
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => runSchedulerAction("APPLY", "SYNC_HANDOFFS")}
                className="rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1E2433] hover:border-[#4C499E] disabled:opacity-50"
              >
                Sync Downstream Handoffs
              </button>
            </div>
          </div>

          {schedulerReport && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F8F9FC] p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#1E2433]">
                  {schedulerReport.mode === "PREVIEW" ? "Dry-Run Preview" : "Applied Schedule"} ·{" "}
                  {(schedulerReport.assignments ?? []).length} assignments ·{" "}
                  {(schedulerReport.conflicts ?? []).length} conflicts ·{" "}
                  {(schedulerReport.handoffs ?? []).length} handoffs
                </span>
                <button
                  type="button"
                  onClick={() => setSchedulerReport(null)}
                  className="text-[11px] font-semibold text-[#525B6E] hover:underline"
                >
                  Dismiss
                </button>
              </div>
              {(schedulerReport.assignments ?? []).length > 0 && (
                <ul className="space-y-1 text-[11px] text-emerald-800">
                  {schedulerReport.assignments!.map((a) => (
                    <li key={a.taskId} className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1">
                      <strong>{a.clientName}</strong> · {a.title} → <strong>{a.assignedUsername}</strong>{" "}
                      [{a.requiredRole}] ({a.utilizationBeforePct}% → {a.utilizationAfterPct}% wk {a.weekStart})
                    </li>
                  ))}
                </ul>
              )}
              {(schedulerReport.conflicts ?? []).length > 0 && (
                <ul className="space-y-1 text-[11px] text-rose-800">
                  {schedulerReport.conflicts!.map((c) => (
                    <li key={c.taskId} className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1">
                      <strong>{c.clientName}</strong> · {c.title} [{c.requiredRole}]: {c.reason}{" "}
                      <span className="font-semibold">({c.recommendedAction})</span>
                    </li>
                  ))}
                </ul>
              )}
              {(schedulerReport.handoffs ?? []).length > 0 && (
                <ul className="space-y-1 text-[11px] text-[#4C499E]">
                  {schedulerReport.handoffs!.map((h) => (
                    <li key={h.taskId} className="rounded-lg border border-[#4C499E]/20 bg-[#EEF2FF]/70 px-2.5 py-1">
                      <strong>{h.action}:</strong> {h.clientName} · {h.title} — {h.detail}
                    </li>
                  ))}
                </ul>
              )}
              {(schedulerReport.assignments ?? []).length === 0 &&
                (schedulerReport.conflicts ?? []).length === 0 &&
                (schedulerReport.handoffs ?? []).length === 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900">
                    <strong>Why 0 updates occurred:</strong>{" "}
                    {schedulerReport.diagnostics?.emptyStateReason ??
                      "No unassigned active tasks matched current scheduling rules. Create starter tasks via 'Generate & Assign Cycles' or clear an assignee to re-balance."}
                  </div>
                )}
            </div>
          )}
        </section>
      )}

      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-[#1E2433]">Scheduled Tasks</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:border-[#4C499E] hover:bg-slate-50 hover:text-[#4C499E] disabled:opacity-50"
            >
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
            <select
              aria-label="Filter by cycle phase"
              value={cycleTypeFilter}
              onChange={(e) =>
                setCycleTypeFilter(
                  e.target.value as
                    | "ALL"
                    | "CONTENT_CYCLE"
                    | "PRODUCTION_SCHEDULING_CYCLE"
                )
              }
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#1E2433] outline-none transition focus:border-[#4C499E]"
            >
              <option value="ALL">All Cycles (Content + Prod)</option>
              {CYCLE_TYPE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label} Only
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by role track"
              value={trackFilter}
              onChange={(e) => setTrackFilter(e.target.value)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#1E2433] outline-none transition focus:border-[#4C499E]"
            >
              <option value="ALL">All Tracks</option>
              {OPERATIONAL_TRACKS.map((tr) => (
                <option key={tr.key} value={tr.key}>
                  {tr.shortLabel}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by shoot type"
              value={pieceWorkFilter}
              onChange={(e) =>
                setPieceWorkFilter(
                  e.target.value as "ALL" | "PIECE_WORK" | "PERMANENT"
                )
              }
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#1E2433] outline-none transition focus:border-[#4C499E]"
            >
              <option value="ALL">All Shoots &amp; Tasks</option>
              <option value="PIECE_WORK">Friday Piece Work Only</option>
              <option value="PERMANENT">Permanent Cycle Only</option>
            </select>
            <select
              aria-label="Filter by client"
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1E2433] outline-none transition focus:border-[#4C499E]"
            >
              <option value="ALL">All Accessible Clients</option>
              {clientList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.timelineLabel})
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedFilterClient && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#4C499E]/20 bg-[#EEF2FF]/60 px-4 py-2.5 text-xs">
            <div className="text-[#1E2433] space-y-0.5">
              <div>
                <strong className="text-[#4C499E]">
                  {selectedFilterClient.name} Production &amp; Scheduling Cycle:
                </strong>{" "}
                {formatContentCycleRange(
                  selectedFilterClient.startDate,
                  selectedFilterClient.endDate,
                  selectedFilterClient.timelineLabel
                )}
                {(() => {
                  const w3 = getWeek3HandoverWindow(selectedFilterClient.startDate);
                  return w3
                    ? ` · Week 3 Handover: ${formatShortDateLabel(w3.startDate)} – ${formatShortDateLabel(w3.endDate)}`
                    : "";
                })()}
              </div>
              {(() => {
                const prep = getContentPrepCycleWindow(selectedFilterClient.startDate, {
                  sundayExceptionAllowed: selectedFilterClient.sundayExceptionAllowed,
                  holidayDates: selectedFilterClient.holidayDates,
                  clientGroup: selectedFilterClient.clientGroup,
                  rolloutWeekSlot: selectedFilterClient.rolloutWeekSlot,
                });
                const label =
                  selectedFilterClient.contentCycleStartDate &&
                  selectedFilterClient.contentCycleEndDate
                    ? formatContentCycleRange(
                        selectedFilterClient.contentCycleStartDate,
                        selectedFilterClient.contentCycleEndDate
                      )
                    : prep?.label;
                return label ? (
                  <div className="text-[11px] font-semibold text-violet-800">
                    Content Cycle (T-1 Wk · Content Writer Only): {label}
                  </div>
                ) : null;
              })()}
            </div>
            {selectedFilterClient.startDate && selectedFilterClient.endDate && (
              <label className="inline-flex items-center gap-1.5 font-semibold text-[#4C499E]">
                <input
                  type="checkbox"
                  checked={filterByActiveCycle}
                  onChange={(e) => setFilterByActiveCycle(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-[#4C499E]"
                />
                Filter to cycle dates ({formatShortDateLabel(selectedFilterClient.startDate)} – {formatShortDateLabel(selectedFilterClient.endDate)})
              </label>
            )}
          </div>
        )}

        {isAdmin && visibleTasks.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#F8F9FC] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 font-semibold text-[#1E2433]">
                <input
                  type="checkbox"
                  checked={
                    visibleTasks.length > 0 &&
                    visibleTasks.every((t) => selectedTaskIds.includes(t.id))
                  }
                  onChange={() => toggleSelectTasksGroup(visibleTasks)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-[#4C499E]"
                />
                Select all visible ({visibleTasks.length})
              </label>
              <span className="font-semibold text-[#525B6E]">
                {selectedTaskIds.length} selected
              </span>
              {selectedTaskIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedTaskIds([])}
                  className="font-semibold text-[#4C499E] hover:underline"
                >
                  Clear selection
                </button>
              )}
            </div>
            {selectedTaskIds.length > 0 && (
              <button
                type="button"
                disabled={bulkDeleteBusy || busy}
                onClick={handlePreviewBulkDeleteTasks}
                className="rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {bulkDeleteBusy
                  ? "Preparing Preview..."
                  : `Delete Selected (${selectedTaskIds.length})`}
              </button>
            )}
          </div>
        )}

        {visibleTasks.length === 0 ? (
          <p className="text-sm text-[#64748B]">No tasks scheduled yet.</p>
        ) : (
          <div className="space-y-6">
            {tasksGroupedByClient.map((group) => {
              const allGroupSelected =
                group.tasks.length > 0 &&
                group.tasks.every((t) => selectedTaskIds.includes(t.id));
              return (
                <section
                  key={group.clientId}
                  data-client-section={group.clientId}
                  className="space-y-3 rounded-2xl border border-[#4C499E]/20 bg-white p-4 shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {isAdmin && (
                        <input
                          type="checkbox"
                          aria-label={`Select all tasks for ${group.clientName}`}
                          checked={allGroupSelected}
                          onChange={() => toggleSelectTasksGroup(group.tasks)}
                          className="h-4 w-4 rounded border-slate-300 text-[#4C499E]"
                        />
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-[#1E2433]">
                            {group.clientName}
                          </h3>
                          {group.clientMeta?.planTier && (
                            <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-[10px] font-bold text-[#4C499E]">
                              {group.clientMeta.planTier}
                            </span>
                          )}
                          {(group.clientMeta?.clientGroup || group.clientMeta?.slotCode) && (
                            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-[#4C499E]">
                              {formatGroupSlotLabel(
                                group.clientMeta.clientGroup,
                                group.clientMeta.slotCode,
                                group.clientMeta.planTier
                              )}
                            </span>
                          )}
                          <span className="rounded-full border border-slate-200 bg-[#F8F9FC] px-2.5 py-0.5 text-[11px] font-semibold text-[#525B6E]">
                            {group.tasks.length} task{group.tasks.length === 1 ? "" : "s"}
                          </span>
                        </div>
                        {group.clientMeta && (
                          <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[#64748B]">
                            <span>
                              Prod &amp; Sched Cycle:{" "}
                              {formatContentCycleRange(
                                group.clientMeta.startDate,
                                group.clientMeta.endDate,
                                group.clientMeta.timelineLabel
                              )}
                            </span>
                            {(() => {
                              const prep = getContentPrepCycleWindow(
                                group.clientMeta.startDate,
                                {
                                  sundayExceptionAllowed:
                                    group.clientMeta.sundayExceptionAllowed,
                                  holidayDates: group.clientMeta.holidayDates,
                                  clientGroup: group.clientMeta.clientGroup,
                                  rolloutWeekSlot: group.clientMeta.rolloutWeekSlot,
                                }
                              );
                              const prepLabel =
                                group.clientMeta.contentCycleStartDate &&
                                group.clientMeta.contentCycleEndDate
                                  ? formatContentCycleRange(
                                      group.clientMeta.contentCycleStartDate,
                                      group.clientMeta.contentCycleEndDate
                                    )
                                  : prep?.label;
                              return prepLabel ? (
                                <span className="font-semibold text-violet-700">
                                  Content Cycle (T-1): {prepLabel}
                                </span>
                              ) : null;
                            })()}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                      {group.inProgressCount > 0 && (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-amber-800">
                          {group.inProgressCount} In Progress
                        </span>
                      )}
                      {group.reviewCount > 0 && (
                        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-indigo-700">
                          {group.reviewCount} In Review
                        </span>
                      )}
                      {group.completeCount > 0 && (
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-emerald-700">
                          {group.completeCount} Done
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3">
                    {group.tasks.map((t) => {
                      const foStatus: FinalOutStatus = t.finalOutStatus ?? "NOT_READY";
                      const foMeta = FINAL_OUT_BADGE[foStatus];
                      const execMeta = getExecutionStatusMeta(t.executionStatus);
                      const isExpanded = expandedTaskId === t.id;
                      const subItems = Array.isArray(t.subActivities)
                        ? t.subActivities
                        : [];
                      const history = t.finalOutHistory ?? [];
                      const trackMeta = getOperationalTrackMeta(t.operationalTrack);
                      const cadenceMeta = getCadenceSlotMeta(t.cadenceSlot);
                      const computedCycleWeek =
                        t.weekNumber ??
                        getContentCycleWeekNumber(
                          t.publishDate || t.scheduleDate,
                          t.clientStartDate
                        );
                      const taskPolicy =
                        t.clientPolicy ??
                        resolveClientProductionPolicy(t.clientPlanTier, null);
                      const clientRevs = t.clientRevisionCount ?? 0;
                      const overRevisionLimit =
                        clientRevs > taskPolicy.includedRevisionRounds;
                      const outOfScopeList = t.outOfScopeFlags ?? [];

                      return (
                        <div
                          id={`task-card-${t.id}`}
                          key={t.id}
                          className={`rounded-2xl border p-4 transition ${
                            selectedTaskIds.includes(t.id)
                              ? "border-[#4C499E] bg-[#EEF2FF]/35"
                              : "border-slate-200 bg-[#F8F9FC]/60 hover:border-[#4C499E]/35"
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5">
                              {isAdmin && (
                                <input
                                  type="checkbox"
                                  aria-label={`Select task ${t.title}`}
                                  checked={selectedTaskIds.includes(t.id)}
                                  onChange={() => toggleTaskSelected(t.id)}
                                  className="mt-1 h-4 w-4 rounded border-slate-300 text-[#4C499E]"
                                />
                              )}
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-[11px] font-bold text-[#4C499E]">
                          {t.stageOrder ? `${t.stageOrder}. ` : ""}
                          {getStageLabel(t.stageKey)}
                        </span>
                        {(() => {
                          const cMeta = getCycleTypeMeta(resolveTaskCycleType(t));
                          return (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${cMeta.badgeStyle}`}
                            >
                              {cMeta.shortLabel}
                            </span>
                          );
                        })()}
                        <span className="text-xs font-semibold text-[#525B6E]">
                          {t.clientName}
                        </span>
                        {resolveTaskCycleType(t) === "CONTENT_CYCLE" ? (
                          <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                            T-1 Wk Prep
                          </span>
                        ) : (
                          computedCycleWeek && (
                            <span className="rounded-full bg-[#F2B705]/20 px-2 py-0.5 text-[10px] font-bold text-[#9A6B00]">
                              Prod Wk {computedCycleWeek}
                            </span>
                          )
                        )}
                        {trackMeta && (
                          <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#525B6E]">
                            {trackMeta.shortLabel}
                          </span>
                        )}
                        {t.isPieceWork && (
                          <span className="rounded-full border border-[#D8BE18] bg-[#D8BE18]/20 px-2 py-0.5 text-[10px] font-bold text-[#7A6600]">
                            Friday Piece Work
                          </span>
                        )}
                        {cadenceMeta && (
                          <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                            {cadenceMeta.dayLabel}
                          </span>
                        )}
                        {(clientRevs > 0 || foStatus !== "NOT_READY") && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                              overRevisionLimit
                                ? "border-rose-200 bg-rose-50 text-rose-700"
                                : "border-slate-200 bg-white text-[#525B6E]"
                            }`}
                          >
                            Revs: {clientRevs}/{taskPolicy.includedRevisionRounds}
                            {overRevisionLimit ? " (Extra Charge)" : ""}
                          </span>
                        )}
                        {outOfScopeList.length > 0 && (
                          <span className="rounded-full border border-[#E06D53]/40 bg-[#E06D53]/10 px-2 py-0.5 text-[10px] font-bold text-[#B5472F]">
                            {outOfScopeList.length} Out-of-Scope
                          </span>
                        )}
                        {t.requiredRole && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                              getEmployeeRoleScopeMeta(t.requiredRole)?.badgeStyle ??
                              "border-slate-200 bg-slate-100 text-slate-700"
                            }`}
                          >
                            Role: {getEmployeeRoleScopeMeta(t.requiredRole)?.shortLabel ?? t.requiredRole}
                          </span>
                        )}
                        {t.prerequisiteTaskId && (
                          <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#525B6E]">
                            Depends on #{t.prerequisiteTaskId}
                          </span>
                        )}
                        {t.productionCategory && (
                          <span className="rounded-full border border-[#4C499E]/25 bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold text-[#4C499E]">
                            {getProductionCategoryLabel(t.productionCategory)}
                          </span>
                        )}
                        {(t.versionNumber ?? 1) > 1 && (
                          <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            Rev v{t.versionNumber}
                          </span>
                        )}
                        {t.exceptionStatus && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getExceptionStatusMeta(t.exceptionStatus)?.badgeStyle ?? "border-slate-200 bg-slate-100 text-slate-700"}`}
                          >
                            {getExceptionStatusMeta(t.exceptionStatus)?.label ??
                              t.exceptionStatus}
                          </span>
                        )}
                        {t.isAtRisk && (
                          <span className="rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                            At Risk
                          </span>
                        )}
                        {t.isAdminVerified && (
                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            Admin Verified
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-[#1E2433]">
                        {formatContentMilestoneTitle(t.title)}
                      </h3>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#525B6E]">
                        {t.productionDeadline && (
                          <span>
                            <strong className="text-[#1E2433]">Prod Due:</strong>{" "}
                            {t.productionDeadline}
                          </span>
                        )}
                        {t.executionDate && (
                          <span>
                            <strong className="text-[#1E2433]">Exec:</strong>{" "}
                            {t.executionDate}
                          </span>
                        )}
                        {t.approvalDueDate && (
                          <span>
                            <strong className="text-[#1E2433]">Approval Due:</strong>{" "}
                            {t.approvalDueDate}
                            {t.approverRole ? ` (${t.approverRole})` : ""}
                          </span>
                        )}
                        <span>
                          <strong className="text-[#1E2433]">Publish:</strong>{" "}
                          {t.publishDate || t.scheduleDate}
                        </span>
                        {t.approvedAt && (
                          <span>
                            <strong className="text-[#1E2433]">Approved:</strong>{" "}
                            {t.approvedAt.slice(0, 10)}
                          </span>
                        )}
                        <span>
                          <strong className="text-[#1E2433]">Assignee:</strong>{" "}
                          {t.assignedUsername || "Unassigned"}
                        </span>
                        {(t.platform || t.contentType) && (
                          <span>
                            {[t.platform, t.contentType]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        )}
                      </div>
                      {t.autoAssignmentNote && (
                        <p className="text-[11px] text-[#4C499E]">
                          <strong>Scheduler:</strong> {t.autoAssignmentNote}
                        </p>
                      )}
                    </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${execMeta.badgeStyle}`}
                      >
                        {execMeta.label}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${foMeta.style}`}
                      >
                        {foMeta.label}
                      </span>
                      {execMeta.canonical === "HAVENT_INITIATED" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleTaskQuickAction(t, "START_TASK")
                          }
                          className="rounded-full bg-[#4C499E] px-3.5 py-1 text-xs font-bold text-white shadow-2xs transition hover:bg-[#3F3C87] disabled:opacity-50"
                        >
                          Start Task
                        </button>
                      )}
                      {execMeta.canonical === "IN_PROGRESS" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleTaskQuickAction(t, "SEND_FOR_REVIEW")
                          }
                          className="rounded-full bg-indigo-600 px-3.5 py-1 text-xs font-bold text-white shadow-2xs transition hover:bg-indigo-700 disabled:opacity-50"
                        >
                          Send for Review
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTaskId(isExpanded ? null : t.id)
                        }
                        className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-[#4C499E] hover:border-[#4C499E]"
                      >
                        {isExpanded ? "Hide Details" : "Edit / Lifecycle & Final Out"}
                      </button>
                      {isAdmin &&
                        (confirmDeleteTaskId === t.id ? (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteTask(t.id)}
                              className="rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteTaskId(null)}
                              className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#525B6E] transition hover:bg-slate-100 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteTaskId(t.id)}
                            className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                          >
                            Delete
                          </button>
                        ))}
                    </div>
                  </div>

                  {subItems.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-3">
                      <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                        Prep Checklist:
                      </span>
                      {subItems.map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleSubActivity(t.id, item)}
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                            item.done
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-slate-200 bg-white text-[#525B6E] hover:border-[#4C499E]"
                          }`}
                        >
                          {item.done ? "✓ " : "○ "}
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {isExpanded && (
                    <div className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
                      {t.description && (
                        <p className="text-xs text-[#525B6E]">{t.description}</p>
                      )}

                      {isAdmin && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-[#525B6E]">
                              Execution Status:
                            </span>
                            <select
                              aria-label={`Status for ${t.title}`}
                              value={t.executionStatus}
                              disabled={busy}
                              onChange={(e) => {
                                const nextExec = e.target
                                  .value as TaskRow["executionStatus"];
                                const nextColor: TaskRow["calendarColorState"] =
                                  nextExec === "COMPLETE"
                                    ? "COMPLETE"
                                    : nextExec === "HAVENT_INITIATED"
                                    ? "HAVENT_INITIATED"
                                    : "PENDING";
                                handleStatusUpdate(t.id, nextExec, nextColor);
                              }}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-[#1E2433] outline-none focus:border-[#4C499E]"
                            >
                              <option value="HAVENT_INITIATED">HAVENT INITIATED</option>
                              <option value="IN_PROGRESS">IN PROGRESS</option>
                              <option value="SENT_FOR_REVIEW">SENT FOR REVIEW</option>
                              <option value="COMPLETE">COMPLETE</option>
                            </select>
                          </div>

                          {confirmDeleteTaskId === t.id ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeleteTask(t.id)}
                                className="rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmDeleteTaskId(null)}
                                className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#525B6E] transition hover:bg-slate-100 disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteTaskId(t.id)}
                              className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                            >
                              Delete Task
                            </button>
                          )}
                        </div>
                      )}

                      {/* Final Out Submission (Staff & Admin) */}
                      <div className="grid gap-4 md:grid-cols-2">
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F8F9FC] p-3.5">
                          <p className="text-xs font-bold text-[#1E2433]">
                            Submit / Resubmit Final Out (Stage 7)
                          </p>
                          <input
                            type="url"
                            value={
                              finalOutAssetDraft[t.id] ??
                              t.finalOutAssetUrl ??
                              ""
                            }
                            onChange={(e) =>
                              setFinalOutAssetDraft((prev) => ({
                                ...prev,
                                [t.id]: e.target.value,
                              }))
                            }
                            placeholder="Final deliverable URL (Drive, Frame.io, etc.)"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
                          />
                          <input
                            type="text"
                            value={finalOutRemarkDraft[t.id] ?? ""}
                            onChange={(e) =>
                              setFinalOutRemarkDraft((prev) => ({
                                ...prev,
                                [t.id]: e.target.value,
                              }))
                            }
                            placeholder="Submission notes or revision summary..."
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSubmitFinalOut(t)}
                            className="rounded-full bg-[#4C499E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#3F3C87] disabled:opacity-50"
                          >
                            Submit Final Out for Admin Approval
                          </button>
                        </div>

                        {isAdmin && (
                          <div className="space-y-2 rounded-xl border border-[#4C499E]/20 bg-[#EEF2FF]/50 p-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <p className="text-xs font-bold text-[#4C499E]">
                                Admin Final Out Review (Internal Sign-Off)
                              </p>
                              <span className="text-[11px] font-semibold text-[#525B6E]">
                                Revs: {clientRevs}/{taskPolicy.includedRevisionRounds}
                              </span>
                            </div>
                            <input
                              type="text"
                              value={adminReviewRemarkDraft[t.id] ?? ""}
                              onChange={(e) =>
                                setAdminReviewRemarkDraft((prev) => ({
                                  ...prev,
                                  [t.id]: e.target.value,
                                }))
                              }
                              placeholder="Approval note, follow-up log, or revision feedback..."
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
                            />
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleAdminFinalOutDecision(t.id, "APPROVED")
                                }
                                className="rounded-full bg-[#4C499E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#3F3C87] disabled:opacity-50"
                              >
                                Approve Final Out
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleAdminFinalOutDecision(
                                    t.id,
                                    "CHANGES_REQUESTED"
                                  )
                                }
                                className="rounded-full border border-rose-200 bg-rose-50 px-4 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                              >
                                Request Revisions
                              </button>
                              {foStatus === "PENDING_CLIENT_APPROVAL" && (
                                <>
                                  <select
                                    aria-label="Reminder Stage"
                                    value={reminderStageDraft[t.id] ?? "DUE_DATE"}
                                    onChange={(e) =>
                                      setReminderStageDraft((prev) => ({
                                        ...prev,
                                        [t.id]: e.target.value as ReminderStage,
                                      }))
                                    }
                                    className="rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900"
                                  >
                                    <option value="INITIAL_RELEASE">Initial Release</option>
                                    <option value="PRIOR_24H">24h Prior Reminder</option>
                                    <option value="DUE_DATE">Due Date Reminder</option>
                                    <option value="OVERDUE">Overdue Escalation</option>
                                  </select>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleAdminFinalOutDecision(
                                        t.id,
                                        "LOG_FOLLOW_UP"
                                      )
                                    }
                                    className="rounded-full border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                                  >
                                    Log Reminder
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    title="Silence does NOT auto-approve; flags Client Approval Overdue & At Risk"
                                    onClick={() =>
                                      handleAdminFinalOutDecision(
                                        t.id,
                                        "MARK_OVERDUE"
                                      )
                                    }
                                    className="rounded-full border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                                  >
                                    Mark Overdue (No Auto-Approve)
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    title="Requires documented written client exception in remark input"
                                    onClick={() =>
                                      handleAdminFinalOutDecision(
                                        t.id,
                                        "LOG_WRITTEN_EXCEPTION"
                                      )
                                    }
                                    className="rounded-full bg-[#FACC15] px-3.5 py-1.5 text-xs font-bold text-[#1E293B] hover:bg-[#EAB308] disabled:opacity-50"
                                  >
                                    Log Written Exception
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Policy Scope & Extra-Charge Tracking (Non-blocking) */}
                      <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F8F9FC] p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[#1E2433]">
                            Production Scope &amp; Extra-Charge Flags
                          </p>
                          <span className="text-[11px] text-[#64748B]">
                            Package baseline: {taskPolicy.shootDaysPerMonth} shoot day ·{" "}
                            {taskPolicy.includedReels} reels +{" "}
                            {taskPolicy.includedPosters} posters · ≤
                            {taskPolicy.locationRadiusKm} km (Content Month fixed)
                          </span>
                        </div>
                        {isAdmin ? (
                          <>
                            <div className="flex flex-wrap gap-1.5">
                              {OUT_OF_SCOPE_OPTIONS.map((opt) => {
                                const active = outOfScopeList.some(
                                  (f) => f.code === opt.code
                                );
                                return (
                                  <button
                                    key={opt.code}
                                    type="button"
                                    disabled={busy}
                                    title={opt.description}
                                    onClick={() =>
                                      handleToggleOutOfScopeFlag(
                                        t,
                                        opt.code,
                                        opt.label
                                      )
                                    }
                                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                                      active
                                        ? "border-[#E06D53] bg-[#E06D53] text-white"
                                        : "border-slate-200 bg-white text-[#525B6E] hover:border-[#4C499E]"
                                    }`}
                                  >
                                    {active ? "✓ " : "+ "}
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="flex flex-wrap gap-2 pt-1">
                              <input
                                type="text"
                                value={
                                  extraScopeNoteDraft[t.id] ??
                                  t.extraScopeNotes ??
                                  ""
                                }
                                onChange={(e) =>
                                  setExtraScopeNoteDraft((prev) => ({
                                    ...prev,
                                    [t.id]: e.target.value,
                                  }))
                                }
                                placeholder="Extra-scope details (e.g., extra location distance, talent cost, > 2 rev rounds)..."
                                className="flex-1 min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSaveExtraScopeNotes(t)}
                                className="rounded-full border border-[#4C499E] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#4C499E] hover:bg-[#EEF2FF] disabled:opacity-50"
                              >
                                Save Notes
                              </button>
                            </div>
                          </>
                        ) : (
                          outOfScopeList.length > 0 && (
                            <p className="text-xs text-[#525B6E]">
                              Flagged:{" "}
                              {outOfScopeList.map((f) => f.label).join(", ")}
                              {t.extraScopeNotes ? ` — ${t.extraScopeNotes}` : ""}
                            </p>
                          )
                        )}
                      </div>

                      <div className="space-y-3 rounded-xl border border-slate-200 bg-[#F8F9FC] p-3.5">
                        {(() => {
                          const draft = getTaskDraft(t);
                          const patchWarn = taskPatchConflicts[t.id];
                          return (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-xs font-bold text-[#1E2433]">
                                    Single-Task Edit, Lifecycle Dates &amp; Exceptions
                                  </p>
                                  <p className="text-[10px] text-[#64748B]">
                                    Updates only this scheduled task in place without re-running the auto-scheduler.
                                  </p>
                                </div>
                                {isAdmin && (
                                  <div className="flex flex-wrap items-center gap-3">
                                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#7A6600]">
                                      <input
                                        type="checkbox"
                                        checked={draft.isPieceWork}
                                        onChange={(e) => {
                                          const checked = e.target.checked;
                                          const clientMeta = clientList.find(
                                            (c) => c.id === t.clientId
                                          );
                                          let nextExec = draft.executionDate;
                                          if (checked && !nextExec) {
                                            nextExec =
                                              getPreferredPieceWorkFridayDate(
                                                draft.productionDeadline ||
                                                  draft.publishDate ||
                                                  clientMeta?.startDate ||
                                                  t.scheduleDate,
                                                {
                                                  sundayExceptionAllowed:
                                                    clientMeta?.sundayExceptionAllowed,
                                                  holidayDates:
                                                    clientMeta?.holidayDates,
                                                }
                                              );
                                          }
                                          setTaskEditDraft((prev) => ({
                                            ...prev,
                                            [t.id]: {
                                              ...draft,
                                              isPieceWork: checked,
                                              executionDate: nextExec,
                                            },
                                          }));
                                        }}
                                        className="rounded border-slate-300 text-[#4C499E]"
                                      />
                                      Piece-Work (Internal Only · Fri Preferred)
                                    </label>
                                    {draft.isPieceWork && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const clientMeta = clientList.find(
                                            (c) => c.id === t.clientId
                                          );
                                          const fri =
                                            getPreferredPieceWorkFridayDate(
                                              draft.executionDate ||
                                                draft.productionDeadline ||
                                                clientMeta?.startDate ||
                                                t.scheduleDate,
                                              {
                                                sundayExceptionAllowed:
                                                  clientMeta?.sundayExceptionAllowed,
                                                holidayDates:
                                                  clientMeta?.holidayDates,
                                              }
                                            );
                                          setTaskEditDraft((prev) => ({
                                            ...prev,
                                            [t.id]: {
                                              ...draft,
                                              executionDate: fri,
                                            },
                                          }));
                                        }}
                                        className="text-[11px] font-semibold text-[#4C499E] hover:underline"
                                      >
                                        Prefer Fri
                                      </button>
                                    )}
                                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1E2433]">
                                    <input
                                      type="checkbox"
                                      checked={draft.isAdminVerified}
                                      onChange={(e) =>
                                        setTaskEditDraft((prev) => ({
                                          ...prev,
                                          [t.id]: {
                                            ...draft,
                                            isAdminVerified: e.target.checked,
                                          },
                                        }))
                                      }
                                      className="rounded border-slate-300 text-[#4C499E]"
                                    />
                                    Admin Verified (Portal Release)
                                  </label>
                                </div>
                                )}
                              </div>

                              {isAdmin && (
                                <div className="grid gap-2 sm:grid-cols-4">
                                  <div className="sm:col-span-2">
                                    <label className="block text-[10px] font-semibold text-[#525B6E]">
                                      Task Title
                                    </label>
                                    <input
                                      type="text"
                                      value={draft.title}
                                      onChange={(e) =>
                                        setTaskEditDraft((prev) => ({
                                          ...prev,
                                          [t.id]: {
                                            ...draft,
                                            title: e.target.value,
                                          },
                                        }))
                                      }
                                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-[#525B6E]">
                                      Assignee
                                    </label>
                                    <select
                                      aria-label="Edit Assignee"
                                      value={draft.assignedUserId}
                                      onChange={(e) =>
                                        setTaskEditDraft((prev) => ({
                                          ...prev,
                                          [t.id]: {
                                            ...draft,
                                            assignedUserId: e.target.value,
                                          },
                                        }))
                                      }
                                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                    >
                                      <option value="">Unassigned (Role Pool)</option>
                                      {activeUsers.map((u) => (
                                        <option key={u.id} value={u.id}>
                                          {u.username}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-[#525B6E]">
                                      Est. Hours
                                    </label>
                                    <input
                                      type="number"
                                      min={0.5}
                                      step={0.5}
                                      value={draft.estimatedHours}
                                      onChange={(e) =>
                                        setTaskEditDraft((prev) => ({
                                          ...prev,
                                          [t.id]: {
                                            ...draft,
                                            estimatedHours: e.target.value,
                                          },
                                        }))
                                      }
                                      placeholder="4"
                                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                    />
                                  </div>
                                </div>
                              )}

                              <div className="grid gap-2 sm:grid-cols-2">
                                <div>
                                  <label className="block text-[10px] font-semibold text-[#525B6E]">
                                    Task Notes / Brief
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={draft.description}
                                    onChange={(e) =>
                                      setTaskEditDraft((prev) => ({
                                        ...prev,
                                        [t.id]: {
                                          ...draft,
                                          description: e.target.value,
                                        },
                                      }))
                                    }
                                    placeholder="Production notes or brief..."
                                    className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-semibold text-[#525B6E]">
                                    Content Details / Shoot Logistics
                                  </label>
                                  <div className="mt-0.5 grid gap-1.5 sm:grid-cols-2">
                                    <input
                                      type="text"
                                      value={draft.shootLocation}
                                      onChange={(e) =>
                                        setTaskEditDraft((prev) => ({
                                          ...prev,
                                          [t.id]: {
                                            ...draft,
                                            shootLocation: e.target.value,
                                          },
                                        }))
                                      }
                                      placeholder="Shoot location..."
                                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                    />
                                    <input
                                      type="text"
                                      value={draft.equipmentRequired}
                                      onChange={(e) =>
                                        setTaskEditDraft((prev) => ({
                                          ...prev,
                                          [t.id]: {
                                            ...draft,
                                            equipmentRequired: e.target.value,
                                          },
                                        }))
                                      }
                                      placeholder="Equipment..."
                                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                    />
                                    <input
                                      type="text"
                                      value={draft.contentDetails}
                                      onChange={(e) =>
                                        setTaskEditDraft((prev) => ({
                                          ...prev,
                                          [t.id]: {
                                            ...draft,
                                            contentDetails: e.target.value,
                                          },
                                        }))
                                      }
                                      placeholder="Script / visual direction..."
                                      className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                    />
                                  </div>
                                </div>
                              </div>

                              {isAdmin && (
                                <>
                                <div className="grid gap-2 sm:grid-cols-4">
                                  <div>
                                    <label className="block text-[10px] font-semibold text-[#525B6E]">
                                      Production Deadline
                                    </label>
                                    <input
                                      type="date"
                                      value={draft.productionDeadline}
                                      onChange={(e) =>
                                        setTaskEditDraft((prev) => ({
                                          ...prev,
                                          [t.id]: {
                                            ...draft,
                                            productionDeadline: e.target.value,
                                          },
                                        }))
                                      }
                                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-[#525B6E]">
                                      Execution / Shoot Date
                                    </label>
                                    <input
                                      type="date"
                                      value={draft.executionDate}
                                      onChange={(e) =>
                                        setTaskEditDraft((prev) => ({
                                          ...prev,
                                          [t.id]: {
                                            ...draft,
                                            executionDate: e.target.value,
                                          },
                                        }))
                                      }
                                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-[#525B6E]">
                                      Approval Due Date
                                    </label>
                                    <input
                                      type="date"
                                      value={draft.approvalDueDate}
                                      onChange={(e) =>
                                        setTaskEditDraft((prev) => ({
                                          ...prev,
                                          [t.id]: {
                                            ...draft,
                                            approvalDueDate: e.target.value,
                                          },
                                        }))
                                      }
                                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-[#525B6E]">
                                      Publish Date
                                    </label>
                                    <input
                                      type="date"
                                      value={draft.publishDate}
                                      onChange={(e) =>
                                        setTaskEditDraft((prev) => ({
                                          ...prev,
                                          [t.id]: {
                                            ...draft,
                                            publishDate: e.target.value,
                                          },
                                        }))
                                      }
                                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                    />
                                  </div>
                                </div>
                                <div className="grid gap-2 sm:grid-cols-5">
                                  <select
                                    aria-label="Required Role Scope"
                                    value={draft.requiredRole}
                                    onChange={(e) =>
                                      setTaskEditDraft((prev) => ({
                                        ...prev,
                                        [t.id]: {
                                          ...draft,
                                          requiredRole: e.target.value,
                                        },
                                      }))
                                    }
                                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                  >
                                    <option value="">Auto Role</option>
                                    {EMPLOYEE_ROLE_SCOPE_OPTIONS.map((opt) => (
                                      <option key={opt.code} value={opt.code}>
                                        {opt.shortLabel}
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    aria-label="Exception Status"
                                    value={draft.exceptionStatus}
                                    onChange={(e) =>
                                      setTaskEditDraft((prev) => ({
                                        ...prev,
                                        [t.id]: {
                                          ...draft,
                                          exceptionStatus: e.target.value as
                                            | TaskExceptionStatus
                                            | "",
                                        },
                                      }))
                                    }
                                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                  >
                                    <option value="">No Exception Status</option>
                                    {EXCEPTION_STATUS_OPTIONS.map((opt) => (
                                      <option key={opt.code} value={opt.code}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    aria-label="Delay Attribution"
                                    value={draft.delayAttribution}
                                    onChange={(e) =>
                                      setTaskEditDraft((prev) => ({
                                        ...prev,
                                        [t.id]: {
                                          ...draft,
                                          delayAttribution: e.target
                                            .value as DelayAttribution,
                                        },
                                      }))
                                    }
                                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                  >
                                    {DELAY_ATTRIBUTION_OPTIONS.map((opt) => (
                                      <option key={opt.code} value={opt.code}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="text"
                                    value={draft.rescheduleReason}
                                    onChange={(e) =>
                                      setTaskEditDraft((prev) => ({
                                        ...prev,
                                        [t.id]: {
                                          ...draft,
                                          rescheduleReason: e.target.value,
                                        },
                                      }))
                                    }
                                    placeholder="Audit reason if rescheduling..."
                                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs sm:col-span-2"
                                  />
                                </div>
                                </>
                              )}
                                {patchWarn && (
                                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950 space-y-2">
                                    <ul className="list-disc pl-4">
                                      {patchWarn.conflicts.map((c, idx) => (
                                        <li key={idx}>{c.message}</li>
                                      ))}
                                    </ul>
                                    <div className="flex flex-wrap gap-2">
                                      {Object.keys(patchWarn.suggestedDates).length >
                                        0 && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const s = patchWarn.suggestedDates;
                                            setTaskEditDraft((prev) => ({
                                              ...prev,
                                              [t.id]: {
                                                ...draft,
                                                productionDeadline:
                                                  s.productionDeadline ??
                                                  draft.productionDeadline,
                                                executionDate:
                                                  s.executionDate ??
                                                  draft.executionDate,
                                                approvalDueDate:
                                                  s.approvalDueDate ??
                                                  draft.approvalDueDate,
                                                publishDate:
                                                  s.publishDate ??
                                                  draft.publishDate,
                                              },
                                            }));
                                          }}
                                          className="rounded-full bg-[#4C499E] px-2.5 py-1 text-[11px] font-bold text-white"
                                        >
                                          Use Proposed Operational Dates
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          handleSaveTaskScheduleAndExceptions(
                                            t,
                                            true
                                          )
                                        }
                                        className="rounded-full bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white"
                                      >
                                        Confirm Save Anyway
                                      </button>
                                    </div>
                                  </div>
                                )}
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  {isAdmin ? (
                                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-700">
                                      <input
                                        type="checkbox"
                                        checked={draft.isAtRisk}
                                        onChange={(e) =>
                                          setTaskEditDraft((prev) => ({
                                            ...prev,
                                            [t.id]: {
                                              ...draft,
                                              isAtRisk: e.target.checked,
                                            },
                                          }))
                                        }
                                        className="rounded border-slate-300 text-rose-600"
                                      />
                                      Flag At Risk
                                    </label>
                                  ) : (
                                    <span />
                                  )}
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleSaveTaskScheduleAndExceptions(t, false)
                                    }
                                    className="rounded-full bg-[#4C499E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3F3C87] disabled:opacity-50"
                                  >
                                    {isAdmin ? "Save Single-Task Edits" : "Save Notes & Logistics"}
                                  </button>
                                </div>
                              </>
                            );
                          })()}
                        </div>

                      {Array.isArray(t.activityLog) && t.activityLog.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                            Reschedule &amp; Audit Trail
                          </p>
                          <div className="space-y-1">
                            {t.activityLog.map((entry, idx) => (
                              <div
                                key={idx}
                                className="rounded-lg border border-slate-100 bg-[#F8F9FC] px-3 py-1.5 text-[11px] text-[#525B6E]"
                              >
                                <strong className="text-[#1E2433]">
                                  {entry.action}
                                </strong>{" "}
                                · {entry.actorUsername} ({entry.at.slice(0, 16).replace("T", " ")})
                                {entry.delayAttribution &&
                                  entry.delayAttribution !== "NONE" && (
                                    <span className="ml-1.5 font-semibold text-rose-700">
                                      [{entry.delayAttribution}]
                                    </span>
                                  )}
                                {entry.reason && <span> — {entry.reason}</span>}
                                {entry.previousDates && entry.newDates && (
                                  <div className="text-[10px] text-[#64748B]">
                                    Original:{" "}
                                    {JSON.stringify(entry.previousDates)} → New:{" "}
                                    {JSON.stringify(entry.newDates)}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {history.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                            Approval &amp; Revision History
                          </p>
                          <div className="space-y-1.5">
                            {history.map((h) => (
                              <div
                                key={h.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-[#F8F9FC] px-3 py-2 text-xs"
                              >
                                <div>
                                  <span className="font-bold text-[#1E2433]">
                                    Round {h.roundNumber} · {h.action.replaceAll("_", " ")}
                                  </span>{" "}
                                  <span className="text-[#64748B]">
                                    by {h.actorUsername} ({h.actorRole})
                                  </span>
                                  {h.remarks && (
                                    <p className="text-[#525B6E]">{h.remarks}</p>
                                  )}
                                </div>
                                {h.assetUrl && (
                                  <a
                                    href={h.assetUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="font-semibold text-[#4C499E] hover:underline"
                                  >
                                    Asset ↗
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {isAdmin && bulkDeleteModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-delete-tasks-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-rose-600">
                Permanent Hard Delete Confirmation
              </p>
              <h3
                id="bulk-delete-tasks-title"
                className="mt-0.5 text-lg font-bold text-[#1E2433]"
              >
                Hard-Delete {bulkDeleteModal.summary.taskCount} Selected Task
                {bulkDeleteModal.summary.taskCount === 1 ? "" : "s"}?
              </h3>
              <p className="mt-1 text-xs text-[#525B6E]">
                This action permanently deletes the tasks listed below and their linked records.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-900">
              <span>Approvals: <strong>{bulkDeleteModal.summary.approvalsCount}</strong></span>
              <span>Status Updates: <strong>{bulkDeleteModal.summary.statusUpdatesCount}</strong></span>
              <span>Handovers: <strong>{bulkDeleteModal.summary.handoversCount}</strong></span>
              <span>Notifications: <strong>{bulkDeleteModal.summary.notificationsCount}</strong></span>
            </div>

            <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {bulkDeleteModal.tasks.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#F8F9FC] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#1E2433]">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      {item.clientName} · {item.scheduleDate}
                      {item.isPieceWork ? " · Piece-Work" : ""}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#525B6E]">
                    {item.executionStatus}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={bulkDeleteBusy}
                onClick={() => setBulkDeleteModal(null)}
                className="rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-[#525B6E] hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkDeleteBusy}
                onClick={handleConfirmBulkDeleteTasks}
                className="rounded-full bg-rose-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {bulkDeleteBusy ? "Deleting..." : "Confirm Permanent Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
