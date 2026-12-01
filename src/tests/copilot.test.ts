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
import { INITIAL_SUGGESTIONS } from "../lib/copilot/mockData";
import { MarkdownText } from "../components/copilot/MarkdownText";
import type { CopilotContext } from "../lib/copilot/types";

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
