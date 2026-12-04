"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const ACTIVITY_STORAGE_KEY = "bannerman_last_activity_ms";
const LOGOUT_STORAGE_KEY = "bannerman_session_terminated_reason";
const DEFAULT_IDLE_TIMEOUT_SECONDS = 60 * 30; // 30 minutes
const DEFAULT_WARNING_SECONDS = 60;
const HEARTBEAT_MIN_INTERVAL_MS = 60 * 1000;
const ACTIVITY_THROTTLE_MS = 2 * 1000;

interface InactivityGuardProps {
  idleTimeoutSeconds?: number;
  warningSeconds?: number;
}

export function InactivityGuard({
  idleTimeoutSeconds = DEFAULT_IDLE_TIMEOUT_SECONDS,
  warningSeconds = DEFAULT_WARNING_SECONDS,
}: InactivityGuardProps) {
  const [countdownSeconds, setCountdownSeconds] = useState<number | null>(null);
  const [isExtending, setIsExtending] = useState(false);

  const timeoutMsRef = useRef(Math.max(60, idleTimeoutSeconds) * 1000);
  const lastActivityMsRef = useRef(0);
  const lastHeartbeatMsRef = useRef(0);
  const warningActiveRef = useRef(false);
  const isTerminatingRef = useRef(false);

  const terminateSession = useCallback(
    async (reason: "inactive" | "manual") => {
      if (isTerminatingRef.current) return;
      isTerminatingRef.current = true;

      try {
        window.localStorage.setItem(
          LOGOUT_STORAGE_KEY,
          `${reason}:${Date.now()}`
        );
      } catch {
        // Ignore storage errors in restricted contexts.
      }

      try {
        await fetch("/api/auth/logout", {
          method: "POST",
          cache: "no-store",
        });
      } catch {
        // Proceed to login redirect even if network request fails.
      } finally {
        const target =
          reason === "inactive" ? "/login?reason=inactive" : "/login";
        window.location.assign(target);
      }
    },
    []
  );

  const syncSessionWithServer = useCallback(
    async (method: "GET" | "POST"): Promise<boolean> => {
      if (isTerminatingRef.current) return false;
      if (method === "POST") {
        lastHeartbeatMsRef.current = Date.now();
      }

      try {
        const response = await fetch("/api/auth/heartbeat", {
          method,
          cache: "no-store",
        });

        if (response.status === 401) {
          await terminateSession("inactive");
          return false;
        }

        if (response.ok) {
          const data = (await response.json()) as {
            idleTimeoutSeconds?: number;
          };
          if (
            typeof data.idleTimeoutSeconds === "number" &&
            Number.isFinite(data.idleTimeoutSeconds) &&
            data.idleTimeoutSeconds >= 60
          ) {
            timeoutMsRef.current = data.idleTimeoutSeconds * 1000;
          }
          return true;
        }
      } catch {
        // Transient network hiccup; local countdown continues safely.
      }
      return false;
    },
    [terminateSession]
  );

  const recordActivity = useCallback(() => {
    if (isTerminatingRef.current || warningActiveRef.current) {
      return;
    }

    const now = Date.now();
    if (now - lastActivityMsRef.current < ACTIVITY_THROTTLE_MS) {
      return;
    }

    lastActivityMsRef.current = now;
    try {
      window.localStorage.setItem(ACTIVITY_STORAGE_KEY, String(now));
    } catch {
      // Ignore storage errors.
    }

    if (now - lastHeartbeatMsRef.current >= HEARTBEAT_MIN_INTERVAL_MS) {
      void syncSessionWithServer("POST");
    }
  }, [syncSessionWithServer]);

  const handleStaySignedIn = useCallback(async () => {
    if (isTerminatingRef.current) return;
    setIsExtending(true);
    const now = Date.now();
    lastActivityMsRef.current = now;
    warningActiveRef.current = false;
    setCountdownSeconds(null);

    try {
      window.localStorage.setItem(ACTIVITY_STORAGE_KEY, String(now));
    } catch {
      // Ignore storage errors.
    }

    await syncSessionWithServer("POST");
    setIsExtending(false);
  }, [syncSessionWithServer]);

  useEffect(() => {
    const initialNow = Date.now();
    lastActivityMsRef.current = initialNow;
    try {
      window.localStorage.setItem(ACTIVITY_STORAGE_KEY, String(initialNow));
    } catch {
      // Ignore storage errors.
    }

    // Read server timeout config and verify active session without sliding idle clock.
    void syncSessionWithServer("GET");

    const activityEvents: Array<keyof WindowEventMap> = [
      "pointerdown",
      "keydown",
      "touchstart",
      "wheel",
      "scroll",
      "mousemove",
    ];

    const onUserActivity = () => {
      recordActivity();
    };

    for (const eventName of activityEvents) {
      window.addEventListener(eventName, onUserActivity, { passive: true });
    }

    const checkRemaining = () => {
      if (isTerminatingRef.current) return;

      const timeoutMs = timeoutMsRef.current;
      const effectiveWarningSeconds = Math.min(
        warningSeconds,
        Math.max(15, Math.floor(timeoutMs / 1000 / 2))
      );
      const elapsedMs = Date.now() - lastActivityMsRef.current;
      const remainingSeconds = Math.ceil((timeoutMs - elapsedMs) / 1000);

      if (remainingSeconds <= 0) {
        warningActiveRef.current = false;
        setCountdownSeconds(null);
        void terminateSession("inactive");
        return;
      }

      if (remainingSeconds <= effectiveWarningSeconds) {
        warningActiveRef.current = true;
        setCountdownSeconds(remainingSeconds);
      } else if (warningActiveRef.current) {
        warningActiveRef.current = false;
        setCountdownSeconds(null);
      }
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        checkRemaining();
        if (!isTerminatingRef.current) {
          void syncSessionWithServer("GET");
        }
      }
    };

    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);

    const onStorage = (event: StorageEvent) => {
      if (event.key === LOGOUT_STORAGE_KEY && event.newValue) {
        isTerminatingRef.current = true;
        const isInactive = event.newValue.startsWith("inactive:");
        window.location.assign(
          isInactive ? "/login?reason=inactive" : "/login"
        );
        return;
      }

      if (event.key === ACTIVITY_STORAGE_KEY && event.newValue) {
        const externalMs = Number(event.newValue);
        if (
          Number.isFinite(externalMs) &&
          externalMs > lastActivityMsRef.current
        ) {
          lastActivityMsRef.current = externalMs;
          if (warningActiveRef.current) {
            warningActiveRef.current = false;
            setCountdownSeconds(null);
          }
        }
      }
    };

    window.addEventListener("storage", onStorage);

    const intervalId = window.setInterval(checkRemaining, 1000);

    return () => {
      window.clearInterval(intervalId);
      for (const eventName of activityEvents) {
        window.removeEventListener(eventName, onUserActivity);
      }
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
      window.removeEventListener("storage", onStorage);
    };
  }, [recordActivity, syncSessionWithServer, terminateSession, warningSeconds]);

  if (countdownSeconds === null || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="inactivity-warning-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center rounded-full bg-[#4C499E]/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#4C499E]">
            Session Security
          </span>
          <span className="inline-flex items-center rounded-full bg-[#FACC15]/25 px-3 py-1 text-xs font-semibold text-slate-900">
            {countdownSeconds}s remaining
          </span>
        </div>

        <h2
          id="inactivity-warning-title"
          className="mt-4 text-lg font-semibold text-slate-900"
        >
          Inactivity timeout warning
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          You have been inactive for a while. For workspace security, your
          session will terminate automatically in{" "}
          <span className="font-semibold text-slate-900">
            {countdownSeconds} second{countdownSeconds === 1 ? "" : "s"}
          </span>
          .
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => void terminateSession("manual")}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Sign Out Now
          </button>
          <button
            type="button"
            disabled={isExtending}
            onClick={() => void handleStaySignedIn()}
            className="rounded-xl bg-[#4C499E] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#3f3c87] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isExtending ? "Extending..." : "Stay Signed In"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
