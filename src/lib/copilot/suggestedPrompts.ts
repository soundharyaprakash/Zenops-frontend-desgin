import {
  getAvailableCIs,
  getAvailableDQTasks,
  getAvailableRelationships,
  getUserRoleCapabilityNotice,
} from "./mockData";
import { resolvePageContext, type CopilotPageKey } from "./pageContext";
import type { CopilotContext, CopilotMessage } from "./types";

type PromptBuilder = (context: CopilotContext) => string[];

function getTenantStats(context: CopilotContext) {
  const cis = getAvailableCIs(context);
  const dqTasks = getAvailableDQTasks(context);
  const rels = getAvailableRelationships(context);

  const pendingTasks = dqTasks.filter((t) => t.status === "Pending");
  const criticalTasks = pendingTasks.filter((t) => t.severity === "Critical");
  const missingOwnerCIs = cis.filter(
    (c) => !c.owner || c.owner.trim() === "" || c.owner === "Unassigned"
  );
  const criticalCIs = cis.filter((c) =>
    (c.businessCriticality || "").toLowerCase().includes("tier 1")
  );

  // Find highest-connectivity CI for topology/impact suggestions
  const degreeMap = new Map<string, number>();
  for (const r of rels) {
    degreeMap.set(r.parentCiId, (degreeMap.get(r.parentCiId) || 0) + 1);
    degreeMap.set(r.childCiId, (degreeMap.get(r.childCiId) || 0) + 1);
  }

  let topCI =
    cis.find((c) => c.id === "CI-000492") ||
    criticalCIs[0] ||
    cis[0];
  let bestDeg = -1;
  for (const ci of cis) {
    const deg = degreeMap.get(ci.id) || 0;
    if (deg > bestDeg) {
      bestDeg = deg;
      topCI = ci;
    }
  }

  return {
    cis,
    pendingTasks,
    criticalTasks,
    missingOwnerCIs,
    criticalCIs,
    topCI,
  };
}

function buildDefaultPrompts(context: CopilotContext): string[] {
  const { cis, pendingTasks } = getTenantStats(context);
  return [
    `Summarize today's CMDB health (${cis.length} CIs)`,
    "What can you do?",
    "Compare Admin vs Viewer roles",
    `Summarize pending Data Quality tasks (${pendingTasks.length})`,
    "Show RBAC permission matrix",
  ];
}

export const PAGE_SUGGESTED_PROMPTS: Record<CopilotPageKey, PromptBuilder> = {
  "ci-360": (context) => {
    const ciId = context.entity?.id || context.ciId || "CI-000492";
    const ciName = context.entity?.name || context.ciName || ciId;
    const dqTasks = getAvailableDQTasks(context).filter(
      (t) => t.ciId.toLowerCase() === ciId.toLowerCase() && t.status === "Pending"
    );

    return [
      `Who owns ${ciName}?`,
      `What is the blast radius if ${ciName} goes down?`,
      `Show dependencies of ${ciName}`,
      dqTasks.length > 0
        ? `What data quality issues does ${ciName} have? (${dqTasks.length})`
        : `What data quality issues does ${ciName} have?`,
      `Who can edit ${ciName}?`,
    ];
  },

  "ci-edit": (context) => {
    const ciId = context.entity?.id || context.ciId || "CI-000492";
    const ciName = context.entity?.name || context.ciName || ciId;
    return [
      `Who can edit ${ciName}?`,
      `Who owns ${ciName}?`,
      `What data quality issues does ${ciName} have?`,
      `What is the blast radius if ${ciName} goes down?`,
    ];
  },

  "ci-list": (context) => {
    const { missingOwnerCIs, criticalCIs, pendingTasks, topCI } = getTenantStats(context);
    return [
      missingOwnerCIs.length > 0
        ? `Which CIs have no owner? (${missingOwnerCIs.length})`
        : "Which CIs have no owner?",
      `Show business-critical CIs (${criticalCIs.length})`,
      `Which CIs have open data quality tasks? (${pendingTasks.length})`,
      `Who can edit ${topCI ? topCI.name : "this CI"}?`,
      "Compare Admin vs Viewer roles",
    ];
  },

  "ci-create": (context) => {
    const { criticalCIs, pendingTasks } = getTenantStats(context);
    return [
      "Who can edit this CI?",
      `Show business-critical CIs (${criticalCIs.length})`,
      `Which CIs have open data quality tasks? (${pendingTasks.length})`,
      "Explain SoD rules",
    ];
  },

  "data-quality": (context) => {
    const { pendingTasks, criticalTasks } = getTenantStats(context);
    return [
      criticalTasks.length > 0
        ? `Which tasks are overdue? (${criticalTasks.length} critical)`
        : "Which tasks are overdue?",
      "Which CIs have the most issues?",
      "Who should fix these?",
      `Summarize pending Data Quality tasks (${pendingTasks.length})`,
      "Explain SoD rules",
    ];
  },

  roles: () => [
    "Compare Admin vs Editor",
    "Who can approve changes?",
    "Explain SoD rules",
    "Show RBAC permission matrix",
    "Compare Admin vs Viewer roles",
  ],

  security: () => [
    "Explain SoD rules",
    "Who can approve changes?",
    "Compare Admin vs Editor",
    "Show RBAC permission matrix",
    "Tell me about the Auditor role",
  ],

  "plan-addons": () => [
    "What is included in my current plan?",
    "Compare Small, Mid-level, and Enterprise plans",
    "What add-ons or upgrades are available?",
    "Check my CI usage and plan limits",
    "Request a new feature or plan upgrade",
  ],

  relationships: (context) => {
    const { topCI, criticalCIs } = getTenantStats(context);
    const focusName = topCI?.name || "PROD-DB-MUMBAI-01";
    return [
      "Explain this graph",
      `What breaks if ${focusName} fails?`,
      "Show single points of failure",
      `Show business-critical CIs (${criticalCIs.length})`,
    ];
  },

  services: (context) => {
    const { criticalCIs, pendingTasks } = getTenantStats(context);
    return [
      `Show business-critical CIs (${criticalCIs.length})`,
      "Show single points of failure",
      "Which CI has the most dependencies?",
      `Summarize pending Data Quality tasks (${pendingTasks.length})`,
    ];
  },

  dashboard: (context) => {
    const { cis, pendingTasks, topCI } = getTenantStats(context);
    const focusName = topCI?.name || "PROD-DB-MUMBAI-01";
    return [
      `Summarize today's CMDB health (${cis.length} CIs)`,
      `What needs my attention? (${pendingTasks.length} open)`,
      `What is the blast radius if ${focusName} goes down?`,
      "Show RBAC permission matrix",
    ];
  },

  "discovery-sources": (context) => {
    const { pendingTasks, missingOwnerCIs } = getTenantStats(context);
    return [
      `Which CIs have open data quality tasks? (${pendingTasks.length})`,
      missingOwnerCIs.length > 0
        ? `Which CIs have no owner? (${missingOwnerCIs.length})`
        : "Which CIs have no owner?",
      "Who can edit reconciliation rules?",
      "Explain SoD rules",
    ];
  },

  staging: (context) => {
    const { pendingTasks } = getTenantStats(context);
    return [
      `Which CIs have open data quality tasks? (${pendingTasks.length})`,
      "Which CIs have the most issues?",
      "Who can edit reconciliation rules?",
      "Explain SoD rules",
    ];
  },

  "reconciliation-rules": () => [
    "Who can edit reconciliation rules?",
    "Explain SoD rules",
    "Who can approve changes?",
    "Show RBAC permission matrix",
  ],

  "ire-console": (context) => {
    const { topCI, pendingTasks } = getTenantStats(context);
    return [
      `Who owns ${topCI ? topCI.name : "this CI"}?`,
      "Who can edit reconciliation rules?",
      `Which CIs have open data quality tasks? (${pendingTasks.length})`,
      "Explain SoD rules",
    ];
  },

  "attestation-campaigns": (context) => {
    const { missingOwnerCIs, pendingTasks } = getTenantStats(context);
    return [
      "Which attestors are overdue?",
      "Show campaign health summary",
      "Draft reminder for overdue attestors",
      missingOwnerCIs.length > 0
        ? `Which CIs have no owner? (${missingOwnerCIs.length})`
        : `Summarize pending Data Quality tasks (${pendingTasks.length})`,
    ];
  },

  approvals: () => [
    "Who can approve changes?",
    "Explain SoD rules",
    "Compare Admin vs Data Steward",
    "Show RBAC permission matrix",
  ],

  "audit-history": () => [
    "Explain SoD rules",
    "Tell me about the Auditor role",
    "Show RBAC permission matrix",
    "Compare Admin vs Viewer roles",
  ],

  "getting-started": buildDefaultPrompts,
  profile: (context) => [
    `Tell me about the ${context.userRole || "Admin"} role`,
    "Show RBAC permission matrix",
    "Explain SoD rules",
    "What can you do?",
  ],
  "settings-classes": buildDefaultPrompts,
  "settings-general": buildDefaultPrompts,
  "settings-locations": (context) => {
    const { cis, missingOwnerCIs } = getTenantStats(context);
    return [
      `Summarize today's CMDB health (${cis.length} CIs)`,
      missingOwnerCIs.length > 0
        ? `Which CIs have no owner? (${missingOwnerCIs.length})`
        : "Which CIs have no owner?",
      "Who can edit this CI?",
      "Show RBAC permission matrix",
    ];
  },
  "settings-trust-score": (context) => {
    const { pendingTasks } = getTenantStats(context);
    return [
      "Which CIs have the most issues?",
      `Summarize pending Data Quality tasks (${pendingTasks.length})`,
      "Who can approve changes?",
      "Explain SoD rules",
    ];
  },
  auth: buildDefaultPrompts,
  default: buildDefaultPrompts,
};

function isMutationOrApprovalSuggestion(prompt: string): boolean {
  return /\b(who can edit|who can approve|who should fix|draft reminder|send reminder)\b/i.test(
    prompt
  );
}

function isEditOnlySuggestion(prompt: string): boolean {
  return /\bwho can edit\b/i.test(prompt);
}

function normalizePromptKey(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/\s*\(\d+(?:\s+\w+)?\)\s*$/, "")
    .replace(/[?.!]+$/, "")
    .trim();
}

/**
 * Resolve up to `maxCount` (default 4) page-aware, tenant-scoped, RBAC-filtered suggested prompts.
 */
export function getSuggestedPromptsForContext(
  context: CopilotContext,
  maxCount = 4
): string[] {
  const pageKey =
    context.pageKey ||
    resolvePageContext(context.currentRoute, { cis: context.cis }).pageKey;

  const builder = PAGE_SUGGESTED_PROMPTS[pageKey] || PAGE_SUGGESTED_PROMPTS.default;
  const rawPrompts = builder(context);

  const rbac = getUserRoleCapabilityNotice(context.userRole);
  const filtered: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (list: string[]) => {
    for (const item of list) {
      if (filtered.length >= maxCount) break;
      if (rbac.isViewerLike && isMutationOrApprovalSuggestion(item)) continue;
      if (!rbac.canEdit && isEditOnlySuggestion(item)) continue;

      const norm = normalizePromptKey(item);
      if (seen.has(norm)) continue;
      seen.add(norm);
      filtered.push(item);
    }
  };

  pushUnique(rawPrompts);

  // Backfill up to maxCount with safe tenant-aware prompts if RBAC filtered some out
  if (filtered.length < maxCount) {
    pushUnique(buildDefaultPrompts(context));
  }

  return filtered.slice(0, maxCount);
}

/**
 * Merge page-relevant suggestions with a response's own followUps:
 * deduplicated, max 4, skipping any questions already asked in this conversation.
 */
export function mergeFollowUpSuggestions(
  responseFollowUps: string[] = [],
  pageSuggestions: string[] = [],
  conversationMessages: CopilotMessage[] = [],
  maxCount = 4
): string[] {
  const askedKeys = new Set<string>();
  for (const msg of conversationMessages) {
    if (msg.role === "user" && msg.content) {
      askedKeys.add(normalizePromptKey(msg.content));
    }
    if (msg.promptText) {
      askedKeys.add(normalizePromptKey(msg.promptText));
    }
  }

  const merged: string[] = [];
  const seen = new Set<string>();

  const tryAdd = (candidate: string) => {
    if (merged.length >= maxCount) return;
    const norm = normalizePromptKey(candidate);
    if (!norm || askedKeys.has(norm) || seen.has(norm)) return;
    seen.add(norm);
    merged.push(candidate);
  };

  // Interleave page-relevant prompts and response follow-ups so route changes refresh chips cleanly
  const maxLen = Math.max(pageSuggestions.length, responseFollowUps.length);
  for (let i = 0; i < maxLen && merged.length < maxCount; i++) {
    if (i < pageSuggestions.length) tryAdd(pageSuggestions[i]);
    if (i < responseFollowUps.length) tryAdd(responseFollowUps[i]);
  }

  return merged;
}
