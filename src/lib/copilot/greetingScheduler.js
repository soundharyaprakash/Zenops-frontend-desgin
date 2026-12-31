/**
 * Pure JS single-timer scheduler for Copilot greeting bubble.
 * - Fires at exact multiples of `intervalMs` (30s) measured from start to start.
 * - The `durationMs` (5s) display window lives inside the 30s cycle, never added to it.
 * - Uses ONE timer handle at a time (schedules the next state change: hide at start+5s, or next greet at start+30s).
 * - Skips greetings when `shouldSkip()` is true without resetting the schedule.
 * - Never replays missed greetings when a hidden tab becomes visible again.
 */

export const GREET_INTERVAL_MS = 30_000;
export const GREET_DURATION_MS = 5_000;

/**
 * Pure placement helper for the greeting bubble so it stays strictly inside
 * the viewport across 320px–1920px, flips horizontally & vertically when space
 * is short, and never triggers horizontal scroll.
 */
export function computeGreetingPlacement({
  robotRect = { left: 0, right: 0, top: 0, bottom: 0, width: 82, height: 96 },
  viewportWidth = 1024,
  viewportHeight = 768,
  edgeMargin = 12,
  preferredMaxWidth = 320,
  estimatedHeight = 48,
} = {}) {
  const safeVw = Math.max(240, Number(viewportWidth) || 1024);
  const safeVh = Math.max(240, Number(viewportHeight) || 768);

  // Prefer opening inward toward the center of the screen
  const spaceRight = safeVw - robotRect.left - edgeMargin;
  const spaceLeft = robotRect.right - edgeMargin;
  const horizontal = spaceRight >= spaceLeft ? "left" : "right";

  // Flip below the robot if space above is tight
  const spaceAbove = robotRect.top - edgeMargin;
  const spaceBelow = safeVh - robotRect.bottom - edgeMargin;
  const vertical = spaceAbove >= estimatedHeight + 12 || spaceAbove >= spaceBelow ? "top" : "bottom";

  // Clamp bubble width strictly to the available side space so it never clips off-screen
  const sideAvailable = horizontal === "left" ? spaceRight : spaceLeft;
  const maxWidth = Math.max(160, Math.min(preferredMaxWidth, safeVw - edgeMargin * 2, Math.floor(sideAvailable)));

  const originX = horizontal === "left" ? "left" : "right";
  const originY = vertical === "top" ? "bottom" : "top";

  return {
    horizontal, // "left" = align left-0 (grows right), "right" = align right-0 (grows left)
    vertical, // "top" = above robot, "bottom" = below robot
    maxWidth,
    transformOrigin: `${originY} ${originX}`,
  };
}

export function createGreetingScheduler({
  intervalMs = GREET_INTERVAL_MS,
  durationMs = GREET_DURATION_MS,
  shouldSkip = () => false,
  onShow = () => {},
  onHide = () => {},
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  let timerId = null;
  let stopped = false;
  let isVisible = false;
  let startTime = now();
  let nextSlotMs = startTime + intervalMs;

  const advanceToFutureSlot = (currentMs) => {
    while (nextSlotMs <= currentMs) {
      nextSlotMs += intervalMs;
    }
  };

  const scheduleNext = (delayMs, fn) => {
    if (timerId !== null) clearTimer(timerId);
    timerId = setTimer(fn, Math.max(0, delayMs));
  };

  const onTick = () => {
    if (stopped) return;
    const currentMs = now();

    // If tab resumed after being hidden past one or more slots, skip missed greetings
    // without bursting and align to the next scheduled 30s slot.
    if (shouldSkip()) {
      if (isVisible) {
        isVisible = false;
        onHide();
      }
      advanceToFutureSlot(currentMs);
      scheduleNext(nextSlotMs - currentMs, onTick);
      return;
    }

    // Advance slot immediately from the start of THIS greeting (drift-free 30s cadence)
    const hideAtMs = currentMs + durationMs;
    nextSlotMs = nextSlotMs <= currentMs ? nextSlotMs + intervalMs : nextSlotMs;
    advanceToFutureSlot(currentMs);

    isVisible = true;
    onShow(currentMs);

    // Single timer handles hiding at +5s, then reschedules itself for the exact next 30s slot
    scheduleNext(hideAtMs - currentMs, () => {
      if (stopped) return;
      if (isVisible) {
        isVisible = false;
        onHide();
      }
      const afterHideMs = now();
      advanceToFutureSlot(afterHideMs);
      scheduleNext(nextSlotMs - afterHideMs, onTick);
    });
  };

  scheduleNext(nextSlotMs - startTime, onTick);

  return {
    stop() {
      stopped = true;
      if (timerId !== null) {
        clearTimer(timerId);
        timerId = null;
      }
      isVisible = false;
    },
    dismiss() {
      if (isVisible) {
        isVisible = false;
        onHide();
      }
    },
  };
}
