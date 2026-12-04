"use client";

import { useCallback, useEffect, useState } from "react";

interface StaffClientQuery {
  id: number;
  clientId: number;
  clientName: string;
  planId: number | null;
  contentItemId: number | null;
  subject: string;
  message: string;
  status: "OPEN" | "IN_REVIEW" | "RESOLVED";
  adminReply: string | null;
  repliedAt: string | null;
  createdAt: string;
}

export function ClientNotificationsPanel() {
  const [queries, setQueries] = useState<StaffClientQuery[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const applyFetchedQueries = useCallback((list: StaffClientQuery[]) => {
    setQueries(list);
    setReplyDrafts((prev) => {
      const next = { ...prev };
      for (const q of list) {
        if (next[q.id] === undefined && q.adminReply) {
          next[q.id] = q.adminReply;
        }
      }
      return next;
    });
  }, []);

  const loadQueries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/client-queries", {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load client notifications.");
      }
      const list: StaffClientQuery[] = Array.isArray(data.queries)
        ? data.queries
        : [];
      applyFetchedQueries(list);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load notifications."
      );
    } finally {
      setLoading(false);
    }
  }, [applyFetchedQueries]);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const res = await fetch("/api/admin/client-queries", {
          cache: "no-store",
        });
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          throw new Error(data.error || "Failed to load client notifications.");
        }
        const list: StaffClientQuery[] = Array.isArray(data.queries)
          ? data.queries
          : [];
        applyFetchedQueries(list);
        setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load notifications."
          );
        }
      } finally {
        if (active) setLoading(false);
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
  }, [applyFetchedQueries]);

  async function handleSendReply(
    queryId: number,
    status: "OPEN" | "IN_REVIEW" | "RESOLVED"
  ) {
    setBusyId(queryId);
    setError(null);
    try {
      const res = await fetch(`/api/admin/client-queries/${queryId}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reply: replyDrafts[queryId] ?? "",
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to send reply.");
      }
      await loadQueries();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send reply.");
    } finally {
      setBusyId(null);
    }
  }

  const openCount = queries.filter((q) => q.status !== "RESOLVED").length;

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#4C499E]">
            Client Notifications
          </p>
          <h2 className="mt-1 text-lg font-bold tracking-tight text-[#1E2433]">
            Incoming Client Queries
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full border border-amber-200 bg-[#F2B705]/15 px-3 py-1 text-xs font-bold text-[#9A6B00]">
            {openCount} open
          </span>
          <button
            type="button"
            onClick={loadQueries}
            className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:border-[#4C499E] hover:bg-slate-50 hover:text-[#4C499E]"
          >
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-[#64748B]">Loading client queries...</p>
      ) : queries.length === 0 ? (
        <p className="text-xs text-[#64748B]">
          No client queries received yet.
        </p>
      ) : (
        <div className="space-y-3">
          {queries.map((q) => {
            const isBusy = busyId === q.id;
            return (
              <div
                key={q.id}
                className="rounded-xl border border-slate-200 bg-[#F8F9FC] p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-bold text-[#4C499E]">
                      {q.clientName}
                    </span>
                    <span className="text-sm font-semibold text-[#1E2433]">
                      {q.subject}
                    </span>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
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

                <div className="pt-1 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={replyDrafts[q.id] ?? ""}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({
                        ...prev,
                        [q.id]: e.target.value,
                      }))
                    }
                    placeholder="Write a response to the client..."
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#4C499E] focus:ring-2 focus:ring-[#4C499E]/20"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSendReply(q.id, "IN_REVIEW")}
                      className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:border-[#4C499E] hover:text-[#4C499E] disabled:opacity-50"
                    >
                      In Review
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSendReply(q.id, "RESOLVED")}
                      className="rounded-full bg-[#4C499E] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#3F3C87] disabled:opacity-50"
                    >
                      {isBusy ? "Saving..." : "Reply & Resolve"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
