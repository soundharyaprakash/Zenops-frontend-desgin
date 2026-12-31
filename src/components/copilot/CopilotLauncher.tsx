"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BellOff,
  Bell,
  Eye,
  EyeOff,
  FileText,
  Footprints,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { useCopilot } from "./CopilotProvider";
import { CopilotPanel } from "./CopilotPanel";
import { CopilotPet } from "./CopilotPet";
import {
  DEFAULT_PET_PREFS,
  PET_EDGE_MARGIN,
  PET_SIZE,
  clampPetBottom,
  loadPetPrefs,
  savePetPrefs,
} from "@/lib/copilot/petPrefs";

type PetPrefs = typeof DEFAULT_PET_PREFS;
import {
  GREET_DURATION_MS,
  GREET_INTERVAL_MS,
  computeGreetingPlacement,
  createGreetingScheduler,
} from "@/lib/copilot/greetingScheduler";
import { cn } from "@/lib/utils";

const DRAG_THRESHOLD_PX = 5;
const SLEEP_IDLE_MS = 90_000;
const LONG_PRESS_MS = 500;
const NEAR_ENTER_PX = 80;
const NEAR_EXIT_PX = 110;
const DRAG_WALK_STOP_MS = 140;
const SHY_TAP_MS = 1_800;

function getHighestSeverity(insights: Array<{ severity?: string }> = []) {
  if (insights.some((i) => i.severity === "critical")) return "critical";
  if (insights.some((i) => i.severity === "warning")) return "warning";
  if (insights.some((i) => i.severity === "info")) return "info";
  return null;
}

export function CopilotLauncher() {
  const {
    isOpen,
    open,
    toggle,
    isThinking,
    isStreaming,
    messages,
    insights,
    sendMessage,
    launcherButtonRef,
  } = useCopilot();

  const [hasLoadedPanel, setHasLoadedPanel] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [prefs, setPrefs] = useState<PetPrefs>(DEFAULT_PET_PREFS);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dragPos, setDragPos] = useState<{ left: number; bottom: number } | null>(null);
  const [walkOffsetX, setWalkOffsetX] = useState(0);
  const [isWalking, setIsWalking] = useState(false);
  const [facing, setFacing] = useState<"left" | "right">("left");
  const [isHovered, setIsHovered] = useState(false);
  const [nearSide, setNearSide] = useState<"left" | "right" | null>(null);
  const [eyeOffset, setEyeOffset] = useState<{ x: number; y: number } | null>(null);
  const [tapWave, setTapWave] = useState(false);
  const [isShyHover, setIsShyHover] = useState(false);
  const [isShyTap, setIsShyTap] = useState(false);
  const [isGreetingBubble, setIsGreetingBubble] = useState(false);
  const [greetingPlacement, setGreetingPlacement] = useState<ReturnType<
    typeof computeGreetingPlacement
  > | null>(null);
  const [dragWalking, setDragWalking] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isIdleSleep, setIsIdleSleep] = useState(false);
  const [transientFeedback, setTransientFeedback] = useState<"success" | "error" | null>(null);

  const walkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const walkStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapWaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shyTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const greetSchedulerRef = useRef<ReturnType<typeof createGreetingScheduler> | null>(null);
  const dragWalkStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFeedbackMsgIdRef = useRef<string | null>(null);
  const lastDragXRef = useRef<number | null>(null);
  const nearSideRef = useRef<"left" | "right" | null>(null);
  const isShyHoverRef = useRef(false);
  const greetGuardRef = useRef({
    hidden: false,
    dnd: false,
    isOpen: false,
    isDragging: false,
    isThinking: false,
    isStreaming: false,
    petFeedback: null as "success" | "error" | null,
    isShy: false,
    nearSide: null as "left" | "right" | null,
  });
  const rafRef = useRef<number | null>(null);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);

  const dragRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    startLeft: number;
    startBottom: number;
    moved: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    startLeft: 0,
    startBottom: 24,
    moved: false,
  });
  const justDraggedRef = useRef(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFiredRef = useRef(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Derive brief success / error pet feedback from latest completed assistant turn
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant" || last.isStreaming || isThinking || isStreaming) {
      return;
    }
    if (lastFeedbackMsgIdRef.current === last.id) return;
    lastFeedbackMsgIdRef.current = last.id;

    const nextFb = last.error ? "error" : "success";
    setTransientFeedback(nextFb);
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setTransientFeedback(null);
    }, 2400);
  }, [messages, isThinking, isStreaming]);

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      clearLongPress();
      if (walkTimerRef.current) clearTimeout(walkTimerRef.current);
      if (walkStopTimerRef.current) clearTimeout(walkStopTimerRef.current);
      if (tapWaveTimerRef.current) clearTimeout(tapWaveTimerRef.current);
      if (shyTapTimerRef.current) clearTimeout(shyTapTimerRef.current);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      if (greetSchedulerRef.current) greetSchedulerRef.current.stop();
      if (dragWalkStopTimerRef.current) clearTimeout(dragWalkStopTimerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [clearLongPress]);

  // Keep latest state in a ref so the single 30s greeting timer never restarts on re-render/hover/route change
  greetGuardRef.current = {
    hidden: prefs.hidden,
    dnd: prefs.dnd,
    isOpen,
    isDragging,
    isThinking,
    isStreaming,
    petFeedback: transientFeedback,
    isShy: isShyHover || isShyTap,
    nearSide,
  };

  // Single drift-free scheduler: exact 30s start-to-start (5s display is inside the 30s).
  // Skips open/DND/hidden/busy without resetting the schedule, and never bursts missed greetings.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const scheduler = createGreetingScheduler({
      intervalMs: GREET_INTERVAL_MS,
      durationMs: GREET_DURATION_MS,
      shouldSkip: (() => {
        const g = greetGuardRef.current;
        return Boolean(
          document.hidden ||
            g.hidden ||
            g.dnd ||
            g.isOpen ||
            g.isDragging ||
            g.isThinking ||
            g.isStreaming ||
            g.petFeedback === "error" ||
            g.petFeedback === "success" ||
            g.isShy ||
            g.nearSide
        );
      }) as () => false,
      onShow: () => setIsGreetingBubble(true),
      onHide: () => setIsGreetingBubble(false),
    });
    greetSchedulerRef.current = scheduler;

    return () => {
      scheduler.stop();
      greetSchedulerRef.current = null;
    };
  }, []);

  // One rAF-throttled pointermove listener for shy face hover, hand-raise hysteresis (80/110px) & eye tracking
  useEffect(() => {
    if (typeof window === "undefined" || prefs.hidden || prefs.dnd || isDragging) {
      nearSideRef.current = null;
      isShyHoverRef.current = false;
      setNearSide(null);
      setIsShyHover(false);
      setEyeOffset(null);
      return;
    }

    const evaluate = () => {
      rafRef.current = null;
      const pt = lastPointerRef.current;
      const el = launcherButtonRef.current;
      if (!pt || !el) return;
      const rect = el.getBoundingClientRect();

      // Head/face region covers top ~48% of the robot button
      const overHead =
        pt.x >= rect.left + 4 &&
        pt.x <= rect.right - 4 &&
        pt.y >= rect.top + 4 &&
        pt.y <= rect.top + rect.height * 0.48;
      if (isShyHoverRef.current !== overHead) {
        isShyHoverRef.current = overHead;
        setIsShyHover(overHead);
      }

      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height * 0.38;
      const dx = pt.x - cx;
      const dy = pt.y - cy;
      const dist = Math.hypot(dx, dy);

      const wasNear = nearSideRef.current !== null;
      const isNowNear = wasNear ? dist <= NEAR_EXIT_PX : dist <= NEAR_ENTER_PX;

      if (isNowNear) {
        const sideHit = dx < 0 ? "left" : "right";
        if (nearSideRef.current !== sideHit) {
          nearSideRef.current = sideHit;
          setNearSide(sideHit);
        }
        const nx = Math.max(-2.2, Math.min(2.2, (dx / 120) * 2.2));
        const ny = Math.max(-1.6, Math.min(1.6, (dy / 120) * 1.6));
        setEyeOffset((prev) =>
          prev && Math.abs(prev.x - nx) < 0.2 && Math.abs(prev.y - ny) < 0.2
            ? prev
            : { x: nx, y: ny }
        );
      } else if (wasNear) {
        nearSideRef.current = null;
        setNearSide(null);
        setEyeOffset(null);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      if (!rafRef.current) {
        rafRef.current = requestAnimationFrame(evaluate);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [prefs.hidden, prefs.dnd, isDragging, launcherButtonRef]);

  // "Walk around" idle toggle (off by default; stops on hover, open chat, DND, drag, or reduced motion)
  useEffect(() => {
    if (walkTimerRef.current) clearTimeout(walkTimerRef.current);
    const canWalk =
      prefs.walkAround &&
      !prefs.hidden &&
      !prefs.dnd &&
      !isOpen &&
      !isDragging &&
      !isHovered &&
      !nearSide &&
      !isShyHover &&
      !isShyTap &&
      !isGreetingBubble &&
      !isThinking &&
      !isStreaming &&
      !reducedMotion;

    if (!canWalk) {
      setWalkOffsetX(0);
      setIsWalking(false);
      return;
    }

    const scheduleNext = () => {
      walkTimerRef.current = setTimeout(() => {
        const direction = prefs.side === "left" ? "right" : "left";
        const distance = 48 + Math.round(Math.random() * 52);
        setFacing(direction);
        setIsWalking(true);
        setWalkOffsetX((prev) => (prev === 0 ? (direction === "right" ? distance : -distance) : 0));

        if (walkStopTimerRef.current) clearTimeout(walkStopTimerRef.current);
        walkStopTimerRef.current = setTimeout(() => {
          setIsWalking(false);
          scheduleNext();
        }, 1600);
      }, 6500);
    };

    scheduleNext();
    return () => {
      if (walkTimerRef.current) clearTimeout(walkTimerRef.current);
      if (walkStopTimerRef.current) clearTimeout(walkStopTimerRef.current);
    };
  }, [
    prefs.walkAround,
    prefs.hidden,
    prefs.dnd,
    prefs.side,
    isOpen,
    isDragging,
    isHovered,
    nearSide,
    isShyHover,
    isShyTap,
    isGreetingBubble,
    isThinking,
    isStreaming,
    reducedMotion,
  ]);

  // Hydration-safe prefs load, resize clamping & prefers-reduced-motion tracking
  useEffect(() => {
    setMounted(true);
    setPrefs(loadPetPrefs());
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (mq) {
      setReducedMotion(mq.matches);
      const onMq = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
      mq.addEventListener?.("change", onMq);
      const onResize = () => {
        setPrefs((prev) => ({
          ...prev,
          bottomOffset: clampPetBottom(prev.bottomOffset, window.innerHeight),
        }));
      };
      window.addEventListener("resize", onResize);
      return () => {
        mq.removeEventListener?.("change", onMq);
        window.removeEventListener("resize", onResize);
      };
    }
    const onResize = () => {
      setPrefs((prev) => ({
        ...prev,
        bottomOffset: clampPetBottom(prev.bottomOffset, window.innerHeight),
      }));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Persist prefs to localStorage["zenops.copilot.pet"]
  const updatePrefs = useCallback((patch: Partial<PetPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePetPrefs(next);
      return next;
    });
  }, []);

  // Lazy-mount panel on first open
  useEffect(() => {
    if (isOpen && !hasLoadedPanel) setHasLoadedPanel(true);
  }, [isOpen, hasLoadedPanel]);

  // Global Ctrl+J / Cmd+J shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggle]);

  // Close context menu on outside click or Esc
  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [menuOpen]);

  // Idle timer for sleeping state
  const resetSleepTimer = useCallback(() => {
    setIsIdleSleep(false);
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => {
      setIsIdleSleep(true);
    }, SLEEP_IDLE_MS);
  }, []);

  useEffect(() => {
    resetSleepTimer();
    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };
  }, [isOpen, isThinking, isStreaming, transientFeedback, resetSleepTimer]);

  // Determine severity & urgent alert guard (never sleep during critical insight)
  const highestSeverity = useMemo(() => getHighestSeverity(insights), [insights]);
  const hasUrgentAlert = useMemo(
    () => insights.some((i) => i.severity === "critical"),
    [insights]
  );

  // Derive robot states
  const petState = useMemo(() => {
    if (isDragging) return "dragged";
    if (isThinking) return "thinking";
    if (isStreaming) return "talking";
    if (transientFeedback === "error") return "error";
    if (transientFeedback === "success") return "success";
    if (isWalking && !reducedMotion) return "walking";
    if ((prefs.dnd || isIdleSleep) && !hasUrgentAlert && !isOpen) return "sleeping";
    return "idle";
  }, [
    isDragging,
    isThinking,
    isStreaming,
    transientFeedback,
    isWalking,
    reducedMotion,
    prefs.dnd,
    isIdleSleep,
    hasUrgentAlert,
    isOpen,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    resetSleepTimer();
    longPressFiredRef.current = false;
    clearLongPress();

    if (e.pointerType === "touch") {
      longPressTimerRef.current = setTimeout(() => {
        longPressFiredRef.current = true;
        setMenuOpen(true);
      }, LONG_PRESS_MS);
    }

    const rect = e.currentTarget.getBoundingClientRect();
    lastDragXRef.current = e.clientX;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startLeft: rect.left,
      startBottom: window.innerHeight - rect.bottom,
      moved: false,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;

    clearLongPress();
    if (longPressFiredRef.current) return;

    d.moved = true;
    setIsDragging(true);
    setMenuOpen(false);
    setIsGreetingBubble(false);

    if (lastDragXRef.current !== null) {
      const stepDx = e.clientX - lastDragXRef.current;
      if (Math.abs(stepDx) > 1) {
        setFacing(stepDx < 0 ? "left" : "right");
      }
    }
    lastDragXRef.current = e.clientX;
    if (!reducedMotion) {
      setDragWalking(true);
      if (dragWalkStopTimerRef.current) clearTimeout(dragWalkStopTimerRef.current);
      dragWalkStopTimerRef.current = setTimeout(() => {
        setDragWalking(false);
      }, DRAG_WALK_STOP_MS);
    }

    const maxLeft = Math.max(PET_EDGE_MARGIN, window.innerWidth - PET_SIZE - PET_EDGE_MARGIN);
    const nextLeft = Math.max(PET_EDGE_MARGIN, Math.min(maxLeft, d.startLeft + dx));
    const nextBottom = clampPetBottom(d.startBottom - dy, window.innerHeight);
    setDragPos({ left: nextLeft, bottom: nextBottom });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (d.pointerId !== e.pointerId) return;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    clearLongPress();
    const didDrag = d.moved;
    if (dragWalkStopTimerRef.current) clearTimeout(dragWalkStopTimerRef.current);
    setDragWalking(false);
    lastDragXRef.current = null;
    dragRef.current.pointerId = null;
    dragRef.current.moved = false;

    if (longPressFiredRef.current) {
      justDraggedRef.current = true;
      setTimeout(() => {
        justDraggedRef.current = false;
      }, 160);
      setIsDragging(false);
      setDragPos(null);
      return;
    }

    if (didDrag) {
      justDraggedRef.current = true;
      setTimeout(() => {
        justDraggedRef.current = false;
      }, 120);
      setIsDragging(false);

      if (dragPos) {
        const centerX = dragPos.left + PET_SIZE / 2;
        const nextSide = centerX < window.innerWidth / 2 ? "left" : "right";
        const bottomOffset = clampPetBottom(dragPos.bottom, window.innerHeight);
        if (!reducedMotion) {
          setFacing(nextSide);
          setIsWalking(true);
          if (walkStopTimerRef.current) clearTimeout(walkStopTimerRef.current);
          walkStopTimerRef.current = setTimeout(() => {
            setIsWalking(false);
          }, 700);
        }
        setWalkOffsetX(0);
        updatePrefs({ side: nextSide, bottomOffset });
      }
      setDragPos(null);
    }
  };

  const handleButtonClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (justDraggedRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    resetSleepTimer();
    const pointerType = (e.nativeEvent as PointerEvent | undefined)?.pointerType;
    if (pointerType === "touch" && !prefs.dnd) {
      const rect = e.currentTarget.getBoundingClientRect();
      const tappedHead = e.clientY <= rect.top + rect.height * 0.48;
      if (tappedHead) {
        setIsShyTap(true);
        if (shyTapTimerRef.current) clearTimeout(shyTapTimerRef.current);
        shyTapTimerRef.current = setTimeout(() => setIsShyTap(false), SHY_TAP_MS);
      } else {
        setTapWave(true);
        if (tapWaveTimerRef.current) clearTimeout(tapWaveTimerRef.current);
        tapWaveTimerRef.current = setTimeout(() => setTapWave(false), 900);
      }
    }
    toggle();
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    resetSleepTimer();
    setMenuOpen((v) => !v);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      e.preventDefault();
      setMenuOpen(true);
    }
  };

  const handleSummarize = () => {
    setMenuOpen(false);
    if (!isOpen) open();
    sendMessage("Summarize this page");
  };

  const handleResetPosition = () => {
    setMenuOpen(false);
    updatePrefs({ side: "right", bottomOffset: DEFAULT_PET_PREFS.bottomOffset });
  };

  const updateGreetingPlacement = useCallback(() => {
    const el = launcherButtonRef.current;
    if (!el || typeof window === "undefined") return;
    setGreetingPlacement(
      computeGreetingPlacement({
        robotRect: el.getBoundingClientRect(),
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      })
    );
  }, [launcherButtonRef]);

  useEffect(() => {
    if (!isGreetingBubble || typeof window === "undefined") return;
    updateGreetingPlacement();
    window.addEventListener("resize", updateGreetingPlacement, { passive: true });
    window.addEventListener("orientationchange", updateGreetingPlacement, { passive: true });
    return () => {
      window.removeEventListener("resize", updateGreetingPlacement);
      window.removeEventListener("orientationchange", updateGreetingPlacement);
    };
  }, [isGreetingBubble, prefs.side, prefs.bottomOffset, updateGreetingPlacement]);

  const isMobileViewport = mounted && typeof window !== "undefined" && window.innerWidth < 768;
  const side = prefs.side === "left" ? "left" : "right";
  const restingStyle: React.CSSProperties | undefined = dragPos
    ? { left: `${dragPos.left}px`, bottom: `${dragPos.bottom}px`, right: "auto" }
    : isMobileViewport
    ? undefined
    : {
        bottom: `${prefs.bottomOffset}px`,
        [side]: `${PET_EDGE_MARGIN}px`,
        transform: walkOffsetX ? `translateX(${walkOffsetX}px)` : "none",
      };

  const ariaLabel = isOpen
    ? "Close ZenOps Copilot"
    : !prefs.dnd && insights.length > 0
    ? `Open ZenOps Copilot (${insights.length} ${highestSeverity || "info"} insight${insights.length === 1 ? "" : "s"})`
    : "Open ZenOps Copilot";

  return (
    <>
      {hasLoadedPanel && <CopilotPanel />}

      <div
        style={restingStyle}
        className={cn(
          "fixed z-[70] group no-print",
          isMobileViewport &&
            "bottom-[calc(72px+env(safe-area-inset-bottom))] right-[calc(12px+env(safe-area-inset-right))]",
          !mounted &&
            "bottom-[calc(72px+env(safe-area-inset-bottom))] md:bottom-[24px] right-[calc(12px+env(safe-area-inset-right))] md:right-[24px]",
          !dragPos &&
            "transition-[left,right,bottom,transform] duration-[650ms] ease-in-out motion-reduce:transition-none",
          isOpen && "max-sm:hidden"
        )}
      >
        {/* Hover / Focus Tooltip */}
        {!menuOpen && !isDragging && (
          <div
            role="tooltip"
            className={cn(
              "pointer-events-none absolute bottom-full mb-2 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-overlay text-white text-[11px] font-medium whitespace-nowrap shadow-lg opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-all duration-150",
              side === "left" ? "left-0" : "right-0"
            )}
          >
            {isOpen
              ? "Close Copilot (Esc)"
              : "Ask Copilot (Ctrl+J) · Drag to move · Right-click menu"}
          </div>
        )}

        {/* Right-click / Keyboard Context Menu */}
        {menuOpen && (
          <div
            ref={menuRef}
            role="menu"
            aria-label="Copilot robot menu"
            className={cn(
              "absolute bottom-full mb-2 w-48 rounded-xl border border-border-strong bg-surface text-text-default shadow-xl p-1 text-xs z-[80]",
              side === "left" ? "left-0" : "right-0"
            )}
          >
            <button
              type="button"
              role="menuitem"
              onClick={handleSummarize}
              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-sunken cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>Summarize this page</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                updatePrefs({ dnd: !prefs.dnd });
                setMenuOpen(false);
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-sunken cursor-pointer"
            >
              {prefs.dnd ? (
                <Bell className="h-3.5 w-3.5 text-success shrink-0" />
              ) : (
                <BellOff className="h-3.5 w-3.5 text-text-muted shrink-0" />
              )}
              <span>{prefs.dnd ? "Turn off Do not disturb" : "Do not disturb"}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                updatePrefs({ walkAround: !prefs.walkAround });
                setMenuOpen(false);
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-sunken cursor-pointer"
            >
              <Footprints
                className={cn(
                  "h-3.5 w-3.5 shrink-0",
                  prefs.walkAround ? "text-primary" : "text-text-muted"
                )}
              />
              <span>{prefs.walkAround ? "Walk around: On" : "Walk around: Off"}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={handleResetPosition}
              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-sunken cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5 text-text-muted shrink-0" />
              <span>Reset position</span>
            </button>
            <div className="my-1 border-t border-border" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                updatePrefs({ hidden: !prefs.hidden });
                setMenuOpen(false);
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-sunken cursor-pointer"
            >
              {prefs.hidden ? (
                <Eye className="h-3.5 w-3.5 text-primary shrink-0" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 text-text-muted shrink-0" />
              )}
              <span>{prefs.hidden ? "Show robot" : "Hide robot"}</span>
            </button>
          </div>
        )}

        {/* Launcher Button: Mini Robot or Fallback Round Button */}
        {prefs.hidden ? (
          <button
            ref={launcherButtonRef}
            type="button"
            onClick={handleButtonClick}
            onContextMenu={handleContextMenu}
            onKeyDown={handleKeyDown}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label={ariaLabel}
            aria-expanded={isOpen}
            aria-haspopup="menu"
            aria-controls="zenops-copilot-dialog"
            style={{
              background: "var(--brand-gradient)",
              touchAction: "none",
              WebkitTouchCallout: "none",
              WebkitUserSelect: "none",
            }}
            className={cn(
              "relative w-14 h-14 rounded-full text-white flex items-center justify-center cursor-grab active:cursor-grabbing select-none transition-all duration-200",
              "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-app",
              "hover:scale-[1.08] hover:brightness-110 hover:shadow-[0_0_26px_rgba(25,200,240,0.6)]",
              !isOpen && "animate-copilot-float animate-copilot-glow motion-reduce:animate-none",
              isOpen && "shadow-lg"
            )}
          >
            <span className="relative w-6 h-6 flex items-center justify-center" aria-hidden="true">
              <Sparkles
                className={cn(
                  "w-6 h-6 text-white absolute transition-all duration-200",
                  isOpen ? "opacity-0 rotate-90 scale-50" : "opacity-100 rotate-0 scale-100"
                )}
              />
              <X
                className={cn(
                  "w-6 h-6 text-white absolute transition-all duration-200",
                  isOpen ? "opacity-100 rotate-0 scale-100" : "opacity-0 -rotate-90 scale-50"
                )}
              />
            </span>
          </button>
        ) : (
          <button
            ref={launcherButtonRef}
            type="button"
            onClick={handleButtonClick}
            onContextMenu={handleContextMenu}
            onKeyDown={handleKeyDown}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerEnter={() => {
              setIsHovered(true);
              resetSleepTimer();
            }}
            onPointerLeave={() => setIsHovered(false)}
            aria-label={ariaLabel}
            aria-expanded={isOpen}
            aria-haspopup="menu"
            aria-controls="zenops-copilot-dialog"
            style={{
              touchAction: "none",
              WebkitTouchCallout: "none",
              WebkitUserSelect: "none",
            }}
            className={cn(
              "relative w-[62px] h-[72px] md:w-[82px] md:h-[96px] rounded-2xl flex items-end justify-center bg-transparent cursor-grab active:cursor-grabbing select-none",
              "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-app",
              "hover:scale-[1.04] transition-transform duration-150 motion-reduce:transition-none"
            )}
          >
            <CopilotPet
              state={petState}
              facing={facing}
              anchorSide={side}
              greetingPlacement={greetingPlacement}
              nearSide={nearSide}
              eyeOffset={eyeOffset}
              tapWave={tapWave}
              isShy={isShyHover || isShyTap}
              isGreetingBubble={isGreetingBubble}
              isDragWalking={dragWalking}
              onGreetingClick={() => {
                greetSchedulerRef.current?.dismiss();
                setIsGreetingBubble(false);
                if (!isOpen) open();
              }}
              highestSeverity={highestSeverity}
              dnd={prefs.dnd}
              isOpen={isOpen}
              isDragging={isDragging}
            />
          </button>
        )}
      </div>
    </>
  );
}
