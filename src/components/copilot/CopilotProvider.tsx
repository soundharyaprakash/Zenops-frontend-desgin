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
import { previewReasoningSteps, respond } from "@/lib/copilot/mockEngine";
import { computePageInsights, type CopilotInsight } from "@/lib/copilot/insights";
import { resolvePageContext } from "@/lib/copilot/pageContext";
import { resolveTenantId } from "@/lib/attestation/selectors";
import { submitCustomerRequest } from "@/lib/plan/requests-store";
import type {
  ActionProposalCardData,
  CopilotContext,
  CopilotMessage,
} from "@/lib/copilot/types";

interface CopilotContextValue {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  messages: CopilotMessage[];
  isThinking: boolean;
  isStreaming: boolean;
  hasUnread: boolean;
  insights: CopilotInsight[];
  contextChipDismissed: boolean;
  dismissContextChip: () => void;
  sendMessage: (text: string) => Promise<void>;
  regenerateMessage: (assistantMessageId: string) => Promise<void>;
  retryMessage: (assistantMessageId: string) => Promise<void>;
  applyActionProposal: (messageId: string, card: ActionProposalCardData) => void;
  dismissActionProposal: (messageId: string, proposalId: string) => void;
  setFeedback: (messageId: string, feedback: "up" | "down") => void;
  clearChat: () => void;
  currentContext: CopilotContext;
  launcherButtonRef: React.MutableRefObject<HTMLButtonElement | null>;
}

const CopilotCtx = createContext<CopilotContextValue | undefined>(undefined);

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function CopilotProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const {
    cis,
    relationships,
    dataQualityTasks,
    attestationCampaigns,
    activeTenant,
    activeTenantPlan,
    userRole,
    session,
    getCIById,
    updateCI,
    createCopilotDQTask,
    removeCopilotDQTask,
    sendAttestationReminder,
    revertAttestationReminder,
    showToast,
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
  const previousTenantRef = useRef(activeTenant);

  // Clear stale Copilot messages & in-flight streams when switching tenants
  useEffect(() => {
    if (previousTenantRef.current !== activeTenant) {
      previousTenantRef.current = activeTenant;
      streamRunRef.current += 1;
      setIsThinking(false);
      setIsStreaming(false);
      setMessages([]);
      setContextChipDismissed(false);
    }
  }, [activeTenant]);

  const resolvedPage = useMemo(
    () => resolvePageContext(pathname, { cis, getCIById }),
    [pathname, cis, getCIById]
  );
  const routeCiId = resolvedPage.entity?.id;
  const routeCiName = resolvedPage.entity?.name;

  // Re-enable context chip automatically when navigating to a new route or CI
  useEffect(() => {
    const key = `${pathname}::${resolvedPage.pageKey}::${routeCiId || ""}`;
    if (previousRouteKeyRef.current !== key) {
      previousRouteKeyRef.current = key;
      setContextChipDismissed(false);
    }
  }, [pathname, resolvedPage.pageKey, routeCiId]);

  const currentContext: CopilotContext = useMemo(
    () => ({
      tenantName: activeTenant,
      tenantId: resolveTenantId(activeTenant),
      activePlan: activeTenantPlan,
      userRole,
      userName: session?.name,
      userEmail: session?.email,
      currentRoute: pathname,
      pageTitle: resolvedPage.pageLabel,
      pageKey: resolvedPage.pageKey,
      pageLabel: resolvedPage.pageLabel,
      entity: resolvedPage.entity,
      ciId: routeCiId,
      ciName: routeCiName,
      dismissedContext: contextChipDismissed,
      cis,
      relationships,
      dataQualityTasks,
      attestationCampaigns,
    }),
    [
      activeTenant,
      activeTenantPlan,
      userRole,
      session?.name,
      session?.email,
      pathname,
      resolvedPage,
      routeCiId,
      routeCiName,
      contextChipDismissed,
      cis,
      relationships,
      dataQualityTasks,
      attestationCampaigns,
    ]
  );

  const insights = useMemo(() => computePageInsights(currentContext), [currentContext]);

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
      const pageSnapshot = resolvePageContext(requestContext.currentRoute, {
        cis: requestContext.cis,
        getCIById,
      });

      const assistantId = replaceAssistantId || makeId("ai");
      const previewSteps = previewReasoningSteps(promptText, {
        tenantName: requestContext.tenantName,
        pageKey: pageSnapshot.pageKey,
      });

      const initialMsg: CopilotMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        isStreaming: false,
        reasoningSteps: previewSteps,
        reasoningDone: false,
        cards: [],
        sources: [],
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

      try {
        const res = await respond(promptText, requestContext, pageSnapshot);
        if (streamRunRef.current !== runId) return;

        setIsThinking(false);
        setIsStreaming(true);

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  isStreaming: true,
                  reasoningSteps: res.reasoningSteps || previewSteps,
                  reasoningDone: true,
                }
              : m
          )
        );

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

        // Reveal final text, cards, source chips, and follow-up chips
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: res.text,
                  isStreaming: false,
                  reasoningDone: true,
                  cards: res.cards,
                  sources: res.sources || [],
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

        const errorMsg: CopilotMessage = {
          id: assistantId,
          role: "assistant",
          content: "Something went wrong while generating a response.",
          isStreaming: false,
          reasoningSteps: previewSteps,
          reasoningDone: true,
          cards: [],
          sources: [],
          followUps: [],
          timestamp: new Date().toISOString(),
          feedback: null,
          error: true,
          promptText,
        };

        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? errorMsg : m))
        );
      }
    },
    [currentContext, getCIById]
  );

  const setProposalCardStatus = useCallback(
    (
      messageId: string,
      proposalId: string,
      nextStatus: "pending" | "applied" | "dismissed"
    ) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId || !m.cards) return m;
          return {
            ...m,
            cards: m.cards.map((c) =>
              c.type === "action_proposal" && c.proposalId === proposalId
                ? { ...c, status: nextStatus }
                : c
            ),
          };
        })
      );
    },
    []
  );

  const applyActionProposal = useCallback(
    (messageId: string, card: ActionProposalCardData) => {
      const actor = session?.name
        ? `${session.name} (via Copilot)`
        : "ZenOps Copilot";

      if (card.actionKind === "assign_owner") {
        const nextOwner = card.payload.owner || "Priya Sharma";
        const prevOwner = card.payload.previousOwner || "Unassigned";
        const res = updateCI(
          card.targetId,
          { owner: nextOwner },
          actor,
          "COPILOT-ACTION",
          { silentToast: true }
        );
        if (!res.success) return;
        setProposalCardStatus(messageId, card.proposalId, "applied");
        showToast(
          "success",
          `Assigned owner to ${card.targetId}`,
          `${card.targetName} owner updated to ${nextOwner}.`,
          {
            durationMs: 10000,
            action: {
              label: "Undo",
              onClick: () => {
                updateCI(
                  card.targetId,
                  { owner: prevOwner },
                  actor,
                  "COPILOT-UNDO",
                  { silentToast: true }
                );
                setProposalCardStatus(messageId, card.proposalId, "pending");
                showToast("neutral", "Action Undone", `Restored owner on ${card.targetId} to ${prevOwner}.`);
              },
            },
          }
        );
        return;
      }

      if (card.actionKind === "create_dq_task") {
        const res = createCopilotDQTask(
          {
            ciId: card.payload.ciId || card.targetId,
            ciName: card.payload.ciName || card.targetName,
            ciClass: card.payload.ciClass || "Server/VM",
            issueType: card.payload.issueType || "Stale Discovery",
            severity: card.payload.severity || "High",
            proposedFix:
              card.payload.proposedFix ||
              `Remediate data quality gap on ${card.targetName}.`,
          },
          actor
        );
        if (!res.success || !res.task) return;
        const createdTaskId = res.task.id;
        setProposalCardStatus(messageId, card.proposalId, "applied");
        showToast(
          "success",
          `Created DQ Task ${createdTaskId}`,
          `Added ${res.task.issueType} task for ${card.targetId}.`,
          {
            durationMs: 10000,
            action: {
              label: "Undo",
              onClick: () => {
                removeCopilotDQTask(createdTaskId, actor);
                setProposalCardStatus(messageId, card.proposalId, "pending");
                showToast("neutral", "Action Undone", `Removed DQ task ${createdTaskId}.`);
              },
            },
          }
        );
        return;
      }

      if (card.actionKind === "draft_attestation_reminder") {
        const campaignId = card.payload.campaignId || card.targetId;
        const ownerName = card.payload.ownerName || "Owner";
        const pendingCount = card.payload.pendingCount || 1;
        const res = sendAttestationReminder(campaignId, ownerName, pendingCount, {
          silentToast: true,
        });
        if (!res.success) return;
        setProposalCardStatus(messageId, card.proposalId, "applied");
        showToast(
          "success",
          `Reminder sent to ${ownerName}`,
          `Dispatched attestation reminder for ${pendingCount} CI(s) in ${campaignId}.`,
          {
            durationMs: 10000,
            action: {
              label: "Undo",
              onClick: () => {
                revertAttestationReminder(
                  campaignId,
                  ownerName,
                  card.payload.previousRemindedAt,
                  actor
                );
                setProposalCardStatus(messageId, card.proposalId, "pending");
                showToast("neutral", "Action Undone", `Reverted reminder status for ${ownerName}.`);
              },
            },
          }
        );
        return;
      }

      if (card.actionKind === "submit_plan_request") {
        const created = submitCustomerRequest({
          tenantId: resolveTenantId(activeTenant) || card.targetId,
          tenantName: activeTenant,
          type: card.payload.requestType || "add_feature",
          featureKey: card.payload.featureKey,
          targetPlan: card.payload.targetPlan,
          title: card.payload.requestTitle || card.title,
          message: card.payload.requestMessage || card.description || card.title,
          priority: card.payload.requestPriority || "normal",
          contactName: session?.name || "Customer Admin",
          contactEmail: session?.email || "admin@zenops.io",
          actor,
        });
        setProposalCardStatus(messageId, card.proposalId, "applied");
        showToast(
          "success",
          `Request ${created.id} submitted`,
          `Sent "${created.title}" to Platform Admin. View it in Plan & Add-ons → Requests.`
        );
        return;
      }
    },
    [
      activeTenant,
      session?.name,
      session?.email,
      updateCI,
      createCopilotDQTask,
      removeCopilotDQTask,
      sendAttestationReminder,
      revertAttestationReminder,
      setProposalCardStatus,
      showToast,
    ]
  );

  const dismissActionProposal = useCallback(
    (messageId: string, proposalId: string) => {
      setProposalCardStatus(messageId, proposalId, "dismissed");
    },
    [setProposalCardStatus]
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
    insights,
    contextChipDismissed,
    dismissContextChip,
    sendMessage,
    regenerateMessage,
    retryMessage,
    applyActionProposal,
    dismissActionProposal,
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
