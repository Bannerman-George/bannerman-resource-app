"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  formatContentCycleRange,
  formatShortDateLabel,
  getClientGroupMeta,
  getContentPrepCycleWindow,
  getEmployeeRoleScopeMeta,
  getWeek3HandoverWindow,
  OPERATIONAL_TRACKS,
  SOP_WEEKLY_CADENCE,
  type EmployeeRoleScope,
  type ReminderStage,
  type WaveType,
} from "@/lib/content-rollout";

interface StatusUpdateItem {
  id: number;
  taskId: number;
  taskTitle: string;
  submittedByUsername: string;
  proposedStatus:
    | "HAVENT_INITIATED"
    | "IN_PROGRESS"
    | "PENDING"
    | "SENT_FOR_REVIEW"
    | "IN_REVIEW"
    | "COMPLETE";
  remarks: string;
  reviewStatus: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
  adminRemarks: string | null;
}

interface IssueItem {
  id: number;
  clientId: number;
  clientName: string;
  taskId: number | null;
  taskTitle: string | null;
  raisedByUsername: string;
  title: string;
  remarks: string;
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  resolutionRemarks: string | null;
}

interface HandoverItem {
  id: number;
  taskId: number;
  taskTitle: string;
  requestedByUsername: string;
  targetUsername: string | null;
  remarks: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  decisionRemarks: string | null;
}

interface TaskOption {
  id: number;
  title: string;
  clientName: string;
  finalOutStatus?: string;
  finalOutAssetUrl?: string | null;
  stageKey?: string | null;
  assignedUserId?: number | null;
  requiredRole?: string | null;
  prerequisiteTaskId?: number | null;
  autoAssignmentNote?: string | null;
  approvalDueAt?: string | null;
  approvalDueDate?: string | null;
  followUpCount?: number;
  isAdminVerified?: boolean;
  exceptionStatus?: string | null;
  delayAttribution?: string | null;
  isAtRisk?: boolean;
  versionNumber?: number;
  reminderStage?: string | null;
  activityLog?: Array<{ action: string }>;
}

interface ClientSummaryOption {
  id: number;
  name: string;
  planTier?: "MOMENTUM" | "GROWTH" | "AUTHORITY" | "CUSTOM";
  timelineLabel?: string;
  startDate?: string | null;
  endDate?: string | null;
  clientGroup?: string | null;
  rolloutWeekSlot?: number | null;
  slotCode?: string | null;
  operationalFocus?: string | null;
  cycleStatus?: string | null;
}

interface MonthlyPlanSummary {
  id: number;
  clientId: number;
  clientName: string;
  targetYear: number;
  targetMonth: number;
  approvalAnchorDate: string;
  planTierSnapshot: string;
  waveType?: WaveType | null;
  weekNumber?: number | null;
  isAdminVerified?: boolean;
  versionNumber?: number;
  reminderStage?: ReminderStage | null;
  writtenClientExceptionNote?: string | null;
  status: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "CHANGES_REQUESTED";
  overviewNotes: string | null;
  clientFeedback: string | null;
  approvedAt: string | null;
  approvalDueAt: string | null;
  followUpCount: number;
  revisionCount: number;
  noResponseAdvancedAt: string | null;
}

interface OperationsPanelProps {
  initialUpdates: StatusUpdateItem[];
  initialIssues: IssueItem[];
  initialHandovers: HandoverItem[];
  clients: ClientSummaryOption[];
  tasks: TaskOption[];
  activeUsers: {
    id: number;
    username: string;
    staffTrack?: string | null;
    roleScopes?: EmployeeRoleScope[] | null;
    weeklyCapacityHours?: number;
  }[];
  isAdmin: boolean;
}

export function OperationsPanel({
  initialUpdates,
  initialIssues,
  initialHandovers,
  clients,
  tasks,
  activeUsers,
  isAdmin,
}: OperationsPanelProps) {
  const router = useRouter();
  const [prevUpdates, setPrevUpdates] = useState(initialUpdates);
  const [prevIssues, setPrevIssues] = useState(initialIssues);
  const [prevHandovers, setPrevHandovers] = useState(initialHandovers);
  const [prevTasks, setPrevTasks] = useState(tasks);
  const [updates, setUpdates] = useState<StatusUpdateItem[]>(initialUpdates);
  const [issueList, setIssueList] = useState<IssueItem[]>(initialIssues);
  const [handovers, setHandovers] = useState<HandoverItem[]>(initialHandovers);
  const [taskList, setTaskList] = useState<TaskOption[]>(tasks);
  const [finalOutRemarkByTask, setFinalOutRemarkByTask] = useState<
    Record<number, string>
  >({});
  const [finalOutReminderByTask, setFinalOutReminderByTask] = useState<
    Record<number, ReminderStage>
  >({});
  const [planActionNoteByPlan, setPlanActionNoteByPlan] = useState<
    Record<number, string>
  >({});
  const [planReminderByPlan, setPlanReminderByPlan] = useState<
    Record<number, ReminderStage>
  >({});
  const [planWaveType, setPlanWaveType] = useState<WaveType>("WAVE_1");
  const [todayYmd] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [schedulerSnapshot, setSchedulerSnapshot] = useState<{
    preview: {
      assignments: Array<{
        taskId: number;
        clientName: string;
        title: string;
        requiredRole: string;
        assignedUsername: string;
        utilizationAfterPct: number;
        weekStart: string;
      }>;
      conflicts: Array<{
        taskId: number;
        clientName: string;
        title: string;
        requiredRole: string;
        reason: string;
        recommendedAction: string;
      }>;
      staffUtilization: Array<{
        userId: number;
        username: string;
        roleScopes: string[];
        weeklyCapacityHours: number;
        weekStart: string;
        assignedHours: number;
        utilizationPct: number;
        taskCount: number;
      }>;
    };
    conflictAndBlockedTasks: Array<{
      taskId: number;
      clientName: string;
      title: string;
      requiredRole: string;
      exceptionStatus: string | null;
      autoAssignmentNote: string | null;
      assignedUserId: number | null;
    }>;
  } | null>(null);
  const [showSopGuide, setShowSopGuide] = useState(false);
  const [monthlyPlans, setMonthlyPlans] = useState<MonthlyPlanSummary[]>([]);
  const [planClientId, setPlanClientId] = useState<number>(clients[0]?.id ?? 0);
  const [planTargetYm, setPlanTargetYm] = useState<string>(() => {
    const now = new Date();
    const nextM = now.getUTCMonth() + 2;
    const nextY = nextM > 12 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
    const normM = nextM > 12 ? 1 : nextM;
    return `${nextY}-${String(normM).padStart(2, "0")}`;
  });
  const [planOverviewNotes, setPlanOverviewNotes] = useState("");
  const [planItemTitle, setPlanItemTitle] = useState("");
  const [planItemWeek, setPlanItemWeek] = useState<number>(1);
  const [planItemChannel, setPlanItemChannel] = useState("Instagram");
  const [planItemFormat, setPlanItemFormat] = useState("Reel");

  if (prevUpdates !== initialUpdates) {
    setPrevUpdates(initialUpdates);
    setUpdates(initialUpdates);
  }
  if (prevIssues !== initialIssues) {
    setPrevIssues(initialIssues);
    setIssueList(initialIssues);
  }
  if (prevHandovers !== initialHandovers) {
    setPrevHandovers(initialHandovers);
    setHandovers(initialHandovers);
  }
  if (prevTasks !== tasks) {
    setPrevTasks(tasks);
    setTaskList(tasks);
  }

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const [uRes, iRes, hRes, tRes, mpRes, schRes] = await Promise.all([
          fetch("/api/status-updates", { cache: "no-store" }),
          fetch("/api/issues", { cache: "no-store" }),
          fetch("/api/handovers", { cache: "no-store" }),
          fetch("/api/tasks", { cache: "no-store" }),
          fetch("/api/monthly-plans", { cache: "no-store" }),
          isAdmin
            ? fetch("/api/scheduler", { cache: "no-store" })
            : Promise.resolve(null),
        ]);
        if (!active) return;
        if (uRes.ok) {
          const data = await uRes.json();
          if (active && Array.isArray(data.statusUpdates)) {
            setUpdates(data.statusUpdates);
          }
        }
        if (iRes.ok) {
          const data = await iRes.json();
          if (active && Array.isArray(data.issues)) {
            setIssueList(data.issues);
          }
        }
        if (hRes.ok) {
          const data = await hRes.json();
          if (active && Array.isArray(data.handovers)) {
            setHandovers(data.handovers);
          }
        }
        if (tRes.ok) {
          const data = await tRes.json();
          if (active && Array.isArray(data.tasks)) {
            setTaskList(data.tasks);
          }
        }
        if (mpRes.ok) {
          const data = await mpRes.json();
          if (active && Array.isArray(data.plans)) {
            setMonthlyPlans(data.plans);
          }
        }
        if (schRes && schRes.ok) {
          const data = await schRes.json();
          if (active && data.preview) {
            setSchedulerSnapshot(data);
          }
        }
      } catch {
        // Keep current list on transient error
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

  async function triggerOperationsScheduler(
    action: "AUTO_ASSIGN_PENDING" | "SYNC_HANDOFFS"
  ) {
    if (!isAdmin) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/scheduler", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "APPLY", action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Scheduler action failed." });
        return;
      }
      const snapRes = await fetch("/api/scheduler", { cache: "no-store" });
      if (snapRes.ok) {
        setSchedulerSnapshot(await snapRes.json());
      }
      setNotice({
        type: "success",
        text:
          action === "SYNC_HANDOFFS"
            ? `Synced downstream handoffs (${(data.handoffs ?? []).length} updates).`
            : `Auto-scheduler applied ${(data.assignments ?? []).length} assignments (${(data.conflicts ?? []).length} conflicts escalated).`,
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  // Status update form state
  const [suTaskId, setSuTaskId] = useState<number>(tasks[0]?.id ?? 0);
  const [suProposed, setSuProposed] =
    useState<StatusUpdateItem["proposedStatus"]>("IN_REVIEW");
  const [suRemarks, setSuRemarks] = useState("");

  // Issue form state
  const [issClientId, setIssClientId] = useState<number>(clients[0]?.id ?? 0);
  const [issTaskId, setIssTaskId] = useState<string>("");
  const [issTitle, setIssTitle] = useState("");
  const [issRemarks, setIssRemarks] = useState("");

  // Handover form state
  const [hoTaskId, setHoTaskId] = useState<number>(tasks[0]?.id ?? 0);
  const [hoTargetUserId, setHoTargetUserId] = useState<string>("");
  const [hoRemarks, setHoRemarks] = useState("");

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function submitStatusUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!suTaskId || !suRemarks.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/status-updates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId: suTaskId,
          proposedStatus: suProposed,
          remarks: suRemarks.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Failed to submit update." });
        return;
      }
      const taskTitle =
        tasks.find((t) => t.id === suTaskId)?.title ?? `Task #${suTaskId}`;
      setUpdates((prev) => [
        {
          id: data.statusUpdate.id,
          taskId: suTaskId,
          taskTitle,
          submittedByUsername: "You",
          proposedStatus: suProposed,
          remarks: suRemarks.trim(),
          reviewStatus: "PENDING_REVIEW",
          adminRemarks: null,
        },
        ...prev,
      ]);
      setSuRemarks("");
      setNotice({ type: "success", text: "Status update submitted for review." });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function reviewStatusUpdate(
    id: number,
    reviewStatus: "APPROVED" | "REJECTED"
  ) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/status-updates/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reviewStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Review failed." });
        return;
      }
      setUpdates((prev) =>
        prev.map((u) => (u.id === id ? { ...u, reviewStatus } : u))
      );
      setNotice({ type: "success", text: `Status update ${reviewStatus}.` });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function submitIssue(e: React.FormEvent) {
    e.preventDefault();
    if (!issClientId || !issTitle.trim() || !issRemarks.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: issClientId,
          taskId: issTaskId ? Number(issTaskId) : null,
          title: issTitle.trim(),
          remarks: issRemarks.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Failed to log issue." });
        return;
      }
      const clientName =
        clients.find((c) => c.id === issClientId)?.name ?? `Client #${issClientId}`;
      const taskTitle = issTaskId
        ? tasks.find((t) => t.id === Number(issTaskId))?.title ?? null
        : null;
      setIssueList((prev) => [
        {
          id: data.issue.id,
          clientId: issClientId,
          clientName,
          taskId: issTaskId ? Number(issTaskId) : null,
          taskTitle,
          raisedByUsername: "You",
          title: issTitle.trim(),
          remarks: issRemarks.trim(),
          status: "OPEN",
          resolutionRemarks: null,
        },
        ...prev,
      ]);
      setIssTitle("");
      setIssRemarks("");
      setIssTaskId("");
      setNotice({ type: "success", text: "Issue logged." });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function updateIssueStatus(id: number, status: IssueItem["status"]) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/issues/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Failed to update issue." });
        return;
      }
      setIssueList((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status } : item))
      );
      setNotice({ type: "success", text: `Issue marked ${status}.` });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function submitHandover(e: React.FormEvent) {
    e.preventDefault();
    if (!hoTaskId || !hoRemarks.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/handovers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId: hoTaskId,
          targetUserId: hoTargetUserId ? Number(hoTargetUserId) : null,
          remarks: hoRemarks.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Failed to submit handover.",
        });
        return;
      }
      const taskTitle =
        tasks.find((t) => t.id === hoTaskId)?.title ?? `Task #${hoTaskId}`;
      const targetUsername = hoTargetUserId
        ? activeUsers.find((u) => u.id === Number(hoTargetUserId))?.username ?? null
        : null;
      setHandovers((prev) => [
        {
          id: data.handover.id,
          taskId: hoTaskId,
          taskTitle,
          requestedByUsername: "You",
          targetUsername,
          remarks: hoRemarks.trim(),
          status: "PENDING",
          decisionRemarks: null,
        },
        ...prev,
      ]);
      setHoRemarks("");
      setHoTargetUserId("");
      setNotice({ type: "success", text: "Handover request submitted." });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function decideHandover(id: number, status: "APPROVED" | "REJECTED") {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/handovers/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Decision failed." });
        return;
      }
      setHandovers((prev) =>
        prev.map((h) => (h.id === id ? { ...h, status } : h))
      );
      setNotice({ type: "success", text: `Handover ${status}.` });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function decideFinalOut(
    taskId: number,
    decision:
      | "APPROVED"
      | "CHANGES_REQUESTED"
      | "LOG_FOLLOW_UP"
      | "MARK_OVERDUE"
      | "LOG_WRITTEN_EXCEPTION"
  ) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}/final-out/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          remarks: finalOutRemarkByTask[taskId] ?? "",
          reminderStage:
            decision === "LOG_FOLLOW_UP"
              ? (finalOutReminderByTask[taskId] ?? "DUE_DATE")
              : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Failed to review Final Out.",
        });
        return;
      }
      setTaskList((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, ...data.task } : t))
      );
      setFinalOutRemarkByTask((prev) => ({ ...prev, [taskId]: "" }));
      setNotice({
        type: "success",
        text:
          decision === "APPROVED"
            ? "Admin verified Final Out — 24h client approval window started."
            : decision === "LOG_FOLLOW_UP"
              ? "Client approval reminder logged."
              : decision === "MARK_OVERDUE"
                ? "Marked Client Approval Overdue (silence does not auto-approve)."
                : decision === "LOG_WRITTEN_EXCEPTION"
                  ? "Documented written client exception logged."
                  : "Final Out revision requested.",
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveMonthlyPlan(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin || !planClientId || !planTargetYm) return;
    const [yStr, mStr] = planTargetYm.split("-");
    const targetYear = Number(yStr);
    const targetMonth = Number(mStr);
    if (!targetYear || !targetMonth) return;

    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/monthly-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: planClientId,
          targetYear,
          targetMonth,
          waveType: planWaveType,
          weekNumber: planItemWeek,
          status: "PENDING_APPROVAL",
          overviewNotes: planOverviewNotes.trim() || null,
          item: planItemTitle.trim()
            ? {
                title: planItemTitle.trim(),
                weekNumber: planItemWeek,
                channel: planItemChannel.trim() || "Instagram",
                contentFormat: planItemFormat.trim() || "Reel",
              }
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Failed to save monthly plan.",
        });
        return;
      }
      const listRes = await fetch("/api/monthly-plans", { cache: "no-store" });
      if (listRes.ok) {
        const listData = await listRes.json();
        if (Array.isArray(listData.plans)) {
          setMonthlyPlans(listData.plans);
        }
      }
      setPlanItemTitle("");
      setNotice({
        type: "success",
        text: "Published monthly content plan for client approval (1-day approval window active).",
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleMonthlyPlanContinuity(
    planId: number,
    action:
      | "VERIFY_PLAN"
      | "LOG_FOLLOW_UP"
      | "MARK_OVERDUE"
      | "LOG_WRITTEN_EXCEPTION"
  ) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/monthly-plans", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId,
          action,
          reminderStage:
            action === "LOG_FOLLOW_UP"
              ? (planReminderByPlan[planId] ?? "DUE_DATE")
              : undefined,
          writtenClientExceptionNote:
            action === "LOG_WRITTEN_EXCEPTION"
              ? (planActionNoteByPlan[planId] ?? "").trim()
              : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Failed to update monthly plan.",
        });
        return;
      }
      setMonthlyPlans((prev) =>
        prev.map((p) => (p.id === planId ? { ...p, ...data.plan } : p))
      );
      setPlanActionNoteByPlan((prev) => ({ ...prev, [planId]: "" }));
      setNotice({
        type: "success",
        text:
          action === "VERIFY_PLAN"
            ? "Plan Admin-verified and released to Client Portal."
            : action === "LOG_FOLLOW_UP"
              ? "Monthly plan reminder logged."
              : action === "MARK_OVERDUE"
                ? "Plan flagged Client Approval Overdue (silence does not auto-approve)."
                : "Documented written client exception recorded on plan.",
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const finalOutQueue = taskList.filter(
    (t) =>
      t.finalOutStatus === "PENDING_ADMIN_APPROVAL" ||
      t.finalOutStatus === "ADMIN_CHANGES_REQUESTED" ||
      t.finalOutStatus === "PENDING_CLIENT_APPROVAL" ||
      t.finalOutStatus === "CLIENT_CHANGES_REQUESTED"
  );

  const pendingAdminVerifications =
    taskList.filter((t) => t.finalOutStatus === "PENDING_ADMIN_APPROVAL").length +
    monthlyPlans.filter((p) => !p.isAdminVerified).length;
  const overdueApprovalCount = taskList.filter(
    (t) => t.exceptionStatus === "OVERDUE"
  ).length;
  const atRiskCount = taskList.filter((t) => t.isAtRisk).length;
  const clientDelayCount = taskList.filter(
    (t) => t.delayAttribution === "CLIENT_DELAY"
  ).length;
  const internalDelayCount = taskList.filter(
    (t) => t.delayAttribution === "INTERNAL_DELAY"
  ).length;
  const rescheduledCount = taskList.filter(
    (t) =>
      t.exceptionStatus === "RESCHEDULED" ||
      (Array.isArray(t.activityLog) && t.activityLog.length > 0)
  ).length;
  const closedOutCount = clients.filter(
    (c) => c.cycleStatus === "CLOSED"
  ).length;

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Operations & Exceptions Summary */}
      <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            Pending Admin Verify
          </p>
          <p className="mt-1 text-2xl font-bold text-[#4C499E]">
            {pendingAdminVerifications}
          </p>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
            Client Overdue
          </p>
          <p className="mt-1 text-2xl font-bold text-rose-700">
            {overdueApprovalCount}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
            At-Risk Deliverables
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-800">
            {atRiskCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            Client vs Internal Delay
          </p>
          <p className="mt-1 text-lg font-bold text-[#1E2433]">
            {clientDelayCount} Client · {internalDelayCount} Int
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            Rescheduled / Audit
          </p>
          <p className="mt-1 text-2xl font-bold text-[#1E2433]">
            {rescheduledCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            Cycles Closed Out
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {closedOutCount}/{clients.length}
          </p>
        </div>
      </section>

      {isAdmin && schedulerSnapshot && (
        <section className="space-y-4 rounded-2xl border border-[#4C499E]/25 bg-white p-5 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
                Multi-Role Capacity &amp; Downstream Handoff Monitor
              </p>
              <h2 className="mt-0.5 text-base font-bold text-[#1E2433]">
                Staff Load Balancing &amp; Escalated Conflicts (
                {schedulerSnapshot.conflictAndBlockedTasks.length} needing review)
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => triggerOperationsScheduler("AUTO_ASSIGN_PENDING")}
                className="rounded-full bg-[#4C499E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3F3C87] disabled:opacity-50"
              >
                Auto-Assign Eligible
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => triggerOperationsScheduler("SYNC_HANDOFFS")}
                className="rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1E2433] hover:border-[#4C499E] disabled:opacity-50"
              >
                Sync Handoffs
              </button>
            </div>
          </div>

          {schedulerSnapshot.preview.staffUtilization.length > 0 && (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {schedulerSnapshot.preview.staffUtilization.map((u) => (
                <div
                  key={`${u.userId}-${u.weekStart}`}
                  className="rounded-xl border border-slate-200 bg-[#F8F9FC] p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#1E2433]">{u.username}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        u.utilizationPct >= 90
                          ? "bg-rose-100 text-rose-700"
                          : "bg-[#EEF2FF] text-[#4C499E]"
                      }`}
                    >
                      {u.assignedHours}/{u.weeklyCapacityHours}h ({u.utilizationPct}%) · {u.weekStart}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {u.roleScopes.map((sc) => (
                      <span
                        key={sc}
                        className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#525B6E]"
                      >
                        {getEmployeeRoleScopeMeta(sc)?.shortLabel ?? sc}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {schedulerSnapshot.conflictAndBlockedTasks.length > 0 && (
            <div className="space-y-1.5 border-t border-slate-100 pt-3">
              <p className="text-xs font-bold uppercase tracking-wider text-rose-700">
                Unassigned / Blocked / Overdue Tasks Requiring Admin Resolution
              </p>
              <div className="space-y-1.5 text-xs">
                {schedulerSnapshot.conflictAndBlockedTasks.map((item) => (
                  <div
                    key={item.taskId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2"
                  >
                    <div>
                      <span className="font-bold text-[#1E2433]">
                        {item.clientName} · {item.title}
                      </span>{" "}
                      <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#4C499E]">
                        {getEmployeeRoleScopeMeta(item.requiredRole)?.shortLabel ??
                          item.requiredRole}
                      </span>
                      {item.autoAssignmentNote && (
                        <p className="mt-0.5 text-[11px] text-rose-800">
                          {item.autoAssignmentNote}
                        </p>
                      )}
                    </div>
                    <span className="rounded-full border border-rose-300 bg-white px-2.5 py-0.5 text-[10px] font-bold text-rose-700">
                      {item.exceptionStatus ?? "UNASSIGNED"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* SOP Weekly Rhythm & Week 3 Handover Tracker */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
              Two-Phase SOP · Content Cycle (T-1 Wk) &amp; Production &amp; Scheduling Cycle
            </p>
            <h2 className="mt-0.5 text-base font-bold text-[#1E2433]">
              Active Production &amp; Scheduling Cycles &amp; Weekly Cadence
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowSopGuide((prev) => !prev)}
            className="rounded-full border border-slate-200 bg-[#F8F9FC] px-3.5 py-1.5 text-xs font-semibold text-[#4C499E] hover:border-[#4C499E]"
          >
            {showSopGuide ? "Hide Role SOP" : "View Role & Weekly SOP"}
          </button>
        </div>

        {clients.some((c) => c.startDate || c.clientGroup) && (
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {clients
              .filter((c) => c.startDate || c.clientGroup)
              .map((c) => {
                const groupMeta = getClientGroupMeta(c.clientGroup);
                const w3 = getWeek3HandoverWindow(c.startDate);
                const isInWeek3 = Boolean(
                  w3 && todayYmd >= w3.startDate && todayYmd <= w3.endDate
                );
                return (
                  <div
                    key={c.id}
                    className={`rounded-xl border p-3 text-xs ${
                      isInWeek3
                        ? "border-[#D8BE18] bg-[#D8BE18]/10"
                        : "border-slate-200 bg-[#F8F9FC]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-bold text-[#1E2433]">{c.name}</span>
                      <div className="flex flex-wrap items-center gap-1">
                        {c.planTier && (
                          <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold text-[#4C499E]">
                            {c.planTier}
                          </span>
                        )}
                        {groupMeta && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${groupMeta.badgeStyle}`}
                          >
                            {groupMeta.label}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 text-[11px] text-[#525B6E]">
                      Production &amp; Scheduling Cycle:{" "}
                      <strong className="text-[#1E2433]">
                        {formatContentCycleRange(
                          c.startDate,
                          c.endDate,
                          c.timelineLabel
                        )}
                      </strong>
                    </p>
                    {(() => {
                      const prep = c.startDate
                        ? getContentPrepCycleWindow(c.startDate, {
                            clientGroup: c.clientGroup,
                            rolloutWeekSlot: c.rolloutWeekSlot,
                          })
                        : null;
                      return prep ? (
                        <p className="mt-0.5 text-[11px] text-[#4C499E]">
                          Content Cycle (T-1 Wk · Writer Only):{" "}
                          <strong>{prep.label}</strong>
                        </p>
                      ) : null;
                    })()}
                    {w3 && (
                      <p className="mt-0.5 text-[11px] font-semibold text-[#4C499E]">
                        Week 3 Handover: {formatShortDateLabel(w3.startDate)} –{" "}
                        {formatShortDateLabel(w3.endDate)}
                        {isInWeek3 ? " (Due Now)" : ""}
                      </p>
                    )}
                    {c.operationalFocus && (
                      <p className="mt-0.5 text-[11px] text-[#64748B]">
                        {c.operationalFocus}
                      </p>
                    )}
                  </div>
                );
              })}
          </div>
        )}

        {showSopGuide && (
          <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                Weekly Cadence
              </p>
              <ul className="space-y-1.5 text-xs text-[#525B6E]">
                {SOP_WEEKLY_CADENCE.map((item) => (
                  <li key={item.slot} className="rounded-lg bg-[#F8F9FC] p-2">
                    <strong className="text-[#1E2433]">{item.dayLabel}:</strong>{" "}
                    {item.description}
                  </li>
                ))}
              </ul>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                Role Tracks
              </p>
              <ul className="space-y-1.5 text-xs text-[#525B6E]">
                {OPERATIONAL_TRACKS.map((tr) => (
                  <li key={tr.key} className="rounded-lg bg-[#F8F9FC] p-2">
                    <strong className="text-[#4C499E]">{tr.label}:</strong>{" "}
                    {tr.summary}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      {/* Monthly Content Plans & Week 3 Handovers */}
      <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
              Week 3 Handover &amp; 1-Day Approval Window
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-[#1E2433]">
              Monthly Content Plans
            </h2>
          </div>
          <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4C499E]">
            {monthlyPlans.length} {monthlyPlans.length === 1 ? "plan" : "plans"}
          </span>
        </div>

        {isAdmin && (
          <form
            onSubmit={handleSaveMonthlyPlan}
            className="grid gap-3 rounded-xl border border-slate-200 bg-[#F8F9FC] p-4 sm:grid-cols-6"
          >
            <select
              aria-label="Plan client"
              value={planClientId}
              onChange={(e) => setPlanClientId(Number(e.target.value))}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.planTier ? `(${c.planTier})` : ""}
                </option>
              ))}
            </select>
            <input
              type="month"
              aria-label="Target plan month"
              value={planTargetYm}
              onChange={(e) => setPlanTargetYm(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
            />
            <input
              type="text"
              value={planOverviewNotes}
              onChange={(e) => setPlanOverviewNotes(e.target.value)}
              placeholder="Week 3 analytics & plan summary"
              className="sm:col-span-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
            />
            <input
              type="text"
              value={planItemTitle}
              onChange={(e) => setPlanItemTitle(e.target.value)}
              placeholder="Optional item title (e.g. Wk 1 Reel)"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
            />
            <div className="flex gap-1.5">
              <select
                aria-label="Plan item week"
                value={planItemWeek}
                onChange={(e) => setPlanItemWeek(Number(e.target.value))}
                className="w-20 rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
              >
                <option value={1}>Wk 1</option>
                <option value={2}>Wk 2</option>
                <option value={3}>Wk 3</option>
                <option value={4}>Wk 4</option>
              </select>
              <button
                type="submit"
                disabled={busy || clients.length === 0}
                className="flex-1 rounded-full bg-[#4C499E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#3F3C87] disabled:opacity-50"
              >
                Publish Plan
              </button>
            </div>
            <div className="sm:col-span-6 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-[#525B6E]">
                Rolling Wave:
              </span>
              <select
                aria-label="Rolling Wave"
                value={planWaveType}
                onChange={(e) => setPlanWaveType(e.target.value as WaveType)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
              >
                <option value="WAVE_1">Wave 1 (Tue Prep → Fri Due)</option>
                <option value="WAVE_2">Wave 2 (Thu Prep → Tue Due)</option>
                <option value="MILESTONE">Milestone / Cycle Checkpoint</option>
                <option value="MONTHLY_PLAN">Monthly Plan</option>
              </select>
              {planItemTitle.trim() && (
                <>
                  <input
                    type="text"
                    value={planItemChannel}
                    onChange={(e) => setPlanItemChannel(e.target.value)}
                    placeholder="Channel (e.g. Instagram)"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
                  />
                  <input
                    type="text"
                    value={planItemFormat}
                    onChange={(e) => setPlanItemFormat(e.target.value)}
                    placeholder="Format (e.g. Reel, Poster)"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
                  />
                </>
              )}
            </div>
          </form>
        )}

        {monthlyPlans.length === 0 ? (
          <p className="text-xs text-[#64748B]">
            No monthly content plans published yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {monthlyPlans.map((plan) => (
              <div
                key={plan.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#1E2433]">
                      {plan.clientName} · {plan.targetYear}-
                      {String(plan.targetMonth).padStart(2, "0")}
                    </span>
                    <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold text-[#4C499E]">
                      {plan.planTierSnapshot}
                    </span>
                    <span className="rounded-full border border-slate-200 bg-[#F8F9FC] px-2.5 py-0.5 text-[10px] font-semibold text-[#525B6E]">
                      {plan.status.replaceAll("_", " ")}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        plan.isAdminVerified
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-amber-200 bg-amber-50 text-amber-800"
                      }`}
                    >
                      {plan.isAdminVerified ? "Admin Verified" : "Awaiting Admin Verify"}
                    </span>
                    {plan.waveType && (
                      <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#4C499E]">
                        {plan.waveType}
                      </span>
                    )}
                    {(plan.versionNumber ?? 1) > 1 && (
                      <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        v{plan.versionNumber}
                      </span>
                    )}
                    {plan.writtenClientExceptionNote && (
                      <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        Written Exception Logged
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[#525B6E]">
                    Anchor: {plan.approvalAnchorDate} · Revisions:{" "}
                    {plan.revisionCount} · Follow-ups: {plan.followUpCount}
                    {plan.approvalDueAt
                      ? ` · Due: ${plan.approvalDueAt.slice(0, 10)}`
                      : ""}
                    {plan.reminderStage ? ` · Last Reminder: ${plan.reminderStage}` : ""}
                  </p>
                  {plan.overviewNotes && (
                    <p className="mt-0.5 text-[#64748B]">{plan.overviewNotes}</p>
                  )}
                </div>

                {isAdmin && (plan.status === "PENDING_APPROVAL" || !plan.isAdminVerified) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {!plan.isAdminVerified && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          handleMonthlyPlanContinuity(plan.id, "VERIFY_PLAN")
                        }
                        className="rounded-full bg-[#4C499E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3F3C87] disabled:opacity-50"
                      >
                        Admin Verify &amp; Release
                      </button>
                    )}
                    {plan.status === "PENDING_APPROVAL" && (
                      <>
                        <select
                          aria-label="Plan Reminder Stage"
                          value={planReminderByPlan[plan.id] ?? "DUE_DATE"}
                          onChange={(e) =>
                            setPlanReminderByPlan((prev) => ({
                              ...prev,
                              [plan.id]: e.target.value as ReminderStage,
                            }))
                          }
                          className="rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900"
                        >
                          <option value="INITIAL_RELEASE">Initial Release</option>
                          <option value="PRIOR_24H">24h Prior</option>
                          <option value="DUE_DATE">Due Date</option>
                          <option value="OVERDUE">Overdue</option>
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleMonthlyPlanContinuity(plan.id, "LOG_FOLLOW_UP")
                          }
                          className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                        >
                          Log Reminder
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleMonthlyPlanContinuity(plan.id, "MARK_OVERDUE")
                          }
                          className="rounded-full border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          Mark Overdue
                        </button>
                        <input
                          type="text"
                          value={planActionNoteByPlan[plan.id] ?? ""}
                          onChange={(e) =>
                            setPlanActionNoteByPlan((prev) => ({
                              ...prev,
                              [plan.id]: e.target.value,
                            }))
                          }
                          placeholder="Written exception ref..."
                          className="rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleMonthlyPlanContinuity(
                              plan.id,
                              "LOG_WRITTEN_EXCEPTION"
                            )
                          }
                          className="rounded-full bg-[#FACC15] px-3 py-1.5 text-xs font-bold text-[#1E293B] hover:bg-[#EAB308] disabled:opacity-50"
                        >
                          Written Exception
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Final Out Two-Step Approval Queue */}
      <section className="space-y-4 rounded-2xl border border-[#4C499E]/25 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
              Stage 7 Checkpoint
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-[#1E2433]">
              Final Out Approval Queue
            </h2>
          </div>
          <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4C499E]">
            {finalOutQueue.length} active
          </span>
        </div>

        {finalOutQueue.length === 0 ? (
          <p className="text-xs text-[#64748B]">
            No Final Out deliverables currently awaiting internal Admin sign-off.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 text-sm">
            {finalOutQueue.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#1E2433]">
                      {item.title}
                    </span>
                    <span className="text-xs text-[#64748B]">
                      · {item.clientName}
                    </span>
                    <span className="rounded-full border border-[#4C499E]/25 bg-[#EEF2FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#4C499E]">
                      {item.finalOutStatus?.replaceAll("_", " ")}
                    </span>
                  </div>
                  {item.finalOutAssetUrl && (
                    <a
                      href={item.finalOutAssetUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-block text-xs font-semibold text-[#4C499E] hover:underline"
                    >
                      Inspect Final Asset ↗
                    </a>
                  )}
                </div>

                {isAdmin &&
                  (item.finalOutStatus === "PENDING_ADMIN_APPROVAL" ||
                    item.finalOutStatus === "PENDING_CLIENT_APPROVAL") && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={finalOutRemarkByTask[item.id] ?? ""}
                      onChange={(e) =>
                        setFinalOutRemarkByTask((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      placeholder={
                        item.finalOutStatus === "PENDING_CLIENT_APPROVAL"
                          ? "Follow-up or continuity note..."
                          : "Review note / revision details"
                      }
                      className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#4C499E]"
                    />
                    {item.finalOutStatus === "PENDING_ADMIN_APPROVAL" ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => decideFinalOut(item.id, "APPROVED")}
                          className="rounded-full bg-[#4C499E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3F3C87] disabled:opacity-50"
                        >
                          Approve Final Out
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            decideFinalOut(item.id, "CHANGES_REQUESTED")
                          }
                          className="rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          Request Revisions
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="text-[11px] text-[#525B6E]">
                          Follow-ups: {item.followUpCount ?? 0}
                        </span>
                        <select
                          aria-label="Final Out Reminder Stage"
                          value={finalOutReminderByTask[item.id] ?? "DUE_DATE"}
                          onChange={(e) =>
                            setFinalOutReminderByTask((prev) => ({
                              ...prev,
                              [item.id]: e.target.value as ReminderStage,
                            }))
                          }
                          className="rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900"
                        >
                          <option value="INITIAL_RELEASE">Initial</option>
                          <option value="PRIOR_24H">24h Prior</option>
                          <option value="DUE_DATE">Due Date</option>
                          <option value="OVERDUE">Overdue</option>
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            decideFinalOut(item.id, "LOG_FOLLOW_UP")
                          }
                          className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                        >
                          Log Reminder
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            decideFinalOut(item.id, "MARK_OVERDUE")
                          }
                          className="rounded-full border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          Mark Overdue
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            decideFinalOut(item.id, "LOG_WRITTEN_EXCEPTION")
                          }
                          className="rounded-full bg-[#FACC15] px-3.5 py-1.5 text-xs font-bold text-[#1E293B] hover:bg-[#EAB308] disabled:opacity-50"
                        >
                          Written Exception
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Status Updates */}
      <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
            Progress Sign-Off
          </p>
          <h2 className="mt-0.5 text-lg font-bold text-[#1E2433]">
            Task Status Updates
          </h2>
        </div>
        <form onSubmit={submitStatusUpdate} className="grid gap-3 sm:grid-cols-4">
          <select
            value={suTaskId}
            onChange={(e) => setSuTaskId(Number(e.target.value))}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
          >
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.clientName})
              </option>
            ))}
          </select>
          <select
            value={suProposed}
            onChange={(e) =>
              setSuProposed(e.target.value as StatusUpdateItem["proposedStatus"])
            }
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
          >
            <option value="HAVENT_INITIATED">HAVENT_INITIATED</option>
            <option value="IN_PROGRESS">IN_PROGRESS</option>
            <option value="SENT_FOR_REVIEW">SENT_FOR_REVIEW</option>
            <option value="PENDING">PENDING</option>
            <option value="IN_REVIEW">IN_REVIEW</option>
            <option value="COMPLETE">COMPLETE</option>
          </select>
          <input
            type="text"
            required
            value={suRemarks}
            onChange={(e) => setSuRemarks(e.target.value)}
            placeholder="Progress remarks"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
          />
          <button
            type="submit"
            disabled={busy || tasks.length === 0}
            className="rounded-full bg-[#4C499E] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#3F3C87] disabled:opacity-50"
          >
            Submit Update
          </button>
        </form>

        <div className="divide-y divide-slate-100 text-sm">
          {updates.map((u) => (
            <div
              key={u.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div>
                <span className="font-semibold text-[#1E2433]">{u.taskTitle}</span>{" "}
                <span className="text-xs text-[#64748B]">
                  → {u.proposedStatus.replaceAll("_", " ")} by{" "}
                  {u.submittedByUsername}
                </span>
                <p className="mt-0.5 text-xs text-[#525B6E]">{u.remarks}</p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    u.reviewStatus === "APPROVED"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : u.reviewStatus === "REJECTED"
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : "border-amber-200 bg-amber-50 text-amber-800"
                  }`}
                >
                  {u.reviewStatus.replaceAll("_", " ")}
                </span>
                {isAdmin && u.reviewStatus === "PENDING_REVIEW" && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => reviewStatusUpdate(u.id, "APPROVED")}
                      className="rounded-full bg-[#4C499E] px-3 py-1 text-xs font-semibold text-white hover:bg-[#3F3C87]"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => reviewStatusUpdate(u.id, "REJECTED")}
                      className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      Reject
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Issues */}
      <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#E06D53]">
            Escalations
          </p>
          <h2 className="mt-0.5 text-lg font-bold text-[#1E2433]">
            Issues &amp; Blockers
          </h2>
        </div>
        <form onSubmit={submitIssue} className="grid gap-3 sm:grid-cols-5">
          <select
            value={issClientId}
            onChange={(e) => setIssClientId(Number(e.target.value))}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={issTaskId}
            onChange={(e) => setIssTaskId(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
          >
            <option value="">Client-level (no task)</option>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={issTitle}
            onChange={(e) => setIssTitle(e.target.value)}
            placeholder="Issue title"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
          />
          <input
            type="text"
            required
            value={issRemarks}
            onChange={(e) => setIssRemarks(e.target.value)}
            placeholder="Details / blocker"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
          />
          <button
            type="submit"
            disabled={busy || clients.length === 0}
            className="rounded-full bg-[#4C499E] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#3F3C87] disabled:opacity-50"
          >
            Log Issue
          </button>
        </form>

        <div className="divide-y divide-slate-100 text-sm">
          {issueList.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div>
                <span className="font-semibold text-[#1E2433]">{item.title}</span>{" "}
                <span className="text-xs text-[#64748B]">
                  · {item.clientName}
                  {item.taskTitle ? ` / ${item.taskTitle}` : ""} by{" "}
                  {item.raisedByUsername}
                </span>
                <p className="mt-0.5 text-xs text-[#525B6E]">{item.remarks}</p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    item.status === "RESOLVED"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : item.status === "IN_PROGRESS"
                        ? "border-[#4C499E]/25 bg-[#EEF2FF] text-[#4C499E]"
                        : "border-[#E06D53]/40 bg-[#E06D53]/10 text-[#B5472F]"
                  }`}
                >
                  {item.status.replaceAll("_", " ")}
                </span>
                {isAdmin && (
                  <select
                    aria-label={`Status for issue ${item.title}`}
                    value={item.status}
                    disabled={busy}
                    onChange={(e) =>
                      updateIssueStatus(
                        item.id,
                        e.target.value as IssueItem["status"]
                      )
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-[#1E2433] outline-none focus:border-[#4C499E]"
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="IN_PROGRESS">IN_PROGRESS</option>
                    <option value="RESOLVED">RESOLVED</option>
                  </select>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Handover Requests */}
      <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#9A6B00]">
            Reallocation
          </p>
          <h2 className="mt-0.5 text-lg font-bold text-[#1E2433]">
            Task Handover Requests
          </h2>
        </div>
        <form onSubmit={submitHandover} className="grid gap-3 sm:grid-cols-4">
          <select
            value={hoTaskId}
            onChange={(e) => setHoTaskId(Number(e.target.value))}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
          >
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.clientName})
              </option>
            ))}
          </select>
          <select
            value={hoTargetUserId}
            onChange={(e) => setHoTargetUserId(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
          >
            <option value="">Any available user</option>
            {activeUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.username}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={hoRemarks}
            onChange={(e) => setHoRemarks(e.target.value)}
            placeholder="Reason for handover"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
          />
          <button
            type="submit"
            disabled={busy || tasks.length === 0}
            className="rounded-full bg-[#FACC15] px-4 py-2 text-sm font-bold text-[#1E293B] shadow-xs transition hover:bg-[#EAB308] disabled:opacity-50"
          >
            Request Handover
          </button>
        </form>

        <div className="divide-y divide-slate-100 text-sm">
          {handovers.map((h) => (
            <div
              key={h.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div>
                <span className="font-semibold text-[#1E2433]">{h.taskTitle}</span>{" "}
                <span className="text-xs text-[#64748B]">
                  by {h.requestedByUsername}
                  {h.targetUsername ? ` → ${h.targetUsername}` : ""}
                </span>
                <p className="mt-0.5 text-xs text-[#525B6E]">{h.remarks}</p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    h.status === "APPROVED"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : h.status === "REJECTED"
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : "border-amber-200 bg-amber-50 text-amber-800"
                  }`}
                >
                  {h.status}
                </span>
                {isAdmin && h.status === "PENDING" && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => decideHandover(h.id, "APPROVED")}
                      className="rounded-full bg-[#4C499E] px-3 py-1 text-xs font-semibold text-white hover:bg-[#3F3C87]"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => decideHandover(h.id, "REJECTED")}
                      className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      Reject
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}