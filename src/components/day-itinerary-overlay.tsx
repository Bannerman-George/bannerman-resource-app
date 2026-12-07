"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

export interface ActiveDayState {
  dateKey: string;
  rect: {
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
  } | null;
  mode: "hover" | "focus" | "pinned";
  viewport: { width: number; height: number };
}

export function useDayItineraryOverlay() {
  const [activeDay, setActiveDay] = useState<ActiveDayState | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdTriggeredRef = useRef(false);
  const touchOriginRef = useRef<{ x: number; y: number } | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const closeOverlay = useCallback(() => {
    clearCloseTimer();
    clearHoldTimer();
    setActiveDay(null);
  }, [clearCloseTimer, clearHoldTimer]);

  const scheduleClose = useCallback(
    (delayMs = 140) => {
      clearCloseTimer();
      closeTimerRef.current = window.setTimeout(() => {
        setActiveDay((prev) => (prev?.mode === "pinned" ? prev : null));
      }, delayMs);
    },
    [clearCloseTimer]
  );

  useEffect(() => {
    if (!activeDay) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeOverlay();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeDay, closeOverlay]);

  useEffect(() => {
    return () => {
      clearCloseTimer();
      clearHoldTimer();
    };
  }, [clearCloseTimer, clearHoldTimer]);

  const openPinnedDay = useCallback(
    (dateKey: string) => {
      clearCloseTimer();
      clearHoldTimer();
      setActiveDay({
        dateKey,
        rect: null,
        mode: "pinned",
        viewport: { width: window.innerWidth, height: window.innerHeight },
      });
    },
    [clearCloseTimer, clearHoldTimer]
  );

  const getCellInteractionProps = useCallback(
    (dateKey: string, onSelect: () => void) => ({
      onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
        clearCloseTimer();
        const r = e.currentTarget.getBoundingClientRect();
        const vp = { width: window.innerWidth, height: window.innerHeight };
        setActiveDay((prev) => {
          if (prev?.mode === "pinned" && prev.dateKey === dateKey) return prev;
          return {
            dateKey,
            rect: {
              top: r.top,
              bottom: r.bottom,
              left: r.left,
              right: r.right,
              width: r.width,
            },
            mode: "hover",
            viewport: vp,
          };
        });
      },
      onMouseLeave: () => {
        scheduleClose(140);
      },
      onFocus: (e: React.FocusEvent<HTMLElement>) => {
        clearCloseTimer();
        const r = e.currentTarget.getBoundingClientRect();
        const vp = { width: window.innerWidth, height: window.innerHeight };
        setActiveDay((prev) => {
          if (prev?.mode === "pinned") return prev;
          return {
            dateKey,
            rect: {
              top: r.top,
              bottom: r.bottom,
              left: r.left,
              right: r.right,
              width: r.width,
            },
            mode: "focus",
            viewport: vp,
          };
        });
      },
      onBlur: (e: React.FocusEvent<HTMLElement>) => {
        const nextTarget = e.relatedTarget as Node | null;
        if (nextTarget && popoverRef.current?.contains(nextTarget)) {
          return;
        }
        scheduleClose(120);
      },
      onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
        const t = e.touches[0];
        if (!t) return;
        touchOriginRef.current = { x: t.clientX, y: t.clientY };
        holdTriggeredRef.current = false;
        clearHoldTimer();
        holdTimerRef.current = window.setTimeout(() => {
          holdTriggeredRef.current = true;
          onSelect();
          setActiveDay({
            dateKey,
            rect: null,
            mode: "pinned",
            viewport: { width: window.innerWidth, height: window.innerHeight },
          });
        }, 380);
      },
      onTouchMove: (e: React.TouchEvent<HTMLElement>) => {
        const t = e.touches[0];
        const origin = touchOriginRef.current;
        if (!t || !origin) return;
        const dist = Math.hypot(t.clientX - origin.x, t.clientY - origin.y);
        if (dist > 8) {
          clearHoldTimer();
        }
      },
      onTouchEnd: () => {
        clearHoldTimer();
      },
      onTouchCancel: () => {
        clearHoldTimer();
      },
      onClick: () => {
        if (holdTriggeredRef.current) {
          holdTriggeredRef.current = false;
          return;
        }
        onSelect();
      },
    }),
    [clearCloseTimer, clearHoldTimer, scheduleClose]
  );

  const onPopoverMouseEnter = useCallback(() => {
    clearCloseTimer();
  }, [clearCloseTimer]);

  const onPopoverMouseLeave = useCallback(() => {
    scheduleClose(140);
  }, [scheduleClose]);

  return {
    activeDay,
    popoverRef,
    closeOverlay,
    openPinnedDay,
    getCellInteractionProps,
    onPopoverMouseEnter,
    onPopoverMouseLeave,
  };
}

interface DayItineraryOverlayProps {
  activeDay: ActiveDayState | null;
  popoverRef: React.RefObject<HTMLDivElement | null>;
  title: string;
  subtitle?: string;
  itemCount: number;
  onClose: () => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  children: ReactNode;
}

export function DayItineraryOverlay({
  activeDay,
  popoverRef,
  title,
  subtitle,
  itemCount,
  onClose,
  onMouseEnter,
  onMouseLeave,
  children,
}: DayItineraryOverlayProps) {
  if (!activeDay) return null;

  const isPinnedSheet =
    activeDay.mode === "pinned" ||
    activeDay.rect === null ||
    activeDay.viewport.width < 640;

  if (isPinnedSheet) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-3 sm:items-center"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label={`Full itinerary for ${title}`}
      >
        <div
          ref={popoverRef}
          className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-[#F8F9FC] px-4 py-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#4C499E]">
                {subtitle ?? "Full Day Itinerary"}
              </p>
              <h4 className="text-sm font-bold text-[#1E2433]">
                {title} · {itemCount} {itemCount === 1 ? "item" : "items"}
              </h4>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-[#525B6E] hover:border-[#4C499E] hover:text-[#4C499E]"
            >
              Close
            </button>
          </div>
          <div className="max-h-[70vh] space-y-2.5 overflow-y-auto p-4">
            {children}
          </div>
        </div>
      </div>
    );
  }

  const vw = activeDay.viewport.width;
  const vh = activeDay.viewport.height;
  const width = Math.min(380, vw - 24);
  const left = Math.max(12, Math.min(activeDay.rect!.left, vw - width - 12));
  const openAbove =
    activeDay.rect!.bottom + 340 > vh && activeDay.rect!.top > 280;
  const top = openAbove
    ? Math.max(12, activeDay.rect!.top - Math.min(360, vh - 24) - 8)
    : Math.min(activeDay.rect!.bottom + 8, Math.max(12, vh - 260));

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`Itinerary for ${title}`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        position: "fixed",
        top,
        left,
        width,
        maxHeight: "min(380px, calc(100vh - 24px))",
      }}
      className="z-50 flex flex-col overflow-hidden rounded-2xl border border-[#4C499E]/30 bg-white shadow-[0_14px_40px_rgba(15,23,42,0.18)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-[#F8F9FC] px-3.5 py-2.5">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#4C499E]">
            {subtitle ?? "Full Day Itinerary"}
          </p>
          <h4 className="text-xs font-bold text-[#1E2433]">
            {title} · {itemCount} {itemCount === 1 ? "item" : "items"}
          </h4>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close day itinerary"
          className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#525B6E] hover:border-[#4C499E]"
        >
          Esc / ×
        </button>
      </div>
      <div className="space-y-2 overflow-y-auto p-3">{children}</div>
    </div>
  );
}
