"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { useCopilot } from "./CopilotProvider";
import {
  getSuggestedPromptsForContext,
  mergeFollowUpSuggestions,
} from "@/lib/copilot/suggestedPrompts";
import { MarkdownText } from "./MarkdownText";
import { CopilotCardRenderer } from "./CopilotCards";
import { ReasoningSteps } from "./ReasoningSteps";
import { SourceChips } from "./SourceChips";
import { cn } from "@/lib/utils";
import { useTimezone } from "@/lib/timezone/timezone-context";

export function CopilotPanel() {
  const { formatDateTime } = useTimezone();
  const formatMsgTime = (iso: string) => formatDateTime(iso, { includeAbbreviation: true });
  const {
    isOpen,
    close,
    messages,
    isThinking,
    isStreaming,
    insights,
    contextChipDismissed,
    dismissContextChip,
    sendMessage,
    regenerateMessage,
    retryMessage,
    setFeedback,
    clearChat,
    currentContext,
  } = useCopilot();

  const [inputValue, setInputValue] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const pageSuggestions = useMemo(
    () => getSuggestedPromptsForContext(currentContext, 4),
    [currentContext]
  );

  const displayPageLabel = currentContext.pageLabel || currentContext.pageTitle;

  // Focus input on open
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      textareaRef.current?.focus();
    }, 30);
    return () => clearTimeout(timer);
  }, [isOpen]);

  // Esc to close + focus trap inside open panel
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
        return;
      }

      if (e.key === "Tab" && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey) {
          if (
            document.activeElement === first ||
            !panelRef.current.contains(document.activeElement)
          ) {
            last.focus();
            e.preventDefault();
          }
        } else {
          if (
            document.activeElement === last ||
            !panelRef.current.contains(document.activeElement)
          ) {
            first.focus();
            e.preventDefault();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, close]);

  // Auto-scroll to latest message or typing state
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isThinking, isStreaming]);

  // Auto-grow textarea up to 4 lines (~96px)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, 96);
    el.style.height = `${Math.max(nextHeight, 38)}px`;
  }, [inputValue]);

  const handleSend = async () => {
    const trimmed = inputValue.trim();
    if (!trimmed || isThinking) return;
    setInputValue("");
    await sendMessage(trimmed);
  };

  const handleKeyDownInput = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  if (!isOpen) return null;

  return (
    <div
      id="zenops-copilot-dialog"
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-label="ZenOps Copilot AI Assistant"
      className={cn(
        "fixed z-[70] flex flex-col bg-surface text-default rounded-2xl border border-border-strong dark:ring-1 dark:ring-white/10 shadow-xl overflow-hidden origin-bottom-right animate-copilot-panel-in",
        "inset-3 w-auto h-auto",
        "sm:inset-auto sm:bottom-[96px] sm:right-[24px] sm:w-[400px] sm:h-[min(640px,calc(100vh-120px))]"
      )}
    >
      {/* 1. HEADER */}
      <div className="px-4 py-3 border-b border-border dark:border-white/10 bg-surface flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center text-white shadow-sm shrink-0"
            style={{ background: "var(--brand-gradient)" }}
            aria-hidden="true"
          >
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-default leading-tight truncate">
              ZenOps Copilot
            </h2>
            <p className="text-[11px] text-muted truncate" title={currentContext.tenantName}>
              {currentContext.tenantName}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={clearChat}
            className="p-1.5 rounded-lg text-muted hover:text-default hover:bg-sunken transition-colors"
            aria-label="New chat"
            title="New chat"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={close}
            className="p-1.5 rounded-lg text-muted hover:text-default hover:bg-sunken transition-colors"
            aria-label="Close ZenOps Copilot"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 2. CONTEXT CHIP ROW */}
      {!contextChipDismissed && (
        <div className="px-4 py-2 border-b border-border/70 dark:border-white/10 bg-sunken/50 shrink-0 flex items-center justify-between gap-2">
          <div
            data-testid="copilot-context-chip"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface dark:bg-raised border border-border dark:ring-1 dark:ring-white/10 text-[11px] text-secondary min-w-0 max-w-full"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
            <span className="text-muted shrink-0">Viewing:</span>
            {currentContext.entity ? (
              <span className="truncate font-medium text-default">
                <span>{displayPageLabel}</span>
                <span className="text-muted mx-1">·</span>
                <span>{currentContext.entity.name}</span>
                {currentContext.entity.name !== currentContext.entity.id && (
                  <>
                    <span className="text-muted mx-1">·</span>
                    <span className="font-mono font-semibold text-primary">
                      {currentContext.entity.id}
                    </span>
                  </>
                )}
              </span>
            ) : (
              <span className="truncate font-medium text-default">
                {displayPageLabel}
              </span>
            )}
            <button
              type="button"
              onClick={dismissContextChip}
              className="ml-0.5 p-0.5 rounded-full text-muted hover:text-default hover:bg-sunken transition-colors shrink-0"
              aria-label="Remove page context"
              title="Remove context"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* 3. SCROLLABLE MESSAGE LIST */}
      <div
        aria-live="polite"
        className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-4 min-h-0"
      >
        {/* Empty State */}
        {messages.length === 0 && !isThinking && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5">
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 mt-0.5 shadow-xs"
                style={{ background: "var(--brand-gradient)" }}
                aria-hidden="true"
              >
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <div className="rounded-2xl rounded-tl-sm bg-sunken dark:bg-raised px-3.5 py-2.5 text-[13px] text-default leading-relaxed space-y-1.5">
                <p className="font-semibold text-default">
                  Hi{currentContext.userName ? ` ${currentContext.userName.split(" ")[0]}` : ""}! Ask me anything about ZenOps CMDB.
                </p>
                <p className="text-xs text-secondary leading-relaxed">
                  I can inspect CI ownership, blast radius dependencies, RBAC role differences, and pending Data Quality tasks for{" "}
                  <span className="font-semibold text-default">{currentContext.tenantName}</span>.
                </p>
              </div>
            </div>

            {insights.length > 0 && (
              <div className="space-y-1.5 pl-9" data-testid="copilot-page-insights">
                <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">
                  Insights for this page
                </p>
                <div className="space-y-1.5">
                  {insights.map((ins) => (
                    <button
                      key={ins.id}
                      type="button"
                      onClick={() => sendMessage(ins.prompt)}
                      className="w-full text-left px-3 py-2 rounded-xl bg-surface dark:bg-raised hover:bg-selected dark:hover:bg-overlay border border-border dark:ring-1 dark:ring-white/10 transition-colors flex items-start gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <span
                        className={cn(
                          "w-2 h-2 rounded-full shrink-0 mt-1",
                          ins.severity === "critical"
                            ? "bg-rose-500"
                            : ins.severity === "warning"
                            ? "bg-amber-500"
                            : "bg-primary"
                        )}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="text-xs font-semibold text-default block truncate">
                          {ins.label}
                        </span>
                        <span className="text-[11px] text-muted block truncate">
                          {ins.detail}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5 pl-9">
              <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">
                Suggested for this page
              </p>
              <div
                className="flex flex-col items-start gap-1.5"
                data-testid="copilot-page-suggestions"
              >
                {pageSuggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => sendMessage(suggestion)}
                    className="text-left text-xs px-3 py-1.5 rounded-xl bg-sunken/80 hover:bg-selected dark:bg-raised dark:hover:bg-overlay text-default hover:text-primary border border-border dark:ring-1 dark:ring-white/10 transition-colors"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Messages */}
        {messages.map((msg) => {
          const isUser = msg.role === "user";

          if (isUser) {
            return (
              <div key={msg.id} className="group flex flex-col items-end gap-1">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary text-white px-3.5 py-2 text-[13px] leading-relaxed shadow-xs whitespace-pre-wrap break-words">
                  {msg.content}
                </div>
                <span className="text-[10px] text-muted opacity-0 group-hover:opacity-100 transition-opacity px-1">
                  {formatMsgTime(msg.timestamp)}
                </span>
              </div>
            );
          }

          return (
            <div key={msg.id} className="group flex items-start gap-2.5">
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 mt-0.5 shadow-xs"
                style={{ background: "var(--brand-gradient)" }}
                aria-hidden="true"
              >
                <Sparkles className="w-3.5 h-3.5" />
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                {/* Animated Collapsible Reasoning Steps */}
                {msg.reasoningSteps && msg.reasoningSteps.length > 0 && (
                  <ReasoningSteps
                    steps={msg.reasoningSteps}
                    done={Boolean(msg.reasoningDone)}
                  />
                )}

                {/* Assistant Bubble / Error State */}
                {msg.error ? (
                  <div className="rounded-2xl rounded-tl-sm bg-danger-bg border border-danger/30 px-3.5 py-2.5 text-xs text-danger flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>Something went wrong</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => retryMessage(msg.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface text-default hover:text-primary font-semibold text-[11px] border border-border shrink-0"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Retry
                    </button>
                  </div>
                ) : (
                  (msg.reasoningDone || !msg.reasoningSteps) && (
                    <div className="rounded-2xl rounded-tl-sm bg-sunken dark:bg-raised px-3.5 py-2.5 break-words">
                      <MarkdownText content={msg.content} />
                    </div>
                  )
                )}

                {/* Rich Response Cards */}
                {!msg.isStreaming && msg.reasoningDone && msg.cards && msg.cards.length > 0 && (
                  <div className="space-y-2">
                    {msg.cards.map((card, i) => (
                      <CopilotCardRenderer
                        key={`${msg.id}-card-${i}`}
                        messageId={msg.id}
                        card={card}
                      />
                    ))}
                  </div>
                )}

                {/* Clickable Source Chips */}
                {!msg.isStreaming && msg.reasoningDone && !msg.error && (
                  <SourceChips sources={msg.sources} />
                )}

                {/* Action Bar + Hover Timestamp + Follow-ups */}
                {!msg.isStreaming && msg.reasoningDone && !msg.error && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="p-1 rounded-md text-muted hover:text-default hover:bg-sunken transition-colors"
                          aria-label="Copy response"
                          title="Copy response"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeedback(msg.id, "up")}
                          className={cn(
                            "p-1 rounded-md transition-colors",
                            msg.feedback === "up"
                              ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
                              : "text-muted hover:text-default hover:bg-sunken"
                          )}
                          aria-label="Helpful response"
                          title="Helpful"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeedback(msg.id, "down")}
                          className={cn(
                            "p-1 rounded-md transition-colors",
                            msg.feedback === "down"
                              ? "text-rose-600 dark:text-rose-400 bg-rose-500/10"
                              : "text-muted hover:text-default hover:bg-sunken"
                          )}
                          aria-label="Unhelpful response"
                          title="Not helpful"
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => regenerateMessage(msg.id)}
                          disabled={isThinking || isStreaming}
                          className="p-1 rounded-md text-muted hover:text-default hover:bg-sunken transition-colors disabled:opacity-40"
                          aria-label="Regenerate response"
                          title="Regenerate"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <span className="text-[10px] text-muted opacity-0 group-hover:opacity-100 transition-opacity">
                        {formatMsgTime(msg.timestamp)}
                      </span>
                    </div>

                    {(() => {
                      const mergedFollowUps = mergeFollowUpSuggestions(
                        msg.followUps || [],
                        pageSuggestions,
                        messages,
                        4
                      );
                      if (mergedFollowUps.length === 0) return null;
                      return (
                        <div className="flex flex-wrap gap-1.5" data-testid="copilot-followup-chips">
                          {mergedFollowUps.map((fup) => (
                            <button
                              key={fup}
                              type="button"
                              disabled={isThinking}
                              onClick={() => sendMessage(fup)}
                              className="text-left text-[11px] px-2.5 py-1 rounded-full bg-surface dark:bg-raised hover:bg-selected dark:hover:bg-overlay text-secondary hover:text-primary border border-border dark:ring-1 dark:ring-white/10 transition-colors disabled:opacity-50"
                            >
                              {fup}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Typing Indicator fallback when thinking without placeholder steps */}
        {isThinking &&
          messages[messages.length - 1]?.role !== "assistant" && (
          <div className="flex items-start gap-2.5">
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 mt-0.5 shadow-xs"
              style={{ background: "var(--brand-gradient)" }}
              aria-hidden="true"
            >
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <div
              className="rounded-2xl rounded-tl-sm bg-sunken dark:bg-raised px-4 py-3 inline-flex items-center gap-1.5"
              aria-label="ZenOps Copilot is thinking"
            >
              <span
                className="w-1.5 h-1.5 rounded-full bg-primary animate-copilot-dot"
                style={{ animationDelay: "0ms" }}
              />
              <span
                className="w-1.5 h-1.5 rounded-full bg-brand-cyan animate-copilot-dot"
                style={{ animationDelay: "160ms" }}
              />
              <span
                className="w-1.5 h-1.5 rounded-full bg-brand-mint animate-copilot-dot"
                style={{ animationDelay: "320ms" }}
              />
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* 4. INPUT AREA (PINNED BOTTOM) */}
      <div className="px-3.5 pt-2.5 pb-2 border-t border-border dark:border-white/10 bg-surface shrink-0 space-y-1.5">
        <div className="flex items-end gap-2 rounded-xl bg-sunken dark:bg-raised border border-border dark:ring-1 dark:ring-white/10 px-3 py-1.5 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/25 transition-all">
          <textarea
            ref={textareaRef}
            rows={1}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDownInput}
            placeholder="Ask about a CI, a role, or a task..."
            aria-label="Message ZenOps Copilot"
            className="flex-1 bg-transparent text-[13px] text-default placeholder:text-muted resize-none focus:outline-none py-1 max-h-[96px] leading-snug"
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={!inputValue.trim() || isThinking}
            aria-label="Send message"
            title="Send (Enter)"
            style={{ background: "var(--brand-gradient)" }}
            className={cn(
              "w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0 transition-all mb-0.5",
              !inputValue.trim() || isThinking
                ? "opacity-40 cursor-not-allowed"
                : "hover:brightness-110 active:scale-95 shadow-sm"
            )}
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>

        <p className="text-[10px] text-center text-muted select-none">
          Copilot uses sample data in this preview.
        </p>
      </div>
    </div>
  );
}
