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
import { resolvePageContext, type ResolvedPageContext } from "./pageContext";
import {
  campaignStats,
  computeEffectiveCampaignStatus,
  dashboardAttestationMetrics,
  ownerProgress,
  sortOwnersByOverdueThenPendingDesc,
} from "../attestation/selectors";
import { getAllRoles } from "../rbac/roles";
import { SOD_RULES } from "../rbac/rules";
import type { CIItem } from "../../types/cmdb";
import type { CopilotContext, CopilotEngineResponse } from "./types";

/**
 * Predicts 3-4 concise reasoning step labels up front so UI can tick them live
 * before the answer finishes generating.
 */
export function previewReasoningSteps(
  userText: string,
  context: Pick<CopilotContext, "tenantName" | "pageKey">
): string[] {
  const lower = userText.trim().toLowerCase();
  const tenant = context.tenantName || "active tenant";

  if (
    lower.includes("attest") ||
    lower.includes("campaign") ||
    lower.includes("remind") ||
    lower.includes("coverage") ||
    lower.includes("certif")
  ) {
    return [
      `Scoping ${tenant} attestation campaigns`,
      "Counting overdue & pending owner items",
      "Checking reminder cooldowns & coverage",
      "Drafting attestation response",
    ];
  }

  if (
    lower.includes("impact") ||
    lower.includes("blast") ||
    lower.includes("radius") ||
    lower.includes("spof") ||
    lower.includes("single point") ||
    lower.includes("depend")
  ) {
    return [
      "Checking CIs",
      "Reading relationships",
      "Calculating blast radius",
      "Evaluating criticality & revenue exposure",
    ];
  }

  if (
    lower.includes("compare") ||
    lower.includes("role") ||
    lower.includes("rbac") ||
    lower.includes("sod") ||
    lower.includes("edit") ||
    lower.includes("approve")
  ) {
    return [
      "Inspecting RBAC role definitions",
      "Evaluating Separation of Duties (SoD)",
      "Checking effective permissions",
    ];
  }

  if (
    lower.includes("data quality") ||
    lower.includes("quality") ||
    lower.includes("task") ||
    lower.includes("overdue") ||
    lower.includes("health") ||
    lower.includes("attention") ||
    lower.includes("no owner") ||
    lower.includes("missing owner")
  ) {
    return [
      "Checking CIs",
      "Scanning pending Data Quality tasks",
      "Calculating Trust Score impact",
      "Preparing actionable fix proposals",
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

/**
 * Single frontend AI engine entry point.
 * Can be swapped cleanly for a live backend AI API without touching any UI components.
 */
export async function respond(
  userText: string,
  context: CopilotContext,
  explicitPageContext?: ResolvedPageContext
): Promise<CopilotEngineResponse> {
  const thinkingMs = 600 + Math.floor(Math.random() * 550); // 600 - 1150 ms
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

function routeCopilotResponse(
  userText: string,
  context: CopilotContext,
  explicitPageContext?: ResolvedPageContext
): CopilotEngineResponse {
  const query = userText.trim();
  const lower = query.toLowerCase();

  if (lower === "__simulate_error__") {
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

  const targetCI = resolveTargetCI(query, effectiveContext);
  const allCis = getAvailableCIs(effectiveContext);
  const rbacCap = getUserRoleCapabilityNotice(effectiveContext.userRole);
  const mentionedRoles = extractMentionedRoles(query);

  // 0. New Intent: Attestation Campaigns, Overdue Attestors & Reminder Drafting
  if (
    lower.includes("attest") ||
    lower.includes("campaign") ||
    lower.includes("remind") ||
    lower.includes("certif") ||
    lower.includes("coverage")
  ) {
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

    if (lower.includes("remind") || lower.includes("draft")) {
      if (topOverdue?.campaign) {
        const proposalCard = buildReminderProposal(
          topOverdue.campaign,
          topOverdue.ownerName,
          topOverdue.pendingCount
        );
        return {
          text:
            `Drafted an attestation reminder for **${topOverdue.ownerName}** in **${topOverdue.campaign.name}** (` +
            `\`${topOverdue.campaign.id}\`):\n\n` +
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
        followUps: [
          "Show campaign health summary",
          "Summarize today's CMDB health",
        ],
      };
    }

    if (lower.includes("overdue")) {
      const overdueOwnerRows = focusCampaign
        ? sortOwnersByOverdueThenPendingDesc(
            ownerProgress(focusCampaign)
          ).filter((o) => o.pending > 0)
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
        viewerNote = `\n\n- **Your active role (${effectiveContext.userRole})**: Read-only access — Edit and Approve actions are not available to your role.`;
      }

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
    (lower.includes("edit") &&
      (lower.includes("ci") || lower.includes("permission") || lower.includes("rule")))
  ) {
    const matrixCard = buildPermissionMatrixCard([
      "cmdb_admin",
      "data_steward",
      "ci_owner",
      "service_owner",
      "cmdb_manager",
      "discovery_admin",
      "service_desk_agent",
    ]);

    if (lower.includes("rule")) {
      return {
        text:
          `Reconciliation rule governance in **${effectiveContext.tenantName}** separates authoring (\`rules.edit\`) from publishing (\`rules.approve\`):\n\n` +
          `- **CMDB Administrator** & **Discovery / Integration Admin**: Can draft and tune reconciliation rules (\`rules.edit\`), but are blocked from self-approving.\n` +
          `- **CMDB Manager**: Holds \`rules.approve\` authority to validate and promote rule changes.\n` +
          `- **Read-only roles (Viewer / Auditor / Executive)**: Cannot edit or approve rules.`,
        cards: [matrixCard],
        followUps: [
          "Explain SoD rules",
          "Who can approve changes?",
          "Compare Admin vs Editor",
        ],
      };
    }

    const ciCard = buildCICard(targetCI);
    const isProd = targetCI.environment === "Production";
    const ownerGroup = targetCI.supportGroup || "the assigned support group";

    let currentRoleLine = "";
    if (effectiveContext.userRole) {
      if (rbacCap.isViewerLike || !rbacCap.canEdit) {
        currentRoleLine = `\n- **Your Role (${effectiveContext.userRole})**: Edit (\`ci.edit\`) and Approve (\`task.approve\`) actions are **not available** to your current role.`;
      } else {
        currentRoleLine = `\n- **Your Role (${effectiveContext.userRole})**: You hold edit privileges${
          isProd
            ? " (note: production merges/retirements still enforce Four-Eyes dual approval)"
            : ""
        }.`;
      }
    }

    return {
      text:
        `Write access for \`${targetCI.id}\` (**${targetCI.name}**) is controlled by RBAC permission \`ci.edit\` and scope boundaries:\n\n` +
        `- **CMDB Administrator** & **Data Steward**: Tenant-wide \`ci.edit\` access across ${effectiveContext.tenantName}\n` +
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

  // 3. Impact analysis / Blast radius / Topology hotspots / Critical CIs intent
  if (
    lower.includes("impact") ||
    lower.includes("blast") ||
    lower.includes("radius") ||
    lower.includes("outage") ||
    lower.includes("propagate") ||
    lower.includes("single point") ||
    lower.includes("spof") ||
    lower.includes("most dependencies") ||
    lower.includes("business-critical") ||
    lower.includes("business critical") ||
    lower.includes("tier 1")
  ) {
    if (lower.includes("business-critical") || lower.includes("business critical") || lower.includes("tier 1")) {
      const tier1CIs = allCis.filter((c) =>
        (c.businessCriticality || "").toLowerCase().includes("tier 1")
      );
      const focusCI = tier1CIs[0] || targetCI;
      const ciCard = buildCICard(focusCI);
      const depCard = buildDependencyCard(focusCI, effectiveContext);
      const topList = tier1CIs
        .slice(0, 4)
        .map((c) => `\`${c.id}\` (**${c.name}**, ${c.operationalStatus})`)
        .join(", ");

      return {
        text:
          `Found **${tier1CIs.length} Tier 1 / Mission-Critical CI(s)** in **${effectiveContext.tenantName}**:\n\n` +
          (topList ? `- **Top Critical Assets**: ${topList}\n` : "") +
          `- **Primary Spotlight**: \`${focusCI.id}\` (**${focusCI.name}**) — Owner: **${focusCI.owner || "Unassigned"}**, Trust **${focusCI.trustScore}%**\n` +
          `- **Blast Radius**: **${depCard.blastRadiusScore}/100** (**${depCard.riskLevel}**) · Exposure **${depCard.revenueAtRiskFormatted}**`,
        cards: [ciCard, depCard],
        followUps: [
          `Who owns ${focusCI.name}?`,
          "Show single points of failure",
          "Summarize pending Data Quality tasks",
        ],
      };
    }

    if (lower.includes("most dependencies") || lower.includes("single point") || lower.includes("spof")) {
      const { ci: topCI, degree } = findTopConnectedCI(allCis, effectiveContext);
      const ciCard = buildCICard(topCI);
      const depCard = buildDependencyCard(topCI, effectiveContext);

      return {
        text:
          (lower.includes("single point") || lower.includes("spof")
            ? `Primary single-point-of-failure candidate in **${effectiveContext.tenantName}** is \`${topCI.id}\` (**${topCI.name}**):\n\n`
            : `Most interconnected CI in **${effectiveContext.tenantName}** is \`${topCI.id}\` (**${topCI.name}**):\n\n`) +
          `- **Topology Degree**: **${degree}** direct graph links (**${depCard.upstreamCount}** upstream consumer(s), **${depCard.downstreamCount}** downstream node(s))\n` +
          `- **Blast Radius Score**: **${depCard.blastRadiusScore}/100** (**${depCard.riskLevel} Risk**)\n` +
          `- **Revenue Exposure**: **${depCard.revenueAtRiskFormatted}**`,
        cards: [depCard, ciCard],
        followUps: [
          `Who owns ${topCI.name}?`,
          "Show business-critical CIs",
          "Summarize pending Data Quality tasks",
        ],
      };
    }

    const ciCard = buildCICard(targetCI);
    const depCard = buildDependencyCard(targetCI, effectiveContext);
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
      cards: [
        buildBlastRadiusGraphCard(targetCI, effectiveContext),
        depCard,
        ciCard,
      ],
      followUps: [
        `Who owns ${targetCI.id}?`,
        "Who can edit this CI?",
        "Summarize pending Data Quality tasks",
      ],
    };
  }

  // 4. Owner and Dependency intent (including unowned / missing-owner CIs)
  if (
    lower.includes("owner") ||
    lower.includes("owns") ||
    lower.includes("depend") ||
    lower.includes("upstream") ||
    lower.includes("downstream") ||
    /\bCI-\d+\b/i.test(query)
  ) {
    if (lower.includes("no owner") || lower.includes("without owner") || lower.includes("missing owner")) {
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
                .slice(0, 4)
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

  // 5. Data Quality / Health / Attention / Overdue / Most Issues intent
  if (
    lower.includes("data quality") ||
    lower.includes("quality") ||
    lower.includes("task") ||
    lower.includes("pending") ||
    lower.includes("overdue") ||
    lower.includes("most issues") ||
    lower.includes("who should fix") ||
    lower.includes("fix these") ||
    lower.includes("remediation") ||
    lower.includes("hygiene") ||
    lower.includes("cmdb health") ||
    lower.includes("needs my attention") ||
    lower.includes("attention")
  ) {
    const allTasks = getAvailableDQTasks(effectiveContext);
    const pendingTasks = allTasks.filter((t) => t.status === "Pending");
    const taskCard = buildTaskListCard(effectiveContext);

    // CI-specific Data Quality query (e.g. from /cis/[id])
    const explicitCIInQuery =
      /\bCI-\d+\b/i.test(query) ||
      allCis.some((c) => lower.includes(c.name.toLowerCase())) ||
      (pageCtx.pageKey === "ci-360" && lower.includes("issues does"));

    if (explicitCIInQuery && !lower.includes("most issues")) {
      const ciTasks = allTasks.filter(
        (t) => t.ciId.toLowerCase() === targetCI.id.toLowerCase()
      );
      const pendingForCI = ciTasks.filter((t) => t.status === "Pending");
      const ciCard = buildCICard(targetCI);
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
          ciCard,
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

    if (lower.includes("cmdb health") || lower.includes("needs my attention") || lower.includes("attention")) {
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

    if (lower.includes("most issues")) {
      const countsByCI = new Map<string, { name: string; count: number }>();
      for (const t of pendingTasks.length > 0 ? pendingTasks : allTasks) {
        const prev = countsByCI.get(t.ciId) || { name: t.ciName, count: 0 };
        prev.count += 1;
        countsByCI.set(t.ciId, prev);
      }
      const ranked = Array.from(countsByCI.entries()).sort((a, b) => b[1].count - a[1].count);
      const topEntry = ranked[0];
      const topOffender = topEntry
        ? allCis.find((c) => c.id === topEntry[0]) || targetCI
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
        followUps: [
          "Which tasks are overdue?",
          "Who should fix these?",
          "Show impact analysis for this CI",
        ],
      };
    }

    if (lower.includes("who should fix") || lower.includes("fix these")) {
      const matrixCard = buildPermissionMatrixCard([
        "data_steward",
        "ci_owner",
        "cmdb_manager",
        "cmdb_admin",
      ]);
      return {
        text:
          `Remediation responsibility in **${effectiveContext.tenantName}** follows least-privilege and Separation of Duties (\`admin_cannot_approve\`):\n\n` +
          `- **Data Steward**: Reviews & approves tenant-wide Data Quality fixes (\`task.approve\`, \`ci.edit\`)\n` +
          `- **CI Owner**: Remediates & approves issues on CIs owned by their support group\n` +
          `- **CMDB Administrator**: Can configure rules/schema, but is **barred by SoD** from approving Data Quality tasks`,
        cards: [taskCard, matrixCard],
        followUps: [
          "Explain SoD rules",
          "Which CIs have the most issues?",
          "Which tasks are overdue?",
        ],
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

    const headerLine = lower.includes("overdue")
      ? `**${criticalCount} Critical** / high-priority pending task(s) require immediate SLA attention out of **${taskCard.totalPendingCount} open task(s)** in **${effectiveContext.tenantName}**:`
      : `There are currently **${taskCard.totalPendingCount} pending Data Quality task(s)** in **${effectiveContext.tenantName}**${autoResolvedCount > 0 ? ` (**${autoResolvedCount}** auto-resolved externally)` : ""}:`;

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
        "Who can edit this CI?",
        "Compare Admin vs Data Steward roles",
      ],
    };
  }

  // 6. Roles / Permissions / RBAC Matrix / SoD / Approvals intent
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
    if (lower.includes("sod") || lower.includes("separation")) {
      const matrixCard = buildPermissionMatrixCard([
        "cmdb_admin",
        "data_steward",
        "cmdb_manager",
        "discovery_admin",
        "auditor",
      ]);
      const sodBullets = SOD_RULES.slice(0, 4)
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

    if (lower.includes("who can approve") || (lower.includes("approve") && mentionedRoles.length === 0)) {
      const matrixCard = buildPermissionMatrixCard([
        "data_steward",
        "cmdb_manager",
        "ci_owner",
        "change_manager",
        "cmdb_admin",
      ]);
      return {
        text:
          `Change and governance approvals in **${effectiveContext.tenantName}** are gated by specific approval permissions and SoD:\n\n` +
          `- **Data Quality Fixes (\`task.approve\`)**: **Data Steward**, **CMDB Manager**, or scoped **CI Owner** (Admins barred by \`admin_cannot_approve\`)\n` +
          `- **IRE Rules (\`rules.approve\`)**: **CMDB Manager**\n` +
          `- **Production Merges / Retires**: Require **Four-Eyes dual custody** (a second independent approver)`,
        cards: [matrixCard],
        followUps: [
          "Explain SoD rules",
          "Compare Admin vs Editor",
          "Summarize pending Data Quality tasks",
        ],
      };
    }

    if (mentionedRoles.length === 1) {
      const role = mentionedRoles[0];
      const roleCard = buildRoleCard(role);
      const sodList = getSodWarningsForRole(role.key);

      let rbacNotice = "";
      if (rbacCap.isViewerLike) {
        rbacNotice = `\n- **Your Role (${effectiveContext.userRole})**: Edit and Approve actions are not available to your current role.`;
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
      rbacNotice = `\n\n- **Active Session (${effectiveContext.userRole})**: Edit and Approve actions are disabled for your current read-only role.`;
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
        `I'm **ZenOps Copilot** — I can help you inspect **${effectiveContext.tenantName}** CMDB records, RBAC policies, and dependency impact right from **${pageCtx.pageLabel}**:\n\n` +
        `- **CI Ownership & Specs**: Ask about any CI (e.g. \`CI-000492\` or the one you're viewing)\n` +
        `- **Blast Radius & Topology**: Inspect upstream business services and downstream infrastructure\n` +
        `- **RBAC & SoD Guidance**: Compare roles, inspect permission scopes, or check who can edit/approve\n` +
        `- **Data Quality Queue**: Summarize pending remediation tasks by severity`,
      cards: [buildCICard(targetCI)],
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
      `I'm running in preview mode with sample CMDB & RBAC data for **${effectiveContext.tenantName}**. I didn't recognize a specific CI, role, impact, or Data Quality query in "${query}" — try one of the suggested prompts below:`,
    cards: [],
    followUps: [...INITIAL_SUGGESTIONS],
  };
}
