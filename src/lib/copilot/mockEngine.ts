import {
  INITIAL_SUGGESTIONS,
  buildCICard,
  buildDependencyCard,
  buildPermissionMatrixCard,
  buildRoleCard,
  buildRoleCompareCard,
  buildTaskListCard,
  extractMentionedRoles,
  getAvailableDQTasks,
  getSodWarningsForRole,
  getUserRoleCapabilityNotice,
  resolveTargetCI,
} from "./mockData";
import { getAllRoles } from "../rbac/roles";
import type { CopilotContext, CopilotEngineResponse } from "./types";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Single frontend AI engine entry point.
 * Can be swapped cleanly for a live backend AI API without touching any UI components.
 */
export async function respond(
  userText: string,
  context: CopilotContext
): Promise<CopilotEngineResponse> {
  const thinkingMs = 600 + Math.floor(Math.random() * 550); // 600 - 1150 ms
  await sleep(thinkingMs);

  const query = userText.trim();
  const lower = query.toLowerCase();

  if (lower === "__simulate_error__") {
    throw new Error("Simulated Copilot network timeout");
  }

  const targetCI = resolveTargetCI(query, context);
  const rbacCap = getUserRoleCapabilityNotice(context.userRole);
  const mentionedRoles = extractMentionedRoles(query);

  // 1. Compare intent ("compare", "vs", "difference", "between X and Y")
  if (
    lower.includes("compare") ||
    lower.includes(" vs ") ||
    lower.includes("versus") ||
    lower.includes("difference")
  ) {
    if (mentionedRoles.length >= 2) {
      const [leftRole, rightRole] = mentionedRoles;
      const compareCard = buildRoleCompareCard(leftRole, rightRole);
      const diffCount = compareCard.diffs.filter((d) => d.isDifferent).length;

      let viewerNote = "";
      if (rbacCap.isViewerLike) {
        viewerNote = `\n\n- **Your active role (${context.userRole})**: Read-only access — Edit and Approve actions are not available to your role.`;
      }

      return {
        text:
          `Here is a side-by-side comparison between **${compareCard.leftRole.name}** and **${compareCard.rightRole.name}** in **${context.tenantName}**:\n\n` +
          `- **${compareCard.leftRole.name}**: ${compareCard.leftRole.permissionCount} permissions across \`${compareCard.leftRole.scopeLabel}\` scope (${compareCard.leftRole.userCount} assigned users)\n` +
          `- **${compareCard.rightRole.name}**: ${compareCard.rightRole.permissionCount} permissions across \`${compareCard.rightRole.scopeLabel}\` scope (${compareCard.rightRole.userCount} assigned users)\n` +
          `- **Key differences**: ${diffCount} permission differences highlighted below` +
          (compareCard.sodSummary ? `\n- **SoD Policy**: ${compareCard.sodSummary}` : "") +
          viewerNote,
        cards: [compareCard],
        followUps: [
          "Who can edit this CI?",
          "Show RBAC permission matrix",
          "Summarize pending Data Quality tasks",
        ],
      };
    }

    // Compare intent without two specific roles -> show matrix
    const matrixCard = buildPermissionMatrixCard();
    return {
      text: `You can compare permissions across all core ZenOps RBAC roles in the matrix below. Mention any two roles (for example, **Admin vs Viewer** or **CMDB Manager vs Data Steward**) for a side-by-side diff.`,
      cards: [matrixCard],
      followUps: [
        "Compare Admin vs Viewer",
        "Compare CMDB Manager vs Data Steward",
        "Who can edit this CI?",
      ],
    };
  }

  // 2. Who can edit / edit permission check
  if (
    lower.includes("who can edit") ||
    lower.includes("can i edit") ||
    lower.includes("can edit") ||
    (lower.includes("edit") && (lower.includes("ci") || lower.includes("permission")))
  ) {
    const matrixCard = buildPermissionMatrixCard([
      "cmdb_admin",
      "data_steward",
      "ci_owner",
      "service_owner",
      "cmdb_manager",
      "service_desk_agent",
    ]);
    const ciCard = buildCICard(targetCI);

    const isProd = targetCI.environment === "Production";
    const ownerGroup = targetCI.supportGroup || "the assigned support group";

    let currentRoleLine = "";
    if (context.userRole) {
      if (rbacCap.isViewerLike || !rbacCap.canEdit) {
        currentRoleLine = `\n- **Your Role (${context.userRole})**: Edit (\`ci.edit\`) and Approve (\`task.approve\`) actions are **not available** to your current role.`;
      } else {
        currentRoleLine = `\n- **Your Role (${context.userRole})**: You hold edit privileges${
          isProd
            ? " (note: production merges/retirements still enforce Four-Eyes dual approval)"
            : ""
        }.`;
      }
    }

    return {
      text:
        `Write access for \`${targetCI.id}\` (**${targetCI.name}**) is controlled by RBAC permission \`ci.edit\` and scope boundaries:\n\n` +
        `- **CMDB Administrator** & **Data Steward**: Tenant-wide \`ci.edit\` access across ${context.tenantName}\n` +
        `- **CI Owner**: Allowed when \`owner_group\` matches **${ownerGroup}**\n` +
        `- **Service Owner**: Allowed for CIs belonging to their owned business service\n` +
        `- **Viewer / Service Desk Agent / Auditor**: Read-only (\`ci.view\`) — cannot edit` +
        currentRoleLine,
      cards: [ciCard, matrixCard],
      followUps: [
        `Who owns ${targetCI.id} and what does it depend on?`,
        "Show impact analysis for this CI",
        "What is the difference between Admin and Viewer roles?",
      ],
    };
  }

  // 3. Impact analysis / Blast radius intent
  if (
    lower.includes("impact") ||
    lower.includes("blast") ||
    lower.includes("radius") ||
    lower.includes("outage") ||
    lower.includes("propagate")
  ) {
    const ciCard = buildCICard(targetCI);
    const depCard = buildDependencyCard(targetCI, context);
    const topNames =
      depCard.topBusinessServices.length > 0
        ? depCard.topBusinessServices.map((s) => `**${s.name}**`).join(", ")
        : "no linked business services";

    return {
      text:
        `Blast radius analysis for \`${targetCI.id}\` (**${targetCI.name}**, ${targetCI.environment}):\n\n` +
        `- **Blast Radius Score**: **${depCard.blastRadiusScore}/100** (**${depCard.riskLevel} Risk**)\n` +
        `- **Estimated Exposure**: **${depCard.revenueAtRiskFormatted}** across **${depCard.upstreamCount}** upstream dependent(s)\n` +
        `- **Affected Business Services**: ${topNames}\n` +
        `- **Downstream Infrastructure**: ${depCard.downstreamCount} underlying node(s)` +
        (ciCard.ipAddress ? ` · Primary IP \`${ciCard.ipAddress}\`` : ""),
      cards: [depCard, ciCard],
      followUps: [
        `Who owns ${targetCI.id}?`,
        "Who can edit this CI?",
        "Summarize pending Data Quality tasks",
      ],
    };
  }

  // 4. Owner and Dependency intent
  if (
    lower.includes("owner") ||
    lower.includes("owns") ||
    lower.includes("depend") ||
    lower.includes("upstream") ||
    lower.includes("downstream") ||
    /\bCI-\d+\b/i.test(query)
  ) {
    const ciCard = buildCICard(targetCI);
    const depCard = buildDependencyCard(targetCI, context);

    const networkLine = [
      ciCard.ipAddress ? `IP \`${ciCard.ipAddress}\`` : null,
      ciCard.macAddress ? `MAC \`${ciCard.macAddress}\`` : null,
    ]
      .filter(Boolean)
      .join(" · ");

    return {
      text:
        `\`${ciCard.id}\` (**${ciCard.name}**) is a **${ciCard.environment}** **${ciCard.ciClass}** asset in **${context.tenantName}**:\n\n` +
        `- **Technical Owner**: **${ciCard.owner}**${
          ciCard.supportGroup ? ` (${ciCard.supportGroup})` : ""
        }\n` +
        `- **Health & Trust**: ${ciCard.operationalStatus} · Trust Score **${ciCard.trustScore}%**\n` +
        (networkLine ? `- **Network Identifiers**: ${networkLine}\n` : "") +
        `- **Dependencies**: **${depCard.upstreamCount}** upstream service/app consumer(s) and **${depCard.downstreamCount}** downstream infrastructure node(s)`,
      cards: [ciCard, depCard],
      followUps: [
        `Show impact analysis for ${ciCard.id}`,
        `Who can edit ${ciCard.id}?`,
        "Summarize pending Data Quality tasks",
      ],
    };
  }

  // 5. Data Quality / Pending Tasks intent
  if (
    lower.includes("data quality") ||
    lower.includes("quality") ||
    lower.includes("task") ||
    lower.includes("pending") ||
    lower.includes("remediation") ||
    lower.includes("hygiene")
  ) {
    const taskCard = buildTaskListCard(context);
    const allTasks = getAvailableDQTasks(context);
    const pendingTasks = allTasks.filter((t) => t.status === "Pending");
    const criticalCount = pendingTasks.filter((t) => t.severity === "Critical").length;
    const highMedCount = pendingTasks.filter(
      (t) => t.severity === "High" || t.severity === "Medium"
    ).length;

    let approvalNote = "";
    if (context.userRole) {
      if (rbacCap.isViewerLike) {
        approvalNote = `\n- **Your Role (${context.userRole})**: Viewing is permitted, but **Approve** (\`task.approve\`) and **Edit** actions are not available to your role.`;
      } else if (!rbacCap.canApprove) {
        approvalNote = `\n- **SoD Notice (${context.userRole})**: By Separation of Duties (\`admin_cannot_approve\`), **CMDB Administrators** cannot approve remediation tasks — approval must come from a **Data Steward** or **CI Owner**.`;
      } else {
        approvalNote = `\n- **Your Role (${context.userRole})**: You can review and approve eligible remediation fixes in Data Quality.`;
      }
    }

    return {
      text:
        `There are currently **${taskCard.totalPendingCount} pending Data Quality task(s)** in **${context.tenantName}**:\n\n` +
        `- **Severity Breakdown**: **${criticalCount} Critical**, **${highMedCount} Warning (High/Medium)**\n` +
        `- **Top Focus**: ${
          taskCard.tasks[0]
            ? `\`${taskCard.tasks[0].ciId}\` (${taskCard.tasks[0].ciName}) — ${taskCard.tasks[0].issueType}`
            : "Queue healthy"
        }` +
        approvalNote,
      cards: [taskCard],
      followUps: [
        "Who can edit this CI?",
        "Compare Admin vs Data Steward roles",
        "Show impact analysis for this CI",
      ],
    };
  }

  // 6. Roles / Permissions / RBAC Matrix intent
  if (
    lower.includes("matrix") ||
    lower.includes("rbac") ||
    lower.includes("role") ||
    lower.includes("permission") ||
    lower.includes("sod") ||
    lower.includes("separation") ||
    lower.includes("approve") ||
    mentionedRoles.length > 0
  ) {
    if (mentionedRoles.length === 1) {
      const role = mentionedRoles[0];
      const roleCard = buildRoleCard(role);
      const sodList = getSodWarningsForRole(role.key);

      let rbacNotice = "";
      if (rbacCap.isViewerLike) {
        rbacNotice = `\n- **Your Role (${context.userRole})**: Edit and Approve actions are not available to your current role.`;
      }

      return {
        text:
          `Details for **${roleCard.name}**:\n\n` +
          `- **Scope**: \`${roleCard.scopeType}\` — ${roleCard.scopeDescription}\n` +
          `- **Assigned Users**: ${roleCard.userCount} holder(s) · **${roleCard.permissions.length} permission(s)**\n` +
          (sodList.length > 0 ? `- **Separation of Duties**: ${sodList[0]}` : "") +
          rbacNotice,
        cards: [roleCard],
        followUps: [
          "What is the difference between Admin and Viewer roles?",
          "Show RBAC permission matrix",
          "Summarize pending Data Quality tasks",
        ],
      };
    }

    const allRoles = getAllRoles();
    const matrixCard = buildPermissionMatrixCard();
    let rbacNotice = "";
    if (rbacCap.isViewerLike) {
      rbacNotice = `\n\n- **Active Session (${context.userRole})**: Edit and Approve actions are disabled for your current read-only role.`;
    }

    return {
      text:
        `ZenOps enforces least-privilege access across **${Object.keys(allRoles).length} system roles** with tenant isolation and Separation of Duties (SoD):\n\n` +
        `- **CMDB Administrator**: Configures schema, rules, and connectors (strictly barred from \`task.approve\`)\n` +
        `- **Data Steward**: Remediates and approves Data Quality tasks (4-Eyes custody for Production merges)\n` +
        `- **Service Desk Agent (Viewer)** & **Auditor**: Read-only access across CIs and audit trails` +
        rbacNotice,
      cards: [matrixCard],
      followUps: [
        "What is the difference between Admin and Viewer roles?",
        "Tell me about the Auditor role",
        "Who can edit this CI?",
      ],
    };
  }

  // 7. Help intent
  if (
    lower === "help" ||
    lower.includes("what can you do") ||
    lower.includes("how to") ||
    lower.includes("capabilities")
  ) {
    return {
      text:
        `I'm **ZenOps Copilot** — I can help you inspect **${context.tenantName}** CMDB records, RBAC policies, and dependency impact right from this panel:\n\n` +
        `- **CI Ownership & Specs**: Ask about any CI (e.g. \`CI-000492\` or the one you're viewing)\n` +
        `- **Blast Radius & Topology**: Inspect upstream business services and downstream infrastructure\n` +
        `- **RBAC & SoD Guidance**: Compare roles, inspect permission scopes, or check who can edit/approve\n` +
        `- **Data Quality Queue**: Summarize pending remediation tasks by severity`,
      cards: [],
      followUps: [
        "Who owns this CI and what does it depend on?",
        "What is the difference between Admin and Viewer roles?",
        "Summarize pending Data Quality tasks",
      ],
    };
  }

  // 8. Friendly fallback returning all 5 initial suggestion chips
  return {
    text:
      `I'm running in preview mode with sample CMDB & RBAC data for **${context.tenantName}**. I didn't recognize a specific CI, role, impact, or Data Quality query in "${query}" — try one of the suggested prompts below:`,
    cards: [],
    followUps: [...INITIAL_SUGGESTIONS],
  };
}
