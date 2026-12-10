/**
 * ZenOps Copilot Mock Engine & Markdown Test Suite
 *
 * Verifies:
 * 1. All 5 core suggestion prompts produce expected structured cards and follow-ups
 * 2. Unknown prompts return friendly fallback + all 5 suggestion chips
 * 3. Viewer RBAC role awareness mentions restricted Edit / Approve actions
 * 4. Single-role queries return RoleCard with SoD warnings where applicable
 * 5. Simulated error throws cleanly for UI retry path
 * 6. MarkdownText highlights bold, lists, inline code, CI IDs, IPs, and MACs in monospace
 */

import React from "react";
import ReactDOMServer from "react-dom/server";
import { respond } from "../lib/copilot/mockEngine";
import { INITIAL_SUGGESTIONS, getAvailableCIs } from "../lib/copilot/mockData";
import { computePageInsights } from "../lib/copilot/insights";
import { resolvePageContext } from "../lib/copilot/pageContext";
import {
  getSuggestedPromptsForContext,
  mergeFollowUpSuggestions,
} from "../lib/copilot/suggestedPrompts";
import { MarkdownText } from "../components/copilot/MarkdownText";
import type { CopilotContext, CopilotMessage } from "../lib/copilot/types";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, details?: unknown) {
  if (condition) {
    passedCount++;
    console.log(`[✓ PASS] ${testName}`);
    if (details) console.log(`       Details: ${JSON.stringify(details)}`);
  } else {
    failedCount++;
    console.error(`[✗ FAIL] ${testName}`);
    if (details) console.error(`       Details: ${JSON.stringify(details)}`);
  }
}

const baseContext: CopilotContext = {
  tenantName: "ZenDev Software Technologies",
  userRole: "Admin",
  userName: "Sarah Jenkins",
  userEmail: "sarah.jenkins@gmail.com",
  currentRoute: "/cis/CI-000492",
  pageTitle: "CI 360 Detail",
  ciId: "CI-000492",
  ciName: "PROD-DB-MUMBAI-01",
};

async function runTests() {
  console.log("\n================================================================================");
  console.log("                  ZenOps Copilot Mock Engine Test Suite                         ");
  console.log("================================================================================");

  // 1. Owner & Dependency prompt
  const ownerRes = await respond(INITIAL_SUGGESTIONS[0], baseContext);
  assert(
    ownerRes.cards.some((c) => c.type === "ci" && c.id === "CI-000492") &&
      ownerRes.cards.some((c) => c.type === "dependency"),
    "1.1: Owner & dependency query returns CICard for CI-000492 and DependencyCard",
    { cardTypes: ownerRes.cards.map((c) => c.type) }
  );

  // 2. Compare Admin vs Viewer prompt
  const compareRes = await respond(INITIAL_SUGGESTIONS[1], baseContext);
  assert(
    compareRes.cards.some((c) => c.type === "role_compare"),
    "1.2: Admin vs Viewer comparison returns RoleCompareCard",
    { cardTypes: compareRes.cards.map((c) => c.type) }
  );

  // 3. Who can edit this CI (as Viewer)
  const viewerCtx: CopilotContext = { ...baseContext, userRole: "Viewer" };
  const editRes = await respond(INITIAL_SUGGESTIONS[2], viewerCtx);
  assert(
    editRes.cards.some((c) => c.type === "permission_matrix") &&
      editRes.text.toLowerCase().includes("not available"),
    "1.3: Who can edit CI returns PermissionMatrixCard and Viewer restriction notice"
  );

  // 4. Summarize pending Data Quality tasks (as Viewer)
  const dqRes = await respond(INITIAL_SUGGESTIONS[3], viewerCtx);
  assert(
    dqRes.cards.some((c) => c.type === "task_list" && c.tasks.length > 0) &&
      dqRes.text.toLowerCase().includes("not available"),
    "1.4: Pending DQ tasks returns TaskListCard and mentions Viewer cannot approve"
  );

  // 5. Impact analysis prompt
  const impactRes = await respond(INITIAL_SUGGESTIONS[4], baseContext);
  assert(
    impactRes.cards.some((c) => c.type === "dependency" && c.topBusinessServices.length > 0),
    "1.5: Impact analysis returns DependencyCard with top business services"
  );

  // 6. Specific role query (Admin -> SoD warning)
  const adminRoleRes = await respond("Tell me about the CMDB Administrator role", baseContext);
  const adminCard = adminRoleRes.cards.find((c) => c.type === "role");
  assert(
    Boolean(adminCard && adminCard.type === "role" && adminCard.sodWarnings.length > 0),
    "2.1: Specific Admin role query returns RoleCard with SoD warning"
  );

  // 7. Unknown fallback returns 5 suggestions
  const fallbackRes = await respond("zxqv unknown random query 123", baseContext);
  assert(
    fallbackRes.cards.length === 0 && fallbackRes.followUps.length === 5,
    "3.1: Unknown query returns empty cards and all 5 initial suggestion chips",
    { followUpCount: fallbackRes.followUps.length }
  );

  // 8. Error path throws cleanly
  let threw = false;
  try {
    await respond("__simulate_error__", baseContext);
  } catch {
    threw = true;
  }
  assert(threw, "4.1: __simulate_error__ rejects promise so UI error/retry banner triggers");

  // 9. Markdown-lite rendering (bold, list, code, CI ID, IP, MAC in font-mono)
  const mdHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(MarkdownText, {
      content: "**CI-000492** (`PROD-DB-MUMBAI-01`)\n- IP 10.240.4.88\n- MAC 00:1B:44:11:3A:B7",
    })
  );
  assert(
    mdHtml.includes("<strong") &&
      mdHtml.includes("<ul") &&
      mdHtml.includes("<code") &&
      mdHtml.includes("font-mono") &&
      mdHtml.includes("10.240.4.88") &&
      mdHtml.includes("00:1B:44:11:3A:B7"),
    "5.1: MarkdownText renders bold, lists, inline code, and monospace CI/IP/MAC tokens"
  );

  // 10. Page Context Resolver across routes
  const sampleCis = getAvailableCIs(baseContext);
  const dashPage = resolvePageContext("/dashboard", { cis: sampleCis });
  const ciListPage = resolvePageContext("/cis", { cis: sampleCis });
  const ci360Page = resolvePageContext("/cis/CI-000492", { cis: sampleCis });
  const dqPage = resolvePageContext("/data-quality", { cis: sampleCis });
  const rolesPage = resolvePageContext("/settings/security/roles", { cis: sampleCis });
  const relPage = resolvePageContext("/relationships", { cis: sampleCis });
  const fallbackPage = resolvePageContext("/some-unknown-route", { cis: sampleCis });

  assert(
    dashPage.pageKey === "dashboard" &&
      ciListPage.pageKey === "ci-list" &&
      ci360Page.pageKey === "ci-360" &&
      ci360Page.entity?.id === "CI-000492" &&
      ci360Page.entity?.name === "PROD-DB-MUMBAI-01" &&
      dqPage.pageKey === "data-quality" &&
      rolesPage.pageKey === "roles" &&
      relPage.pageKey === "relationships" &&
      fallbackPage.pageKey === "default",
    "6.1: resolvePageContext maps dashboard, ci-list, ci-360 (+ entity), data-quality, roles, relationships, and default",
    {
      ci360Entity: ci360Page.entity,
      rolesLabel: rolesPage.pageLabel,
    }
  );

  // 11. Page-aware suggested prompts: RBAC filtering + tenant scoping + zero fallbacks across all key pages
  const testPages = [
    { route: "/dashboard", key: "dashboard" as const },
    { route: "/cis", key: "ci-list" as const },
    { route: "/cis/CI-000492", key: "ci-360" as const },
    { route: "/data-quality", key: "data-quality" as const },
    { route: "/settings/roles", key: "roles" as const },
    { route: "/relationships", key: "relationships" as const },
    { route: "/services", key: "services" as const },
  ];

  let allPromptsValidWithCards = true;
  const failedPrompts: string[] = [];

  for (const p of testPages) {
    const resolved = resolvePageContext(p.route, { cis: sampleCis });
    const ctx: CopilotContext = {
      ...baseContext,
      currentRoute: p.route,
      pageTitle: resolved.pageLabel,
      pageKey: resolved.pageKey,
      pageLabel: resolved.pageLabel,
      entity: resolved.entity,
      ciId: resolved.entity?.id,
      ciName: resolved.entity?.name,
    };
    const prompts = getSuggestedPromptsForContext(ctx, 4);
    if (prompts.length === 0 || prompts.length > 4) {
      allPromptsValidWithCards = false;
      failedPrompts.push(`${p.key}: count=${prompts.length}`);
    }
    for (const q of prompts) {
      const r = await respond(q, ctx, resolved);
      if (r.cards.length === 0 || r.text.includes("I didn't recognize")) {
        allPromptsValidWithCards = false;
        failedPrompts.push(`${p.key}: "${q}" -> fallback/no-cards`);
      }
    }
  }

  assert(
    allPromptsValidWithCards,
    "6.2: Every page-suggested prompt across 7 key routes returns a real answer with cards (no fallback)",
    failedPrompts
  );

  // 12. RBAC filtering hides edit/approve suggestions for read-only Viewer/Auditor
  const rolesPromptsAdmin = getSuggestedPromptsForContext({
    ...baseContext,
    currentRoute: "/settings/roles",
    pageKey: "roles",
    pageLabel: "Roles & RBAC",
    ciId: undefined,
    ciName: undefined,
    userRole: "CMDB Administrator",
  });
  const rolesPromptsViewer = getSuggestedPromptsForContext({
    ...baseContext,
    currentRoute: "/settings/roles",
    pageKey: "roles",
    pageLabel: "Roles & RBAC",
    ciId: undefined,
    ciName: undefined,
    userRole: "Service Desk Agent",
  });
  const dqPromptsViewer = getSuggestedPromptsForContext({
    ...baseContext,
    currentRoute: "/data-quality",
    pageKey: "data-quality",
    pageLabel: "Data Quality",
    ciId: undefined,
    ciName: undefined,
    userRole: "Auditor",
  });

  assert(
    rolesPromptsAdmin.some((p) => p.toLowerCase().includes("approve")) &&
      !rolesPromptsViewer.some((p) => /\b(edit|approve|fix)\b/i.test(p)) &&
      !dqPromptsViewer.some((p) => /\b(who can edit|who can approve|who should fix)\b/i.test(p)),
    "6.3: RBAC filters out edit/approve/fix prompts for read-only roles (Viewer/Auditor)",
    { rolesPromptsAdmin, rolesPromptsViewer, dqPromptsViewer }
  );

  // 13. Ambiguous query on ci-360 uses context.entity automatically + mergeFollowUpSuggestions dedupes/skips asked
  const ci1002 = sampleCis.find((c) => c.id === "CI-1002")!;
  const ci1002Page = resolvePageContext("/cis/CI-1002", { cis: sampleCis });
  const ambiguousRes = await respond("who owns this?", {
    tenantName: "ZenDev Software Technologies",
    userRole: "CMDB Administrator",
    currentRoute: "/cis/CI-1002",
    pageTitle: ci1002Page.pageLabel,
    pageKey: ci1002Page.pageKey,
    pageLabel: ci1002Page.pageLabel,
    entity: ci1002Page.entity,
    cis: sampleCis,
  });

  const askedHistory: CopilotMessage[] = [
    {
      id: "u1",
      role: "user",
      content: `Who owns ${ci1002.name}?`,
      timestamp: new Date().toISOString(),
    },
  ];
  const merged = mergeFollowUpSuggestions(
    ["Who owns this CI?", `What is the blast radius if ${ci1002.name} goes down?`, "Show RBAC permission matrix"],
    [`Who owns ${ci1002.name}?`, `What data quality issues does ${ci1002.name} have?`, "Show dependencies of this CI"],
    askedHistory,
    4
  );

  assert(
    ambiguousRes.cards.some((c) => c.type === "ci" && c.id === "CI-1002") &&
      merged.length <= 4 &&
      !merged.some((m) => m.toLowerCase() === `who owns ${ci1002.name.toLowerCase()}?`),
    "6.4: Ambiguous ci-360 prompt resolves context.entity CI-1002 and mergeFollowUpSuggestions skips already-asked prompts",
    { cardIds: ambiguousRes.cards.map((c) => (c.type === "ci" ? c.id : c.type)), merged }
  );

  // 14. Reasoning steps, Source chips, Visual cards, and Action Proposal cards
  const blastWithGraph = await respond("What is the blast radius if PROD-DB-MUMBAI-01 goes down?", baseContext);
  const healthVisuals = await respond("Summarize today's CMDB health", {
    ...baseContext,
    currentRoute: "/dashboard",
    pageKey: "dashboard",
  });
  const missingOwnerAction = await respond("Which CIs have no owner?", {
    ...baseContext,
    currentRoute: "/cis",
    pageKey: "ci-list",
    cis: [
      {
        ...sampleCis[0],
        id: "CI-UNOWNED-TEST",
        name: "unowned-node-01",
        owner: "Unassigned",
      },
    ],
  });

  assert(
    Boolean(blastWithGraph.reasoningSteps && blastWithGraph.reasoningSteps.length >= 3) &&
      Boolean(blastWithGraph.sources && blastWithGraph.sources.some((s) => s.kind === "ci" && s.id === "CI-000492")) &&
      blastWithGraph.cards.some((c) => c.type === "blast_radius_graph") &&
      healthVisuals.cards.some((c) => c.type === "trust_gauge") &&
      healthVisuals.cards.some((c) => c.type === "dq_bar_chart") &&
      missingOwnerAction.cards.some(
        (c) => c.type === "action_proposal" && c.actionKind === "assign_owner" && c.targetId === "CI-UNOWNED-TEST"
      ),
    "7.1: Responses include >=3 reasoning steps, clickable source chips, inline SVG visual cards, and assign_owner action proposal",
    {
      steps: blastWithGraph.reasoningSteps?.length,
      sources: blastWithGraph.sources?.map((s) => s.id),
      healthCards: healthVisuals.cards.map((c) => c.type),
    }
  );

  // 15. Attestation intents (overdue attestors, campaign health summary, draft reminder) & CoverageRing
  const attCtx: CopilotContext = {
    ...baseContext,
    currentRoute: "/attestation-campaigns",
    pageKey: "attestation-campaigns",
    pageLabel: "Attestation Campaigns",
    ciId: undefined,
    ciName: undefined,
  };
  const attOverdue = await respond("Which attestors are overdue?", attCtx);
  const attHealth = await respond("Show campaign health summary", attCtx);
  const attReminder = await respond("Draft reminder for overdue attestors", attCtx);

  assert(
    attOverdue.cards.some((c) => c.type === "coverage_ring") &&
      attHealth.cards.some((c) => c.type === "coverage_ring") &&
      attReminder.cards.some(
        (c) => c.type === "action_proposal" && c.actionKind === "draft_attestation_reminder"
      ) &&
      Boolean(attHealth.sources?.some((s) => s.kind === "campaign")),
    "7.2: Attestation intents return CoverageRing, reminder ActionProposalCard, and campaign source chips",
    {
      overdueCards: attOverdue.cards.map((c) => c.type),
      reminderCards: attReminder.cards.map((c) => c.type),
    }
  );

  // 16. Proactive page insights (page-aware & tenant-isolated)
  const attInsights = computePageInsights(attCtx);
  const chooseInsights = computePageInsights({
    tenantName: "Choose My Career",
    userRole: "Admin",
    currentRoute: "/attestation-campaigns",
    pageTitle: "Attestation Campaigns",
    pageKey: "attestation-campaigns",
  });
  assert(
    attInsights.length > 0 &&
      attInsights.some((i) => i.prompt.toLowerCase().includes("attest")) &&
      chooseInsights.length > 0,
    "7.3: computePageInsights generates page-aware tenant-scoped insights",
    { attInsights: attInsights.map((i) => i.label), chooseCount: chooseInsights.length }
  );

  console.log("\n================================================================================");
  console.log(`Copilot Test Results: ${passedCount} Passed, ${failedCount} Failed`);
  console.log("================================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
