"use client";

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const SEVERITY_STYLES = {
  critical: {
    antenna: "#F4506E",
  },
  warning: {
    antenna: "#F59E0B",
  },
  info: {
    antenna: "#06DAE1",
  },
};

/**
 * Set to false to switch back to the original inline SVG robot.
 */
export const USE_IMAGE_PET = true;

const LAYER_ORIGINS = {
  armLeft: "32.8% 61.8%",
  armRight: "65.9% 61.8%",
  legLeft: "40.1% 82.7%",
  legRight: "62.4% 82.7%",
  head: "47.8% 56.8%",
};

/**
 * Full-body mini robot for ZenOps Copilot.
 * Renders 6 layered PNGs from /copilot/*.png (328x384 canvas) at 82x96 desktop
 * and 62x72 mobile. Falls back to the inline SVG robot if any layer fails to load
 * or when USE_IMAGE_PET is set to false.
 */
export function CopilotPet(props) {
  const [imgFailed, setImgFailed] = useState(false);
  const handleImageError = (src) => {
    if (typeof console !== "undefined") {
      console.error(`[CopilotPet] Failed to load layered PNG: ${src}`);
    }
    setImgFailed(true);
  };
  const useImage = (props.useImage ?? USE_IMAGE_PET) && !imgFailed;
  if (useImage) return <CopilotPetLayered {...props} onImageError={handleImageError} />;
  return <CopilotPetSvg {...props} />;
}

const GREET_BODY_TEXT = "I'm here! How can I help you?";
const GREET_BODY_CHARS = Array.from(GREET_BODY_TEXT);

const GreetingSparkles = () => (
  <>
    {/* Soft brand-colored glow ring behind robot while greeting */}
    <span
      aria-hidden="true"
      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[68px] h-[68px] sm:w-[76px] sm:h-[76px] md:w-[94px] md:h-[94px] rounded-full border-2 border-[#06DAE1]/60 bg-[#01B5F9]/10 animate-pet-greet-glow-ring motion-reduce:hidden"
    />
    {/* Small CSS sparkles around the robot (smaller on mobile) */}
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-1 -left-1.5 sm:-left-2 w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-[1px] bg-[#34F4B8] animate-pet-greet-sparkle motion-reduce:hidden"
      style={{ animationDelay: "80ms" }}
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-3.5 -right-2 sm:top-4 sm:-right-2.5 w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-[1px] bg-[#06DAE1] animate-pet-greet-sparkle motion-reduce:hidden"
      style={{ animationDelay: "320ms" }}
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-9 -left-2 sm:top-10 sm:-left-3 w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full bg-[#01B5F9] animate-pet-greet-sparkle motion-reduce:hidden"
      style={{ animationDelay: "560ms" }}
    />
  </>
);

const GreetingBubble = ({ anchorSide = "right", placement = null, onClick }) => {
  const horiz = placement?.horizontal || (anchorSide === "left" ? "left" : "right");
  const vert = placement?.vertical || "top";
  const origin = placement?.transformOrigin || (horiz === "left" ? "bottom left" : "bottom right");
  const maxWidth = placement?.maxWidth ? `${placement.maxWidth}px` : undefined;

  return (
  <span
    role="button"
    tabIndex={0}
    onPointerDown={(e) => {
      // Prevent touch tap on bubble from initiating robot drag
      e.stopPropagation();
    }}
    onClick={(e) => {
      e.stopPropagation();
      onClick?.();
    }}
    onKeyDown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        onClick?.();
      }
    }}
    aria-label="Hi! I'm here! How can I help you? Open Copilot"
    style={{
      transformOrigin: origin,
      maxWidth,
      touchAction: "manipulation",
    }}
    className={cn(
      "pointer-events-auto cursor-pointer absolute z-30",
      "w-max max-w-[calc(100vw-24px)] min-h-[44px] flex items-center px-3.5 py-2 rounded-full text-left text-[12px] font-medium leading-none whitespace-nowrap overflow-hidden text-ellipsis",
      "bg-surface text-text-default border border-border-strong shadow-lg",
      "dark:shadow-[0_8px_24px_rgba(1,181,249,0.2)]",
      "hover:border-primary/60 transition-colors",
      "animate-pet-greet-bubble motion-reduce:animate-none",
      vert === "bottom" ? "top-full mt-2.5" : "bottom-full mb-2.5",
      horiz === "left"
        ? vert === "bottom" ? "left-0 rounded-tl-sm" : "left-0 rounded-bl-sm"
        : vert === "bottom" ? "right-0 rounded-tr-sm" : "right-0 rounded-br-sm"
    )}
  >
    {/* Reserved invisible full text prevents layout resize while typing */}
    <span className="relative block" aria-hidden="true">
      <span className="invisible select-none">
        Hi 👋 {GREET_BODY_TEXT}
      </span>
      <span className="absolute inset-0">
        <span className="animate-pet-greet-hi-pop motion-reduce:animate-none motion-reduce:opacity-100">
          Hi{" "}
          <span className="animate-pet-emoji-wave motion-reduce:animate-none">
            👋
          </span>
        </span>{" "}
        {GREET_BODY_CHARS.map((ch, idx) =>
          ch === " " ? (
            <React.Fragment key={idx}> </React.Fragment>
          ) : (
            <span
              key={idx}
              className="animate-pet-greet-char motion-reduce:animate-none motion-reduce:!opacity-100"
              style={{
                animationDelay: `${260 + Math.round((idx / Math.max(1, GREET_BODY_CHARS.length - 1)) * 1200)}ms`,
              }}
            >
              {ch}
            </span>
          )
        )}
      </span>
    </span>
  </span>
  );
};

function CopilotPetLayered({
  state = "idle",
  facing = "left",
  anchorSide = "right",
  greetingPlacement = null,
  nearSide = null,
  tapWave = false,
  isShy = false,
  isGreetingBubble = false,
  isDragWalking = false,
  onGreetingClick,
  dnd = false,
  isOpen = false,
  isDragging = false,
  onImageError,
}) {
  const layersContainerRef = useRef(null);

  useEffect(() => {
    const el = layersContainerRef.current;
    if (!el || !onImageError) return;
    const imgs = el.querySelectorAll("img");
    for (const img of imgs) {
      if (img.complete && img.naturalWidth === 0) {
        onImageError(img.getAttribute("src") || "unknown");
        break;
      }
    }
  }, [onImageError]);
  // Same reaction priority: error/success/thinking/talking > dragged > shy > hand raise > greeting > idle
  const baseState = isDragging ? "dragged" : state;
  const isBusy =
    baseState === "error" ||
    baseState === "success" ||
    baseState === "thinking" ||
    baseState === "talking";
  const isDragged = !isBusy && baseState === "dragged";
  const canReact = !isBusy && !isDragged && !dnd;

  const showShy = canReact && isShy;
  const showHandRaise = canReact && !showShy && (Boolean(nearSide) || tapWave);
  const showGreeting =
    canReact && !showShy && !showHandRaise && !isOpen && isGreetingBubble && baseState !== "sleeping";

  const displayState =
    (showShy || showHandRaise) && baseState === "sleeping" ? "idle" : baseState;

  const isSleeping = displayState === "sleeping";
  const isWalking =
    (displayState === "walking" && !showShy && !showHandRaise && !showGreeting) ||
    (isDragged && isDragWalking);
  const isThinking = displayState === "thinking";
  const isTalking = displayState === "talking";
  const isSuccess = displayState === "success";
  const isError = displayState === "error";
  const isIdle = displayState === "idle" && !showShy && !showHandRaise && !showGreeting;

  // Map screen-space cursor side to viewer side when robot is flipped horizontally
  const effectiveSide = showHandRaise
    ? nearSide || (tapWave ? "left" : null)
    : showGreeting
    ? "left"
    : null;
  const layerGreetSide =
    effectiveSide && facing === "right"
      ? effectiveSide === "left"
        ? "right"
        : "left"
      : effectiveSide;

  const raiseLeftArm =
    showShy || isSuccess || ((showHandRaise || showGreeting) && layerGreetSide === "left");
  const raiseRightArm =
    showShy || ((showHandRaise || showGreeting) && layerGreetSide === "right");

  const layerBase =
    "absolute inset-0 w-full h-full object-contain pointer-events-none select-none transition-transform duration-200 ease-out motion-reduce:transition-none";

  // Arm static transforms (used directly under reduced motion and when not animating)
  const armLeftTransform = showShy
    ? "rotate(112deg)"
    : isSuccess
    ? "rotate(118deg)"
    : raiseLeftArm
    ? "rotate(105deg)"
    : isThinking
    ? "rotate(56deg)"
    : undefined;

  const armRightTransform = showShy
    ? "rotate(-112deg)"
    : raiseRightArm
    ? "rotate(-105deg)"
    : undefined;

  const headTransform = isSleeping
    ? "translateY(3px) rotate(11deg)"
    : showShy
    ? "rotate(-7deg)"
    : isThinking
    ? "rotate(-6deg)"
    : undefined;

  return (
    <div className="relative w-[62px] h-[72px] md:w-[82px] md:h-[96px] flex items-end justify-center select-none">
      {/* Greeting Speech Bubble + Sparkles/Glow Ring */}
      {showGreeting && !isOpen && !dnd && (
        <>
          <GreetingSparkles />
          <GreetingBubble anchorSide={anchorSide} placement={greetingPlacement} onClick={onGreetingClick} />
        </>
      )}

      {/* Ground Shadow */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute bottom-0 h-2 rounded-full blur-[3px] transition-all duration-200",
          "bg-slate-900/25 dark:bg-[#01B5F9]/30",
          isDragged ? "w-10 opacity-35" : isSleeping ? "w-14 opacity-80" : "w-12 opacity-70"
        )}
      />

      {/* Layered Robot Container (flips horizontally when facing right) */}
      <div
        ref={layersContainerRef}
        style={{
          transform: facing === "right" ? "scaleX(-1)" : "none",
          transformOrigin: "center bottom",
        }}
        className={cn(
          "relative w-full h-full transition-transform duration-200 motion-reduce:transition-none",
          "drop-shadow-[0_4px_8px_rgba(15,23,42,0.28)] dark:drop-shadow-[0_6px_14px_rgba(1,181,249,0.26)]",
          isIdle && !isOpen && "animate-pet-breathe motion-reduce:animate-none",
          showGreeting && "animate-pet-greet-jump motion-reduce:animate-none",
          isWalking && "animate-pet-walk-bob motion-reduce:animate-none",
          showShy && "animate-pet-shy-wiggle motion-reduce:animate-none",
          isSuccess && "drop-shadow-[0_0_12px_rgba(52,244,184,0.65)]",
          isError && "drop-shadow-[0_0_12px_rgba(244,80,110,0.65)]"
        )}
      >
        {/* Body + limbs lower slightly when sleeping */}
        <div
          className="relative w-full h-full transition-transform duration-300 motion-reduce:transition-none"
          style={{ transform: isSleeping ? "translateY(4px)" : "translateY(0)" }}
        >
          {/* 1. leg-left (back) */}
          <img
            src="/copilot/leg-left.png"
            alt=""
            width={82}
            height={96}
            draggable={false}
            onError={() => onImageError("/copilot/leg-left.png")}
            style={{ transformOrigin: LAYER_ORIGINS.legLeft }}
            className={cn(
              layerBase,
              "z-[1]",
              isWalking && "animate-pet-leg-l motion-reduce:animate-none"
            )}
          />

          {/* 2. leg-right */}
          <img
            src="/copilot/leg-right.png"
            alt=""
            width={82}
            height={96}
            draggable={false}
            onError={() => onImageError("/copilot/leg-right.png")}
            style={{ transformOrigin: LAYER_ORIGINS.legRight }}
            className={cn(
              layerBase,
              "z-[2]",
              isWalking && "animate-pet-leg-r motion-reduce:animate-none"
            )}
          />

          {/* 3. body */}
          <img
            src="/copilot/body.png"
            alt=""
            width={82}
            height={96}
            draggable={false}
            onError={() => onImageError("/copilot/body.png")}
            className={cn(layerBase, "z-[3]", isSleeping && "opacity-85")}
          />

          {/* 4. arm-left (goes above head when raised) */}
          <img
            src="/copilot/arm-left.png"
            alt=""
            width={82}
            height={96}
            draggable={false}
            onError={() => onImageError("/copilot/arm-left.png")}
            style={{
              transformOrigin: LAYER_ORIGINS.armLeft,
              transform: armLeftTransform,
            }}
            className={cn(
              layerBase,
              raiseLeftArm ? "z-[7]" : "z-[4]",
              (showHandRaise || showGreeting) &&
                layerGreetSide === "left" &&
                "animate-pet-layer-wave-l motion-reduce:animate-none",
              isWalking && !raiseLeftArm && "animate-pet-layer-arm-walk-l motion-reduce:animate-none",
              isTalking && !raiseLeftArm && "animate-pet-layer-arm-talk-l motion-reduce:animate-none"
            )}
          />

          {/* 5. arm-right (goes above head when raised) */}
          <img
            src="/copilot/arm-right.png"
            alt=""
            width={82}
            height={96}
            draggable={false}
            onError={() => onImageError("/copilot/arm-right.png")}
            style={{
              transformOrigin: LAYER_ORIGINS.armRight,
              transform: armRightTransform,
            }}
            className={cn(
              layerBase,
              raiseRightArm ? "z-[7]" : "z-[5]",
              (showHandRaise || showGreeting) &&
                layerGreetSide === "right" &&
                "animate-pet-layer-wave-r motion-reduce:animate-none",
              isWalking && !raiseRightArm && "animate-pet-layer-arm-walk-r motion-reduce:animate-none",
              isTalking && !raiseRightArm && "animate-pet-layer-arm-talk-r motion-reduce:animate-none"
            )}
          />

          {/* 6. head (front unless an arm is raised) */}
          <div
            style={{
              transformOrigin: LAYER_ORIGINS.head,
              transform: headTransform,
            }}
            className={cn(
              "absolute inset-0 z-[6] transition-transform duration-200 ease-out motion-reduce:transition-none",
              isIdle && !isOpen && "animate-pet-layer-head-idle motion-reduce:animate-none",
              showGreeting && "animate-pet-greet-head-tilt motion-reduce:animate-none",
              isError && "animate-pet-layer-head-shake motion-reduce:animate-none"
            )}
          >
            <img
              src="/copilot/head.png"
              alt=""
              width={82}
              height={96}
              draggable={false}
              onError={() => onImageError("/copilot/head.png")}
              className={cn(layerBase, isSleeping && "opacity-85")}
            />
            {/* Shy pink cheek overlays on the face */}
            {showShy && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[35%] left-[48%] -translate-x-1/2 w-[48%] flex items-center justify-between"
              >
                <span className="w-2.5 h-1.5 md:w-3 md:h-2 rounded-full bg-pink-400/80 blur-[1px]" />
                <span className="w-2.5 h-1.5 md:w-3 md:h-2 rounded-full bg-pink-400/80 blur-[1px]" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Thinking dots overlay */}
      {isThinking && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-surface border border-border-strong shadow-sm"
        >
          <span className="w-1 h-1 rounded-full bg-[#06DAE1] animate-copilot-dot motion-reduce:animate-none" />
          <span className="w-1 h-1 rounded-full bg-[#01B5F9] animate-copilot-dot motion-reduce:animate-none" style={{ animationDelay: "150ms" }} />
          <span className="w-1 h-1 rounded-full bg-[#34F4B8] animate-copilot-dot motion-reduce:animate-none" style={{ animationDelay: "300ms" }} />
        </span>
      )}

      {/* Success check badge overlay */}
      {isSuccess && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-20 w-5 h-5 rounded-full bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center border-2 border-surface shadow-sm"
        >
          ✓
        </span>
      )}

      {/* Error indicator overlay */}
      {isError && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-20 w-5 h-5 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center border-2 border-surface shadow-sm"
        >
          !
        </span>
      )}

      {/* Sleeping "z" overlay */}
      {isSleeping && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-1 right-1 z-20 font-mono text-[11px] font-bold text-slate-500 dark:text-slate-300 leading-none select-none"
        >
          z
        </span>
      )}

      {/* Subtle DND Dash Dot when Do Not Disturb is active */}
      {dnd && !isOpen && (
        <span
          aria-hidden="true"
          className="absolute top-0.5 right-0.5 z-20 w-3.5 h-3.5 rounded-full bg-slate-500 border-2 border-surface flex items-center justify-center text-[8px] font-bold text-white leading-none"
          title="Do not disturb"
        >
          –
        </span>
      )}
    </div>
  );
}

/**
 * Original full-body mini robot SVG (~64x88px) kept behind USE_IMAGE_PET flag.
 * Pure SVG + CSS animations. Uses var(--brand-gradient) tokens for light & dark mode.
 * States: idle | walking | dragged | thinking | talking | success | error | sleeping.
 */
function CopilotPetSvg({
  state = "idle",
  facing = "left",
  anchorSide = "right",
  greetingPlacement = null,
  nearSide = null, // null | "left" | "right" (screen side of cursor)
  eyeOffset = null, // { x, y } | null (clamped pupil shift)
  tapWave = false,
  isShy = false,
  isGreetingBubble = false,
  isDragWalking = false,
  onGreetingClick,
  highestSeverity = null,
  dnd = false,
  isOpen = false,
  isDragging = false,
}) {
  // Priority: error/success/thinking/talking > dragged > shy > hand raise > greeting > idle
  const baseState = isDragging ? "dragged" : state;
  const isBusy =
    baseState === "error" ||
    baseState === "success" ||
    baseState === "thinking" ||
    baseState === "talking";
  const isDragged = !isBusy && baseState === "dragged";
  const canReact = !isBusy && !isDragged && !dnd;

  const showShy = canReact && isShy;
  const showHandRaise = canReact && !showShy && (Boolean(nearSide) || tapWave);
  const showGreeting =
    canReact && !showShy && !showHandRaise && !isOpen && isGreetingBubble && baseState !== "sleeping";

  // Wake up visually when shy or cursor is near / tapped on touch
  const displayState =
    (showShy || showHandRaise) && baseState === "sleeping" ? "idle" : baseState;

  // Map screen-space cursor side to SVG viewer side (accounting for scaleX(-1) flip when facing right)
  const effectiveSide = showHandRaise
    ? nearSide || (tapWave ? "left" : null)
    : showGreeting
    ? "left"
    : null;
  const svgGreetSide =
    effectiveSide && facing === "right"
      ? effectiveSide === "left"
        ? "right"
        : "left"
      : effectiveSide;
  const raiseLeftArm = (showHandRaise || showGreeting) && svgGreetSide === "left";
  const raiseRightArm = (showHandRaise || showGreeting) && svgGreetSide === "right";

  // Flip eye X offset when SVG is mirrored
  const eyeX = eyeOffset
    ? Math.max(-2.2, Math.min(2.2, facing === "right" ? -eyeOffset.x : eyeOffset.x))
    : 0;
  const eyeY = eyeOffset ? Math.max(-1.6, Math.min(1.6, eyeOffset.y)) : 0;

  const sev = !dnd && highestSeverity ? SEVERITY_STYLES[highestSeverity] || SEVERITY_STYLES.info : null;
  const antennaColor =
    displayState === "error"
      ? "#F4506E"
      : displayState === "success"
      ? "#34F4B8"
      : showShy
      ? "#F472B6"
      : sev?.antenna || "#06DAE1";

  const isSleeping = displayState === "sleeping";
  const isWalking =
    (displayState === "walking" && !showShy && !showHandRaise && !showGreeting) ||
    (isDragged && isDragWalking);
  const isThinking = displayState === "thinking";
  const isTalking = displayState === "talking";
  const isSuccess = displayState === "success";
  const isError = displayState === "error";
  const isIdle = displayState === "idle" && !showShy && !showHandRaise && !showGreeting;

  return (
    <div className="relative w-16 h-[88px] flex items-end justify-center select-none">
      {/* Greeting Speech Bubble + Sparkles/Glow Ring */}
      {showGreeting && !isOpen && !dnd && (
        <>
          <GreetingSparkles />
          <GreetingBubble anchorSide={anchorSide} placement={greetingPlacement} onClick={onGreetingClick} />
        </>
      )}

      {/* Ground Shadow */}
      <span
        aria-hidden="true"
        className={cn(
          "absolute bottom-0.5 h-2 rounded-full blur-[3px] transition-all duration-200",
          "bg-slate-900/20 dark:bg-[#01B5F9]/30",
          isDragged ? "w-8 opacity-35" : isSleeping ? "w-12 opacity-85" : "w-10 opacity-75"
        )}
      />

      {/* Full-body Robot SVG (flips horizontally when facing right while walking) */}
      <svg
        width="64"
        height="88"
        viewBox="0 0 64 88"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{
          transform: facing === "right" ? "scaleX(-1)" : "none",
          transformOrigin: "center center",
        }}
        className={cn(
          "relative transition-transform duration-200 drop-shadow-md",
          isIdle && !isOpen && "animate-pet-breathe motion-reduce:animate-none",
          showGreeting && "animate-pet-greet-jump motion-reduce:animate-none",
          isWalking && "animate-pet-walk-bob motion-reduce:animate-none",
          showShy && "animate-pet-shy-wiggle motion-reduce:animate-none",
          isError && "animate-pet-shake motion-reduce:animate-none",
          isSuccess && "drop-shadow-[0_0_12px_rgba(52,244,184,0.6)]",
          isDragged && "scale-105"
        )}
      >
        <defs>
          <linearGradient id="zen-pet-grad" x1="8" y1="8" x2="56" y2="82" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0166FC" />
            <stop offset="38%" stopColor="#01B5F9" />
            <stop offset="70%" stopColor="#06DAE1" />
            <stop offset="100%" stopColor="#34F4B8" />
          </linearGradient>
          <linearGradient id="zen-pet-shell" x1="12" y1="12" x2="52" y2="70" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--surface)" />
            <stop offset="100%" stopColor="var(--raised)" />
          </linearGradient>
        </defs>

        {/* Whole body shifts down smoothly when sitting in sleeping state */}
        <g
          className="transition-transform duration-300"
          style={{ transform: isSleeping ? "translateY(8px)" : "translateY(0)" }}
        >
          {/* LEGS */}
          {isSleeping ? (
            /* Tucked sitting legs */
            <g>
              <rect x="17" y="69" width="13" height="7" rx="3.5" fill="url(#zen-pet-shell)" stroke="url(#zen-pet-grad)" strokeWidth="2" />
              <rect x="34" y="69" width="13" height="7" rx="3.5" fill="url(#zen-pet-shell)" stroke="url(#zen-pet-grad)" strokeWidth="2" />
            </g>
          ) : (
            <g>
              {/* Left Leg */}
              <g
                className={cn(
                  isWalking && "animate-pet-leg-l motion-reduce:animate-none"
                )}
                style={{ transformOrigin: "26px 66px" }}
              >
                <rect x="22" y="66" width="8" height="14" rx="4" fill="url(#zen-pet-shell)" stroke="url(#zen-pet-grad)" strokeWidth="2" />
                <rect x="20" y="77" width="11" height="6" rx="3" fill="url(#zen-pet-grad)" />
              </g>

              {/* Right Leg */}
              <g
                className={cn(
                  isWalking && "animate-pet-leg-r motion-reduce:animate-none"
                )}
                style={{ transformOrigin: "38px 66px" }}
              >
                <rect x="34" y="66" width="8" height="14" rx="4" fill="url(#zen-pet-shell)" stroke="url(#zen-pet-grad)" strokeWidth="2" />
                <rect x="33" y="77" width="11" height="6" rx="3" fill="url(#zen-pet-grad)" />
              </g>
            </g>
          )}

          {/* LEFT ARM (viewer's left) */}
          <g
            className={cn(
              "transition-transform duration-300 ease-out motion-reduce:transition-none",
              raiseLeftArm && "animate-pet-wave-once motion-reduce:animate-none",
              !showShy && !raiseLeftArm && isIdle && !isOpen && "animate-pet-wave motion-reduce:animate-none",
              !showShy && !raiseLeftArm && isWalking && "animate-pet-arm-l motion-reduce:animate-none",
              !showShy && !raiseLeftArm && isTalking && "animate-pet-gesture-l motion-reduce:animate-none"
            )}
            style={{
              transformOrigin: "17px 49px",
              transform: showShy
                ? "rotate(142deg)"
                : raiseLeftArm
                ? "rotate(128deg)"
                : undefined,
            }}
          >
            {isSuccess ? (
              /* Raised thumbs-up arm */
              <g>
                <rect x="7" y="40" width="9" height="16" rx="4.5" transform="rotate(-24 11 48)" fill="url(#zen-pet-shell)" stroke="url(#zen-pet-grad)" strokeWidth="2" />
                <circle cx="9.5" cy="39" r="3.6" fill="#34F4B8" />
                <rect x="8.2" y="32" width="2.6" height="6" rx="1.3" fill="#34F4B8" />
              </g>
            ) : isThinking ? (
              /* Hand resting on chin */
              <g>
                <path d="M17 50 Q 10 47 21 39" stroke="url(#zen-pet-grad)" strokeWidth="6" strokeLinecap="round" fill="none" />
                <circle cx="22" cy="39" r="3.2" fill="var(--surface)" stroke="url(#zen-pet-grad)" strokeWidth="2" />
              </g>
            ) : isError ? (
              /* Hand scratching head */
              <g className="animate-pet-scratch motion-reduce:animate-none" style={{ transformOrigin: "17px 49px" }}>
                <path d="M17 48 Q 4 36 13 18" stroke="url(#zen-pet-grad)" strokeWidth="6" strokeLinecap="round" fill="none" />
                <circle cx="14" cy="18" r="3.2" fill="#F4506E" />
              </g>
            ) : (
              <g>
                <rect x="9" y="48" width="7.5" height="16" rx="3.75" fill="url(#zen-pet-shell)" stroke="url(#zen-pet-grad)" strokeWidth="2" />
                <circle cx="12.7" cy="64" r="3.2" fill="url(#zen-pet-grad)" />
              </g>
            )}
          </g>

          {/* RIGHT ARM (viewer's right) */}
          <g
            className={cn(
              "transition-transform duration-300 ease-out motion-reduce:transition-none",
              raiseRightArm && "animate-pet-wave-once-r motion-reduce:animate-none",
              !showShy && !raiseRightArm && isWalking && "animate-pet-arm-r motion-reduce:animate-none",
              !showShy && !raiseRightArm && isTalking && "animate-pet-gesture-r motion-reduce:animate-none"
            )}
            style={{
              transformOrigin: "47px 49px",
              transform: showShy
                ? "rotate(-142deg)"
                : raiseRightArm
                ? "rotate(-128deg)"
                : undefined,
            }}
          >
            <rect x="47.5" y="48" width="7.5" height="16" rx="3.75" fill="url(#zen-pet-shell)" stroke="url(#zen-pet-grad)" strokeWidth="2" />
            <circle cx="51.3" cy="64" r="3.2" fill="url(#zen-pet-grad)" />
          </g>

          {/* TORSO / BODY */}
          <rect
            x="18"
            y="45"
            width="28"
            height="23"
            rx="10"
            fill="url(#zen-pet-shell)"
            stroke="url(#zen-pet-grad)"
            strokeWidth="2.4"
          />
          {/* Chest Core Accent */}
          <rect x="24.5" y="52" width="15" height="9" rx="4.5" fill="#0B1426" />
          <path
            d="M27.5 56.5 H36.5"
            stroke="url(#zen-pet-grad)"
            strokeWidth="2.5"
            strokeLinecap="round"
            className={cn(isTalking && "animate-pet-pulse motion-reduce:animate-none")}
          />

          {/* NECK */}
          <rect x="28" y="40" width="8" height="6" rx="2" fill="url(#zen-pet-grad)" />

          {/* ANTENNA */}
          <line x1="32" y1="14" x2="32" y2="7" stroke="url(#zen-pet-grad)" strokeWidth="2.6" strokeLinecap="round" />
          <circle
            cx="32"
            cy="5.5"
            r="3.8"
            fill={antennaColor}
            className={cn(
              (isThinking || isTalking) && "animate-pet-pulse motion-reduce:animate-none"
            )}
          />

          {/* EAR PODS */}
          <rect x="8.5" y="22.5" width="5" height="10" rx="2.5" fill="url(#zen-pet-grad)" />
          <rect x="50.5" y="22.5" width="5" height="10" rx="2.5" fill="url(#zen-pet-grad)" />

          {/* HEAD */}
          <rect
            x="12.5"
            y="13"
            width="39"
            height="29"
            rx="13"
            fill="url(#zen-pet-shell)"
            stroke="url(#zen-pet-grad)"
            strokeWidth="2.6"
          />

          {/* DARK VISOR */}
          <rect x="17.5" y="19" width="29" height="17" rx="7.5" fill="#0B1426" />

          {/* FACE EXPRESSIONS */}
          {showShy ? (
            <>
              {/* Pink blushing cheeks */}
              <ellipse cx="22" cy="30.8" rx="3.4" ry="2" fill="#F472B6" fillOpacity="0.65" />
              <ellipse cx="42" cy="30.8" rx="3.4" ry="2" fill="#F472B6" fillOpacity="0.65" />
              {/* Happy closed eyes */}
              <path d="M22.5 27.5C23.8 25.1 26.7 25.1 28 27.5" stroke="#06DAE1" strokeWidth="2.1" strokeLinecap="round" />
              <path d="M36 27.5C37.3 25.1 40.2 25.1 41.5 27.5" stroke="#06DAE1" strokeWidth="2.1" strokeLinecap="round" />
              {/* Small shy smile */}
              <path d="M29.5 31.8C30.8 33 33.2 33 34.5 31.8" stroke="#34F4B8" strokeWidth="1.6" strokeLinecap="round" />
              {/* Hands softly covering lower edge of face */}
              <circle cx="20.5" cy="33.5" r="3.4" fill="var(--surface)" stroke="url(#zen-pet-grad)" strokeWidth="1.8" />
              <circle cx="43.5" cy="33.5" r="3.4" fill="var(--surface)" stroke="url(#zen-pet-grad)" strokeWidth="1.8" />
            </>
          ) : isSleeping ? (
            <>
              <path d="M22.5 28C23.7 29.7 26.3 29.7 27.5 28" stroke="#94A3B8" strokeWidth="2.1" strokeLinecap="round" />
              <path d="M36.5 28C37.7 29.7 40.3 29.7 41.5 28" stroke="#94A3B8" strokeWidth="2.1" strokeLinecap="round" />
              <text x="45" y="15" fill="#94A3B8" fontSize="9" fontWeight="700" fontFamily="monospace">
                z
              </text>
            </>
          ) : isSuccess ? (
            <path
              d="M24 27.5L29.5 32.5L40 22.5"
              stroke="#34F4B8"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : isError ? (
            <>
              <path d="M23 24L27 28M27 24L23 28" stroke="#F4506E" strokeWidth="2.1" strokeLinecap="round" />
              <path d="M37 24L41 28M41 24L37 28" stroke="#F4506E" strokeWidth="2.1" strokeLinecap="round" />
              <path d="M27.5 32C29 30.6 35 30.6 36.5 32" stroke="#F4506E" strokeWidth="1.7" strokeLinecap="round" />
            </>
          ) : isThinking ? (
            <>
              <circle cx="25" cy="27.5" r="2.1" fill="#06DAE1" className="animate-copilot-dot motion-reduce:animate-none" />
              <circle cx="32" cy="27.5" r="2.1" fill="#01B5F9" className="animate-copilot-dot motion-reduce:animate-none" style={{ animationDelay: "150ms" }} />
              <circle cx="39" cy="27.5" r="2.1" fill="#34F4B8" className="animate-copilot-dot motion-reduce:animate-none" style={{ animationDelay: "300ms" }} />
            </>
          ) : isTalking ? (
            <>
              <circle cx="25.5" cy="25" r="2.4" fill="#06DAE1" />
              <circle cx="38.5" cy="25" r="2.4" fill="#06DAE1" />
              <rect x="26.5" y="30" width="11" height="2.8" rx="1.4" fill="#34F4B8" className="animate-pet-pulse motion-reduce:animate-none" />
            </>
          ) : (
            <>
              <g
                className={cn(!showHandRaise && !showGreeting && "animate-pet-blink motion-reduce:animate-none")}
                style={{
                  transformOrigin: "32px 27px",
                  transform: `translate(${eyeX}px, ${eyeY}px)`,
                  transition: "transform 140ms ease-out",
                }}
              >
                <circle cx="25.5" cy="26.8" r="2.8" fill="#06DAE1" />
                <circle cx="38.5" cy="26.8" r="2.8" fill="#06DAE1" />
                <circle cx="26.4" cy="25.7" r="0.95" fill="#FFFFFF" />
                <circle cx="39.4" cy="25.7" r="0.95" fill="#FFFFFF" />
              </g>
              <path
                d="M28.5 31.5C30 32.9 34 32.9 35.5 31.5"
                stroke="#34F4B8"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </>
          )}
        </g>
      </svg>

      {/* Subtle DND Dash Dot when Do Not Disturb is active */}
      {dnd && !isOpen && (
        <span
          aria-hidden="true"
          className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-slate-500 border-2 border-surface flex items-center justify-center text-[8px] font-bold text-white leading-none"
          title="Do not disturb"
        >
          –
        </span>
      )}
    </div>
  );
}
