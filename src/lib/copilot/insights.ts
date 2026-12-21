import {
  getAvailableCampaigns,
  getAvailableCIs,
  getAvailableDQTasks,
  findTopOverdueAttestor,
} from "./mockData";
import { dashboardAttestationMetrics } from "../attestation/selectors";
import { getCopilotFeatureState, readCopilotPlanSnapshot } from "./planHelper";
import { PLAN_CATALOG } from "../platform/plans";
import type { CopilotContext } from "./types";

export interface CopilotInsight {
  id: string;
  label: string;
  detail: string;
  severity: "critical" | "warning" | "info";
  prompt: string;
}

/**
 * Computes tenant-scoped, page-aware proactive insights surfaced on the
 * Copilot launcher badge and empty-state "Insights for this page" strip.
 */
export function computePageInsights(context: CopilotContext): CopilotInsight[] {
  const cis = getAvailableCIs(context);
  const dqTasks = getAvailableDQTasks(context);
  const campaigns = getAvailableCampaigns(context);
  const pageKey = context.pageKey || "default";

  const unownedCIs = cis.filter(
    (c) =>
      c.lifecycleStatus !== "Retired" &&
      (!c.owner || c.owner.trim() === "" || c.owner.toLowerCase().includes("unassigned"))
  );
  const pendingDQ = dqTasks.filter(
    (t) => t.status === "Pending" || t.status === "Awaiting owner acceptance"
  );
  const criticalDQ = pendingDQ.filter((t) => t.severity === "Critical");
  const attMetrics = dashboardAttestationMetrics(campaigns, cis, context.tenantName);
  const topAttestor = findTopOverdueAttestor(context);
  const tier1CIs = cis.filter((c) =>
    (c.businessCriticality || "").toLowerCase().includes("tier 1")
  );

  const insights: CopilotInsight[] = [];
  const add = (item: CopilotInsight) => {
    if (!insights.some((i) => i.id === item.id)) {
      insights.push(item);
    }
  };

  if (pageKey === "ci-360" || pageKey === "ci-edit") {
    const targetId = context.entity?.id || context.ciId;
    const ci = targetId
      ? cis.find((c) => c.id.toLowerCase() === targetId.toLowerCase())
      : undefined;
    if (ci) {
      const ciPendingDQ = pendingDQ.filter(
        (t) => t.ciId.toLowerCase() === ci.id.toLowerCase()
      );
      if (!ci.owner || ci.owner.toLowerCase().includes("unassigned")) {
        add({
          id: `ci-unowned-${ci.id}`,
          label: `${ci.id} has no owner`,
          detail: "Assign a technical owner to restore compliance.",
          severity: "critical",
          prompt: "Which CIs have no owner?",
        });
      }
      if (ciPendingDQ.length > 0) {
        add({
          id: `ci-dq-${ci.id}`,
          label: `${ciPendingDQ.length} open DQ issue(s) on ${ci.id}`,
          detail: ciPendingDQ[0].issueType,
          severity: ciPendingDQ.some((t) => t.severity === "Critical") ? "critical" : "warning",
          prompt: `What data quality issues does ${ci.name} have?`,
        });
      }
      if (Number(ci.trustScore || 0) < 80) {
        add({
          id: `ci-trust-${ci.id}`,
          label: `Trust Score below target (${ci.trustScore}%)`,
          detail: "Inspect dependencies & data hygiene gaps.",
          severity: "warning",
          prompt: `What is the blast radius if ${ci.name} goes down?`,
        });
      }
    }
  } else if (pageKey === "attestation-campaigns") {
    if (attMetrics.overdueCount > 0) {
      add({
        id: "att-overdue",
        label: `${attMetrics.overdueCount} overdue attestation(s)`,
        detail: `${attMetrics.pendingCount} total pending across active campaigns`,
        severity: "critical",
        prompt: "Which attestors are overdue?",
      });
    }
    if (topAttestor?.campaign) {
      add({
        id: "att-remind",
        label: `Reminder due: ${topAttestor.ownerName}`,
        detail: `${topAttestor.pendingCount} pending CI(s) in ${topAttestor.campaign.id}`,
        severity: "warning",
        prompt: "Draft reminder for overdue attestors",
      });
    }
    add({
      id: "att-coverage",
      label: `${attMetrics.quarterlyCoveragePct}% quarterly coverage`,
      detail: `${attMetrics.confirmedThisQuarterCount} of ${attMetrics.inScopeCIsCount} in-scope CIs certified`,
      severity: attMetrics.quarterlyCoveragePct < 75 ? "warning" : "info",
      prompt: "Show campaign health summary",
    });
  } else if (pageKey === "data-quality") {
    if (criticalDQ.length > 0) {
      add({
        id: "dq-crit",
        label: `${criticalDQ.length} critical DQ task(s)`,
        detail: `${pendingDQ.length} total open tasks in queue`,
        severity: "critical",
        prompt: "Which tasks are overdue?",
      });
    }
    if (unownedCIs.length > 0) {
      add({
        id: "dq-unowned",
        label: `${unownedCIs.length} CI(s) without owner`,
        detail: "Ready for one-click owner assignment",
        severity: "warning",
        prompt: "Which CIs have no owner?",
      });
    }
  } else if (pageKey === "plan-addons") {
    const planId = context.activePlan || "enterprise";
    const snapshot = readCopilotPlanSnapshot();
    const planMeta = PLAN_CATALOG[planId];
    const planConfig = snapshot.plans[planId];
    const ciLimit = planConfig?.ciLimit ?? planMeta.defaultCiLimit;
    const ciLimitLabel = planId === "enterprise" ? "25,000+" : ciLimit.toLocaleString();
    const addonCount = snapshot.features.filter(
      (f) => getCopilotFeatureState(snapshot, f, planId) === "addon"
    ).length;
    const lockedCount = snapshot.features.filter(
      (f) => getCopilotFeatureState(snapshot, f, planId) === "off"
    ).length;

    add({
      id: "plan-summary",
      label: `${planMeta.name} plan · ${cis.length} / ${ciLimitLabel} CIs`,
      detail: `${planMeta.tagline}`,
      severity: cis.length >= ciLimit ? "critical" : "info",
      prompt: "What is included in my current plan?",
    });
    add({
      id: "plan-addons-available",
      label:
        addonCount + lockedCount > 0
          ? `${addonCount} add-on(s) · ${lockedCount} higher-tier feature(s)`
          : "All 23 capabilities unlocked",
      detail:
        addonCount + lockedCount > 0
          ? "Ask about add-on pricing ($39/mo) or plan upgrades."
          : "Compare limits or request custom capabilities.",
      severity: "info",
      prompt:
        addonCount + lockedCount > 0
          ? "What add-ons or upgrades are available?"
          : "Compare Small, Mid-level, and Enterprise plans",
    });
    add({
      id: "plan-raise-req",
      label: "Need a feature or custom capability?",
      detail: "Raise a plan or customization request directly from Copilot.",
      severity: "info",
      prompt: "Request a new feature or plan upgrade",
    });
  } else if (pageKey === "relationships" || pageKey === "services") {
    if (tier1CIs.length > 0) {
      add({
        id: "rel-spof",
        label: `${tier1CIs.length} Tier 1 critical CI(s)`,
        detail: "Analyze blast radius & single points of failure",
        severity: "info",
        prompt: "Show single points of failure",
      });
    }
  }

  // General tenant-level insights backfill
  if (unownedCIs.length > 0 && insights.length < 3) {
    add({
      id: "gen-unowned",
      label: `${unownedCIs.length} CI(s) with no owner`,
      detail: "Assign an owner directly from Copilot",
      severity: "warning",
      prompt: "Which CIs have no owner?",
    });
  }
  if (attMetrics.overdueCount > 0 && insights.length < 3) {
    add({
      id: "gen-att-overdue",
      label: `${attMetrics.overdueCount} overdue attestation(s)`,
      detail: "Review overdue attestors & send reminders",
      severity: "warning",
      prompt: "Which attestors are overdue?",
    });
  }
  if (pendingDQ.length > 0 && insights.length < 3) {
    add({
      id: "gen-dq",
      label: `${pendingDQ.length} pending Data Quality task(s)`,
      detail: `${criticalDQ.length} critical priority`,
      severity: criticalDQ.length > 0 ? "critical" : "info",
      prompt: "Summarize pending Data Quality tasks",
    });
  }

  return insights.slice(0, 3);
}
