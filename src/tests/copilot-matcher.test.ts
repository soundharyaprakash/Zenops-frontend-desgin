/**
 * ZenOps Copilot Scoring Intent Matcher & Knowledge Base Test Suite
 *
 * Verifies free-text queries, synonym normalization, RBAC permission matrix
 * checks, page-aware pronoun resolution, static CMDB knowledge base, and smart fallback.
 */

import { respond } from "../lib/copilot/mockEngine";
import { getAvailableCIs } from "../lib/copilot/mockData";
import { resolvePageContext } from "../lib/copilot/pageContext";
import {
  normalizeCopilotQuery,
  scoreCopilotIntents,
  INTENT_MATCH_THRESHOLD,
} from "../lib/copilot/intentMatcher";
import type { CopilotContext } from "../lib/copilot/types";

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, details?: unknown) {
  if (condition) {
    passed += 1;
    console.log(`[✓ PASS] ${label}`);
  } else {
    failed += 1;
    console.error(`[✗ FAIL] ${label}`, details ? JSON.stringify(details) : "");
  }
}

async function runMatcherTests() {
  console.log("\n================================================================================");
  console.log("             ZenOps Copilot Scoring Intent Matcher Test Suite                   ");
  console.log("================================================================================");

  const sampleCis = getAvailableCIs({ tenantName: "ZenDev Software Technologies", userRole: "Admin", currentRoute: "/dashboard", pageTitle: "Dashboard" });
  const adminCtx: CopilotContext = {
    tenantName: "ZenDev Software Technologies",
    userRole: "CMDB Administrator",
    userName: "Sarah Jenkins",
    userEmail: "sarah.jenkins@gmail.com",
    currentRoute: "/cis",
    pageTitle: "Configuration Items",
    pageKey: "ci-list",
    cis: sampleCis,
  };
  const viewerCtx: CopilotContext = {
    ...adminCtx,
    userRole: "Viewer",
  };

  // 1. Synonym normalization check
  const normCreate = normalizeCopilotQuery("who can create configuration item?");
  assert(
    normCreate.canonicalTokens.includes("create") &&
      normCreate.canonicalTokens.includes("ci"),
    "1. Normalization maps 'configuration item' -> 'ci' and 'create' -> 'create'"
  );

  // 2. All 9 required user test questions return real answers (never fallback)
  const requiredQueries: Array<{
    q: string;
    ctx?: CopilotContext;
    check: (r: Awaited<ReturnType<typeof respond>>) => boolean;
    label: string;
  }> = [
    {
      q: "who can create configuration item?",
      check: (r) =>
        r.cards.some((c) => c.type === "permission_matrix") &&
        /ci\.edit/i.test(r.text) &&
        r.text.includes("CMDB Administrator"),
      label: "2.1: 'who can create configuration item?' returns RBAC matrix & current role status",
    },
    {
      q: "can I delete a CI?",
      ctx: adminCtx,
      check: (r) =>
        r.cards.some((c) => c.type === "permission_matrix") &&
        /ci\.retire/i.test(r.text) &&
        r.text.includes("**Yes**"),
      label: "2.2a: 'can I delete a CI?' answers Yes for CMDB Administrator with ci.retire & Four-Eyes note",
    },
    {
      q: "can I delete a CI?",
      ctx: viewerCtx,
      check: (r) =>
        r.cards.some((c) => c.type === "permission_matrix") &&
        r.text.includes("**No**"),
      label: "2.2b: 'can I delete a CI?' answers No for Viewer role",
    },
    {
      q: "how do I add a new CI?",
      check: (r) =>
        r.text.includes("/cis/new") &&
        /mandatory|owner|support group/i.test(r.text) &&
        !r.text.includes("Did you mean"),
      label: "2.3: 'how do I add a new CI?' returns step-by-step instructions & mandatory fields",
    },
    {
      q: "what is a CMDB?",
      check: (r) =>
        r.text.includes("Configuration Management Database") &&
        r.text.includes("ZenDev Software Technologies"),
      label: "2.4: 'what is a CMDB?' returns knowledge base definition + live tenant snapshot",
    },
    {
      q: "what are CI relationship types?",
      check: (r) =>
        r.text.includes("Depends on") &&
        r.text.includes("Runs on") &&
        r.text.includes("Hosted on") &&
        r.text.includes("Connects to") &&
        r.cards.some((c) => c.type === "dependency"),
      label: "2.5: 'what are CI relationship types?' explains edge types + live graph counts",
    },
    {
      q: "which production CIs are critical?",
      check: (r) =>
        /Production \+ Tier 1/i.test(r.text) &&
        r.cards.some((c) => c.type === "ci" && c.environment === "Production"),
      label: "2.6: 'which production CIs are critical?' lists Production Tier 1 CIs from tenant context",
    },
    {
      q: "what does blast radius mean?",
      check: (r) =>
        /upstream/i.test(r.text) &&
        /Tier 0/i.test(r.text) &&
        r.cards.some((c) => c.type === "blast_radius_graph"),
      label: "2.7: 'what does blast radius mean?' explains concept + attaches blast radius graph",
    },
    {
      q: "how is data quality score calculated?",
      check: (r) =>
        /Telemetry Freshness/i.test(r.text) &&
        /30%/.test(r.text) &&
        r.cards.some((c) => c.type === "trust_gauge"),
      label: "2.8: 'how is data quality score calculated?' explains 5 Trust Score pillars + gauge card",
    },
    {
      q: "hi / what can you do?",
      check: (r) =>
        /ZenOps Copilot/i.test(r.text) &&
        r.followUps.length >= 3 &&
        !r.text.includes("Did you mean"),
      label: "2.9: 'hi / what can you do?' returns friendly capability summary",
    },
  ];

  for (const tc of requiredQueries) {
    const res = await respond(tc.q, tc.ctx || adminCtx);
    const notFallback = !res.text.includes("didn't find a clear match");
    assert(notFallback && tc.check(res), tc.label, {
      textHead: res.text.slice(0, 120),
      cardTypes: res.cards.map((c) => c.type),
    });
  }

  // 3. Page-aware context resolution on CI 360 (/cis/CI-1002) without naming CI
  const ci1002 = sampleCis.find((c) => c.id === "CI-1002")!;
  const ci360Resolved = resolvePageContext("/cis/CI-1002", { cis: sampleCis });
  const ci360Ctx: CopilotContext = {
    ...adminCtx,
    currentRoute: "/cis/CI-1002",
    pageKey: ci360Resolved.pageKey,
    pageLabel: ci360Resolved.pageLabel,
    entity: ci360Resolved.entity,
    ciId: ci1002.id,
    ciName: ci1002.name,
  };

  const ownsRes = await respond("who owns this?", ci360Ctx, ci360Resolved);
  const depsRes = await respond("what depends on it?", ci360Ctx, ci360Resolved);
  const dqCIRes = await respond("show its data quality issues", ci360Ctx, ci360Resolved);

  assert(
    ownsRes.cards.some((c) => c.type === "ci" && c.id === "CI-1002") &&
      depsRes.cards.some((c) => c.type === "dependency" && c.ciId === "CI-1002") &&
      dqCIRes.cards.some((c) => c.type === "ci" && c.id === "CI-1002"),
    "3. Page-aware CI 360 resolves CI-1002 for 'who owns this?', 'what depends on it?', and 'show its data quality issues'",
    {
      owns: ownsRes.cards.map((c) => c.type),
      deps: depsRes.cards.map((c) => c.type),
      dq: dqCIRes.cards.map((c) => c.type),
    }
  );

  // 4. Smart fallback & out-of-scope handling
  const weatherRes = await respond("what is the weather forecast today?", adminCtx);
  const partialNorm = normalizeCopilotQuery("tell me about stale orphan server baseline");
  const partialRanked = scoreCopilotIntents(partialNorm, adminCtx);

  assert(
    /out of scope/i.test(weatherRes.text) &&
      weatherRes.followUps.length >= 3 &&
      partialRanked.length > 0 &&
      partialRanked[0].score >= INTENT_MATCH_THRESHOLD,
    "4. Out-of-scope weather prompt handled cleanly with closest follow-ups; CMDB keywords match above threshold",
    {
      weatherHead: weatherRes.text.slice(0, 90),
      partialTop: partialRanked[0],
    }
  );

  console.log("\n================================================================================");
  console.log(`Copilot Matcher Test Results: ${passed} Passed, ${failed} Failed`);
  console.log("================================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runMatcherTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
