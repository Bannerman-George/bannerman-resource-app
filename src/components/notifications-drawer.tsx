"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

interface ReviewNotification {
  id: number;
  clientId: number | null;
  clientName: string | null;
  taskId: number | null;
  taskTitle: string | null;
  actorUsername: string | null;
  type: string;
  title: string;
  message: string;
  linkHref: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

function getTypeBadge(type: string) {
  switch (type) {
    case "SENT_FOR_REVIEW":
      return {
        label: "Sent for Review",
        style: "border-amber-200 bg-amber-50 text-amber-800",
      };
    case "REVIEW_APPROVED":
      return {
        label: "Approved",
        style: "border-emerald-200 bg-emerald-50 text-emerald-700",
      };
    case "CHANGES_REQUESTED":
      return {
        label: "Changes Requested",
        style: "border-rose-200 bg-rose-50 text-rose-700",
      };
    default:
      return {
        label: "Status Update",
        style: "border-indigo-200 bg-indigo-50 text-[#4C499E]",
      };
  }
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 16);
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function NotificationsDrawer() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ReviewNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.notifications)) {
        setItems(data.notifications);
        setUnreadCount(Number(data.unreadCount ?? 0));
      }
    } catch {
      // Keep existing notifications on transient network error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const syncNotifications = async () => {
      try {
        const res = await fetch("/api/notifications", { cache: "no-store" });
        if (!active || !res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data.notifications)) {
          setItems(data.notifications);
          setUnreadCount(Number(data.unreadCount ?? 0));
        }
      } catch {
        // Keep existing notifications on transient network error
      }
    };

    void syncNotifications();

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void syncNotifications();
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      active = false;
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [open, loadNotifications]);

  async function markRead(id: number) {
    setBusy(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "MARK_READ", id }),
      });
      if (res.ok) {
        setItems((prev) =>
          prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    } finally {
      setBusy(false);
    }
  }

  async function markAllRead() {
    setBusy(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "MARK_ALL_READ" }),
      });
      if (res.ok) {
        setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
        setUnreadCount(0);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) {
            void loadNotifications();
          }
        }}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        className="relative inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-[#F8F9FC] px-3 py-1.5 text-xs font-semibold text-[#1E2433] transition hover:border-[#4C499E] hover:text-[#4C499E]"
      >
        <span aria-hidden="true">🔔</span>
        <span className="hidden md:inline">Alerts</span>
        {unreadCount > 0 && (
          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[#E06D53] px-1.5 py-0.5 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications panel"
          className="fixed right-3 left-3 top-16 z-50 max-h-[75vh] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:absolute sm:left-auto sm:right-0 sm:top-11 sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-[#1E2433]">
                Review Notifications
              </h3>
              <p className="text-[11px] text-[#64748B]">
                {unreadCount} unread · scoped to your clients &amp; tasks
              </p>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={markAllRead}
                  className="rounded-full border border-[#4C499E]/30 bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-semibold text-[#4C499E] hover:bg-[#4C499E] hover:text-white disabled:opacity-50"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="rounded-full border border-slate-200 px-2 py-0.5 text-xs font-semibold text-[#525B6E] hover:bg-slate-100"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
            {loading && items.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#64748B]">
                Loading notifications...
              </p>
            ) : items.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#64748B]">
                No notifications yet. Submissions and review decisions will appear here.
              </p>
            ) : (
              items.map((n) => {
                const badge = getTypeBadge(n.type);
                return (
                  <div
                    key={n.id}
                    className={`p-3.5 transition ${
                      n.isRead ? "bg-white" : "bg-[#EEF2FF]/60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.style}`}
                      >
                        {badge.label}
                      </span>
                      <span className="text-[10px] text-[#64748B]">
                        {formatTimestamp(n.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs font-bold text-[#1E2433]">
                      {n.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#525B6E]">
                      {n.message}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      {n.linkHref ? (
                        <Link
                          href={n.linkHref}
                          onClick={() => {
                            if (!n.isRead) void markRead(n.id);
                            setOpen(false);
                          }}
                          className="text-[11px] font-semibold text-[#4C499E] hover:underline"
                        >
                          Open Task / Client →
                        </Link>
                      ) : (
                        <span />
                      )}
                      {!n.isRead && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void markRead(n.id)}
                          className="text-[11px] font-semibold text-[#64748B] hover:text-[#4C499E] disabled:opacity-50"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
