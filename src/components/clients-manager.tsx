"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { SessionRole } from "@/lib/auth";
import {
  buildSlotMatrix,
  CLIENT_GROUP_OPTIONS,
  evaluateGrowthSlotAllocation,
  evaluateMomentumSlotAllocation,
  formatContentCycleRange,
  formatShortDateLabel,
  getClientGroupMeta,
  getContentCycleEndDate,
  getContentPrepCycleWindow,
  getDefaultClientGroupForTier,
  getDefaultProductionPolicy,
  getEmployeeRoleScopeMeta,
  getNextMondayYmd,
  getWeek3HandoverWindow,
  groupCodeToWeekSlot,
  isMondayYmd,
  normalizeEmployeeRoleScopes,
  normalizeSlotCode,
  PLAN_TIER_META,
  resolveClientProductionPolicy,
  SOP_SLOT_GROUPS,
  STANDARD_WORKFLOW_STAGES,
  type ClientPlanTier,
  type ClientProductionPolicy,
  type ClientSlotGroup,
  type CycleCloseoutSummary,
  type EmployeeRoleScope,
  type SlotCode,
} from "@/lib/content-rollout";

export interface ClientItem {
  id: number;
  name: string;
  timelineLabel: string;
  planTier?: ClientPlanTier;
  workflowMode?: "STANDARD_8_STAGE" | "CUSTOM";
  isWorkflowInitialized?: boolean;
  monthlyPriceInr?: number;
  rolloutWeekSlot?: number;
  slotCode?: string | null;
  clientGroup?: string | null;
  operationalFocus?: string | null;
  productionPolicy?: ClientProductionPolicy | null;
  startDate: string | null;
  endDate: string | null;
  contentCycleStartDate?: string | null;
  contentCycleEndDate?: string | null;
  sundayExceptionAllowed?: boolean;
  sundayExceptionNote?: string | null;
  holidayDates?: string[];
  cycleStatus?: string;
  closedOutAt?: string | null;
  closeoutSummary?: CycleCloseoutSummary | null;
  notes: string | null;
  isPortalVisible?: boolean;
  isArchived: boolean;
}

export interface ClientWorkflowStageItem {
  id: number;
  clientId: number;
  stageKey: string;
  label: string;
  sortOrder: number;
  isStandard: boolean;
  isEnabled: boolean;
}

export interface AssignmentItem {
  id: number;
  clientId: number;
  clientName: string;
  userId: number;
  username: string;
  userRole: SessionRole;
}

export interface ActiveUserOption {
  id: number;
  username: string;
  role: SessionRole;
  staffTrack?: string | null;
  roleScopes?: EmployeeRoleScope[] | null;
  weeklyCapacityHours?: number;
}

interface ClientsManagerProps {
  initialClients: ClientItem[];
  initialAssignments: AssignmentItem[];
  initialStages?: ClientWorkflowStageItem[];
  activeUsers: ActiveUserOption[];
  isAdmin: boolean;
}

export function ClientsManager({
  initialClients,
  initialAssignments,
  initialStages = [],
  activeUsers,
  isAdmin,
}: ClientsManagerProps) {
  const router = useRouter();
  const [prevInitialClients, setPrevInitialClients] = useState(initialClients);
  const [prevInitialAssignments, setPrevInitialAssignments] =
    useState(initialAssignments);
  const [prevInitialStages, setPrevInitialStages] = useState(initialStages);
  const [clientList, setClientList] = useState<ClientItem[]>(initialClients);
  const [assignmentList, setAssignmentList] =
    useState<AssignmentItem[]>(initialAssignments);
  const [stagesList, setStagesList] =
    useState<ClientWorkflowStageItem[]>(initialStages);

  if (prevInitialClients !== initialClients) {
    setPrevInitialClients(initialClients);
    setClientList(initialClients);
  }
  if (prevInitialAssignments !== initialAssignments) {
    setPrevInitialAssignments(initialAssignments);
    setAssignmentList(initialAssignments);
  }
  if (prevInitialStages !== initialStages) {
    setPrevInitialStages(initialStages);
    setStagesList(initialStages);
  }

  // Onboarding form state
  const [name, setName] = useState("");
  const [timelineLabel, setTimelineLabel] = useState("");
  const [planTier, setPlanTier] = useState<ClientPlanTier>("MOMENTUM");
  const [rolloutWeekSlot, setRolloutWeekSlot] = useState<number>(1);
  const [clientGroup, setClientGroup] = useState<string>("GROUP_A");
  const [slotCode, setSlotCode] = useState<"S1" | "S2">("S1");
  const [operationalFocus, setOperationalFocus] = useState<string>(
    CLIENT_GROUP_OPTIONS[0].defaultFocus
  );
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [sundayExceptionAllowed, setSundayExceptionAllowed] = useState(false);
  const [sundayExceptionNote, setSundayExceptionNote] = useState("");
  const [holidayDatesInput, setHolidayDatesInput] = useState("");
  const [notes, setNotes] = useState("");
  const [fragmentationWarning, setFragmentationWarning] = useState<{
    chosenGroup: ClientSlotGroup;
    chosenSlot: "S1" | "S2";
    earlierEmptySlots: Array<{
      groupCode: ClientSlotGroup;
      groupLabel: string;
      slot: "S1" | "S2";
      weekNumber: 1 | 2 | 3 | 4;
    }>;
  } | null>(null);
  const [onboardingPolicy, setOnboardingPolicy] =
    useState<ClientProductionPolicy>(() =>
      getDefaultProductionPolicy("MOMENTUM")
    );
  const [showOnboardingPolicy, setShowOnboardingPolicy] = useState(false);
  const [onboardingAssigneeId, setOnboardingAssigneeId] = useState<string>("");
  const [createStarterTasks, setCreateStarterTasks] = useState<boolean>(false);
  const [autoAssignOnboarding, setAutoAssignOnboarding] = useState<boolean>(true);
  const [groupFilter, setGroupFilter] = useState<string>("ALL");

  // Edit Content Month & SOP Group inline drawer (ADMIN only)
  const [editingClientId, setEditingClientId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editPlanTier, setEditPlanTier] = useState<ClientPlanTier>("MOMENTUM");
  const [editTimelineLabel, setEditTimelineLabel] = useState("");
  const [editStartDate, setEditStartDate] = useState("");
  const [editEndDate, setEditEndDate] = useState("");
  const [editClientGroup, setEditClientGroup] = useState("");
  const [editSlotCode, setEditSlotCode] = useState<SlotCode | "">("");
  const [editOperationalFocus, setEditOperationalFocus] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editIsPortalVisible, setEditIsPortalVisible] = useState(true);
  const [applyPortalVisibilityToTasks, setApplyPortalVisibilityToTasks] =
    useState(false);
  const [editSundayExceptionAllowed, setEditSundayExceptionAllowed] =
    useState(false);
  const [editSundayExceptionNote, setEditSundayExceptionNote] = useState("");
  const [editHolidayDatesInput, setEditHolidayDatesInput] = useState("");
  const [closeoutNotes, setCloseoutNotes] = useState("");
  const [closeoutRequiresAck, setCloseoutRequiresAck] = useState<{
    unfinishedCount: number;
  } | null>(null);
  const [nextCycleStartDate, setNextCycleStartDate] = useState("");
  const [nextCycleLabel, setNextCycleLabel] = useState("");
  const [nextCycleStarterTasks, setNextCycleStarterTasks] = useState(true);
  const [assignWarnings, setAssignWarnings] = useState<string[] | null>(null);
  const [editPolicy, setEditPolicy] = useState<ClientProductionPolicy>(() =>
    getDefaultProductionPolicy("MOMENTUM")
  );

  // CUSTOM onboarding stage configuration
  const [selectedStandardStages, setSelectedStandardStages] = useState<string[]>(
    () => STANDARD_WORKFLOW_STAGES.map((s) => s.key)
  );
  const [customStageDraft, setCustomStageDraft] = useState("");
  const [customStagesInput, setCustomStagesInput] = useState<string[]>([]);

  // Existing client workflow drawer/modal state
  const [workflowClientId, setWorkflowClientId] = useState<number | null>(null);
  const [newCustomStageLabel, setNewCustomStageLabel] = useState("");
  const [confirmDeleteClientId, setConfirmDeleteClientId] = useState<
    number | null
  >(null);
  const [selectedClientIds, setSelectedClientIds] = useState<number[]>([]);
  const [bulkClientDeletePreview, setBulkClientDeletePreview] = useState<{
    clients: Array<{
      id: number;
      name: string;
      timelineLabel: string;
      planTier: string;
      cascadedCounts: {
        tasks: number;
        monthlyPlans: number;
        contentItems: number;
        workflowStages: number;
        assignments: number;
        queries: number;
        portalUsersRevoked: number;
      };
    }>;
    totals: {
      clients: number;
      tasks: number;
      monthlyPlans: number;
      contentItems: number;
      workflowStages: number;
      assignments: number;
      queries: number;
      portalUsersRevoked: number;
    };
  } | null>(null);

  // Assignment form state
  const [selectedClientId, setSelectedClientId] = useState<number>(
    initialClients[0]?.id ?? 0
  );
  const [selectedUserId, setSelectedUserId] = useState<number>(
    activeUsers[0]?.id ?? 0
  );

  const effectiveSelectedClientId = clientList.some(
    (c) => c.id === selectedClientId
  )
    ? selectedClientId
    : (clientList[0]?.id ?? 0);

  const effectiveSelectedUserId = activeUsers.some(
    (u) => u.id === selectedUserId
  )
    ? selectedUserId
    : (activeUsers[0]?.id ?? 0);

  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const stagesByClient = useMemo(() => {
    const map = new Map<number, ClientWorkflowStageItem[]>();
    for (const st of stagesList) {
      const list = map.get(st.clientId) ?? [];
      list.push(st);
      map.set(st.clientId, list);
    }
    return map;
  }, [stagesList]);

  const fetchLatestData = useCallback(async () => {
    const clientsUrl = isAdmin
      ? "/api/clients?includeArchived=true"
      : "/api/clients";
    const [clientsRes, assignmentsRes] = await Promise.all([
      fetch(clientsUrl, { cache: "no-store" }),
      fetch("/api/assignments", { cache: "no-store" }),
    ]);

    if (clientsRes.ok) {
      const clientsData = await clientsRes.json();
      if (Array.isArray(clientsData.clients)) {
        setClientList(clientsData.clients);
      }
    }

    if (assignmentsRes.ok) {
      const assignmentsData = await assignmentsRes.json();
      if (Array.isArray(assignmentsData.assignments)) {
        setAssignmentList(assignmentsData.assignments);
      }
    }
  }, [isAdmin]);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const clientsUrl = isAdmin
          ? "/api/clients?includeArchived=true"
          : "/api/clients";
        const [clientsRes, assignmentsRes] = await Promise.all([
          fetch(clientsUrl, { cache: "no-store" }),
          fetch("/api/assignments", { cache: "no-store" }),
        ]);

        if (!active) return;

        if (clientsRes.ok) {
          const clientsData = await clientsRes.json();
          if (active && Array.isArray(clientsData.clients)) {
            setClientList(clientsData.clients);
          }
        }

        if (assignmentsRes.ok) {
          const assignmentsData = await assignmentsRes.json();
          if (active && Array.isArray(assignmentsData.assignments)) {
            setAssignmentList(assignmentsData.assignments);
          }
        }
      } catch {
        // Preserve current state on transient network errors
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
  }, [isAdmin]);

  async function handleManualRefresh() {
    setRefreshing(true);
    try {
      await fetchLatestData();
      router.refresh();
    } catch {
      // Preserve current state on transient network errors
    } finally {
      setRefreshing(false);
    }
  }

  function toggleOnboardingStandardStage(key: string) {
    setSelectedStandardStages((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  function handleAddCustomOnboardingStage() {
    const trimmed = customStageDraft.trim();
    if (!trimmed) return;
    if (!customStagesInput.includes(trimmed)) {
      setCustomStagesInput((prev) => [...prev, trimmed]);
    }
    setCustomStageDraft("");
  }

  function parseHolidayCsv(raw: string): string[] {
    return raw
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
  }

  function handleOnboardingStartDateChange(val: string) {
    setStartDate(val);
    if (val && isMondayYmd(val)) {
      const derivedEnd = getContentCycleEndDate(val);
      if (derivedEnd) {
        setEndDate(derivedEnd);
        if (!timelineLabel.trim()) {
          setTimelineLabel(formatContentCycleRange(val, derivedEnd));
        }
      }
    }
  }

  const anchorClient = useMemo(
    () =>
      clientList
        .filter((c) => !c.isArchived && Boolean(c.startDate))
        .sort((a, b) => a.id - b.id)[0] ?? null,
    [clientList]
  );
  const hasAnchorClient = Boolean(anchorClient?.startDate);
  const inheritedStartDate = anchorClient?.startDate
    ? String(anchorClient.startDate).slice(0, 10)
    : "";
  const inheritedEndDate = anchorClient?.endDate
    ? String(anchorClient.endDate).slice(0, 10)
    : inheritedStartDate
      ? getContentCycleEndDate(inheritedStartDate)
      : "";
  const effectiveOnboardingStart = hasAnchorClient
    ? inheritedStartDate
    : startDate;
  const effectiveOnboardingEnd = hasAnchorClient
    ? inheritedEndDate
    : endDate ||
      (startDate && isMondayYmd(startDate)
        ? getContentCycleEndDate(startDate)
        : "");

  const slotMatrix = useMemo(() => buildSlotMatrix(clientList), [clientList]);
  const momentumSlotEval = useMemo(
    () =>
      planTier === "MOMENTUM"
        ? evaluateMomentumSlotAllocation(clientList, clientGroup, slotCode)
        : null,
    [clientList, planTier, clientGroup, slotCode]
  );
  const growthSlotEval = useMemo(
    () =>
      planTier === "GROWTH"
        ? evaluateGrowthSlotAllocation(clientList)
        : null,
    [clientList, planTier]
  );

  async function submitCreateClient(confirmFragmentation: boolean) {
    if (!hasAnchorClient && startDate && !isMondayYmd(startDate)) {
      setMessage({
        type: "error",
        text: `Production & Scheduling Cycle Start Date (${startDate}) must be a Monday. Use "Snap Mon" (${getNextMondayYmd(startDate)}).`,
      });
      return;
    }
    if (planTier === "GROWTH" && growthSlotEval && !growthSlotEval.ok) {
      setMessage({
        type: "error",
        text:
          growthSlotEval.error ??
          "No group has two contiguous free slots (S1 + S2).",
      });
      return;
    }
    if (
      planTier === "MOMENTUM" &&
      momentumSlotEval &&
      !momentumSlotEval.ok
    ) {
      setMessage({
        type: "error",
        text: momentumSlotEval.error ?? "Selected slot is already occupied.",
      });
      return;
    }
    if (
      !confirmFragmentation &&
      planTier === "MOMENTUM" &&
      momentumSlotEval?.requiresFragmentationConfirmation
    ) {
      setFragmentationWarning({
        chosenGroup: momentumSlotEval.chosenGroup,
        chosenSlot: momentumSlotEval.chosenSlot,
        earlierEmptySlots: momentumSlotEval.earlierEmptySlots,
      });
      return;
    }

    const effectiveEnd = effectiveOnboardingEnd;
    const resolvedLabel =
      (hasAnchorClient &&
      effectiveOnboardingStart &&
      effectiveEnd
        ? formatContentCycleRange(effectiveOnboardingStart, effectiveEnd)
        : timelineLabel.trim()) ||
      (effectiveOnboardingStart && effectiveEnd
        ? formatContentCycleRange(effectiveOnboardingStart, effectiveEnd)
        : "");
    if (!name.trim() || !resolvedLabel) return;

    setBusy(true);
    setMessage(null);
    try {
      const payloadGroup =
        planTier === "MOMENTUM"
          ? clientGroup
          : planTier === "GROWTH"
            ? growthSlotEval?.assignedGroup ?? null
            : getDefaultClientGroupForTier(planTier);
      const payloadSlot =
        planTier === "MOMENTUM"
          ? slotCode
          : planTier === "GROWTH"
            ? "S1_S2"
            : null;
      const payloadWeekSlot =
        planTier === "MOMENTUM"
          ? groupCodeToWeekSlot(clientGroup)
          : planTier === "GROWTH"
            ? (growthSlotEval?.rolloutWeekSlot ?? 1)
            : rolloutWeekSlot;

      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          timelineLabel: resolvedLabel,
          planTier,
          workflowMode: planTier === "CUSTOM" ? "CUSTOM" : "STANDARD_8_STAGE",
          rolloutWeekSlot: payloadWeekSlot,
          slotCode: payloadSlot,
          clientGroup: payloadGroup,
          operationalFocus: operationalFocus.trim() || null,
          productionPolicy: onboardingPolicy,
          startDate: effectiveOnboardingStart || null,
          endDate: effectiveEnd || null,
          sundayExceptionAllowed,
          sundayExceptionNote: sundayExceptionNote.trim() || null,
          holidayDates: parseHolidayCsv(holidayDatesInput),
          notes: notes.trim() || null,
          assignedUserId: onboardingAssigneeId
            ? Number(onboardingAssigneeId)
            : null,
          initializeWorkflow: true,
          createStarterTasks,
          autoAssign:
            createStarterTasks && !onboardingAssigneeId && autoAssignOnboarding,
          confirmFragmentation,
          selectedStandardStages:
            planTier === "CUSTOM" ? selectedStandardStages : undefined,
          customStages: planTier === "CUSTOM" ? customStagesInput : undefined,
        }),
      });
      const data = await res.json();
      if (
        res.status === 409 &&
        data.requiresFragmentationConfirmation &&
        Array.isArray(data.earlierEmptySlots)
      ) {
        setFragmentationWarning({
          chosenGroup: (clientGroup || "GROUP_A") as ClientSlotGroup,
          chosenSlot: slotCode,
          earlierEmptySlots: data.earlierEmptySlots,
        });
        return;
      }
      if (!res.ok) {
        setMessage({
          type: "error",
          text: data.suggestedStartDate
            ? `${data.error} Suggested Monday: ${data.suggestedStartDate}`
            : data.error || "Failed to create client.",
        });
        return;
      }

      setFragmentationWarning(null);
      setClientList((prev) => [...prev, data.client]);
      if (Array.isArray(data.stages)) {
        setStagesList((prev) => [...prev, ...data.stages]);
      }
      if (!effectiveSelectedClientId) setSelectedClientId(data.client.id);
      setName("");
      setTimelineLabel("");
      setStartDate("");
      setEndDate("");
      setSundayExceptionAllowed(false);
      setSundayExceptionNote("");
      setHolidayDatesInput("");
      setNotes("");
      setOnboardingAssigneeId("");
      setCreateStarterTasks(false);
      setCustomStagesInput([]);
      setMessage({
        type: "success",
        text: `Onboarded "${data.client.name}" (${PLAN_TIER_META[planTier].label}${
          data.client.clientGroup && data.client.slotCode
            ? ` · ${getClientGroupMeta(data.client.clientGroup)?.label ?? data.client.clientGroup} ${data.client.slotCode}`
            : ""
        }).`,
      });
      await fetchLatestData();
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "Network error creating client." });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateClient(e: React.FormEvent) {
    e.preventDefault();
    await submitCreateClient(false);
  }

  async function handleInitializeStandardWorkflow(client: ClientItem) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/clients/${client.id}/workflow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowMode:
            client.planTier === "CUSTOM" ? "CUSTOM" : "STANDARD_8_STAGE",
          selectedStandardStages:
            client.planTier === "CUSTOM"
              ? STANDARD_WORKFLOW_STAGES.map((s) => s.key)
              : undefined,
          createStarterTasks: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({
          type: "error",
          text: data.error || "Failed to initialize workflow.",
        });
        return;
      }
      if (data.client) {
        setClientList((prev) =>
          prev.map((c) => (c.id === client.id ? data.client : c))
        );
      }
      if (Array.isArray(data.stages)) {
        setStagesList((prev) => [
          ...prev.filter((s) => s.clientId !== client.id),
          ...data.stages,
        ]);
      }
      setMessage({
        type: "success",
        text: `Initialized workflow stages for "${client.name}".`,
      });
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "Network error initializing workflow." });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddStageToClient(clientId: number, label: string, standardKey?: string) {
    if (!label.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/clients/${clientId}/workflow`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ADD_STAGE",
          label: label.trim(),
          standardKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "error", text: data.error || "Failed to add stage." });
        return;
      }
      if (data.stage) {
        setStagesList((prev) => [...prev, data.stage]);
      }
      setNewCustomStageLabel("");
      setMessage({ type: "success", text: `Added stage "${label.trim()}".` });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleStage(clientId: number, stage: ClientWorkflowStageItem) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/clients/${clientId}/workflow`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TOGGLE_STAGE",
          stageId: stage.id,
          isEnabled: !stage.isEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "error", text: data.error || "Failed to toggle stage." });
        return;
      }
      if (data.stage) {
        setStagesList((prev) =>
          prev.map((s) => (s.id === stage.id ? data.stage : s))
        );
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleArchive(client: ClientItem) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/clients/${client.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: !client.isArchived }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "error", text: data.error || "Update failed." });
        return;
      }

      setClientList((prev) =>
        prev.map((c) => (c.id === client.id ? data.client : c))
      );
      setMessage({
        type: "success",
        text: `${data.client.name} marked as ${
          data.client.isArchived ? "Archived" : "Active"
        }.`,
      });
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "Network error updating client." });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteClient(client: ClientItem) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/clients/${client.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({
          type: "error",
          text: data.error || "Failed to delete client.",
        });
        return;
      }

      setClientList((prev) => prev.filter((c) => c.id !== client.id));
      setAssignmentList((prev) =>
        prev.filter((a) => a.clientId !== client.id)
      );
      setStagesList((prev) => prev.filter((s) => s.clientId !== client.id));
      if (workflowClientId === client.id) {
        setWorkflowClientId(null);
      }
      setConfirmDeleteClientId(null);
      setMessage({
        type: "success",
        text: `Deleted client "${client.name}" and its associated workspace records.`,
      });
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "Network error deleting client." });
    } finally {
      setBusy(false);
    }
  }

  function toggleClientSelection(clientId: number) {
    setSelectedClientIds((prev) =>
      prev.includes(clientId)
        ? prev.filter((id) => id !== clientId)
        : [...prev, clientId]
    );
  }

  async function openBulkDeleteClientsPreview() {
    if (selectedClientIds.length === 0) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/clients/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientIds: selectedClientIds, preview: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({
          type: "error",
          text: data.error || "Failed to load deletion preview.",
        });
        return;
      }
      setBulkClientDeletePreview({
        clients: data.clients ?? [],
        totals: data.totals,
      });
    } catch {
      setMessage({
        type: "error",
        text: "Network error preparing bulk delete preview.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function confirmBulkDeleteClients() {
    if (!bulkClientDeletePreview || selectedClientIds.length === 0) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/clients/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientIds: selectedClientIds, preview: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({
          type: "error",
          text: data.error || "Bulk client deletion failed.",
        });
        return;
      }
      const deletedSet = new Set<number>(data.deletedIds ?? selectedClientIds);
      setClientList((prev) => prev.filter((c) => !deletedSet.has(c.id)));
      setAssignmentList((prev) =>
        prev.filter((a) => !deletedSet.has(a.clientId))
      );
      setStagesList((prev) => prev.filter((s) => !deletedSet.has(s.clientId)));
      if (workflowClientId && deletedSet.has(workflowClientId)) {
        setWorkflowClientId(null);
      }
      setSelectedClientIds([]);
      setBulkClientDeletePreview(null);
      setMessage({
        type: "success",
        text: `Hard-deleted ${data.deletedCount ?? deletedSet.size} client(s) and their cascaded records.`,
      });
      router.refresh();
    } catch {
      setMessage({
        type: "error",
        text: "Network error performing bulk client delete.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function submitAssignment(acknowledgeConflicts: boolean) {
    if (!effectiveSelectedClientId || !effectiveSelectedUserId) return;

    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: effectiveSelectedClientId,
          userId: effectiveSelectedUserId,
          acknowledgeConflicts,
        }),
      });
      const data = await res.json();
      if (res.status === 409 && data.requiresConfirmation && Array.isArray(data.warnings)) {
        setAssignWarnings(data.warnings);
        return;
      }
      if (!res.ok) {
        setMessage({ type: "error", text: data.error || "Assignment failed." });
        return;
      }

      setAssignWarnings(null);
      await fetchLatestData();
      setMessage({ type: "success", text: "User assigned to client." });
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "Network error assigning user." });
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignUser(e: React.FormEvent) {
    e.preventDefault();
    await submitAssignment(false);
  }

  async function handleRemoveAssignment(assignmentId: number) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/assignments?id=${assignmentId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({
          type: "error",
          text: data.error || "Failed to remove assignment.",
        });
        return;
      }

      setAssignmentList((prev) => prev.filter((a) => a.id !== assignmentId));
      setMessage({ type: "success", text: "Assignment removed." });
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "Network error removing assignment." });
    } finally {
      setBusy(false);
    }
  }

  function openEditClientCycle(c: ClientItem) {
    setEditingClientId(c.id);
    setEditName(c.name);
    setEditPlanTier(c.planTier ?? "MOMENTUM");
    setEditTimelineLabel(c.timelineLabel);
    const startStr = c.startDate ? String(c.startDate).slice(0, 10) : "";
    const endStr = c.endDate ? String(c.endDate).slice(0, 10) : "";
    setEditStartDate(startStr);
    setEditEndDate(endStr);
    setEditClientGroup(c.clientGroup ?? "");
    setEditSlotCode(normalizeSlotCode(c.slotCode, c.planTier) ?? "");
    setEditOperationalFocus(c.operationalFocus ?? "");
    setEditNotes(c.notes ?? "");
    setEditIsPortalVisible(c.isPortalVisible !== false);
    setApplyPortalVisibilityToTasks(false);
    setEditSundayExceptionAllowed(Boolean(c.sundayExceptionAllowed));
    setEditSundayExceptionNote(c.sundayExceptionNote ?? "");
    setEditHolidayDatesInput(
      Array.isArray(c.holidayDates) ? c.holidayDates.join(", ") : ""
    );
    setCloseoutNotes("");
    setCloseoutRequiresAck(null);
    const suggestedNextMonday = endStr
      ? getNextMondayYmd(endStr)
      : getNextMondayYmd(new Date().toISOString().slice(0, 10));
    const suggestedNextEnd = getContentCycleEndDate(suggestedNextMonday) ?? "";
    setNextCycleStartDate(suggestedNextMonday);
    setNextCycleLabel(
      suggestedNextMonday && suggestedNextEnd
        ? formatContentCycleRange(suggestedNextMonday, suggestedNextEnd)
        : ""
    );
    setEditPolicy(
      resolveClientProductionPolicy(c.planTier, c.productionPolicy)
    );
  }

  async function handleSaveClientCycle(e: React.FormEvent) {
    e.preventDefault();
    if (!editingClientId || !isAdmin) return;
    if (editStartDate && !isMondayYmd(editStartDate)) {
      setMessage({
        type: "error",
        text: `Start date (${editStartDate}) must be a Monday. Suggested next Monday: ${getNextMondayYmd(editStartDate)}.`,
      });
      return;
    }
    const effectiveEnd =
      editStartDate && isMondayYmd(editStartDate)
        ? editEndDate || getContentCycleEndDate(editStartDate) || ""
        : editEndDate;
    setBusy(true);
    setMessage(null);
    try {
      const resolvedLabel =
        editTimelineLabel.trim() ||
        (editStartDate && effectiveEnd
          ? formatContentCycleRange(editStartDate, effectiveEnd)
          : "");
      const res = await fetch(`/api/clients/${editingClientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim() || undefined,
          planTier: editPlanTier,
          timelineLabel: resolvedLabel,
          startDate: editStartDate || null,
          endDate: effectiveEnd || null,
          clientGroup: editClientGroup || null,
          slotCode:
            editPlanTier === "GROWTH"
              ? "S1_S2"
              : editPlanTier === "MOMENTUM"
                ? editSlotCode === "S2"
                  ? "S2"
                  : "S1"
                : null,
          operationalFocus: editOperationalFocus.trim() || null,
          notes: editNotes.trim() || null,
          isPortalVisible: editIsPortalVisible,
          applyPortalVisibilityToTasks,
          sundayExceptionAllowed: editSundayExceptionAllowed,
          sundayExceptionNote: editSundayExceptionNote.trim() || null,
          holidayDates: parseHolidayCsv(editHolidayDatesInput),
          productionPolicy: editPolicy,
          syncContentCycle: Boolean(editStartDate && isMondayYmd(editStartDate)),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({
          type: "error",
          text: data.suggestedStartDate
            ? `${data.error} Suggested Monday: ${data.suggestedStartDate}`
            : data.error || "Failed to update client.",
        });
        return;
      }
      setClientList((prev) =>
        prev.map((c) => (c.id === editingClientId ? data.client : c))
      );
      setEditingClientId(null);
      setMessage({
        type: "success",
        text: `Updated "${data.client.name}" in place without wiping existing tasks.`,
      });
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "Network error updating client." });
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseoutCycle(acknowledgeOutstanding: boolean) {
    if (!editingClientId) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/clients/${editingClientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CLOSEOUT_CYCLE",
          outstandingNotes: closeoutNotes.trim() || null,
          acknowledgeOutstanding,
        }),
      });
      const data = await res.json();
      if (res.status === 400 && data.requiresOutstandingAccounting) {
        setCloseoutRequiresAck({
          unfinishedCount: Number(data.unfinishedCount ?? 0),
        });
        return;
      }
      if (!res.ok) {
        setMessage({
          type: "error",
          text: data.error || "Failed to close out cycle.",
        });
        return;
      }
      setCloseoutRequiresAck(null);
      setClientList((prev) =>
        prev.map((c) => (c.id === editingClientId ? data.client : c))
      );
      setMessage({
        type: "success",
        text: `Closed out cycle for "${data.client.name}".`,
      });
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "Network error closing out cycle." });
    } finally {
      setBusy(false);
    }
  }

  async function handleActivateNewCycle() {
    if (!editingClientId) return;
    if (!nextCycleStartDate || !isMondayYmd(nextCycleStartDate)) {
      setMessage({
        type: "error",
        text: "Next cycle start date must be a valid Monday.",
      });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const end = getContentCycleEndDate(nextCycleStartDate) ?? "";
      const res = await fetch(`/api/clients/${editingClientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ACTIVATE_NEW_CYCLE",
          startDate: nextCycleStartDate,
          timelineLabel:
            nextCycleLabel.trim() ||
            formatContentCycleRange(nextCycleStartDate, end),
          createStarterTasks: nextCycleStarterTasks,
          autoAssign: nextCycleStarterTasks,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({
          type: "error",
          text: data.error || "Failed to activate new cycle.",
        });
        return;
      }
      setClientList((prev) =>
        prev.map((c) => (c.id === editingClientId ? data.client : c))
      );
      openEditClientCycle(data.client);
      setMessage({
        type: "success",
        text: `Activated new 28-day cycle "${data.client.timelineLabel}" (${data.createdStarterTasks ?? 0} starter tasks).`,
      });
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "Network error activating cycle." });
    } finally {
      setBusy(false);
    }
  }

  const activeWorkflowClient =
    workflowClientId !== null
      ? clientList.find((c) => c.id === workflowClientId) ?? null
      : null;

  const activeWorkflowStages =
    activeWorkflowClient !== null
      ? stagesByClient.get(activeWorkflowClient.id) ?? []
      : [];

  return (
    <div className="space-y-6">
      {message && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            message.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {message.text}
        </div>
      )}

      {isAdmin && (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreateClient}
            className="lg:col-span-2 space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
                  Client Onboarding &amp; Workflow Setup
                </p>
                <h2 className="mt-0.5 text-lg font-bold text-[#1E2433]">
                  New Client
                </h2>
              </div>
              <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4C499E]">
                {PLAN_TIER_META[planTier].deliverableRangeLabel}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Client Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Acme Corp"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Production &amp; Scheduling Cycle Label
                </label>
                <div className="mt-1.5 flex gap-1.5">
                  <input
                    type="text"
                    required={!effectiveOnboardingStart || !effectiveOnboardingEnd}
                    readOnly={hasAnchorClient}
                    value={
                      hasAnchorClient &&
                      effectiveOnboardingStart &&
                      effectiveOnboardingEnd
                        ? formatContentCycleRange(
                            effectiveOnboardingStart,
                            effectiveOnboardingEnd
                          )
                        : timelineLabel
                    }
                    onChange={(e) => setTimelineLabel(e.target.value)}
                    placeholder="e.g., 11 Jan - 7 Feb"
                    className={`w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20 ${
                      hasAnchorClient ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                    }`}
                  />
                  {!hasAnchorClient && startDate && effectiveOnboardingEnd && (
                    <button
                      type="button"
                      onClick={() =>
                        setTimelineLabel(
                          formatContentCycleRange(startDate, effectiveOnboardingEnd)
                        )
                      }
                      className="shrink-0 rounded-xl border border-[#4C499E]/30 bg-[#EEF2FF] px-2.5 py-2 text-[11px] font-bold text-[#4C499E] hover:bg-[#4C499E] hover:text-white"
                      title="Generate label from start and end dates"
                    >
                      From Dates
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Plan Tier positioned ABOVE SOP Client Group */}
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Plan Tier
                </label>
                <select
                  value={planTier}
                  onChange={(e) => {
                    const nextTier = e.target.value as ClientPlanTier;
                    const nextGroup = getDefaultClientGroupForTier(nextTier);
                    const nextGroupMeta = getClientGroupMeta(nextGroup);
                    setPlanTier(nextTier);
                    setOnboardingPolicy(getDefaultProductionPolicy(nextTier));
                    if (nextTier === "MOMENTUM") {
                      const firstOpen =
                        slotMatrix.find((cell) => cell.isFree) ?? slotMatrix[0];
                      if (firstOpen) {
                        setClientGroup(firstOpen.groupCode);
                        setSlotCode(firstOpen.slot);
                        setRolloutWeekSlot(firstOpen.weekNumber);
                        const meta = getClientGroupMeta(firstOpen.groupCode);
                        if (meta) setOperationalFocus(meta.defaultFocus);
                      }
                    } else if (nextTier === "GROWTH") {
                      const gEval = evaluateGrowthSlotAllocation(clientList);
                      setClientGroup(gEval.assignedGroup ?? "GROUP_B");
                      setRolloutWeekSlot(gEval.rolloutWeekSlot);
                      setOperationalFocus(
                        "High volume + Growth S1+S2 contiguous group"
                      );
                    } else {
                      setClientGroup(nextGroup);
                      setRolloutWeekSlot(groupCodeToWeekSlot(nextGroup));
                      if (nextGroupMeta) {
                        setOperationalFocus(nextGroupMeta.defaultFocus);
                      }
                    }
                  }}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                >
                  <option value="MOMENTUM">Momentum (Presence · 1 Slot S1/S2)</option>
                  <option value="GROWTH">Growth (Performance · Contiguous S1+S2)</option>
                  <option value="AUTHORITY">Authority (Perception · 8+)</option>
                  <option value="CUSTOM">Custom (Event / Flexible)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Operational Focus
                </label>
                <input
                  type="text"
                  value={operationalFocus}
                  onChange={(e) => setOperationalFocus(e.target.value)}
                  placeholder="e.g., Fixed multi-client cycle + Friday piece work shoot"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Initial Staff Assignee
                </label>
                <select
                  value={onboardingAssigneeId}
                  onChange={(e) => setOnboardingAssigneeId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                >
                  <option value="">Assign later</option>
                  {activeUsers.map((u) => {
                    const scopes = normalizeEmployeeRoleScopes(
                      u.roleScopes,
                      u.staffTrack
                    );
                    return (
                      <option key={u.id} value={u.id}>
                        {u.username} ({u.role}
                        {scopes.length > 0
                          ? ` · ${scopes.map((s) => getEmployeeRoleScopeMeta(s)?.shortLabel ?? s).join(", ")}`
                          : ""})
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {planTier === "MOMENTUM" && (
              <div className="space-y-3 rounded-xl border border-[#4C499E]/20 bg-[#F8F9FC] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#1E2433]">
                      SOP Client Group &amp; Live Slot Availability (Momentum · 1 Slot)
                    </p>
                    <p className="text-[11px] text-[#525B6E]">
                      Select any open slot across Group A–D (including D when no Growth client occupies it). Picking after an empty earlier slot triggers an anti-fragmentation confirmation.
                    </p>
                  </div>
                  <span className="rounded-full border border-[#4C499E]/30 bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#4C499E]">
                    Selected: {getClientGroupMeta(clientGroup)?.label ?? clientGroup} · {slotCode}
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#525B6E]">
                      SOP Client Group
                    </label>
                    <select
                      value={clientGroup}
                      onChange={(e) => {
                        const nextCode = e.target.value;
                        setClientGroup(nextCode);
                        setRolloutWeekSlot(groupCodeToWeekSlot(nextCode));
                        const meta = getClientGroupMeta(nextCode);
                        if (meta) setOperationalFocus(meta.defaultFocus);
                      }}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E]"
                    >
                      {SOP_SLOT_GROUPS.map((g) => (
                        <option key={g.code} value={g.code}>
                          {g.label} (Week {g.weekNumber})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#525B6E]">
                      Content Slot (T-1 Schedule)
                    </label>
                    <select
                      value={slotCode}
                      onChange={(e) =>
                        setSlotCode(e.target.value === "S2" ? "S2" : "S1")
                      }
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E]"
                    >
                      <option value="S1">
                        S1 (T-1: Prep Tue · Approval Thu · Handover Fri)
                      </option>
                      <option value="S2">
                        S2 (T-1: Prep Thu · Approval Fri · Handover Sat)
                      </option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-4">
                  {SOP_SLOT_GROUPS.map((grp) => {
                    const s1 = slotMatrix.find(
                      (c) => c.groupCode === grp.code && c.slot === "S1"
                    );
                    const s2 = slotMatrix.find(
                      (c) => c.groupCode === grp.code && c.slot === "S2"
                    );
                    return (
                      <div
                        key={grp.code}
                        className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5"
                      >
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
                          {grp.label} · W{grp.weekNumber}
                        </p>
                        {[s1, s2].map((cell) => {
                          if (!cell) return null;
                          const isChosen =
                            clientGroup === cell.groupCode &&
                            slotCode === cell.slot;
                          return (
                            <button
                              key={cell.slotKey}
                              type="button"
                              disabled={!cell.isFree}
                              onClick={() => {
                                setClientGroup(cell.groupCode);
                                setSlotCode(cell.slot);
                                setRolloutWeekSlot(cell.weekNumber);
                                const meta = getClientGroupMeta(cell.groupCode);
                                if (meta) setOperationalFocus(meta.defaultFocus);
                              }}
                              className={`w-full rounded-lg border px-2 py-1 text-left text-[11px] transition ${
                                !cell.isFree
                                  ? "border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed"
                                  : isChosen
                                    ? "border-[#4C499E] bg-[#4C499E] font-bold text-white"
                                    : "border-emerald-200 bg-emerald-50/70 font-semibold text-emerald-800 hover:border-[#4C499E]"
                              }`}
                            >
                              <span className="flex items-center justify-between gap-1">
                                <span>{cell.slot}</span>
                                <span className="truncate">
                                  {cell.occupant
                                    ? `${cell.occupant.name}${cell.occupant.planTier === "GROWTH" ? " (S1+S2)" : ""}`
                                    : "Open"}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>

                {momentumSlotEval &&
                  momentumSlotEval.ok &&
                  momentumSlotEval.requiresFragmentationConfirmation && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-800">
                      Anti-fragmentation notice: Earlier empty slot(s) exist (
                      {momentumSlotEval.earlierEmptySlots
                        .map((s) => `${s.groupLabel} ${s.slot}`)
                        .join(", ")}
                      ). Submitting will ask for confirmation.
                    </p>
                  )}
                {momentumSlotEval && !momentumSlotEval.ok && (
                  <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-700">
                    {momentumSlotEval.error}
                  </p>
                )}
              </div>
            )}

            {planTier === "GROWTH" && growthSlotEval && (
              <div
                className={`rounded-xl border px-4 py-3 text-xs ${
                  growthSlotEval.ok
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                    : "border-rose-300 bg-rose-50 font-semibold text-rose-800"
                }`}
              >
                {growthSlotEval.ok ? (
                  <p>
                    <strong>Growth Contiguous Allocation:</strong> Occupies both{" "}
                    <strong>S1 + S2</strong> in{" "}
                    <strong>
                      {getClientGroupMeta(growthSlotEval.assignedGroup)?.label ??
                        growthSlotEval.assignedGroup}
                    </strong>{" "}
                    (Week {growthSlotEval.rolloutWeekSlot}) alongside weekly Friday
                    piece-work integration.
                  </p>
                ) : (
                  <p>
                    <strong>Onboarding Blocked (Growth):</strong>{" "}
                    {growthSlotEval.error}
                  </p>
                )}
              </div>
            )}

            {planTier === "CUSTOM" ? (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-[#F8F9FC] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#1E2433]">
                      Custom Campaign Stage Builder
                    </p>
                    <p className="text-[11px] text-[#525B6E]">
                      Pick any subset of the 8 standard stages, add custom stages, or start blank.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedStandardStages([])}
                      className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#525B6E] hover:border-[#4C499E]"
                    >
                      Start Blank
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedStandardStages(
                          STANDARD_WORKFLOW_STAGES.map((s) => s.key)
                        )
                      }
                      className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4C499E] hover:border-[#4C499E]"
                    >
                      Select All 8
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {STANDARD_WORKFLOW_STAGES.map((stage) => {
                    const checked = selectedStandardStages.includes(stage.key);
                    return (
                      <button
                        key={stage.key}
                        type="button"
                        onClick={() => toggleOnboardingStandardStage(stage.key)}
                        className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                          checked
                            ? "border-[#4C499E] bg-[#4C499E] text-white"
                            : "border-slate-200 bg-white text-[#525B6E] hover:border-[#4C499E]"
                        }`}
                      >
                        {stage.order}. {stage.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={customStageDraft}
                    onChange={(e) => setCustomStageDraft(e.target.value)}
                    placeholder="Add custom stage (e.g., Event Shoot, Influencer Brief)"
                    className="flex-1 min-w-[220px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomOnboardingStage}
                    className="rounded-full border border-[#4C499E] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#4C499E] hover:bg-[#EEF2FF]"
                  >
                    + Add Stage
                  </button>
                </div>

                {customStagesInput.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {customStagesInput.map((label) => (
                      <span
                        key={label}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#D8BE18] bg-[#D8BE18]/15 px-3 py-1 text-xs font-semibold text-[#7A6600]"
                      >
                        {label}
                        <button
                          type="button"
                          onClick={() =>
                            setCustomStagesInput((prev) =>
                              prev.filter((item) => item !== label)
                            )
                          }
                          className="text-xs font-bold hover:text-rose-700"
                          aria-label={`Remove ${label}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-[#4C499E]/15 bg-[#EEF2FF]/60 px-4 py-3 text-xs text-[#525B6E]">
                <strong className="text-[#4C499E]">
                  8-Stage Standard Lifecycle:
                </strong>{" "}
                Profile Optimization → Content Preparation → Content Confirmation → Pre-production → Shoot → Edit →{" "}
                <span className="font-semibold text-[#1E2433]">Final Out</span>{" "}
                (Strict Admin → Client approval) → Scheduling.
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-[#525B6E]">
                    Production &amp; Scheduling Start Date (Monday)
                  </label>
                  {hasAnchorClient && anchorClient && (
                    <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold text-[#4C499E]">
                      Inherited from Anchor: {anchorClient.name}
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex gap-1.5">
                  <input
                    type="date"
                    readOnly={hasAnchorClient}
                    value={effectiveOnboardingStart}
                    onChange={(e) => handleOnboardingStartDateChange(e.target.value)}
                    className={`w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20 ${
                      hasAnchorClient ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                    }`}
                  />
                  {!hasAnchorClient && startDate && !isMondayYmd(startDate) && (
                    <button
                      type="button"
                      onClick={() =>
                        handleOnboardingStartDateChange(getNextMondayYmd(startDate))
                      }
                      className="shrink-0 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                    >
                      Snap Mon
                    </button>
                  )}
                </div>
                {!hasAnchorClient && startDate && !isMondayYmd(startDate) && (
                  <p className="mt-1 text-[11px] font-semibold text-rose-600">
                    Must start on Monday (next: {getNextMondayYmd(startDate)})
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Production &amp; Scheduling End Date (Week 4 Sun · 28-day Mon–Sun)
                </label>
                <input
                  type="date"
                  readOnly={hasAnchorClient}
                  value={effectiveOnboardingEnd}
                  onChange={(e) => setEndDate(e.target.value)}
                  className={`mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20 ${
                    hasAnchorClient ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                  }`}
                />
              </div>
            </div>
            <div className="grid gap-3 rounded-xl border border-slate-200 bg-[#F8F9FC] p-3 sm:grid-cols-2">
              <label className="flex items-start gap-2 text-xs text-[#1E2433]">
                <input
                  type="checkbox"
                  checked={sundayExceptionAllowed}
                  onChange={(e) => setSundayExceptionAllowed(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#4C499E]"
                />
                <span>
                  <strong>Sunday Operational Exception</strong>
                  <span className="block text-[11px] text-[#64748B]">
                    Cycle ends Week 4 Sunday; operational execution stays Mon–Sat unless enabled here.
                  </span>
                </span>
              </label>
              <div>
                <label className="block text-[11px] font-semibold text-[#525B6E]">
                  Client Holiday Dates (comma-separated YYYY-MM-DD)
                </label>
                <input
                  type="text"
                  value={holidayDatesInput}
                  onChange={(e) => setHolidayDatesInput(e.target.value)}
                  placeholder="e.g., 2027-01-26, 2027-02-01"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
              {sundayExceptionAllowed && (
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    value={sundayExceptionNote}
                    onChange={(e) => setSundayExceptionNote(e.target.value)}
                    placeholder="Documented reason for Sunday exception..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                </div>
              )}
            </div>
            {effectiveOnboardingStart && (
              <div className="rounded-xl border border-[#4C499E]/20 bg-[#EEF2FF]/50 px-3.5 py-2.5 text-[11px] space-y-1 text-[#1E2433]">
                {(() => {
                  const prepWindow = getContentPrepCycleWindow(effectiveOnboardingStart, {
                    sundayExceptionAllowed,
                    holidayDates: parseHolidayCsv(holidayDatesInput),
                    clientGroup,
                    rolloutWeekSlot,
                  });
                  const w3 = getWeek3HandoverWindow(effectiveOnboardingStart);
                  const slotScheduleLabel =
                    planTier === "GROWTH"
                      ? "Growth (S1 + S2 dual-slot: Mon/Tue + Wed/Thu · T-1 Writer Prep + 4 Milestones)"
                      : planTier === "MOMENTUM" && slotCode === "S2"
                        ? "S2 (Prep Thu · Approval Fri · Handover Sat)"
                        : "S1 (Prep Tue · Approval Thu · Handover Fri)";
                  return (
                    <>
                      {prepWindow && (
                        <p className="font-medium text-violet-800">
                          <strong>Content Cycle (T-1 Week · Content Writer Only · {slotScheduleLabel}):</strong>{" "}
                          {prepWindow.label} ({prepWindow.startDate} – {prepWindow.endDate}, Mon–Sat)
                        </p>
                      )}
                      <p className="font-medium text-[#4C499E]">
                        <strong>Production &amp; Scheduling Cycle (28-day Mon–Sun boundary · Mon–Sat op):</strong>{" "}
                        {effectiveOnboardingEnd
                          ? formatContentCycleRange(effectiveOnboardingStart, effectiveOnboardingEnd)
                          : `Starts ${formatShortDateLabel(effectiveOnboardingStart)}`}
                        {w3
                          ? ` · Week 3 Handover: ${formatShortDateLabel(w3.startDate)} – ${formatShortDateLabel(w3.endDate)}`
                          : ""}
                      </p>
                    </>
                  );
                })()}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional scope or deliverable notes"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-[#F8F9FC] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-[#525B6E]">
                  <strong className="text-[#1E2433]">
                    Standard Production Policy:
                  </strong>{" "}
                  {onboardingPolicy.shootDaysPerMonth} shoot day ·{" "}
                  {onboardingPolicy.includedReels} reels +{" "}
                  {onboardingPolicy.includedPosters} posters ·{" "}
                  {onboardingPolicy.includedLocations} location (≤
                  {onboardingPolicy.locationRadiusKm} km) ·{" "}
                  {onboardingPolicy.baseEquipment} ·{" "}
                  {onboardingPolicy.includedRevisionRounds} rev rounds ·{" "}
                  {onboardingPolicy.approvalWindowHours}h approval window
                </div>
                <button
                  type="button"
                  onClick={() => setShowOnboardingPolicy((v) => !v)}
                  className="text-xs font-semibold text-[#4C499E] hover:underline"
                >
                  {showOnboardingPolicy ? "Hide Limits" : "Customize Policy"}
                </button>
              </div>
              {showOnboardingPolicy && (
                <div className="grid gap-3 pt-2 border-t border-slate-200 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#525B6E]">
                      Shoot Days / Month
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={onboardingPolicy.shootDaysPerMonth}
                      onChange={(e) =>
                        setOnboardingPolicy((p) => ({
                          ...p,
                          shootDaysPerMonth: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#525B6E]">
                      Included Reels
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={onboardingPolicy.includedReels}
                      onChange={(e) =>
                        setOnboardingPolicy((p) => ({
                          ...p,
                          includedReels: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#525B6E]">
                      Included Posters
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={onboardingPolicy.includedPosters}
                      onChange={(e) =>
                        setOnboardingPolicy((p) => ({
                          ...p,
                          includedPosters: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#525B6E]">
                      Review / Revision Rounds
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={onboardingPolicy.includedRevisionRounds}
                      onChange={(e) =>
                        setOnboardingPolicy((p) => ({
                          ...p,
                          includedRevisionRounds: Math.max(1, Number(e.target.value) || 2),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#525B6E]">
                      Approval Window (Hours)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={onboardingPolicy.approvalWindowHours}
                      onChange={(e) =>
                        setOnboardingPolicy((p) => ({
                          ...p,
                          approvalWindowHours: Math.max(1, Number(e.target.value) || 24),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#525B6E]">
                      Reschedule Notice (Days)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={onboardingPolicy.rescheduleNoticeDays}
                      onChange={(e) =>
                        setOnboardingPolicy((p) => ({
                          ...p,
                          rescheduleNoticeDays: Math.max(0, Number(e.target.value) || 7),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                  <p className="sm:col-span-3 text-[11px] text-[#64748B]">
                    {onboardingPolicy.quickRefMinorRevisionsNote}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#525B6E]">
                  <input
                    type="checkbox"
                    checked={createStarterTasks}
                    onChange={(e) => setCreateStarterTasks(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#4C499E] focus:ring-[#4C499E]"
                  />
                  Create initial starter tasks for enabled workflow stages
                </label>
                {createStarterTasks && !onboardingAssigneeId && (
                  <label className="flex items-center gap-2 text-xs font-medium text-[#4C499E]">
                    <input
                      type="checkbox"
                      checked={autoAssignOnboarding}
                      onChange={(e) => setAutoAssignOnboarding(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#4C499E]"
                    />
                    Auto-assign generated cycle tasks by multi-role capacity
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={
                  busy || (planTier === "GROWTH" && Boolean(growthSlotEval?.blocked))
                }
                className="rounded-full bg-[#4C499E] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#3F3C87] disabled:opacity-50"
              >
                Create &amp; Onboard Client
              </button>
            </div>
            {fragmentationWarning && (
              <div
                role="alertdialog"
                aria-modal="true"
                className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-xs text-amber-950 space-y-2.5"
              >
                <p className="font-bold">
                  Slot Fragmentation Warning: Earlier Open Slot(s) Available
                </p>
                <p>
                  You selected{" "}
                  <strong>
                    {getClientGroupMeta(fragmentationWarning.chosenGroup)?.label}{" "}
                    {fragmentationWarning.chosenSlot}
                  </strong>
                  , while earlier empty slot(s) exist:{" "}
                  <strong>
                    {fragmentationWarning.earlierEmptySlots
                      .map((s) => `${s.groupLabel} ${s.slot}`)
                      .join(", ")}
                  </strong>
                  . Filling earlier slots keeps contiguous Growth blocks free.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const first = fragmentationWarning.earlierEmptySlots[0];
                      if (first) {
                        setClientGroup(first.groupCode);
                        setSlotCode(first.slot);
                        setRolloutWeekSlot(first.weekNumber);
                        const meta = getClientGroupMeta(first.groupCode);
                        if (meta) setOperationalFocus(meta.defaultFocus);
                      }
                      setFragmentationWarning(null);
                    }}
                    className="rounded-full bg-[#4C499E] px-3.5 py-1.5 font-bold text-white hover:bg-[#3F3C87]"
                  >
                    Use First Open ({fragmentationWarning.earlierEmptySlots[0]?.groupLabel}{" "}
                    {fragmentationWarning.earlierEmptySlots[0]?.slot})
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => submitCreateClient(true)}
                    className="rounded-full border border-amber-500 bg-white px-3.5 py-1.5 font-bold text-amber-900 hover:bg-amber-100"
                  >
                    Proceed Anyway
                  </button>
                  <button
                    type="button"
                    onClick={() => setFragmentationWarning(null)}
                    className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </form>

          <form
            onSubmit={handleAssignUser}
            className="flex flex-col justify-between space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]"
          >
            <div className="space-y-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
                  Staffing
                </p>
                <h2 className="mt-0.5 text-lg font-bold text-[#1E2433]">
                  Assign Active User
                </h2>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Client
                </label>
                <select
                  value={effectiveSelectedClientId}
                  onChange={(e) => setSelectedClientId(Number(e.target.value))}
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
                  Active User
                </label>
                <select
                  value={effectiveSelectedUserId}
                  onChange={(e) => setSelectedUserId(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                >
                  {activeUsers.map((u) => {
                    const scopes = normalizeEmployeeRoleScopes(
                      u.roleScopes,
                      u.staffTrack
                    );
                    return (
                      <option key={u.id} value={u.id}>
                        {u.username} ({u.role}
                        {scopes.length > 0
                          ? ` · ${scopes.map((s) => getEmployeeRoleScopeMeta(s)?.shortLabel ?? s).join(", ")}`
                          : ""})
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>
            <div className="space-y-2">
              {assignWarnings && assignWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 space-y-2">
                  <p className="font-bold">Staffing / Capacity Warning:</p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {assignWarnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => submitAssignment(true)}
                      className="rounded-full bg-amber-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
                    >
                      Confirm Assign Anyway
                    </button>
                    <button
                      type="button"
                      onClick={() => setAssignWarnings(null)}
                      className="rounded-full border border-amber-300 bg-white px-3 py-1 text-[11px] font-semibold text-amber-900"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              <button
                type="submit"
                disabled={busy || clientList.length === 0 || activeUsers.length === 0}
                className="w-fit rounded-full bg-[#FACC15] px-5 py-2.5 text-sm font-bold text-[#1E293B] shadow-xs transition hover:bg-[#EAB308] disabled:opacity-50"
              >
                Assign to Client
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-[#1E2433]">
            {isAdmin ? "All Clients" : "Assigned Clients"}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && selectedClientIds.length > 0 && (
              <div className="flex items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-3 py-1">
                <span className="text-xs font-bold text-rose-700">
                  {selectedClientIds.length} selected
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={openBulkDeleteClientsPreview}
                  className="rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  Delete Selected
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedClientIds([])}
                  className="text-xs font-semibold text-[#525B6E] hover:underline"
                >
                  Clear
                </button>
              </div>
            )}
            <select
              aria-label="Filter by SOP group"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#1E2433] outline-none focus:border-[#4C499E]"
            >
              <option value="ALL">All SOP Groups</option>
              {CLIENT_GROUP_OPTIONS.map((g) => (
                <option key={g.code} value={g.code}>
                  {g.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:border-[#4C499E] hover:bg-slate-50 hover:text-[#4C499E] disabled:opacity-50"
            >
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>
        {clientList.filter((c) => groupFilter === "ALL" || c.clientGroup === groupFilter).length === 0 ? (
          <p className="text-sm text-[#64748B]">No clients available yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  {isAdmin && (
                    <th className="py-3 pr-2 w-8">
                      <input
                        type="checkbox"
                        aria-label="Select all visible clients"
                        checked={(() => {
                          const visible = clientList.filter(
                            (c) =>
                              groupFilter === "ALL" || c.clientGroup === groupFilter
                          );
                          return (
                            visible.length > 0 &&
                            visible.every((c) => selectedClientIds.includes(c.id))
                          );
                        })()}
                        onChange={(e) => {
                          const visibleIds = clientList
                            .filter(
                              (c) =>
                                groupFilter === "ALL" ||
                                c.clientGroup === groupFilter
                            )
                            .map((c) => c.id);
                          setSelectedClientIds(
                            e.target.checked ? visibleIds : []
                          );
                        }}
                        className="h-4 w-4 rounded border-slate-300 text-[#4C499E]"
                      />
                    </th>
                  )}
                  <th className="py-3 pr-4">Client &amp; SOP Group</th>
                  <th className="py-3 px-4">Plan &amp; Workflow</th>
                  <th className="py-3 px-4">Cycle Windows</th>
                  <th className="py-3 px-4">State</th>
                  {isAdmin && <th className="py-3 pl-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clientList
                  .filter(
                    (c) => groupFilter === "ALL" || c.clientGroup === groupFilter
                  )
                  .map((c) => {
                  const tier = c.planTier ?? "MOMENTUM";
                  const tierMeta = PLAN_TIER_META[tier];
                  const clientStages = stagesByClient.get(c.id) ?? [];
                  const enabledCount = clientStages.filter((s) => s.isEnabled).length;
                  const groupMeta = getClientGroupMeta(c.clientGroup);
                  const w3Window = getWeek3HandoverWindow(c.startDate);

                  return (
                    <tr key={c.id} className="hover:bg-[#F8F9FC]/70">
                      {isAdmin && (
                        <td className="py-3.5 pr-2 align-top">
                          <input
                            type="checkbox"
                            aria-label={`Select ${c.name}`}
                            checked={selectedClientIds.includes(c.id)}
                            onChange={() => toggleClientSelection(c.id)}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-[#4C499E]"
                          />
                        </td>
                      )}
                      <td className="py-3.5 pr-4 font-semibold text-[#1E2433]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{c.name}</span>
                          {groupMeta && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${groupMeta.badgeStyle}`}
                            >
                              {groupMeta.label}
                              {c.slotCode
                                ? ` · ${c.slotCode === "S1_S2" ? "S1+S2" : c.slotCode}`
                                : ""}
                            </span>
                          )}
                          {c.isPortalVisible === false && (
                            <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              Portal Hidden
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-normal text-[#525B6E]">
                          Prod &amp; Sched: {c.timelineLabel}
                        </div>
                        {(() => {
                          const prep = getContentPrepCycleWindow(c.startDate, {
                            sundayExceptionAllowed: c.sundayExceptionAllowed,
                            holidayDates: c.holidayDates,
                            clientGroup: c.clientGroup,
                            rolloutWeekSlot: c.rolloutWeekSlot,
                          });
                          const prepLabel =
                            c.contentCycleStartDate && c.contentCycleEndDate
                              ? formatContentCycleRange(
                                  c.contentCycleStartDate,
                                  c.contentCycleEndDate
                                )
                              : prep?.label;
                          return prepLabel ? (
                            <div className="text-[11px] font-medium text-violet-700">
                              Content Cycle (T-1): {prepLabel}
                            </div>
                          ) : null;
                        })()}
                        {c.operationalFocus && (
                          <div className="text-[11px] font-normal text-[#64748B]">
                            {c.operationalFocus}
                          </div>
                        )}
                        {c.notes && (
                          <div className="text-xs font-normal text-[#64748B]">
                            {c.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-bold text-[#4C499E]">
                            {tierMeta.label}
                          </span>
                          <span className="rounded-full border border-slate-200 bg-[#F8F9FC] px-2.5 py-0.5 text-[11px] font-semibold text-[#525B6E]">
                            {enabledCount > 0
                              ? `${enabledCount} stages`
                              : c.workflowMode === "CUSTOM"
                                ? "Custom (blank)"
                                : "Not initialized"}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-[#64748B]">
                          {(() => {
                            const pol = resolveClientProductionPolicy(
                              tier,
                              c.productionPolicy
                            );
                            return `${tierMeta.deliverableRangeLabel} · ${pol.shootDaysPerMonth}d shoot (${pol.includedReels}R+${pol.includedPosters}P, ${pol.includedRevisionRounds} revs, ${pol.approvalWindowHours}h approval)`;
                          })()}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#525B6E]">
                        <div className="font-semibold text-[#1E2433]">
                          {formatContentCycleRange(
                            c.startDate,
                            c.endDate,
                            c.timelineLabel
                          )}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          {c.startDate || "—"} → {c.endDate || "—"}
                        </div>
                        {w3Window && (
                          <div className="mt-0.5 text-[11px] font-medium text-[#4C499E]">
                            Wk 3 Handover: {formatShortDateLabel(w3Window.startDate)} –{" "}
                            {formatShortDateLabel(w3Window.endDate)}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1">
                          <span
                            className={`w-fit inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                              c.isArchived
                                ? "border-slate-200 bg-slate-100 text-slate-600"
                                : c.cycleStatus === "CLOSED"
                                  ? "border-amber-200 bg-amber-50 text-amber-800"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {c.isArchived
                              ? "ARCHIVED"
                              : c.cycleStatus === "CLOSED"
                                ? "CLOSED OUT"
                                : "ACTIVE"}
                          </span>
                          {c.sundayExceptionAllowed && (
                            <span className="w-fit rounded-full border border-[#4C499E]/25 bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-semibold text-[#4C499E]">
                              Sun Exception
                            </span>
                          )}
                          {Array.isArray(c.holidayDates) && c.holidayDates.length > 0 && (
                            <span className="text-[10px] text-[#64748B]">
                              {c.holidayDates.length} holiday
                              {c.holidayDates.length === 1 ? "" : "s"}
                            </span>
                          )}
                        </div>
                      </td>
                      {isAdmin && (
                        <td className="py-3.5 pl-4 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-2">
                            {clientStages.length === 0 ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleInitializeStandardWorkflow(c)}
                                className="rounded-full bg-[#4C499E] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#3F3C87] disabled:opacity-50"
                              >
                                Init Workflow
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  setWorkflowClientId((prev) =>
                                    prev === c.id ? null : c.id
                                  )
                                }
                                className="rounded-full border border-[#4C499E]/30 bg-[#EEF2FF] px-3 py-1.5 text-xs font-semibold text-[#4C499E] transition hover:bg-[#4C499E] hover:text-white disabled:opacity-50"
                              >
                                Stages
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openEditClientCycle(c)}
                              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#4C499E] transition hover:border-[#4C499E] disabled:opacity-50"
                            >
                              Cycle
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggleArchive(c)}
                              className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:border-[#4C499E] hover:text-[#4C499E] disabled:opacity-50"
                            >
                              {c.isArchived ? "Unarchive" : "Archive"}
                            </button>
                            {confirmDeleteClientId === c.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleDeleteClient(c)}
                                  className="rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setConfirmDeleteClientId(null)}
                                  className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:bg-slate-100 disabled:opacity-50"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmDeleteClientId(c.id)}
                                className="rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isAdmin && editingClientId !== null && (
        <form
          onSubmit={handleSaveClientCycle}
          className="rounded-2xl border border-[#D8BE18] bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)] space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#9A6B00]">
                Two-Phase Cycle &amp; SOP Configuration
              </p>
              <h3 className="text-lg font-bold text-[#1E2433]">
                Edit Production &amp; Scheduling Cycle:{" "}
                {clientList.find((c) => c.id === editingClientId)?.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setEditingClientId(null)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-[#525B6E] hover:border-[#4C499E]"
            >
              Close
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Client Name (Admin-Only Edit)
              </label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Plan Tier
              </label>
              <select
                value={editPlanTier}
                onChange={(e) => {
                  const nextTier = e.target.value as ClientPlanTier;
                  setEditPlanTier(nextTier);
                  if (nextTier === "GROWTH") {
                    setEditSlotCode("S1_S2");
                  } else if (nextTier === "MOMENTUM" && editSlotCode !== "S2") {
                    setEditSlotCode("S1");
                  } else if (nextTier === "AUTHORITY" || nextTier === "CUSTOM") {
                    setEditSlotCode("");
                  }
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              >
                <option value="MOMENTUM">Momentum</option>
                <option value="GROWTH">Growth (S1+S2 Contiguous)</option>
                <option value="AUTHORITY">Authority</option>
                <option value="CUSTOM">Custom</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Production &amp; Scheduling Label
              </label>
              <input
                type="text"
                required
                value={editTimelineLabel}
                onChange={(e) => setEditTimelineLabel(e.target.value)}
                placeholder="e.g., 14 Dec - 10 Jan"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Production &amp; Scheduling Start (Monday)
              </label>
              <div className="mt-1.5 flex gap-1.5">
                <input
                  type="date"
                  value={editStartDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditStartDate(val);
                    if (val && isMondayYmd(val)) {
                      const derived = getContentCycleEndDate(val);
                      if (derived) setEditEndDate(derived);
                    }
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
                />
                {editStartDate && !isMondayYmd(editStartDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      const snapped = getNextMondayYmd(editStartDate);
                      setEditStartDate(snapped);
                      const derived = getContentCycleEndDate(snapped);
                      if (derived) setEditEndDate(derived);
                    }}
                    className="shrink-0 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800"
                  >
                    Snap Mon
                  </button>
                )}
              </div>
              {editStartDate && !isMondayYmd(editStartDate) && (
                <p className="mt-1 text-[11px] font-semibold text-rose-600">
                  Must be Monday ({getNextMondayYmd(editStartDate)})
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                End Date (Week 4 Sun · 28d boundary)
              </label>
              <input
                type="date"
                value={editEndDate}
                onChange={(e) => setEditEndDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              />
            </div>
          </div>

          <div className="grid gap-3 rounded-xl border border-slate-200 bg-[#F8F9FC] p-3.5 sm:grid-cols-2">
            <label className="flex items-start gap-2 text-xs text-[#1E2433]">
              <input
                type="checkbox"
                checked={editSundayExceptionAllowed}
                onChange={(e) => setEditSundayExceptionAllowed(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-[#4C499E]"
              />
              <span>
                <strong>Sunday Operational Exception</strong>
                <span className="block text-[11px] text-[#64748B]">
                  Allow operational scheduling on Sundays when explicitly approved.
                </span>
              </span>
            </label>
            <div>
              <label className="block text-[11px] font-semibold text-[#525B6E]">
                Holiday Dates (YYYY-MM-DD, comma-separated)
              </label>
              <input
                type="text"
                value={editHolidayDatesInput}
                onChange={(e) => setEditHolidayDatesInput(e.target.value)}
                placeholder="2027-01-26, 2027-02-01"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            {editSundayExceptionAllowed && (
              <div className="sm:col-span-2">
                <input
                  type="text"
                  value={editSundayExceptionNote}
                  onChange={(e) => setEditSundayExceptionNote(e.target.value)}
                  placeholder="Sunday exception documentation..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                SOP Client Group
              </label>
              <select
                value={editClientGroup}
                onChange={(e) => {
                  const val = e.target.value;
                  setEditClientGroup(val);
                  const meta = getClientGroupMeta(val);
                  if (meta) setEditOperationalFocus(meta.defaultFocus);
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              >
                <option value="">No Group Tag</option>
                {CLIENT_GROUP_OPTIONS.map((g) => (
                  <option key={g.code} value={g.code}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Slot Allocation
              </label>
              <select
                value={editSlotCode}
                onChange={(e) => setEditSlotCode(e.target.value as SlotCode | "")}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              >
                <option value="">Unassigned / Standard</option>
                <option value="S1">S1 (T-1: Tue / Thu / Fri)</option>
                <option value="S2">S2 (T-1: Thu / Fri / Sat)</option>
                <option value="S1_S2">S1 + S2 (Growth Contiguous)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Operational Focus
              </label>
              <input
                type="text"
                value={editOperationalFocus}
                onChange={(e) => setEditOperationalFocus(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              />
            </div>
          </div>

          <div className="grid gap-3 rounded-xl border border-[#4C499E]/20 bg-[#EEF2FF]/40 p-3.5 sm:grid-cols-2">
            <label className="flex items-start gap-2 text-xs text-[#1E2433]">
              <input
                type="checkbox"
                checked={editIsPortalVisible}
                onChange={(e) => setEditIsPortalVisible(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-[#4C499E]"
              />
              <span>
                <strong>Client Portal Visible</strong>
                <span className="block text-[11px] text-[#525B6E]">
                  Allow linked End Client account to view this workspace&apos;s Production &amp; Scheduling Cycle (Piece-Work stays strictly hidden).
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-xs text-[#1E2433]">
              <input
                type="checkbox"
                checked={applyPortalVisibilityToTasks}
                onChange={(e) =>
                  setApplyPortalVisibilityToTasks(e.target.checked)
                }
                className="mt-0.5 rounded border-slate-300 text-[#4C499E]"
              />
              <span>
                <strong>Sync Visibility Flag to Existing Non-Piece-Work Tasks</strong>
                <span className="block text-[11px] text-[#525B6E]">
                  Applies in place to existing deliverables without deleting or recreating tasks.
                </span>
              </span>
            </label>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-[#525B6E]">
                Notes
              </label>
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="grid gap-3 rounded-xl border border-slate-200 bg-[#F8F9FC] p-3.5 sm:grid-cols-4">
            <div>
              <label className="block text-[11px] font-semibold text-[#525B6E]">
                Shoot Days / Month
              </label>
              <input
                type="number"
                min={0}
                value={editPolicy.shootDaysPerMonth}
                onChange={(e) =>
                  setEditPolicy((p) => ({
                    ...p,
                    shootDaysPerMonth: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#525B6E]">
                Included Reels / Posters
              </label>
              <div className="mt-1 flex gap-1.5">
                <input
                  type="number"
                  min={0}
                  aria-label="Included Reels"
                  value={editPolicy.includedReels}
                  onChange={(e) =>
                    setEditPolicy((p) => ({
                      ...p,
                      includedReels: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
                />
                <input
                  type="number"
                  min={0}
                  aria-label="Included Posters"
                  value={editPolicy.includedPosters}
                  onChange={(e) =>
                    setEditPolicy((p) => ({
                      ...p,
                      includedPosters: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#525B6E]">
                Review Rounds Limit
              </label>
              <input
                type="number"
                min={1}
                value={editPolicy.includedRevisionRounds}
                onChange={(e) =>
                  setEditPolicy((p) => ({
                    ...p,
                    includedRevisionRounds: Math.max(1, Number(e.target.value) || 2),
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#525B6E]">
                Approval Window (Hours)
              </label>
              <input
                type="number"
                min={1}
                value={editPolicy.approvalWindowHours}
                onChange={(e) =>
                  setEditPolicy((p) => ({
                    ...p,
                    approvalWindowHours: Math.max(1, Number(e.target.value) || 24),
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            {editStartDate && editEndDate && (
              <button
                type="button"
                onClick={() =>
                  setEditTimelineLabel(
                    formatContentCycleRange(editStartDate, editEndDate)
                  )
                }
                className="rounded-full border border-[#4C499E]/30 bg-[#EEF2FF] px-3.5 py-2 text-xs font-semibold text-[#4C499E]"
              >
                Sync Label From Dates
              </button>
            )}
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-[#4C499E] px-5 py-2 text-xs font-bold text-white hover:bg-[#3F3C87] disabled:opacity-50"
            >
              Save Cycle Settings
            </button>
          </div>

          <div className="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2">
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
                Week 4 Saturday · Cycle Closeout
              </p>
              <input
                type="text"
                value={closeoutNotes}
                onChange={(e) => setCloseoutNotes(e.target.value)}
                placeholder="Outstanding items / carry-over accounting note..."
                className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
              {closeoutRequiresAck ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 space-y-2">
                  <p className="font-semibold">
                    {closeoutRequiresAck.unfinishedCount} unfinished / open task(s) remain in this cycle. Add accounting notes and confirm closeout.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleCloseoutCycle(true)}
                      className="rounded-full bg-rose-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-rose-700"
                    >
                      Acknowledge &amp; Close Out Cycle
                    </button>
                    <button
                      type="button"
                      onClick={() => setCloseoutRequiresAck(null)}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleCloseoutCycle(false)}
                  className="rounded-full border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  Close Out Current Cycle
                </button>
              )}
            </div>

            <div className="rounded-xl border border-[#4C499E]/25 bg-[#EEF2FF]/60 p-3.5 space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
                Activate Next Production &amp; Scheduling Cycle (+ T-1 Wk Content Cycle)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={nextCycleStartDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNextCycleStartDate(val);
                    if (val && isMondayYmd(val)) {
                      const end = getContentCycleEndDate(val);
                      if (end) setNextCycleLabel(formatContentCycleRange(val, end));
                    }
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={nextCycleLabel}
                  onChange={(e) => setNextCycleLabel(e.target.value)}
                  placeholder="Cycle label"
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#1E2433]">
                  <input
                    type="checkbox"
                    checked={nextCycleStarterTasks}
                    onChange={(e) => setNextCycleStarterTasks(e.target.checked)}
                    className="rounded border-slate-300 text-[#4C499E]"
                  />
                  Generate rolling wave starter tasks
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleActivateNewCycle}
                  className="rounded-full bg-[#4C499E] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#3F3C87] disabled:opacity-50"
                >
                  Activate Next Cycle
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {isAdmin && activeWorkflowClient && (
        <div className="rounded-2xl border border-[#4C499E]/30 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
                Workflow Stages Configuration
              </p>
              <h3 className="text-lg font-bold text-[#1E2433]">
                {activeWorkflowClient.name} ({activeWorkflowClient.planTier ?? "MOMENTUM"})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setWorkflowClientId(null)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-[#525B6E] hover:border-[#4C499E]"
            >
              Close
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {activeWorkflowStages.map((stage) => (
              <button
                key={stage.id}
                type="button"
                disabled={busy}
                onClick={() => handleToggleStage(activeWorkflowClient.id, stage)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  stage.isEnabled
                    ? "border-[#4C499E] bg-[#4C499E] text-white"
                    : "border-slate-200 bg-slate-100 text-slate-500 line-through"
                }`}
              >
                {stage.sortOrder}. {stage.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <input
              type="text"
              value={newCustomStageLabel}
              onChange={(e) => setNewCustomStageLabel(e.target.value)}
              placeholder="Add custom stage label..."
              className="flex-1 min-w-[220px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
            />
            <button
              type="button"
              disabled={busy || !newCustomStageLabel.trim()}
              onClick={() =>
                handleAddStageToClient(
                  activeWorkflowClient.id,
                  newCustomStageLabel
                )
              }
              className="rounded-full bg-[#FACC15] px-4 py-2 text-xs font-bold text-[#1E293B] hover:bg-[#EAB308] disabled:opacity-50"
            >
              + Add Custom Stage
            </button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        <h2 className="mb-4 text-lg font-bold text-[#1E2433]">
          Active Assignments
        </h2>
        {assignmentList.length === 0 ? (
          <p className="text-sm text-[#64748B]">No assignments recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  <th className="py-3 pr-4">Client</th>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Role</th>
                  {isAdmin && <th className="py-3 pl-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignmentList.map((a) => (
                  <tr key={a.id} className="hover:bg-[#F8F9FC]/70">
                    <td className="py-3.5 pr-4 font-semibold text-[#1E2433]">
                      {a.clientName}
                    </td>
                    <td className="py-3.5 px-4 text-[#525B6E]">{a.username}</td>
                    <td className="py-3.5 px-4">
                      <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-semibold text-[#4C499E]">
                        {a.userRole}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="py-3.5 pl-4 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRemoveAssignment(a.id)}
                          className="rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                        >
                          Remove
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isAdmin && bulkClientDeletePreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Bulk Hard Delete Clients"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-xl rounded-2xl border border-rose-200 bg-white p-6 shadow-2xl space-y-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-rose-600">
                Permanent Bulk Hard Delete
              </p>
              <h3 className="mt-1 text-lg font-bold text-[#1E2433]">
                Confirm Hard Deletion of{" "}
                {bulkClientDeletePreview.totals.clients} Client(s)
              </h3>
              <p className="mt-1 text-xs text-[#525B6E]">
                This action permanently deletes the selected client workspaces and cascades all child records:
              </p>
            </div>

            <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-[#F8F9FC] p-3 space-y-2">
              {bulkClientDeletePreview.clients.map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <p className="font-bold text-[#1E2433]">
                    {c.name}{" "}
                    <span className="font-normal text-[#64748B]">
                      ({c.planTier} · {c.timelineLabel})
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#525B6E]">
                    Cascades: {c.cascadedCounts.tasks} task(s),{" "}
                    {c.cascadedCounts.monthlyPlans} plan(s),{" "}
                    {c.cascadedCounts.contentItems} content item(s),{" "}
                    {c.cascadedCounts.workflowStages} stage(s),{" "}
                    {c.cascadedCounts.assignments} assignment(s),{" "}
                    {c.cascadedCounts.portalUsersRevoked} portal user(s) revoked
                  </p>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
              Total impact: {bulkClientDeletePreview.totals.clients} client(s),{" "}
              {bulkClientDeletePreview.totals.tasks} tasks,{" "}
              {bulkClientDeletePreview.totals.monthlyPlans} monthly plans,{" "}
              {bulkClientDeletePreview.totals.portalUsersRevoked} portal accounts revoked.
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setBulkClientDeletePreview(null)}
                className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#525B6E] hover:bg-slate-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={confirmBulkDeleteClients}
                className="rounded-full bg-rose-600 px-5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {busy ? "Deleting..." : "Confirm Hard Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
