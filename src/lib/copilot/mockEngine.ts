import { formatDateTime } from "../timezone/timezone";
import {
  INITIAL_SUGGESTIONS,
  buildAssignOwnerProposal,
  buildBlastRadiusGraphCard,
  buildCICard,
  buildCoverageRingCard,
  buildCreateDQTaskProposal,
  buildDQBarChartCard,
  buildDependencyCard,
  buildPermissionMatrixCard,
  buildReminderProposal,
  buildRoleCard,
  buildRoleCompareCard,
  buildTaskListCard,
  buildTrustGaugeCard,
  collectSourceChips,
  extractMentionedRoles,
  findTopOverdueAttestor,
  getAvailableCIs,
  getAvailableCampaigns,
  getAvailableDQTasks,
  getAvailableRelationships,
  getSodWarningsForRole,
  getUserRoleCapabilityNotice,
  resolveTargetCI,
} from "./mockData";
import { CMDB_KNOWLEDGE_BASE } from "./knowledge";
import {
  INTENT_MATCH_THRESHOLD,
  getClosestIntentSuggestions,
  getRunnerUpFollowUps,
  isClearlyOutOfScope,
  normalizeCopilotQuery,
  scoreCopilotIntents,
  type NormalizedCopilotQuery,
  type ScoredIntentMatch,
} from "./intentMatcher";
import { resolvePageContext, type ResolvedPageContext } from "./pageContext";
import {
  campaignStats,
  computeEffectiveCampaignStatus,
  dashboardAttestationMetrics,
  ownerProgress,
  resolveTenantId,
  sortOwnersByOverdueThenPendingDesc,
} from "../attestation/selectors";
import { can } from "../rbac/policy";
import { PERMISSIONS, type PermissionKey } from "../rbac/permissions";
import { getAllRoles, normalizeRoleKey } from "../rbac/roles";
import { SOD_RULES } from "../rbac/rules";
import { getCopilotFeatureState, readCopilotPlanSnapshot } from "./planHelper";
import { PLAN_CATALOG, PLAN_ORDER } from "../platform/plans";
import type { TenantPlan } from "../platform/types";
import type { CIItem } from "../../types/cmdb";
import type {
  ActionProposalCardData,
  CopilotContext,
  CopilotEngineResponse,
  RoleCompareCardData,
} from "./types";

/**
 * Predicts 3-4 concise reasoning step labels up front so UI can tick them live
 * before the answer finishes generating.
 */
export function previewReasoningSteps(
  userText: string,
  context: Pick<CopilotContext, "tenantName" | "pageKey">
): string[] {
  const norm = normalizeCopilotQuery(userText);
  const tenant = context.tenantName || "active tenant";
  const ranked = scoreCopilotIntents(norm, {
    tenantName: tenant,
    userRole: "Admin",
    currentRoute: "/",
    pageTitle: context.pageKey || "CMDB",
    pageKey: context.pageKey,
  });
  const topId = ranked[0]?.id;

  if (
    topId === "plan_overview" ||
    topId === "plan_compare" ||
    topId === "plan_raise_request"
  ) {
    return [
      `Inspecting ${tenant} active plan & quota`,
      "Reading feature catalog & add-on availability",
      topId === "plan_raise_request"
        ? "Preparing plan/feature request proposal"
        : "Summarizing limits & entitlements",
    ];
  }

  if (
    topId === "attestation_summary" ||
    topId === "attestation_overdue" ||
    topId === "attestation_reminder"
  ) {
    return [
      `Scoping ${tenant} attestation campaigns`,
      "Counting overdue & pending owner items",
      "Checking reminder cooldowns & coverage",
      "Drafting attestation response",
    ];
  }

  if (topId === "ci_blast_radius" || topId === "ci_topology_spof") {
    return [
      "Checking CIs",
      "Reading relationships",
      "Calculating blast radius",
      "Evaluating criticality & revenue exposure",
    ];
  }

  if (
    topId === "role_compare" ||
    topId === "rbac_action" ||
    topId === "rbac_sod" ||
    topId === "rbac_role_detail" ||
    topId === "rbac_matrix"
  ) {
    return [
      "Inspecting RBAC role definitions",
      "Evaluating Separation of Duties (SoD)",
      "Checking effective permissions",
    ];
  }

  if (topId?.startsWith("dq_")) {
    return [
      "Checking CIs",
      "Scanning pending Data Quality tasks",
      "Calculating Trust Score impact",
      "Preparing actionable fix proposals",
    ];
  }

  if (topId?.startsWith("kb_")) {
    return [
      "Searching ZenOps CMDB knowledge base",
      `Checking live ${tenant} metrics`,
      "Preparing guidance & examples",
    ];
  }

  return [
    `Checking ${tenant} CIs`,
    "Reading page & entity context",
    "Compiling summary & sources",
  ];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findTopConnectedCI(
  cis: CIItem[],
  context: CopilotContext
): { ci: CIItem; degree: number } {
  const rels = getAvailableRelationships(context);
  const degreeMap = new Map<string, number>();
  for (const r of rels) {
    degreeMap.set(r.parentCiId, (degreeMap.get(r.parentCiId) || 0) + 1);
    degreeMap.set(r.childCiId, (degreeMap.get(r.childCiId) || 0) + 1);
  }

  let bestCI = cis.find((c) => c.id === "CI-000492") || cis[0];
  let bestDegree = -1;
  for (const ci of cis) {
    const deg = degreeMap.get(ci.id) || 0;
    if (deg > bestDegree) {
      bestDegree = deg;
      bestCI = ci;
    }
  }
  return { ci: bestCI, degree: Math.max(bestDegree, 0) };
}

function mergeIntentFollowUps(
  primaryFollowUps: string[],
  runnerUps: string[]
): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const item of [...primaryFollowUps, ...runnerUps]) {
    const key = item.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    if (merged.length >= 4) break;
  }
  return merged;
}

/**
 * Single frontend AI engine entry point.
 * Can be swapped cleanly for a live backend AI API without touching any UI components.
 */
export async function respond(
  userText: string,
  context: CopilotContext,
  explicitPageContext?: ResolvedPageContext
): Promise<CopilotEngineResponse> {
  const thinkingMs = 600 + Math.floor(Math.random() * 550);
  await sleep(thinkingMs);

  const result = routeCopilotResponse(userText, context, explicitPageContext);
  const steps =
    result.reasoningSteps ||
    previewReasoningSteps(userText, {
      tenantName: context.tenantName,
      pageKey: explicitPageContext?.pageKey || context.pageKey,
    });
  const sources = result.sources || collectSourceChips(result.cards);
  return {
    ...result,
    reasoningSteps: steps,
    sources,
  };
}

function handleGreetingHelp(
  effectiveContext: CopilotContext,
  pageCtx: ResolvedPageContext,
  targetCI: CIItem
): CopilotEngineResponse {
  const isThanks = /\b(thanks|thank)\b/i.test(effectiveContext.pageTitle || "");
  void isThanks;

  return {
    text:
      `Hello! I'm **ZenOps Copilot** — ready to help with **${effectiveContext.tenantName}** right from **${pageCtx.pageLabel}** (active role: **${effectiveContext.userRole}**):\n\n` +
      `- **CMDB Concepts & Workflows**: Ask what a CMDB/CI is, relationship types, ITIL v4, CSDM service mapping, or how to create/edit CIs\n` +
      `- **Inventory & Criticality Queries**: Ask for Production Tier 1 CIs, unowned assets, stale CIs, or counts by class/status\n` +
      `- **Blast Radius & Topology**: Inspect upstream Tier 0 impact, revenue exposure, or single points of failure\n` +
      `- **RBAC & Data Quality**: Ask \`Can I create/edit/delete a CI?\`, compare roles, check SoD, or inspect Data Quality scores & tasks`,
    cards: targetCI ? [buildCICard(targetCI)] : [],
    followUps: [
      "What is a CMDB?",
      `Who owns ${targetCI.name}?`,
      "Who can create configuration item?",
      "Summarize today's CMDB health",
    ],
  };
}

function handleAttestationIntent(
  intentId: "attestation_overdue" | "attestation_reminder" | "attestation_summary",
  effectiveContext: CopilotContext,
  allCis: CIItem[]
): CopilotEngineResponse {
  const campaigns = getAvailableCampaigns(effectiveContext);
  const attMetrics = dashboardAttestationMetrics(
    campaigns,
    allCis,
    effectiveContext.tenantName
  );
  const activeOrClosing = campaigns.filter((c) => {
    const eff = computeEffectiveCampaignStatus(c);
    return eff === "Active" || eff === "Closing";
  });
  const focusCampaign = activeOrClosing[0] || campaigns[0];
  const coverageCard = buildCoverageRingCard(effectiveContext, focusCampaign);
  const topOverdue = findTopOverdueAttestor(effectiveContext);

  if (intentId === "attestation_reminder") {
    if (topOverdue?.campaign) {
      const proposalCard = buildReminderProposal(
        topOverdue.campaign,
        topOverdue.ownerName,
        topOverdue.pendingCount
      );
      return {
        text:
          `Drafted an attestation reminder for **${topOverdue.ownerName}** in **${topOverdue.campaign.name}** (\`${topOverdue.campaign.id}\`):\n\n` +
          `> "${proposalCard.payload.draftText}"\n\n` +
          `- **Pending Scope**: **${topOverdue.pendingCount} pending CI(s)** (${topOverdue.overdueCount} overdue)\n` +
          `- Review the **Apply** card below to dispatch and record this reminder in audit history.`,
        cards: [proposalCard, coverageCard],
        followUps: [
          "Which attestors are overdue?",
          "Show campaign health summary",
          "Which CIs have no owner?",
        ],
      };
    }

    return {
      text: `All active attestation campaigns in **${effectiveContext.tenantName}** currently have **0 pending items** needing reminders (${attMetrics.quarterlyCoveragePct}% quarterly coverage).`,
      cards: [coverageCard],
      followUps: ["Show campaign health summary", "Summarize today's CMDB health"],
    };
  }

  if (intentId === "attestation_overdue") {
    const overdueOwnerRows = focusCampaign
      ? sortOwnersByOverdueThenPendingDesc(ownerProgress(focusCampaign)).filter(
          (o) => o.pending > 0
        )
      : [];
    const cards = [
      coverageCard,
      ...(topOverdue?.campaign
        ? [
            buildReminderProposal(
              topOverdue.campaign,
              topOverdue.ownerName,
              topOverdue.pendingCount
            ),
          ]
        : []),
    ];

    return {
      text:
        overdueOwnerRows.length > 0
          ? `Attestors with pending or overdue items in **${effectiveContext.tenantName}** (${focusCampaign?.id}):\n\n` +
            overdueOwnerRows
              .slice(0, 4)
              .map((o) => {
                const pct =
                  o.assigned > 0 ? Math.round((o.completed / o.assigned) * 100) : 0;
                return `- **${o.name}** (${o.roleLabel}): **${o.overdue} overdue**, **${o.pending} pending** (${pct}% done)`;
              })
              .join("\n")
          : `No overdue attestors found in active campaigns for **${effectiveContext.tenantName}**.`,
      cards,
      followUps: [
        "Draft reminder for overdue attestors",
        "Show campaign health summary",
        "Which CIs have no owner?",
      ],
    };
  }

  const focusStats = focusCampaign ? campaignStats(focusCampaign) : null;
  const cards = [
    coverageCard,
    ...(topOverdue?.campaign
      ? [
          buildReminderProposal(
            topOverdue.campaign,
            topOverdue.ownerName,
            topOverdue.pendingCount
          ),
        ]
      : []),
  ];

  return {
    text:
      `Attestation campaign health for **${effectiveContext.tenantName}**:\n\n` +
      `- **Active / Closing Campaigns**: **${attMetrics.activeCampaignsCount}** (${attMetrics.closingCampaignsCount} past due / Closing)\n` +
      `- **Quarterly Coverage**: **${attMetrics.quarterlyCoveragePct}%** (**${attMetrics.confirmedThisQuarterCount}/${attMetrics.inScopeCIsCount}** CIs certified this quarter)\n` +
      (focusCampaign && focusStats
        ? `- **Spotlight (${focusCampaign.id})**: **${focusStats.completionPct}%** complete — ${focusStats.confirmedCount} Confirmed, ${focusStats.changedCount} Changed, ${focusStats.pendingCount} Pending (${focusStats.overdueCount} overdue)`
        : `- **Open Items**: ${attMetrics.pendingCount} Pending (${attMetrics.overdueCount} overdue)`),
    cards,
    followUps: [
      "Which attestors are overdue?",
      "Draft reminder for overdue attestors",
      "Summarize today's CMDB health",
    ],
  };
}

function evaluateCurrentUserPermission(
  effectiveContext: CopilotContext,
  permKey: PermissionKey,
  targetCI: CIItem
): { allowed: boolean; reason: string; requiresFourEyes: boolean } {
  const tenantId = resolveTenantId(effectiveContext.tenantName);
  const roleName = effectiveContext.userRole || "Viewer";
  const cap = getUserRoleCapabilityNotice(roleName);

  // Check actual RBAC engine using normalized role + active tenant
  const decision = can(
    {
      id: "copilot-session-user",
      name: effectiveContext.userName || roleName,
      email: effectiveContext.userEmail || "user@zenops.io",
      role: cap.normalizedKey || roleName,
      tenantId,
    },
    permKey,
    {
      type: "ci",
      id: targetCI.id,
      name: targetCI.name,
      tenantId,
      environment: targetCI.environment,
      ciClass: targetCI.ciClass,
      ownerGroup: targetCI.supportGroup,
      owner: targetCI.owner,
    }
  );

  // Preserve admin/editor convenience when userRole string resolves directly in UI demo mode
  const roleDef = getAllRoles()[cap.normalizedKey];
  const explicitGrant = roleDef
    ? roleDef.permissions.includes(permKey)
    : cap.canEdit && permKey !== PERMISSIONS.TASK_APPROVE;

  const allowed = decision.allowed || (!cap.isViewerLike && explicitGrant && permKey === PERMISSIONS.CI_EDIT);
  const requiresFourEyes =
    Boolean(decision.requiresSecondApprover) ||
    (permKey === PERMISSIONS.CI_RETIRE && targetCI.environment === "Production" && allowed);

  return {
    allowed,
    requiresFourEyes,
    reason: decision.reason || "Evaluated against RBAC policy",
  };
}

function handleRbacActionIntent(
  norm: NormalizedCopilotQuery,
  effectiveContext: CopilotContext,
  targetCI: CIItem,
  rbacCap: ReturnType<typeof getUserRoleCapabilityNotice>
): CopilotEngineResponse {
  const tokens = new Set(norm.canonicalTokens);
  const matrixCard = buildPermissionMatrixCard([
    "cmdb_admin",
    "data_steward",
    "ci_owner",
    "service_owner",
    "cmdb_manager",
    "service_desk_agent",
    "auditor",
  ]);

  if (norm.cleaned.includes("rule")) {
    return {
      text:
        `Reconciliation rule governance in **${effectiveContext.tenantName}** separates authoring (\`rules.edit\`) from publishing (\`rules.approve\`):\n\n` +
        `- **CMDB Administrator** & **Discovery / Integration Admin**: Can draft and tune reconciliation rules (\`rules.edit\`), but are blocked from self-approving.\n` +
        `- **CMDB Manager**: Holds \`rules.approve\` authority to validate and promote rule changes.\n` +
        `- **Read-only roles (Viewer / Auditor / Executive)**: Cannot edit or approve rules.`,
      cards: [matrixCard],
      followUps: ["Explain SoD rules", "Who can approve changes?", "Compare Admin vs Editor"],
    };
  }

  const isCreate = tokens.has("create") && !tokens.has("delete");
  const isDelete = tokens.has("delete");
  const isApprove = tokens.has("approve") && !isCreate && !isDelete;

  const allRoles = Object.values(getAllRoles());
  const formatRolesWith = (perm: PermissionKey) =>
    allRoles
      .filter((r) => r.permissions.includes(perm))
      .map((r) => `**${r.name}**`)
      .join(", ");

  if (isApprove) {
    const selfEval = evaluateCurrentUserPermission(
      effectiveContext,
      PERMISSIONS.TASK_APPROVE,
      targetCI
    );
    const selfLine = norm.isSelfPermissionCheck
      ? selfEval.allowed
        ? `\n\n- **Your Role (${effectiveContext.userRole})**: **Yes**, you can approve tasks/changes (subject to scope & SoD).`
        : `\n\n- **Your Role (${effectiveContext.userRole})**: **No** — approval is not available to your current role (${selfEval.reason}).`
      : `\n\n- **Your Role (${effectiveContext.userRole})**: ${
          selfEval.allowed
            ? "You hold approval permissions."
            : "Approval actions are **not available** to your current role."
        }`;

    return {
      text:
        `Change and governance approvals in **${effectiveContext.tenantName}** are enforced by RBAC & SoD:\n\n` +
        `- **Data Quality Fixes (\`task.approve\`)**: ${formatRolesWith(PERMISSIONS.TASK_APPROVE)} *(CMDB Administrators blocked by \`admin_cannot_approve\`)*\n` +
        `- **IRE Rules (\`rules.approve\`)**: ${formatRolesWith(PERMISSIONS.RULES_APPROVE)}\n` +
        `- **Production Merges / Retires**: Require **Four-Eyes dual custody** in \`/approvals\` (independent second approver)` +
        selfLine,
      cards: [
        buildPermissionMatrixCard([
          "data_steward",
          "cmdb_manager",
          "ci_owner",
          "change_manager",
          "cmdb_admin",
        ]),
      ],
      followUps: [
        "Explain SoD rules",
        "Compare Admin vs Editor",
        "Summarize pending Data Quality tasks",
      ],
    };
  }

  if (isDelete) {
    const selfEval = evaluateCurrentUserPermission(
      effectiveContext,
      PERMISSIONS.CI_RETIRE,
      targetCI
    );
    const selfStatus = selfEval.allowed
      ? `**Yes** — your active role (**${effectiveContext.userRole}**) holds \`ci.retire\`${
          targetCI.environment === "Production" || selfEval.requiresFourEyes
            ? " (note: retiring **Production** CIs requires a **Four-Eyes second approver** in `/approvals`)"
            : ""
        }.`
      : `**No** — your active role (**${effectiveContext.userRole}**) cannot delete or retire CIs (\`ci.retire\` is not available to read-only or unpermitted roles).`;

    return {
      text:
        `In **${effectiveContext.tenantName}**, CIs are safely decommissioned/retired (rather than hard-deleted) via **\`ci.retire\`**:\n\n` +
        `- **Your Access (${effectiveContext.userRole})**: ${selfStatus}\n` +
        `- **Permitted Roles**: ${formatRolesWith(PERMISSIONS.CI_RETIRE)}\n` +
        `- **Dual-Custody Rule**: Retiring any **Production** CI creates a pending request in \`/approvals\` requiring a different second approver before connected edges turn \`stale\`.`,
      cards: [buildCICard(targetCI), matrixCard],
      followUps: [
        "Who can create configuration item?",
        "Explain SoD rules",
        "Who can approve changes?",
      ],
    };
  }

  // Create OR Edit CI (`ci.edit`)
  const selfEval = evaluateCurrentUserPermission(effectiveContext, PERMISSIONS.CI_EDIT, targetCI);
  const actionVerb = isCreate ? "Create / Onboard" : "Edit";
  const ciCard = buildCICard(targetCI);
  const ownerGroup = targetCI.supportGroup || "the assigned support group";

  const currentRoleLine =
    effectiveContext.userRole
      ? rbacCap.isViewerLike || !rbacCap.canEdit || !selfEval.allowed
        ? `\n- **Your Role (${effectiveContext.userRole})**: **No** — ${actionVerb} (\`ci.edit\`) and Approve (\`task.approve\`) actions are **not available** to your current role.`
        : `\n- **Your Role (${effectiveContext.userRole})**: **Yes** — you hold \`ci.edit\` privileges to ${
            isCreate ? "create and update" : "edit"
          } CIs in **${effectiveContext.tenantName}**${
            targetCI.environment === "Production"
              ? " (production merges/retires still enforce Four-Eyes dual approval)"
              : ""
          }.`
      : "";

  return {
    text:
      `${actionVerb} access in **${effectiveContext.tenantName}** (evaluated on \`${targetCI.id}\` / **${targetCI.name}**) is governed by **\`ci.edit\`** and RBAC scope policies:\n\n` +
      `- **CMDB Administrator** & **Data Steward**: Tenant-wide \`ci.edit\` access to create and modify CIs across **${effectiveContext.tenantName}**\n` +
      `- **CI Owner**: Allowed within their owned \`supportGroup\` (**${ownerGroup}**)\n` +
      `- **Service Owner**: Allowed for CIs linked to services they own\n` +
      `- **Viewer / Service Desk Agent / Auditor / Executive**: Read-only — cannot create or edit CIs` +
      currentRoleLine,
    cards: [ciCard, matrixCard],
    followUps: [
      isCreate ? "How do I add a new CI?" : `Who owns ${targetCI.id}?`,
      "Can I delete a CI?",
      "What is the difference between Admin and Viewer roles?",
    ],
  };
}

function handleRbacGovernanceIntent(
  intentId: "role_compare" | "rbac_sod" | "rbac_role_detail" | "rbac_matrix",
  query: string,
  effectiveContext: CopilotContext,
  rbacCap: ReturnType<typeof getUserRoleCapabilityNotice>,
  mentionedRoles: ReturnType<typeof extractMentionedRoles>
): CopilotEngineResponse {
  if (intentId === "role_compare") {
    if (mentionedRoles.length >= 2) {
      const [leftRole, rightRole] = mentionedRoles;
      const compareCard: RoleCompareCardData = buildRoleCompareCard(leftRole, rightRole);
      const diffCount = compareCard.diffs.filter((d) => d.isDifferent).length;
      const viewerNote = rbacCap.isViewerLike
        ? `\n\n- **Your active role (${effectiveContext.userRole})**: Read-only access — Edit and Approve actions are not available to your role.`
        : "";

      return {
        text:
          `Here is a side-by-side comparison between **${compareCard.leftRole.name}** and **${compareCard.rightRole.name}** in **${effectiveContext.tenantName}**:\n\n` +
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

    return {
      text: `You can compare permissions across all core ZenOps RBAC roles in the matrix below. Mention any two roles (for example, **Admin vs Viewer** or **CMDB Manager vs Data Steward**) for a side-by-side diff.`,
      cards: [buildPermissionMatrixCard()],
      followUps: [
        "Compare Admin vs Viewer",
        "Compare CMDB Manager vs Data Steward",
        "Who can edit this CI?",
      ],
    };
  }

  if (intentId === "rbac_sod") {
    const matrixCard = buildPermissionMatrixCard([
      "cmdb_admin",
      "data_steward",
      "cmdb_manager",
      "discovery_admin",
      "auditor",
    ]);
    const sodBullets = SOD_RULES.slice(0, 5)
      .map((r) => `- **${r.name}** (\`${r.id}\`): ${r.description}`)
      .join("\n");

    return {
      text:
        `ZenOps enforces **${SOD_RULES.length} Separation of Duties (SoD)** controls across **${effectiveContext.tenantName}**:\n\n` +
        sodBullets,
      cards: [matrixCard],
      followUps: [
        "Compare Admin vs Editor",
        "Who can approve changes?",
        "Show RBAC permission matrix",
      ],
    };
  }

  if (intentId === "rbac_role_detail" && mentionedRoles.length >= 1) {
    const role = mentionedRoles[0];
    const roleCard = buildRoleCard(role);
    const sodList = getSodWarningsForRole(role.key);
    const rbacNotice = rbacCap.isViewerLike
      ? `\n- **Your Role (${effectiveContext.userRole})**: Edit and Approve actions are not available to your current role.`
      : "";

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
  const viewerNotice = rbacCap.isViewerLike
    ? `\n\n- **Active Session (${effectiveContext.userRole})**: Edit and Approve actions are disabled for your current read-only role.`
    : "";
  void query;

  return {
    text:
      `ZenOps enforces least-privilege access across **${Object.keys(allRoles).length} system roles** in **${effectiveContext.tenantName}** with tenant isolation and Separation of Duties (SoD):\n\n` +
      `- **CMDB Administrator**: Creates/edits CIs, schema, rules, and connectors (barred from \`task.approve\`)\n` +
      `- **Data Steward**: Remediates and approves Data Quality tasks (Four-Eyes custody for Production merges/retires)\n` +
      `- **CMDB Manager**: Governs rule approvals, production retirements, and attestation campaigns\n` +
      `- **Service Desk Agent (Viewer)** & **Auditor**: Read-only access across CIs and audit trails` +
      viewerNotice,
    cards: [buildPermissionMatrixCard()],
    followUps: [
      "Who can create configuration item?",
      "What is the difference between Admin and Viewer roles?",
      "Explain SoD rules",
    ],
  };
}

function handleInventoryQueryIntent(
  norm: NormalizedCopilotQuery,
  effectiveContext: CopilotContext,
  targetCI: CIItem,
  allCis: CIItem[]
): CopilotEngineResponse {
  const rels = getAvailableRelationships(effectiveContext);
  const tokens = new Set(norm.canonicalTokens);
  const lower = norm.cleaned;

  // 1. Missing owner query
  if (tokens.has("ownerless") || lower.includes("no owner") || lower.includes("without owner") || lower.includes("missing owner")) {
    const ownerless = allCis.filter(
      (c) => !c.owner || c.owner.trim() === "" || c.owner === "Unassigned"
    );
    const focusCI = ownerless[0] || targetCI;
    const ciCard = buildCICard(focusCI);
    const taskCard = buildTaskListCard(effectiveContext);
    const proposal = ownerless.length > 0 ? buildAssignOwnerProposal(focusCI) : null;

    return {
      text:
        ownerless.length > 0
          ? `Found **${ownerless.length} CI(s)** without an assigned owner in **${effectiveContext.tenantName}**:\n\n` +
            ownerless
              .slice(0, 5)
              .map((c) => `- \`${c.id}\` (**${c.name}**) · ${c.ciClass} (${c.environment})`)
              .join("\n") +
            `\n\nYou can assign an owner directly using the proposal card below, or open Data Quality.`
          : `All **${allCis.length} CIs** in **${effectiveContext.tenantName}** currently have an assigned technical owner. Showing primary CI \`${focusCI.id}\` and active Data Quality queue below.`,
      cards: proposal ? [ciCard, proposal, taskCard] : [ciCard, taskCard],
      followUps: [
        "Show business-critical CIs",
        "Summarize pending Data Quality tasks",
        "Who can edit this CI?",
      ],
    };
  }

  // 2. Orphan CIs / no relationships
  if (tokens.has("orphan") || lower.includes("no relationships") || lower.includes("without relationships")) {
    const connectedIds = new Set<string>();
    for (const r of rels) {
      connectedIds.add(r.parentCiId);
      connectedIds.add(r.childCiId);
    }
    const orphans = allCis.filter((c) => !connectedIds.has(c.id));
    const focusCI = orphans[0] || targetCI;

    return {
      text:
        orphans.length > 0
          ? `Found **${orphans.length} CI(s) with no mapped relationships** in **${effectiveContext.tenantName}**:\n\n` +
            orphans
              .slice(0, 5)
              .map((c) => `- \`${c.id}\` (**${c.name}**) · ${c.ciClass} (${c.environment})`)
              .join("\n")
          : `All **${allCis.length} CIs** in **${effectiveContext.tenantName}** have at least one relationship edge.`,
      cards: [buildCICard(focusCI), buildDependencyCard(focusCI, effectiveContext)],
      followUps: [
        "What are CI relationship types?",
        "Show single points of failure",
        "Summarize today's CMDB health",
      ],
    };
  }

  // 3. Stale CIs (>14 days since lastDiscovered)
  if (tokens.has("stale")) {
    const nowMs = Date.now();
    const staleThresholdMs = 14 * 24 * 60 * 60 * 1000;
    const staleCIs = allCis.filter((c) => {
      if (!c.lastDiscovered) return true;
      const ms = new Date(c.lastDiscovered).getTime();
      return Number.isNaN(ms) || nowMs - ms > staleThresholdMs;
    });
    const focusCI = staleCIs[0] || targetCI;

    return {
      text:
        staleCIs.length > 0
          ? `Found **${staleCIs.length} stale CI(s)** in **${effectiveContext.tenantName}** not verified/discovered in the last 14 days:\n\n` +
            staleCIs
              .slice(0, 5)
              .map((c) => `- \`${c.id}\` (**${c.name}**) · Last discovered: ${c.lastDiscovered ? formatDateTime(c.lastDiscovered, { timeZone: "UTC", style: "date" }) : "Unknown"}`)
              .join("\n")
          : `All **${allCis.length} CIs** in **${effectiveContext.tenantName}** have fresh telemetry within the 14-day threshold.`,
      cards: [buildCICard(focusCI), buildTaskListCard(effectiveContext)],
      followUps: [
        "Summarize pending Data Quality tasks",
        "How is Data Quality score calculated?",
        "Summarize today's CMDB health",
      ],
    };
  }

  // 4. Environment + Criticality filters (e.g. "which production CIs are critical?", "show business-critical CIs")
  const wantsProd = tokens.has("production");
  const wantsStaging = tokens.has("staging");
  const wantsDev = tokens.has("development");
  const wantsCritical = tokens.has("criticality");

  if (wantsProd || wantsStaging || wantsDev || wantsCritical) {
    let filtered = allCis;
    const filterLabels: string[] = [];

    if (wantsProd) {
      filtered = filtered.filter((c) => c.environment === "Production");
      filterLabels.push("Production");
    } else if (wantsStaging) {
      filtered = filtered.filter((c) => c.environment === "Staging");
      filterLabels.push("Staging");
    } else if (wantsDev) {
      filtered = filtered.filter((c) => c.environment === "Development");
      filterLabels.push("Development");
    }

    if (wantsCritical) {
      filtered = filtered.filter((c) =>
        (c.businessCriticality || "").toLowerCase().includes("tier 1")
      );
      filterLabels.push("Tier 1 / Mission-Critical");
    }

    const focusCI = filtered[0] || targetCI;
    const depCard = buildDependencyCard(focusCI, effectiveContext);
    const labelStr = filterLabels.join(" + ") || "Filtered";

    return {
      text:
        `Found **${filtered.length} ${labelStr} CI(s)** in **${effectiveContext.tenantName}**:\n\n` +
        (filtered.length > 0
          ? filtered
              .slice(0, 5)
              .map(
                (c) =>
                  `- \`${c.id}\` (**${c.name}**) · ${c.ciClass} · ${c.operationalStatus} · Trust **${c.trustScore}%**`
              )
              .join("\n")
          : `- No CIs matched **${labelStr}** in ${effectiveContext.tenantName}.`),
      cards: [buildCICard(focusCI), depCard],
      followUps: [
        `Who owns ${focusCI.name}?`,
        "Show single points of failure",
        "Summarize today's CMDB health",
      ],
    };
  }

  // 5. Class or Lifecycle Status breakdown counts
  const byClass = new Map<string, number>();
  const byStatus = new Map<string, number>();
  for (const c of allCis) {
    byClass.set(c.ciClass, (byClass.get(c.ciClass) || 0) + 1);
    byStatus.set(c.operationalStatus, (byStatus.get(c.operationalStatus) || 0) + 1);
  }
  const classBullets = Array.from(byClass.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([cls, count]) => `- **${cls}**: **${count}**`)
    .join("\n");
  const statusBullets = Array.from(byStatus.entries())
    .map(([st, count]) => `**${st}**: ${count}`)
    .join(" · ");

  return {
    text:
      `Inventory breakdown across **${allCis.length} CIs** in **${effectiveContext.tenantName}**:\n\n` +
      `${classBullets}\n\n` +
      `- **Operational Health**: ${statusBullets}`,
    cards: [buildCICard(targetCI), buildTrustGaugeCard(effectiveContext)],
    followUps: [
      "Which production CIs are critical?",
      "Which CIs have no owner?",
      "Which CIs have no relationships?",
    ],
  };
}

function handleImpactAndSpofIntent(
  intentId: "ci_blast_radius" | "ci_topology_spof",
  norm: NormalizedCopilotQuery,
  effectiveContext: CopilotContext,
  targetCI: CIItem,
  allCis: CIItem[]
): CopilotEngineResponse {
  if (intentId === "ci_topology_spof") {
    const { ci: topCI, degree } = findTopConnectedCI(allCis, effectiveContext);
    const ciCard = buildCICard(topCI);
    const depCard = buildDependencyCard(topCI, effectiveContext);
    const isSpofQuery = norm.canonicalTokens.includes("spof") || norm.cleaned.includes("single point");

    return {
      text:
        (isSpofQuery
          ? `Primary single-point-of-failure candidate in **${effectiveContext.tenantName}** is \`${topCI.id}\` (**${topCI.name}**):\n\n`
          : `Most interconnected CI in **${effectiveContext.tenantName}** is \`${topCI.id}\` (**${topCI.name}**):\n\n`) +
        `- **Topology Degree**: **${degree}** direct graph links (**${depCard.upstreamCount}** upstream consumer(s), **${depCard.downstreamCount}** downstream node(s))\n` +
        `- **Blast Radius Score**: **${depCard.blastRadiusScore}/100** (**${depCard.riskLevel} Risk**)\n` +
        `- **Revenue Exposure**: **${depCard.revenueAtRiskFormatted}**`,
      cards: [depCard, ciCard],
      followUps: [
        `Who owns ${topCI.name}?`,
        "Which production CIs are critical?",
        "Summarize pending Data Quality tasks",
      ],
    };
  }

  const ciCard = buildCICard(targetCI);
  const depCard = buildDependencyCard(targetCI, effectiveContext);
  const graphCard = buildBlastRadiusGraphCard(targetCI, effectiveContext);
  const topNames =
    depCard.topBusinessServices.length > 0
      ? depCard.topBusinessServices.map((s) => `**${s.name}**`).join(", ")
      : "no linked business services";

  const isConceptualBlast =
    norm.isConceptQuestion &&
    !/\b(if|goes down|fail|fails|for)\b/i.test(norm.cleaned) &&
    !norm.hasExplicitCIId;

  if (isConceptualBlast) {
    const kb = CMDB_KNOWLEDGE_BASE.find((e) => e.id === "impact_blast_radius");
    return {
      text:
        `${kb?.answer}\n\n` +
        `**Live Example (\`${targetCI.id}\` · ${targetCI.name})**: Blast Radius **${depCard.blastRadiusScore}/100** (**${depCard.riskLevel}**), **${depCard.revenueAtRiskFormatted}** across ${topNames}.`,
      cards: [graphCard, depCard, ciCard],
      followUps: kb?.followUps || ["Show single points of failure", "What are CI relationship types?"],
    };
  }

  return {
    text:
      `Blast radius analysis for \`${targetCI.id}\` (**${targetCI.name}**, ${targetCI.environment}):\n\n` +
      `- **Blast Radius Score**: **${depCard.blastRadiusScore}/100** (**${depCard.riskLevel} Risk**)\n` +
      `- **Estimated Exposure**: **${depCard.revenueAtRiskFormatted}** across **${depCard.upstreamCount}** upstream dependent(s)\n` +
      `- **Affected Business Services**: ${topNames}\n` +
      `- **Downstream Infrastructure**: ${depCard.downstreamCount} underlying node(s)` +
      (ciCard.ipAddress ? ` · Primary IP \`${ciCard.ipAddress}\`` : ""),
    cards: [graphCard, depCard, ciCard],
    followUps: [
      `Who owns ${targetCI.id}?`,
      "Who can edit this CI?",
      "Summarize pending Data Quality tasks",
    ],
  };
}

function handleOwnerAndDependencyIntent(
  effectiveContext: CopilotContext,
  targetCI: CIItem
): CopilotEngineResponse {
  const ciCard = buildCICard(targetCI);
  const depCard = buildDependencyCard(targetCI, effectiveContext);
  const networkLine = [
    ciCard.ipAddress ? `IP \`${ciCard.ipAddress}\`` : null,
    ciCard.macAddress ? `MAC \`${ciCard.macAddress}\`` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    text:
      `\`${ciCard.id}\` (**${ciCard.name}**) is a **${ciCard.environment}** **${ciCard.ciClass}** asset in **${effectiveContext.tenantName}**:\n\n` +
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

function handleDataQualityIntent(
  intentId:
    | "dq_ci_issues"
    | "dq_most_issues"
    | "dq_who_fixes"
    | "dq_score_formula"
    | "dq_health_snapshot"
    | "dq_tasks",
  norm: NormalizedCopilotQuery,
  effectiveContext: CopilotContext,
  targetCI: CIItem,
  allCis: CIItem[]
): CopilotEngineResponse {
  const allTasks = getAvailableDQTasks(effectiveContext);
  const pendingTasks = allTasks.filter((t) => t.status === "Pending");
  const taskCard = buildTaskListCard(effectiveContext);
  const rbacCap = getUserRoleCapabilityNotice(effectiveContext.userRole);

  if (intentId === "dq_score_formula") {
    const kb = CMDB_KNOWLEDGE_BASE.find((e) => e.id === "data_quality_score_calc");
    const avgTrust =
      allCis.length > 0
        ? Math.round(
            allCis.reduce((s, c) => s + Number(c.trustScore || 0), 0) / allCis.length
          )
        : 0;
    return {
      text:
        `${kb?.answer}\n\n` +
        `**${effectiveContext.tenantName} Current Standing**: Average Trust Score **${avgTrust}%** across **${allCis.length} CIs** (${pendingTasks.length} pending Data Quality tasks).`,
      cards: [
        buildTrustGaugeCard(effectiveContext),
        buildDQBarChartCard(effectiveContext, allTasks),
      ],
      followUps: kb?.followUps || ["Summarize today's CMDB health", "Summarize pending Data Quality tasks"],
    };
  }

  const explicitCIInQuery =
    norm.hasExplicitCIId ||
    allCis.some((c) => norm.cleaned.includes(c.name.toLowerCase())) ||
    ((effectiveContext.pageKey === "ci-360" || effectiveContext.pageKey === "ci-edit") &&
      (norm.hasContextPronoun || norm.cleaned.includes("issues does")));

  if ((intentId === "dq_ci_issues" || explicitCIInQuery) && intentId !== "dq_most_issues" && intentId !== "dq_health_snapshot") {
    const ciTasks = allTasks.filter(
      (t) => t.ciId.toLowerCase() === targetCI.id.toLowerCase()
    );
    const pendingForCI = ciTasks.filter((t) => t.status === "Pending");
    const scopedCard = {
      ...taskCard,
      title: `Data Quality Tasks for ${targetCI.id}`,
      totalPendingCount: pendingForCI.length,
      tasks: (pendingForCI.length > 0 ? pendingForCI : ciTasks).slice(0, 5).map((t) => ({
        id: t.id,
        ciId: t.ciId,
        ciName: t.ciName,
        issueType: t.issueType,
        severity: t.severity,
        confidence: t.confidence,
        proposedFix: t.proposedFix,
        status: t.status,
      })),
    };

    const isUnowned =
      !targetCI.owner ||
      targetCI.owner.trim() === "" ||
      targetCI.owner.toLowerCase().includes("unassigned");
    const actionCard = isUnowned
      ? buildAssignOwnerProposal(targetCI)
      : pendingForCI.length === 0
      ? buildCreateDQTaskProposal(targetCI, "Stale Discovery")
      : null;

    return {
      text:
        pendingForCI.length > 0
          ? `Found **${pendingForCI.length} pending Data Quality issue(s)** on \`${targetCI.id}\` (**${targetCI.name}**):\n\n` +
            pendingForCI
              .slice(0, 3)
              .map((t) => `- **${t.severity}**: ${t.issueType} (${t.confidence}% confidence)`)
              .join("\n")
          : `\`${targetCI.id}\` (**${targetCI.name}**) has **0 pending Data Quality issues** (Trust Score **${targetCI.trustScore}%**). Tenant queue summary is shown below.`,
      cards: [
        buildCICard(targetCI),
        buildTrustGaugeCard(effectiveContext, targetCI),
        pendingForCI.length > 0 ? scopedCard : taskCard,
        ...(actionCard ? [actionCard] : []),
      ],
      followUps: [
        `Who owns ${targetCI.name}?`,
        `What is the blast radius if ${targetCI.name} goes down?`,
        "Summarize pending Data Quality tasks",
      ],
    };
  }

  if (intentId === "dq_health_snapshot") {
    const avgTrust =
      allCis.length > 0
        ? Math.round(allCis.reduce((s, c) => s + Number(c.trustScore || 0), 0) / allCis.length)
        : 0;
    const tier1Count = allCis.filter((c) =>
      (c.businessCriticality || "").toLowerCase().includes("tier 1")
    ).length;
    const criticalPending = pendingTasks.filter((t) => t.severity === "Critical").length;
    const lowTrustCI =
      [...allCis].sort((a, b) => Number(a.trustScore || 0) - Number(b.trustScore || 0))[0] ||
      targetCI;
    const lowTrustHasPending = pendingTasks.some(
      (t) => t.ciId.toLowerCase() === lowTrustCI.id.toLowerCase()
    );
    const lowTrustUnowned =
      !lowTrustCI.owner ||
      lowTrustCI.owner.trim() === "" ||
      lowTrustCI.owner.toLowerCase().includes("unassigned");

    return {
      text:
        `CMDB Health Snapshot for **${effectiveContext.tenantName}**:\n\n` +
        `- **Inventory Coverage**: **${allCis.length} CIs** (${tier1Count} Tier 1 Mission-Critical) · Average Trust Score **${avgTrust}%**\n` +
        `- **Attention Needed**: **${pendingTasks.length} pending Data Quality task(s)** (${criticalPending} Critical)\n` +
        `- **Lowest Trust Asset**: \`${lowTrustCI.id}\` (**${lowTrustCI.name}**, **${lowTrustCI.trustScore}%** trust)`,
      cards: [
        buildTrustGaugeCard(effectiveContext),
        buildDQBarChartCard(effectiveContext, allTasks),
        taskCard,
        buildCICard(lowTrustCI),
        ...(lowTrustUnowned
          ? [buildAssignOwnerProposal(lowTrustCI)]
          : !lowTrustHasPending
          ? [buildCreateDQTaskProposal(lowTrustCI, "Stale Discovery")]
          : []),
      ],
      followUps: [
        "Which CIs have the most issues?",
        "Show business-critical CIs",
        "Show campaign health summary",
      ],
    };
  }

  if (intentId === "dq_most_issues") {
    const countsByCI = new Map<string, { name: string; count: number }>();
    for (const t of pendingTasks.length > 0 ? pendingTasks : allTasks) {
      const prev = countsByCI.get(t.ciId) || { name: t.ciName, count: 0 };
      prev.count += 1;
      countsByCI.set(t.ciId, prev);
    }
    const ranked = Array.from(countsByCI.entries()).sort((a, b) => b[1].count - a[1].count);
    const topOffender = ranked[0]
      ? allCis.find((c) => c.id === ranked[0][0]) || targetCI
      : targetCI;

    return {
      text:
        ranked.length > 0
          ? `Top CIs with open Data Quality issues in **${effectiveContext.tenantName}**:\n\n` +
            ranked
              .slice(0, 4)
              .map(([id, info]) => `- \`${id}\` (**${info.name}**): **${info.count}** task(s)`)
              .join("\n")
          : `No open Data Quality tasks found for **${effectiveContext.tenantName}**.`,
      cards: [buildCICard(topOffender), taskCard],
      followUps: ["Which tasks are overdue?", "Who should fix these?", "How is Data Quality score calculated?"],
    };
  }

  if (intentId === "dq_who_fixes") {
    return {
      text:
        `Remediation responsibility in **${effectiveContext.tenantName}** follows least-privilege and Separation of Duties (\`admin_cannot_approve\`):\n\n` +
        `- **Data Steward**: Reviews & approves tenant-wide Data Quality fixes (\`task.approve\`, \`ci.edit\`)\n` +
        `- **CI Owner**: Remediates & approves issues on CIs owned by their support group\n` +
        `- **CMDB Administrator**: Can configure rules/schema, but is **barred by SoD** from approving Data Quality tasks`,
      cards: [
        taskCard,
        buildPermissionMatrixCard(["data_steward", "ci_owner", "cmdb_manager", "cmdb_admin"]),
      ],
      followUps: ["Explain SoD rules", "Which CIs have the most issues?", "Which tasks are overdue?"],
    };
  }

  const criticalCount = pendingTasks.filter((t) => t.severity === "Critical").length;
  const highMedCount = pendingTasks.filter(
    (t) => t.severity === "High" || t.severity === "Medium"
  ).length;
  const autoResolvedCount = allTasks.filter((t) => t.status === "Auto-resolved").length;

  let approvalNote = "";
  if (effectiveContext.userRole) {
    if (rbacCap.isViewerLike) {
      approvalNote = `\n- **Your Role (${effectiveContext.userRole})**: Viewing is permitted, but **Approve** (\`task.approve\`) and **Edit** actions are not available to your role.`;
    } else if (!rbacCap.canApprove) {
      approvalNote = `\n- **SoD Notice (${effectiveContext.userRole})**: By Separation of Duties (\`admin_cannot_approve\`), **CMDB Administrators** cannot approve remediation tasks — approval must come from a **Data Steward** or **CI Owner**.`;
    } else {
      approvalNote = `\n- **Your Role (${effectiveContext.userRole})**: You can review and approve eligible remediation fixes in Data Quality.`;
    }
  }

  const headerLine = norm.cleaned.includes("overdue")
    ? `**${criticalCount} Critical** / high-priority pending task(s) require immediate SLA attention out of **${taskCard.totalPendingCount} open task(s)** in **${effectiveContext.tenantName}**:`
    : `There are currently **${taskCard.totalPendingCount} pending Data Quality task(s)** in **${effectiveContext.tenantName}**${
        autoResolvedCount > 0 ? ` (**${autoResolvedCount}** auto-resolved externally)` : ""
      }:`;

  return {
    text:
      `${headerLine}\n\n` +
      `- **Severity Breakdown**: **${criticalCount} Critical**, **${highMedCount} Warning (High/Medium)**\n` +
      `- **Top Focus**: ${
        taskCard.tasks[0]
          ? `\`${taskCard.tasks[0].ciId}\` (${taskCard.tasks[0].ciName}) — ${taskCard.tasks[0].issueType}`
          : "Queue healthy"
      }` +
      approvalNote,
    cards: [buildDQBarChartCard(effectiveContext, allTasks), taskCard],
    followUps: [
      "Which CIs have the most issues?",
      "How is Data Quality score calculated?",
      "Compare Admin vs Data Steward roles",
    ],
  };
}

function handleKnowledgeIntent(
  kbId: string | undefined,
  effectiveContext: CopilotContext,
  targetCI: CIItem,
  allCis: CIItem[]
): CopilotEngineResponse {
  const entry =
    CMDB_KNOWLEDGE_BASE.find((e) => e.id === kbId) || CMDB_KNOWLEDGE_BASE[0];
  const rels = getAvailableRelationships(effectiveContext);

  if (entry.id === "ci_relationship_types") {
    const countsByType = new Map<string, number>();
    let activeCount = 0;
    let pendingCount = 0;
    let staleCount = 0;
    for (const r of rels) {
      countsByType.set(r.relationshipType, (countsByType.get(r.relationshipType) || 0) + 1);
      if (r.status === "pending-review" || r.status === "pending") pendingCount += 1;
      else if (r.status === "stale") staleCount += 1;
      else activeCount += 1;
    }
    const typeSummary = Array.from(countsByType.entries())
      .map(([type, count]) => `\`${type}\` (${count})`)
      .join(", ");

    return {
      text:
        `${entry.answer}\n\n` +
        `**Live ${effectiveContext.tenantName} Graph**: **${rels.length} total edge(s)** (**${activeCount} active**, **${pendingCount} pending-review**, **${staleCount} stale**)${
          typeSummary ? ` — Types: ${typeSummary}` : ""
        }.`,
      cards: [buildDependencyCard(targetCI, effectiveContext)],
      followUps: entry.followUps,
    };
  }

  if (entry.id === "what_is_cmdb" || entry.id === "what_is_ci") {
    return {
      text:
        `${entry.answer}\n\n` +
        `**Live Snapshot (${effectiveContext.tenantName})**: Tracking **${allCis.length} CIs** and **${rels.length} mapped relationships**.`,
      cards: [buildCICard(targetCI)],
      followUps: entry.followUps,
    };
  }

  return {
    text: entry.answer,
    cards: [buildCICard(targetCI)],
    followUps: entry.followUps,
  };
}

function resolveActivePlanId(context: CopilotContext): TenantPlan {
  if (context.activePlan && PLAN_CATALOG[context.activePlan]) {
    return context.activePlan;
  }
  const lower = (context.tenantName || "").toLowerCase();
  if (lower.includes("spacezen") || lower.includes("small")) return "small";
  if (lower.includes("choose") || lower.includes("mid")) return "mid";
  return "enterprise";
}

function handlePlanIntent(
  intentId: "plan_overview" | "plan_compare" | "plan_raise_request",
  query: string,
  context: CopilotContext,
  allCis: CIItem[]
): CopilotEngineResponse {
  const snapshot = readCopilotPlanSnapshot();
  const planId = resolveActivePlanId(context);
  const planMeta = PLAN_CATALOG[planId];
  const planConfig = snapshot.plans[planId];
  const monthlyUsd = planConfig?.priceMonthlyUsd ?? (planId === "small" ? 49 : planId === "mid" ? 199 : 799);
  const annualUsd = planConfig?.priceAnnualUsd ?? monthlyUsd * 12;
  const ciLimit = planConfig?.ciLimit ?? planMeta.defaultCiLimit;
  const ciLimitLabel = planId === "enterprise" ? "25,000+" : ciLimit.toLocaleString();
  const maxUsers = planConfig?.userLimit ?? (planId === "small" ? 15 : planId === "mid" ? 75 : 2000);
  const maxConnNum = planConfig?.maxConnectors ?? (planId === "small" ? 2 : planId === "mid" ? 10 : 999);
  const maxConnectors = maxConnNum >= 999 ? "Unlimited" : String(maxConnNum);
  const topologyHops = planConfig?.topologyHops ?? (planId === "small" ? 1 : planId === "mid" ? 3 : 5);
  const retentionDays = planConfig?.auditRetentionDays ?? (planId === "small" ? 90 : planId === "mid" ? 365 : 2555);

  const includedFeatures = snapshot.features.filter(
    (f) => getCopilotFeatureState(snapshot, f, planId) === "on"
  );
  const addonFeatures = snapshot.features.filter(
    (f) => getCopilotFeatureState(snapshot, f, planId) === "addon"
  );
  const lockedFeatures = snapshot.features.filter(
    (f) => getCopilotFeatureState(snapshot, f, planId) === "off"
  );

  if (intentId === "plan_overview") {
    const sampleIncluded = includedFeatures
      .slice(0, 6)
      .map((f) => `• **${f.name}** (${f.category})`)
      .join("\n");

    return {
      text:
        `**${context.tenantName}** is currently on the **${planMeta.name}** plan (**$${monthlyUsd}/mo** · $${annualUsd}/yr).\n\n` +
        `**Usage & Plan Limits:**\n` +
        `• **CIs Managed:** ${allCis.length} / ${ciLimitLabel}\n` +
        `• **Users:** up to ${maxUsers.toLocaleString()} · **Connectors:** ${maxConnectors}\n` +
        `• **Topology Depth:** ${topologyHops} hop(s) · **Audit Retention:** ${retentionDays} days\n` +
        `• **Capabilities:** ${includedFeatures.length} included, ${addonFeatures.length} add-on ($39/mo each), ${lockedFeatures.length} higher-tier\n\n` +
        `**Key Included Features:**\n${sampleIncluded}`,
      cards: [],
      followUps: [
        "Compare Small, Mid-level, and Enterprise plans",
        "What add-ons or upgrades are available?",
        "Request a new feature or plan upgrade",
      ],
    };
  }

  if (intentId === "plan_compare") {
    const rows = PLAN_ORDER.map((id) => {
      const m = PLAN_CATALOG[id];
      const cfg = snapshot.plans[id];
      const p = cfg?.priceMonthlyUsd ?? (id === "small" ? 49 : id === "mid" ? 199 : 799);
      const ci = id === "enterprise" ? "25,000+" : (cfg?.ciLimit ?? m.defaultCiLimit).toLocaleString();
      const users = (cfg?.userLimit ?? (id === "small" ? 15 : id === "mid" ? 75 : 2000)).toLocaleString();
      const connVal = cfg?.maxConnectors ?? (id === "small" ? 2 : id === "mid" ? 10 : 999);
      const conn = connVal >= 999 ? "Unlimited" : String(connVal);
      const hops = cfg?.topologyHops ?? (id === "small" ? 1 : id === "mid" ? 3 : 5);
      const tag = id === planId ? " **(Current)**" : "";
      return `• **${m.name}**${tag}: **$${p}/mo** · ${ci} CIs · ${users} users · ${conn} connectors · ${hops} hop(s)`;
    }).join("\n");

    const upgradeNote =
      addonFeatures.length > 0 || lockedFeatures.length > 0
        ? `\n\n**Available for ${context.tenantName}:**\n` +
          (addonFeatures.length > 0
            ? `• **Add-ons ($39/mo each):** ${addonFeatures.map((f) => f.name).join(", ")}\n`
            : "") +
          (lockedFeatures.length > 0
            ? `• **Unlocked in higher plans:** ${lockedFeatures.map((f) => f.name).join(", ")}`
            : "")
        : `\n\nAll **${snapshot.features.length}** platform capabilities are already included in **${planMeta.name}**.`;

    return {
      text: `**ZenOps Plan Comparison:**\n${rows}${upgradeNote}`,
      cards: [],
      followUps: [
        "What is included in my current plan?",
        "Request a new feature or plan upgrade",
      ],
    };
  }

  // plan_raise_request
  const qLower = query.toLowerCase();
  const matchedFeature = snapshot.features.find(
    (f) =>
      qLower.includes(f.name.toLowerCase()) ||
      qLower.includes(f.id.toLowerCase())
  );
  const targetPlan: TenantPlan | undefined = qLower.includes("enterprise")
    ? "enterprise"
    : qLower.includes("mid")
    ? "mid"
    : undefined;

  const isUpgrade = Boolean(targetPlan && targetPlan !== planId) || qLower.includes("upgrade");
  const isCustom = qLower.includes("custom");
  const requestType: "add_feature" | "upgrade_plan" | "custom_development" = isCustom
    ? "custom_development"
    : isUpgrade
    ? "upgrade_plan"
    : "add_feature";

  const resolvedTargetPlan: TenantPlan | undefined =
    requestType === "upgrade_plan"
      ? targetPlan || (planId === "small" ? "mid" : "enterprise")
      : undefined;

  const requestTitle = matchedFeature
    ? `Enable ${matchedFeature.name}`
    : requestType === "upgrade_plan" && resolvedTargetPlan
    ? `Upgrade workspace to ${PLAN_CATALOG[resolvedTargetPlan].name}`
    : requestType === "custom_development"
    ? "Custom capability / integration request"
    : "Feature & plan enhancement request";

  const requestMessage = `Submitted via ZenOps Copilot for ${context.tenantName} (current plan: ${planMeta.name}). User prompt: "${query}"`;

  const proposalCard: ActionProposalCardData = {
    type: "action_proposal",
    proposalId: `plan-req-${Date.now()}`,
    actionKind: "submit_plan_request",
    title: requestTitle,
    description:
      "Submits an official request to ZenOps Platform Admin (visible in Plan & Add-ons → Requests and Platform Support).",
    fieldLabel: "Plan Request",
    beforeValue: `Current: ${planMeta.name}`,
    afterValue:
      requestType === "upgrade_plan" && resolvedTargetPlan
        ? `Upgrade → ${PLAN_CATALOG[resolvedTargetPlan].name}`
        : matchedFeature
        ? `Add Feature → ${matchedFeature.name}`
        : `Submit ${requestType.replace(/_/g, " ")}`,
    targetId: context.tenantId || resolveTenantId(context.tenantName),
    targetName: context.tenantName,
    status: "pending",
    payload: {
      requestType,
      featureKey: matchedFeature?.id,
      targetPlan: resolvedTargetPlan,
      requestTitle,
      requestMessage,
      requestPriority: qLower.includes("urgent") ? "urgent" : "normal",
    },
  };

  return {
    text:
      `I've prepared a **${requestType.replace(/_/g, " ")}** request for **${context.tenantName}**.\n\n` +
      `Review the details below and click **Submit Request** (requires **CMDB Administrator** access) to send it to the Platform Admin team.`,
    cards: [proposalCard],
    followUps: [
      "What is included in my current plan?",
      "Compare Small, Mid-level, and Enterprise plans",
    ],
  };
}

function routeCopilotResponse(
  userText: string,
  context: CopilotContext,
  explicitPageContext?: ResolvedPageContext
): CopilotEngineResponse {
  const query = userText.trim();

  if (query.toLowerCase() === "__simulate_error__") {
    throw new Error("Simulated Copilot network timeout");
  }

  const pageCtx: ResolvedPageContext =
    explicitPageContext ||
    (context.pageKey
      ? {
          pageKey: context.pageKey,
          pageLabel: context.pageLabel || context.pageTitle || "CMDB",
          entity: context.entity,
        }
      : resolvePageContext(context.currentRoute, { cis: context.cis }));

  const effectiveContext: CopilotContext = {
    ...context,
    pageKey: pageCtx.pageKey,
    pageLabel: pageCtx.pageLabel,
    entity: context.entity || pageCtx.entity,
    ciId: context.ciId || pageCtx.entity?.id,
    ciName: context.ciName || pageCtx.entity?.name,
  };

  const norm = normalizeCopilotQuery(query);
  const allCis = getAvailableCIs(effectiveContext);
  const targetCI = resolveTargetCI(query, effectiveContext);
  const rbacCap = getUserRoleCapabilityNotice(effectiveContext.userRole);
  const mentionedRoles = extractMentionedRoles(query);

  // Run scoring-based intent matching + runner-up extraction
  let ranked = scoreCopilotIntents(norm, effectiveContext);

  // Direct entity pronoun disambiguation on CI 360 / edit pages or explicit CI queries
  if (mentionedRoles.length >= 2 && (norm.cleaned.includes("compare") || norm.cleaned.includes("vs") || norm.cleaned.includes("difference"))) {
    ranked = [
      { id: "role_compare", label: "Compare Admin vs Viewer roles", score: 25 },
      ...ranked.filter((r) => r.id !== "role_compare"),
    ];
  } else if (
    mentionedRoles.length === 1 &&
    !norm.isSelfPermissionCheck &&
    !norm.cleaned.includes("who can") &&
    !norm.cleaned.includes("sod")
  ) {
    ranked = [
      { id: "rbac_role_detail", label: `Inspect ${mentionedRoles[0].name} role`, score: 22 },
      ...ranked.filter((r) => r.id !== "rbac_role_detail"),
    ];
  } else if (
    norm.hasExplicitCIId &&
    !norm.canonicalTokens.includes("impact") &&
    !norm.canonicalTokens.includes("dq") &&
    !norm.canonicalTokens.includes("edit") &&
    !norm.canonicalTokens.includes("create") &&
    !norm.canonicalTokens.includes("delete")
  ) {
    ranked = [
      { id: "ci_owner_dependency", label: `Who owns ${targetCI.id}?`, score: 20 },
      ...ranked.filter((r) => r.id !== "ci_owner_dependency"),
    ];
  }

  const topMatch: ScoredIntentMatch | undefined = ranked[0];

  if (!topMatch || topMatch.score < INTENT_MATCH_THRESHOLD) {
    const { suggestions, partialAnswer } = getClosestIntentSuggestions(
      norm,
      ranked,
      INITIAL_SUGGESTIONS
    );

    if (isClearlyOutOfScope(norm)) {
      return {
        text:
          `That looks **out of scope** for **ZenOps Copilot** — I specialize in **${effectiveContext.tenantName}** CMDB assets, dependencies, Data Quality, attestation campaigns, and RBAC governance.\n\n` +
          `Did you mean one of these CMDB questions?`,
        cards: [],
        followUps: suggestions,
      };
    }

    if (partialAnswer) {
      return {
        text:
          `${partialAnswer}\n\n` +
          `**Did you mean...?** Try one of the closest CMDB topics below:`,
        cards: [],
        followUps: suggestions.slice(0, 3),
      };
    }

    return {
      text:
        `I'm running in preview mode with sample CMDB & RBAC data for **${effectiveContext.tenantName}**. I didn't find a clear match for "${query}" — **Did you mean...?**`,
      cards: [],
      followUps: suggestions,
    };
  }

  const runnerUps = getRunnerUpFollowUps(ranked, topMatch);
  let res: CopilotEngineResponse;

  switch (topMatch.id) {
    case "greeting_help":
      res = handleGreetingHelp(effectiveContext, pageCtx, targetCI);
      break;
    case "attestation_overdue":
    case "attestation_reminder":
    case "attestation_summary":
      res = handleAttestationIntent(topMatch.id, effectiveContext, allCis);
      break;
    case "role_compare":
    case "rbac_sod":
    case "rbac_role_detail":
    case "rbac_matrix":
      res = handleRbacGovernanceIntent(
        topMatch.id,
        query,
        effectiveContext,
        rbacCap,
        mentionedRoles
      );
      break;
    case "rbac_action":
      res = handleRbacActionIntent(norm, effectiveContext, targetCI, rbacCap);
      break;
    case "ci_blast_radius":
    case "ci_topology_spof":
      res = handleImpactAndSpofIntent(
        topMatch.id,
        norm,
        effectiveContext,
        targetCI,
        allCis
      );
      break;
    case "ci_owner_dependency":
      res = handleOwnerAndDependencyIntent(effectiveContext, targetCI);
      break;
    case "dq_ci_issues":
    case "dq_most_issues":
    case "dq_who_fixes":
    case "dq_score_formula":
    case "dq_health_snapshot":
    case "dq_tasks":
      res = handleDataQualityIntent(
        topMatch.id,
        norm,
        effectiveContext,
        targetCI,
        allCis
      );
      break;
    case "inventory_query":
      res = handleInventoryQueryIntent(norm, effectiveContext, targetCI, allCis);
      break;
    case "kb_how_to_create_ci":
    case "kb_relationship_types":
    case "kb_knowledge":
      res = handleKnowledgeIntent(topMatch.kbId, effectiveContext, targetCI, allCis);
      break;
    case "plan_overview":
    case "plan_compare":
    case "plan_raise_request":
      res = handlePlanIntent(topMatch.id, query, effectiveContext, allCis);
      break;
  }

  return {
    ...res,
    followUps: mergeIntentFollowUps(res.followUps, runnerUps),
  };
}
