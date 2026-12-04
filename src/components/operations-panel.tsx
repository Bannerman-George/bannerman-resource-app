"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  formatContentCycleRange,
  formatShortDateLabel,
  getClientGroupMeta,
  getWeek3HandoverWindow,
  OPERATIONAL_TRACKS,
  SOP_WEEKLY_CADENCE,
} from "@/lib/content-rollout";

interface StatusUpdateItem {
  id: number;
  taskId: number;
  taskTitle: string;
  submittedByUsername: string;
  proposedStatus:
    | "HAVENT_INITIATED"
    | "PENDING"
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
  approvalDueAt?: string | null;
  followUpCount?: number;
}

interface ClientSummaryOption {
  id: number;
  name: string;
  timelineLabel?: string;
  startDate?: string | null;
  endDate?: string | null;
  clientGroup?: string | null;
  operationalFocus?: string | null;
}

interface OperationsPanelProps {
  initialUpdates: StatusUpdateItem[];
  initialIssues: IssueItem[];
  initialHandovers: HandoverItem[];
  clients: ClientSummaryOption[];
  tasks: TaskOption[];
  activeUsers: { id: number; username: string }[];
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
  const [showSopGuide, setShowSopGuide] = useState(false);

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
        const [uRes, iRes, hRes, tRes] = await Promise.all([
          fetch("/api/status-updates", { cache: "no-store" }),
          fetch("/api/issues", { cache: "no-store" }),
          fetch("/api/handovers", { cache: "no-store" }),
          fetch("/api/tasks", { cache: "no-store" }),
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
  }, []);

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
      | "ADVANCE_NO_RESPONSE"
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
            ? "Admin approved Final Out — 24h client approval window started."
            : decision === "LOG_FOLLOW_UP"
              ? "Client follow-up logged."
              : decision === "ADVANCE_NO_RESPONSE"
                ? "Advanced for workflow continuity after 1-day approval window & follow-up."
                : "Final Out revision requested.",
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

      {/* SOP Weekly Rhythm & Week 3 Handover Tracker */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
              Content Month SOP · Piece Work &amp; Week 3 Handovers
            </p>
            <h2 className="mt-0.5 text-base font-bold text-[#1E2433]">
              Active Client Cycles &amp; Weekly Production Cadence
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
                const todayYmd = new Date().toISOString().slice(0, 10);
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
                      {groupMeta && (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${groupMeta.badgeStyle}`}
                        >
                          {groupMeta.label}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-[#525B6E]">
                      Cycle:{" "}
                      <strong className="text-[#1E2433]">
                        {formatContentCycleRange(
                          c.startDate,
                          c.endDate,
                          c.timelineLabel
                        )}
                      </strong>
                    </p>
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
            No Final Out deliverables currently awaiting Admin or Client review.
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
                          Approve for Client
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
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            decideFinalOut(item.id, "LOG_FOLLOW_UP")
                          }
                          className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                        >
                          Log Follow-up
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            decideFinalOut(item.id, "ADVANCE_NO_RESPONSE")
                          }
                          className="rounded-full bg-[#FACC15] px-3.5 py-1.5 text-xs font-bold text-[#1E293B] hover:bg-[#EAB308] disabled:opacity-50"
                        >
                          Advance (No Response)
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