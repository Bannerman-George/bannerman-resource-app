"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { SessionRole } from "@/lib/auth";
import {
  CLIENT_GROUP_OPTIONS,
  formatContentCycleRange,
  formatShortDateLabel,
  getClientGroupMeta,
  getDefaultProductionPolicy,
  getWeek3HandoverWindow,
  PLAN_TIER_META,
  resolveClientProductionPolicy,
  STANDARD_WORKFLOW_STAGES,
  type ClientPlanTier,
  type ClientProductionPolicy,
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
  clientGroup?: string | null;
  operationalFocus?: string | null;
  productionPolicy?: ClientProductionPolicy | null;
  startDate: string | null;
  endDate: string | null;
  notes: string | null;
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
  const [operationalFocus, setOperationalFocus] = useState<string>(
    CLIENT_GROUP_OPTIONS[0].defaultFocus
  );
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [notes, setNotes] = useState("");
  const [onboardingPolicy, setOnboardingPolicy] =
    useState<ClientProductionPolicy>(() =>
      getDefaultProductionPolicy("MOMENTUM")
    );
  const [showOnboardingPolicy, setShowOnboardingPolicy] = useState(false);
  const [onboardingAssigneeId, setOnboardingAssigneeId] = useState<string>("");
  const [createStarterTasks, setCreateStarterTasks] = useState<boolean>(false);
  const [groupFilter, setGroupFilter] = useState<string>("ALL");

  // Edit Content Month & SOP Group inline drawer
  const [editingClientId, setEditingClientId] = useState<number | null>(null);
  const [editTimelineLabel, setEditTimelineLabel] = useState("");
  const [editStartDate, setEditStartDate] = useState("");
  const [editEndDate, setEditEndDate] = useState("");
  const [editClientGroup, setEditClientGroup] = useState("");
  const [editOperationalFocus, setEditOperationalFocus] = useState("");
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

  async function handleCreateClient(e: React.FormEvent) {
    e.preventDefault();
    const resolvedLabel =
      timelineLabel.trim() ||
      (startDate && endDate ? formatContentCycleRange(startDate, endDate) : "");
    if (!name.trim() || !resolvedLabel) return;

    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          timelineLabel: resolvedLabel,
          planTier,
          workflowMode: planTier === "CUSTOM" ? "CUSTOM" : "STANDARD_8_STAGE",
          rolloutWeekSlot,
          clientGroup: clientGroup || null,
          operationalFocus: operationalFocus.trim() || null,
          productionPolicy: onboardingPolicy,
          startDate: startDate || null,
          endDate: endDate || null,
          notes: notes.trim() || null,
          assignedUserId: onboardingAssigneeId
            ? Number(onboardingAssigneeId)
            : null,
          initializeWorkflow: true,
          createStarterTasks,
          selectedStandardStages:
            planTier === "CUSTOM" ? selectedStandardStages : undefined,
          customStages: planTier === "CUSTOM" ? customStagesInput : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({
          type: "error",
          text: data.error || "Failed to create client.",
        });
        return;
      }

      setClientList((prev) => [...prev, data.client]);
      if (Array.isArray(data.stages)) {
        setStagesList((prev) => [...prev, ...data.stages]);
      }
      if (!effectiveSelectedClientId) setSelectedClientId(data.client.id);
      setName("");
      setTimelineLabel("");
      setStartDate("");
      setEndDate("");
      setNotes("");
      setOnboardingAssigneeId("");
      setCreateStarterTasks(false);
      setCustomStagesInput([]);
      setMessage({
        type: "success",
        text: `Onboarded "${data.client.name}" (${PLAN_TIER_META[planTier].label}).`,
      });
      await fetchLatestData();
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "Network error creating client." });
    } finally {
      setBusy(false);
    }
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

  async function handleAssignUser(e: React.FormEvent) {
    e.preventDefault();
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
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "error", text: data.error || "Assignment failed." });
        return;
      }

      await fetchLatestData();
      setMessage({ type: "success", text: "User assigned to client." });
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "Network error assigning user." });
    } finally {
      setBusy(false);
    }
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
    setEditTimelineLabel(c.timelineLabel);
    setEditStartDate(c.startDate ? String(c.startDate).slice(0, 10) : "");
    setEditEndDate(c.endDate ? String(c.endDate).slice(0, 10) : "");
    setEditClientGroup(c.clientGroup ?? "");
    setEditOperationalFocus(c.operationalFocus ?? "");
    setEditPolicy(
      resolveClientProductionPolicy(c.planTier, c.productionPolicy)
    );
  }

  async function handleSaveClientCycle(e: React.FormEvent) {
    e.preventDefault();
    if (!editingClientId) return;
    setBusy(true);
    setMessage(null);
    try {
      const resolvedLabel =
        editTimelineLabel.trim() ||
        (editStartDate && editEndDate
          ? formatContentCycleRange(editStartDate, editEndDate)
          : "");
      const res = await fetch(`/api/clients/${editingClientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          timelineLabel: resolvedLabel,
          startDate: editStartDate || null,
          endDate: editEndDate || null,
          clientGroup: editClientGroup || null,
          operationalFocus: editOperationalFocus.trim() || null,
          productionPolicy: editPolicy,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({
          type: "error",
          text: data.error || "Failed to update client cycle.",
        });
        return;
      }
      setClientList((prev) =>
        prev.map((c) => (c.id === editingClientId ? data.client : c))
      );
      setEditingClientId(null);
      setMessage({
        type: "success",
        text: `Updated Content Month & SOP focus for "${data.client.name}".`,
      });
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "Network error updating client." });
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
                  Content Month / Campaign Label
                </label>
                <div className="mt-1.5 flex gap-1.5">
                  <input
                    type="text"
                    required={!startDate || !endDate}
                    value={timelineLabel}
                    onChange={(e) => setTimelineLabel(e.target.value)}
                    placeholder="e.g., 15 Nov - 12 Dec"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                  />
                  {startDate && endDate && (
                    <button
                      type="button"
                      onClick={() =>
                        setTimelineLabel(
                          formatContentCycleRange(startDate, endDate)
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

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  SOP Client Group
                </label>
                <select
                  value={clientGroup}
                  onChange={(e) => {
                    const nextCode = e.target.value;
                    setClientGroup(nextCode);
                    const meta = getClientGroupMeta(nextCode);
                    if (meta) {
                      setOperationalFocus(meta.defaultFocus);
                    }
                  }}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                >
                  <option value="">No Group Tag</option>
                  {CLIENT_GROUP_OPTIONS.map((g) => (
                    <option key={g.code} value={g.code}>
                      {g.label} — {g.defaultFocus}
                    </option>
                  ))}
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
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Plan Tier
                </label>
                <select
                  value={planTier}
                  onChange={(e) => {
                    const nextTier = e.target.value as ClientPlanTier;
                    setPlanTier(nextTier);
                    setOnboardingPolicy(getDefaultProductionPolicy(nextTier));
                  }}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                >
                  <option value="MOMENTUM">Momentum (Presence · 4–5)</option>
                  <option value="GROWTH">Growth (Performance · 6–8)</option>
                  <option value="AUTHORITY">Authority (Perception · 8+)</option>
                  <option value="CUSTOM">Custom (Event / Flexible)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Rollout Week Anchor
                </label>
                <select
                  value={rolloutWeekSlot}
                  onChange={(e) => setRolloutWeekSlot(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                >
                  <option value={1}>Week 1 (Sat rollout)</option>
                  <option value={2}>Week 2 (Sun rollout)</option>
                  <option value={3}>Week 3 (Mon rollout)</option>
                  <option value={4}>Week 4 (Tue rollout)</option>
                </select>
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
                  {activeUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.username} ({u.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>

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
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Content Month Start Date
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#525B6E]">
                  Content Month End Date
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                />
              </div>
            </div>
            {startDate && (
              <p className="text-[11px] font-medium text-[#4C499E]">
                Cross-month Content Cycle:{" "}
                <strong>
                  {endDate
                    ? formatContentCycleRange(startDate, endDate)
                    : `Starts ${formatShortDateLabel(startDate)}`}
                </strong>{" "}
                · Week 3 Performance Report &amp; Plan Handover:{" "}
                <strong>
                  {(() => {
                    const w3 = getWeek3HandoverWindow(startDate);
                    return w3
                      ? `${formatShortDateLabel(w3.startDate)} – ${formatShortDateLabel(w3.endDate)}`
                      : "";
                  })()}
                </strong>
              </p>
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
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#525B6E]">
                <input
                  type="checkbox"
                  checked={createStarterTasks}
                  onChange={(e) => setCreateStarterTasks(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#4C499E] focus:ring-[#4C499E]"
                />
                Create initial starter tasks for enabled workflow stages
              </label>

              <button
                type="submit"
                disabled={busy}
                className="rounded-full bg-[#4C499E] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#3F3C87] disabled:opacity-50"
              >
                Create &amp; Onboard Client
              </button>
            </div>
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
                  {activeUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.username} ({u.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={busy || clientList.length === 0 || activeUsers.length === 0}
              className="w-fit rounded-full bg-[#FACC15] px-5 py-2.5 text-sm font-bold text-[#1E293B] shadow-xs transition hover:bg-[#EAB308] disabled:opacity-50"
            >
              Assign to Client
            </button>
          </form>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-[#1E2433]">
            {isAdmin ? "All Clients" : "Assigned Clients"}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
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
                  <th className="py-3 pr-4">Client &amp; SOP Group</th>
                  <th className="py-3 px-4">Plan &amp; Workflow</th>
                  <th className="py-3 px-4">Content Month Window</th>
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
                      <td className="py-3.5 pr-4 font-semibold text-[#1E2433]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{c.name}</span>
                          {groupMeta && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${groupMeta.badgeStyle}`}
                            >
                              {groupMeta.label}
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-normal text-[#525B6E]">
                          {c.timelineLabel}
                        </div>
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
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            c.isArchived
                              ? "border-slate-200 bg-slate-100 text-slate-600"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {c.isArchived ? "ARCHIVED" : "ACTIVE"}
                        </span>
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
                Content Month &amp; SOP Configuration
              </p>
              <h3 className="text-lg font-bold text-[#1E2433]">
                Edit Cycle:{" "}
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

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Content Month Label
              </label>
              <input
                type="text"
                required
                value={editTimelineLabel}
                onChange={(e) => setEditTimelineLabel(e.target.value)}
                placeholder="e.g., 15 Nov - 12 Dec"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Content Month Start Date
              </label>
              <input
                type="date"
                value={editStartDate}
                onChange={(e) => setEditStartDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#525B6E]">
                Content Month End Date
              </label>
              <input
                type="date"
                value={editEndDate}
                onChange={(e) => setEditEndDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4C499E]"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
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
    </div>
  );
}
