"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { useCMDB } from "@/context/cmdb-context";
import { respond } from "@/lib/copilot/mockEngine";
import type { CopilotContext, CopilotMessage } from "@/lib/copilot/types";

interface CopilotContextValue {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  messages: CopilotMessage[];
  isThinking: boolean;
  isStreaming: boolean;
  hasUnread: boolean;
  contextChipDismissed: boolean;
  dismissContextChip: () => void;
  sendMessage: (text: string) => Promise<void>;
  regenerateMessage: (assistantMessageId: string) => Promise<void>;
  retryMessage: (assistantMessageId: string) => Promise<void>;
  setFeedback: (messageId: string, feedback: "up" | "down") => void;
  clearChat: () => void;
  currentContext: CopilotContext;
  launcherButtonRef: React.MutableRefObject<HTMLButtonElement | null>;
}

const CopilotCtx = createContext<CopilotContextValue | undefined>(undefined);

function resolvePageTitle(pathname: string): string {
  if (!pathname || pathname === "/" || pathname === "/dashboard") return "Dashboard";
  if (pathname === "/cis") return "Configuration Items";
  if (pathname === "/cis/new") return "New Configuration Item";
  if (pathname.startsWith("/cis/")) return "CI 360 Detail";
  if (pathname.startsWith("/services")) return "Business Services";
  if (pathname.startsWith("/relationships")) return "Relationships & Graph";
  if (pathname.startsWith("/discovery-sources")) return "Discovery Sources";
  if (pathname.startsWith("/reconciliation-rules")) return "Reconciliation Rules";
  if (pathname.startsWith("/data-quality")) return "Data Quality Tasks";
  if (pathname.startsWith("/attestation-campaigns")) return "Attestation Campaigns";
  if (pathname.startsWith("/audit-history")) return "Audit History";
  if (pathname.startsWith("/staging")) return "Raw Discovery Staging";
  if (pathname.startsWith("/ire-console")) return "IRE Test Console";
  if (pathname.startsWith("/getting-started")) return "Getting Started";
  if (pathname.startsWith("/profile")) return "User Profile";
  if (pathname.startsWith("/settings/classes")) return "Class Hierarchy";
  if (pathname.startsWith("/settings/trust-score")) return "Trust Score Weights";
  if (pathname.startsWith("/settings/security/matrix")) return "RBAC Permissions Matrix";
  if (pathname.startsWith("/settings/security")) return "Security & Access";
  return "CMDB";
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function CopilotProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const {
    cis,
    relationships,
    dataQualityTasks,
    activeTenant,
    userRole,
    session,
    getCIById,
  } = useCMDB();

  const [isOpen, setIsOpen] = useState(false);
  const [hasUnread, setHasUnread] = useState(true);
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [contextChipDismissed, setContextChipDismissed] = useState(false);

  const launcherButtonRef = useRef<HTMLButtonElement | null>(null);
  const streamRunRef = useRef(0);
  const previousRouteKeyRef = useRef("");

  // Detect active CI from URL (/cis/[id] or /cis/[id]/edit)
  const routeCiMatch = pathname.match(/^\/cis\/([^/]+)/);
  const routeCiId =
    routeCiMatch && routeCiMatch[1] !== "new"
      ? decodeURIComponent(routeCiMatch[1])
      : undefined;
  const routeCi = routeCiId ? getCIById(routeCiId) : undefined;
  const pageTitle = resolvePageTitle(pathname);

  // Re-enable context chip automatically when navigating to a new route or CI
  useEffect(() => {
    const key = `${pathname}::${routeCiId || ""}`;
    if (previousRouteKeyRef.current !== key) {
      previousRouteKeyRef.current = key;
      setContextChipDismissed(false);
    }
  }, [pathname, routeCiId]);

  const currentContext: CopilotContext = useMemo(
    () => ({
      tenantName: activeTenant,
      userRole,
      userName: session?.name,
      userEmail: session?.email,
      currentRoute: pathname,
      pageTitle,
      ciId: routeCiId,
      ciName: routeCi?.name,
      dismissedContext: contextChipDismissed,
      cis,
      relationships,
      dataQualityTasks,
    }),
    [
      activeTenant,
      userRole,
      session?.name,
      session?.email,
      pathname,
      pageTitle,
      routeCiId,
      routeCi?.name,
      contextChipDismissed,
      cis,
      relationships,
      dataQualityTasks,
    ]
  );

  const open = useCallback(() => {
    setIsOpen(true);
    setHasUnread(false);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
    requestAnimationFrame(() => {
      launcherButtonRef.current?.focus();
    });
  }, []);

  const toggle = useCallback(() => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        setHasUnread(false);
      } else {
        requestAnimationFrame(() => {
          launcherButtonRef.current?.focus();
        });
      }
      return next;
    });
  }, []);

  const executeAssistantTurn = useCallback(
    async (promptText: string, replaceAssistantId?: string) => {
      const runId = ++streamRunRef.current;
      setIsThinking(true);
      setIsStreaming(false);

      // Snapshot context at request time
      const requestContext = currentContext;

      try {
        const res = await respond(promptText, requestContext);
        if (streamRunRef.current !== runId) return;

        setIsThinking(false);
        setIsStreaming(true);

        const assistantId = replaceAssistantId || makeId("ai");
        const initialMsg: CopilotMessage = {
          id: assistantId,
          role: "assistant",
          content: "",
          isStreaming: true,
          cards: [],
          followUps: [],
          timestamp: new Date().toISOString(),
          feedback: null,
          error: false,
          promptText,
        };

        setMessages((prev) => {
          if (replaceAssistantId) {
            return prev.map((m) => (m.id === replaceAssistantId ? initialMsg : m));
          }
          return [...prev, initialMsg];
        });

        // Stream word-by-word (~25 ms per word) while preserving line breaks
        const tokens = res.text.split(/(\s+)/);
        let accumulated = "";

        for (let i = 0; i < tokens.length; i++) {
          if (streamRunRef.current !== runId) return;
          const token = tokens[i];
          accumulated += token;

          // Only sleep on actual words (not pure whitespace separators)
          if (token.trim().length > 0) {
            const currentSnapshot = accumulated;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: currentSnapshot } : m
              )
            );
            await new Promise((r) => setTimeout(r, 25));
          }
        }

        if (streamRunRef.current !== runId) return;

        // Reveal final text, cards, and follow-up chips
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: res.text,
                  isStreaming: false,
                  cards: res.cards,
                  followUps: res.followUps,
                }
              : m
          )
        );
        setIsStreaming(false);
      } catch {
        if (streamRunRef.current !== runId) return;
        setIsThinking(false);
        setIsStreaming(false);

        const errId = replaceAssistantId || makeId("ai-err");
        const errorMsg: CopilotMessage = {
          id: errId,
          role: "assistant",
          content: "Something went wrong while generating a response.",
          isStreaming: false,
          cards: [],
          followUps: [],
          timestamp: new Date().toISOString(),
          feedback: null,
          error: true,
          promptText,
        };

        setMessages((prev) => {
          if (replaceAssistantId) {
            return prev.map((m) => (m.id === replaceAssistantId ? errorMsg : m));
          }
          return [...prev, errorMsg];
        });
      }
    },
    [currentContext]
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isThinking) return;

      const userMsg: CopilotMessage = {
        id: makeId("usr"),
        role: "user",
        content: text,
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, userMsg]);
      await executeAssistantTurn(text);
    },
    [isThinking, executeAssistantTurn]
  );

  const regenerateMessage = useCallback(
    async (assistantMessageId: string) => {
      if (isThinking) return;
      const target = messages.find((m) => m.id === assistantMessageId);
      if (!target?.promptText) return;
      await executeAssistantTurn(target.promptText, assistantMessageId);
    },
    [isThinking, messages, executeAssistantTurn]
  );

  const retryMessage = useCallback(
    async (assistantMessageId: string) => {
      if (isThinking) return;
      const target = messages.find((m) => m.id === assistantMessageId);
      const fallbackPrompt = target?.promptText || "";
      if (!fallbackPrompt) return;
      // If user explicitly triggered __simulate_error__, retrying won't loop forever only if prompt wasn't error hook,
      // otherwise re-run clean prompt
      await executeAssistantTurn(fallbackPrompt, assistantMessageId);
    },
    [isThinking, messages, executeAssistantTurn]
  );

  const setFeedback = useCallback((messageId: string, feedback: "up" | "down") => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, feedback: m.feedback === feedback ? null : feedback }
          : m
      )
    );
  }, []);

  const clearChat = useCallback(() => {
    streamRunRef.current += 1; // Cancel any active stream
    setIsThinking(false);
    setIsStreaming(false);
    setMessages([]);
    setContextChipDismissed(true);
  }, []);

  const dismissContextChip = useCallback(() => {
    setContextChipDismissed(true);
  }, []);

  const value: CopilotContextValue = {
    isOpen,
    open,
    close,
    toggle,
    messages,
    isThinking,
    isStreaming,
    hasUnread,
    contextChipDismissed,
    dismissContextChip,
    sendMessage,
    regenerateMessage,
    retryMessage,
    setFeedback,
    clearChat,
    currentContext,
    launcherButtonRef,
  };

  return <CopilotCtx.Provider value={value}>{children}</CopilotCtx.Provider>;
}

export function useCopilot() {
  const ctx = useContext(CopilotCtx);
  if (!ctx) {
    throw new Error("useCopilot must be used within a CopilotProvider");
  }
  return ctx;
}
