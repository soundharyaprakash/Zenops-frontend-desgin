import zendevData from "../../data/tenants/CMP_1001_ZENDEV.json";
import chooseCyData from "../../data/tenants/CMP_1009_CHOOSECY.json";
import spaceZenData from "../../data/tenants/CMP_1015_SPACEZEN.json";
import businessServicesData from "../../data/business-services.json";
import { formatDateOnly } from "../timezone/timezone";
import {
  INITIAL_ATTESTATION_CAMPAIGNS,
  INITIAL_CIS,
  INITIAL_DATA_QUALITY_TASKS,
  getSeedRelationshipsForTenant,
} from "../../services/mock-data";
import { buildSeededCampaignsForTenant } from "../attestation/seed";
import {
  campaignStats,
  computeEffectiveCampaignStatus,
  dashboardAttestationMetrics,
  ownerProgress,
  resolveTenantId,
  sortOwnersByOverdueThenPendingDesc,
} from "../attestation/selectors";
import type { AttestationCampaign } from "../attestation/types";
import {
  getAllRoles,
  normalizeRoleKey,
  RoleDefinition,
} from "../rbac/roles";
import {
  PERMISSIONS,
  PERMISSION_CATALOG,
  ALL_PERMISSIONS,
  PermissionKey,
} from "../rbac/permissions";
import { RoleHoldersService } from "../rbac/role-holders";
import { SOD_RULES } from "../rbac/rules";
import {
  computeImpactAnalysis,
  getNodeRelationships,
} from "../relationships/impact-logic";
import { computePillarsFromInventory } from "../cmdb-metrics/trust-score";
import { formatMoney } from "../currency";
import { getLocationFullPath } from "../cmdb/locations";
import type { CIItem, CIRelationship, DataQualityTask } from "../../types/cmdb";
import type {
  ActionProposalCardData,
  BlastRadiusGraphCardData,
  BlastRadiusNodeItem,
  CICardData,
  CopilotCard,
  CopilotContext,
  CopilotSourceChip,
  CoverageRingCardData,
  DQBarChartCardData,
  DependencyCardData,
  PermissionMatrixCardData,
  RoleCardData,
  RoleCompareCardData,
  TaskListCardData,
  TrustGaugeCardData,
} from "./types";

export const INITIAL_SUGGESTIONS: string[] = [
  "Who owns this CI and what does it depend on?",
  "What is the difference between Admin and Viewer roles?",
  "Who can edit this CI?",
  "Summarize pending Data Quality tasks",
  "Show impact analysis for this CI",
];

/**
 * Resolve all available CIs from runtime context first, falling back to repo seed data.
 */
export function getAvailableCIs(context?: CopilotContext): CIItem[] {
  if (context?.cis && context.cis.length > 0) {
    return context.cis;
  }
  const tenantId = resolveTenantId(context?.tenantName);
  if (tenantId === "CMP_1009_CHOOSECY") {
    return chooseCyData as unknown as CIItem[];
  }
  if (tenantId === "CMP_1015_SPACEZEN") {
    return spaceZenData as unknown as CIItem[];
  }
  const combined = [...(zendevData as unknown as CIItem[])];
  for (const ci of INITIAL_CIS) {
    if (!combined.some((item) => item.id === ci.id)) {
      combined.push(ci);
    }
  }
  return combined;
}

export function getAvailableRelationships(context?: CopilotContext): CIRelationship[] {
  if (context?.relationships && context.relationships.length > 0) {
    return context.relationships;
  }
  return getSeedRelationshipsForTenant(context?.tenantName);
}

export function getAvailableDQTasks(context?: CopilotContext): DataQualityTask[] {
  if (context?.dataQualityTasks && context.dataQualityTasks.length > 0) {
    return context.dataQualityTasks;
  }
  return resolveTenantId(context?.tenantName) === "CMP_1001_ZENDEV"
    ? INITIAL_DATA_QUALITY_TASKS
    : [];
}

export function getAvailableCampaigns(context?: CopilotContext): AttestationCampaign[] {
  if (context?.attestationCampaigns && context.attestationCampaigns.length > 0) {
    return context.attestationCampaigns;
  }
  const tenantId = resolveTenantId(context?.tenantName);
  if (tenantId === "CMP_1001_ZENDEV" && INITIAL_ATTESTATION_CAMPAIGNS.length > 0) {
    return INITIAL_ATTESTATION_CAMPAIGNS;
  }
  const tenantCis = getAvailableCIs(context);
  return buildSeededCampaignsForTenant(context?.tenantName || tenantId, tenantCis);
}

/**
 * Find the target CI referenced by either user prompt (e.g. "CI-000492", "PROD-DB-MUMBAI-01"),
 * active page context, or sensible default (CI-000492 / first tenant CI).
 */
export function resolveTargetCI(userText: string, context: CopilotContext): CIItem {
  const pool = getAvailableCIs(context);
  const lower = userText.toLowerCase();

  // 1. Explicit CI ID mentioned in query (e.g. CI-000492, CI-1001)
  const idMatch = userText.match(/\bCI-\d+\b/i);
  if (idMatch) {
    const foundById = pool.find(
      (c) => c.id.toLowerCase() === idMatch[0].toLowerCase()
    );
    if (foundById) return foundById;

    // Fallback strictly scoped to the active tenant's seed pool (never cross-tenant)
    const tenantId = resolveTenantId(context.tenantName);
    if (tenantId === "CMP_1001_ZENDEV") {
      const tenantFallback = (zendevData as unknown as CIItem[])
        .concat(INITIAL_CIS)
        .find((c) => c.id.toLowerCase() === idMatch[0].toLowerCase());
      if (tenantFallback) return tenantFallback;
    }
  }

  // 2. Explicit CI name mentioned in query
  const foundByName = pool.find((c) =>
    lower.includes(c.name.toLowerCase())
  );
  if (foundByName) return foundByName;

  // 3. Active page CI context (from entity or ciId, if not dismissed)
  const activeEntityId = !context.dismissedContext
    ? context.entity?.id || context.ciId
    : undefined;
  if (activeEntityId) {
    const contextCI = pool.find(
      (c) => c.id.toLowerCase() === activeEntityId.toLowerCase()
    );
    if (contextCI) return contextCI;
  }

  // 4. Default flagship CI (CI-000492 / PROD-DB-MUMBAI-01) if available, else first tenant CI
  const flagship = pool.find((c) => c.id === "CI-000492");
  if (flagship) return flagship;

  const primaryApp = pool.find((c) => c.id === "CI-1001");
  if (primaryApp) return primaryApp;

  if (pool.length > 0) return pool[0];

  // Ultimate fallback scoped to active tenant seed JSON
  const fallbackTenantId = resolveTenantId(context.tenantName);
  if (fallbackTenantId === "CMP_1009_CHOOSECY") {
    return (chooseCyData as unknown as CIItem[])[0];
  }
  if (fallbackTenantId === "CMP_1015_SPACEZEN") {
    return (spaceZenData as unknown as CIItem[])[0];
  }
  return (zendevData as unknown as CIItem[])[0] || INITIAL_CIS[0];
}

export function buildCICard(ci: CIItem): CICardData {
  const ip =
    ci.ip_address ||
    ci.identificationKeys?.ipAddress ||
    ci.attributes?.ipAddress;
  const mac =
    ci.mac_address ||
    ci.identificationKeys?.macAddress;

  return {
    type: "ci",
    id: ci.id,
    name: ci.name,
    ciClass: ci.ciClass,
    sysClassName: ci.sys_class_name,
    environment: ci.environment,
    operationalStatus: ci.operationalStatus,
    lifecycleStatus: ci.lifecycleStatus,
    owner: ci.owner || "Unassigned",
    supportGroup: ci.supportGroup,
    trustScore: Number(ci.trustScore || 0),
    ipAddress: ip,
    macAddress: mac,
    location: ci.locationId || ci.location ? getLocationFullPath(ci) : undefined,
    href: `/cis/${ci.id}`,
  };
}

export function buildDependencyCard(
  ci: CIItem,
  context: CopilotContext
): DependencyCardData {
  const allCis = getAvailableCIs(context);
  const rels = getAvailableRelationships(context);

  const direct = getNodeRelationships(ci.id, rels, allCis);
  const upstreamImpact = computeImpactAnalysis(ci.id, allCis, rels, "upstream", 3);
  const downstreamImpact = computeImpactAnalysis(ci.id, allCis, rels, "downstream", 3);

  const hasGraphEdges =
    direct.usedBy.length > 0 ||
    direct.dependsOn.length > 0 ||
    (upstreamImpact?.dependentCis.length || 0) > 0 ||
    (downstreamImpact?.dependentCis.length || 0) > 0;

  if (hasGraphEdges && upstreamImpact) {
    const topServices = upstreamImpact.affectedBusinessServices
      .slice(0, 3)
      .map((svc) => {
        const dep = upstreamImpact.dependentCis.find((d) => d.ci.id === svc.id);
        return {
          id: svc.id,
          name: svc.name,
          criticality: svc.businessCriticality,
          depth: dep?.depth || 1,
          revenueDisplay:
            typeof svc.revenuePerHour === "number"
              ? `$${svc.revenuePerHour.toLocaleString()}/hr`
              : undefined,
        };
      });

    const upstreamCount = Math.max(
      direct.usedBy.length,
      upstreamImpact.dependentCis.length
    );
    const downstreamCount = Math.max(
      direct.dependsOn.length,
      downstreamImpact?.dependentCis.length || 0
    );

    return {
      type: "dependency",
      ciId: ci.id,
      ciName: ci.name,
      upstreamCount,
      downstreamCount,
      blastRadiusScore: upstreamImpact.blastRadiusScore,
      riskLevel: upstreamImpact.riskLevel,
      revenueAtRiskFormatted:
        upstreamImpact.revenueAtRiskFormatted || formatMoney(0, "USD", { unit: "hr" }),
      topBusinessServices: topServices,
      href: `/relationships?ci=${encodeURIComponent(ci.id)}`,
    };
  }

  // Fallback topology for seeded tenant CIs without explicit edge rows
  const activeTenantId = resolveTenantId(context.tenantName);
  const tenantServices = (businessServicesData as Array<{
    id: string;
    name: string;
    tier: string;
    revenuePerHour?: number;
    companyId?: string;
    tenantId?: string;
  }>)
    .filter((svc) => resolveTenantId(svc.tenantId || svc.companyId || "CMP_1001_ZENDEV") === activeTenantId)
    .slice(0, 3);

  const isTier1 = ci.businessCriticality.includes("Tier 1");
  const mappedServices = tenantServices.map((svc, idx) => ({
    id: svc.id,
    name: svc.name,
    criticality: svc.tier,
    depth: idx === 0 ? 1 : 2,
    revenueDisplay:
      typeof svc.revenuePerHour === "number"
        ? formatMoney(svc.revenuePerHour, "USD", { unit: "hr" })
        : undefined,
  }));

  const fallbackRevenue = tenantServices.reduce(
    (sum, s) => sum + (s.revenuePerHour || 0),
    0
  );

  return {
    type: "dependency",
    ciId: ci.id,
    ciName: ci.name,
    upstreamCount: mappedServices.length,
    downstreamCount: 2,
    blastRadiusScore: isTier1 ? 86 : 48,
    riskLevel: isTier1 ? "Severe" : "High",
    revenueAtRiskFormatted: formatMoney(fallbackRevenue, "USD", { unit: "hr" }),
    topBusinessServices: mappedServices,
    href: `/relationships?ci=${encodeURIComponent(ci.id)}`,
  };
}

const ROLE_ALIAS_PATTERNS: Array<{ pattern: RegExp; roleKey: string }> = [
  { pattern: /\bbreak[\s-]?glass\b/i, roleKey: "break_glass_admin" },
  { pattern: /\bintegration\s+service\s+account\b|\bservice\s+account\b/i, roleKey: "integration_service_account" },
  { pattern: /\bdiscovery(\s*\/\s*integration)?\s*admin\b/i, roleKey: "discovery_admin" },
  { pattern: /\bcmdb\s+manager\b|\bmanager\b/i, roleKey: "cmdb_manager" },
  { pattern: /\bcmdb\s+admin(istrator)?\b|\badmin(istrator)?\b/i, roleKey: "cmdb_admin" },
  { pattern: /\bdata\s+steward\b|\bsteward\b|\beditor\b/i, roleKey: "data_steward" },
  { pattern: /\bci\s+owner\b/i, roleKey: "ci_owner" },
  { pattern: /\bservice\s+owner\b/i, roleKey: "service_owner" },
  { pattern: /\bservice\s+desk\b|\bviewer\b|\bread[\s-]?only\b/i, roleKey: "service_desk_agent" },
  { pattern: /\bchange\s+manager\b/i, roleKey: "change_manager" },
  { pattern: /\bproblem\s+analyst\b|\bincident\s*(\/|&)?\s*problem\b|\banalyst\b/i, roleKey: "problem_analyst" },
  { pattern: /\bauditor\b/i, roleKey: "auditor" },
  { pattern: /\bexecutive\b|\breport\s+viewer\b/i, roleKey: "executive" },
];

/**
 * Extract one or more canonical RBAC role definitions mentioned in user text.
 */
export function extractMentionedRoles(userText: string): RoleDefinition[] {
  const allRoles = getAllRoles();
  const matchedKeys: string[] = [];

  for (const { pattern, roleKey } of ROLE_ALIAS_PATTERNS) {
    if (pattern.test(userText) && allRoles[roleKey] && !matchedKeys.includes(roleKey)) {
      matchedKeys.push(roleKey);
    }
  }

  // Also check custom or exact role names
  const lower = userText.toLowerCase();
  for (const role of Object.values(allRoles)) {
    if (
      (lower.includes(role.name.toLowerCase()) || lower.includes(role.key.toLowerCase())) &&
      !matchedKeys.includes(role.key)
    ) {
      matchedKeys.push(role.key);
    }
  }

  return matchedKeys.map((k) => allRoles[k]);
}

export function getSodWarningsForRole(roleKey: string): string[] {
  const warnings: string[] = [];
  if (roleKey === "cmdb_admin") {
    const rule = SOD_RULES.find((r) => r.id === "admin_cannot_approve");
    if (rule) warnings.push(rule.description);
    warnings.push(
      "Cannot assign roles (roles.assign) or approve IRE rules (rules.approve) to preserve Separation of Duties."
    );
  }
  if (roleKey === "data_steward" || roleKey === "cmdb_manager") {
    const rule = SOD_RULES.find((r) => r.id === "four_eyes_for_production");
    if (rule) warnings.push(rule.description);
  }
  if (roleKey === "discovery_admin") {
    const rule = SOD_RULES.find((r) => r.id === "discovery_admin_cannot_merge");
    if (rule) warnings.push(rule.description);
  }
  if (roleKey === "break_glass_admin") {
    const rule = SOD_RULES.find((r) => r.id === "break_glass_alert");
    if (rule) warnings.push(rule.description);
  }
  if (roleKey === "integration_service_account") {
    const rule = SOD_RULES.find((r) => r.id === "service_account_cannot_login");
    if (rule) warnings.push(rule.description);
  }
  return warnings;
}

export function buildRoleCard(role: RoleDefinition): RoleCardData {
  const holders = RoleHoldersService.getHoldersForRole(role.key);

  return {
    type: "role",
    key: role.key,
    name: role.key === "service_desk_agent" ? `${role.name} (Viewer)` : role.name,
    description: role.description,
    scopeType: role.scopeRule.type.replace(/_/g, " "),
    scopeDescription: role.scopeRule.description,
    userCount: holders.length,
    permissions: role.permissions.map((permKey) => {
      const def = PERMISSION_CATALOG[permKey];
      return {
        key: permKey,
        label: def?.label || permKey,
        category: def?.category || "General",
        riskLevel: def?.riskLevel || "Low",
      };
    }),
    holders: holders.map((h) => ({
      id: h.id,
      name: h.name,
      email: h.email,
      title: h.title,
      assignmentSource: h.assignmentSource,
    })),
    sodWarnings: getSodWarningsForRole(role.key),
    href: "/settings/security/matrix",
  };
}

export function buildPermissionMatrixCard(
  focusRoleKeys?: string[]
): PermissionMatrixCardData {
  const allRoles = getAllRoles();
  const defaultKeys = [
    "cmdb_admin",
    "cmdb_manager",
    "data_steward",
    "ci_owner",
    "service_desk_agent",
    "auditor",
  ];
  const selectedKeys =
    focusRoleKeys && focusRoleKeys.length > 0
      ? focusRoleKeys.filter((k) => Boolean(allRoles[k]))
      : defaultKeys.filter((k) => Boolean(allRoles[k]));

  const rows = selectedKeys.map((k) => {
    const role = allRoles[k];
    const perms = role.permissions;
    const displayName =
      k === "service_desk_agent" ? "Service Desk / Viewer" : role.name;

    return {
      roleKey: role.key,
      roleName: displayName,
      view:
        perms.includes(PERMISSIONS.CI_VIEW) ||
        perms.includes(PERMISSIONS.DASHBOARD_VIEW),
      edit: perms.includes(PERMISSIONS.CI_EDIT),
      approve:
        perms.includes(PERMISSIONS.TASK_APPROVE) ||
        perms.includes(PERMISSIONS.RULES_APPROVE),
      deleteOrRetire: perms.includes(PERMISSIONS.CI_RETIRE),
      admin:
        perms.includes(PERMISSIONS.ROLES_DEFINE) ||
        perms.includes(PERMISSIONS.ROLES_ASSIGN) ||
        perms.includes(PERMISSIONS.SECURITY_POLICY_EDIT),
      sodNote:
        k === "cmdb_admin"
          ? "SoD: Cannot approve tasks"
          : k === "data_steward"
          ? "4-Eyes for Prod retire"
          : undefined,
    };
  });

  return {
    type: "permission_matrix",
    title: "RBAC Role Permission Matrix",
    rows,
    href: "/settings/security/matrix",
  };
}

export function buildRoleCompareCard(
  left: RoleDefinition,
  right: RoleDefinition
): RoleCompareCardData {
  const leftHolders = RoleHoldersService.getHoldersForRole(left.key).length;
  const rightHolders = RoleHoldersService.getHoldersForRole(right.key).length;

  const keyPermissions: PermissionKey[] = ALL_PERMISSIONS.filter(
    (p) =>
      left.permissions.includes(p) ||
      right.permissions.includes(p)
  );

  const diffs = keyPermissions.map((permKey) => {
    const leftHas = left.permissions.includes(permKey);
    const rightHas = right.permissions.includes(permKey);
    const def = PERMISSION_CATALOG[permKey];
    let note: string | undefined;
    if (
      (left.key === "cmdb_admin" || right.key === "cmdb_admin") &&
      permKey === PERMISSIONS.TASK_APPROVE
    ) {
      note = "SoD restricted for Admin";
    }
    return {
      key: permKey,
      label: def?.label || permKey,
      leftHas,
      rightHas,
      isDifferent: leftHas !== rightHas,
      note,
    };
  });

  const leftName =
    left.key === "service_desk_agent" ? `${left.name} (Viewer)` : left.name;
  const rightName =
    right.key === "service_desk_agent" ? `${right.name} (Viewer)` : right.name;

  const sodNotes = [
    ...getSodWarningsForRole(left.key).slice(0, 1),
    ...getSodWarningsForRole(right.key).slice(0, 1),
  ].join(" ");

  return {
    type: "role_compare",
    leftRole: {
      key: left.key,
      name: leftName,
      description: left.description,
      scopeLabel: left.scopeRule.type.replace(/_/g, " "),
      userCount: leftHolders,
      permissionCount: left.permissions.length,
    },
    rightRole: {
      key: right.key,
      name: rightName,
      description: right.description,
      scopeLabel: right.scopeRule.type.replace(/_/g, " "),
      userCount: rightHolders,
      permissionCount: right.permissions.length,
    },
    diffs,
    sodSummary: sodNotes || undefined,
    href: "/settings/security/matrix",
  };
}

export function buildTaskListCard(context: CopilotContext): TaskListCardData {
  const tasks = getAvailableDQTasks(context);
  const pending = tasks.filter((t) => t.status === "Pending");
  const display = (pending.length > 0 ? pending : tasks).slice(0, 5);

  return {
    type: "task_list",
    title: "Pending Data Quality Remediation Tasks",
    totalPendingCount: pending.length,
    tasks: display.map((t) => ({
      id: t.id,
      ciId: t.ciId,
      ciName: t.ciName,
      issueType: t.issueType,
      severity: t.severity,
      confidence: t.confidence,
      proposedFix: t.proposedFix,
      status: t.status,
    })),
    href: "/data-quality",
  };
}

/**
 * Check active user's role capabilities for RBAC-aware AI commentary.
 */
export function getUserRoleCapabilityNotice(userRole: string): {
  isViewerLike: boolean;
  canEdit: boolean;
  canApprove: boolean;
  normalizedKey: string;
} {
  if (!userRole) {
    return {
      isViewerLike: false,
      canEdit: true,
      canApprove: true,
      normalizedKey: "",
    };
  }
  const normalizedKey = normalizeRoleKey(userRole);
  const allRoles = getAllRoles();
  const def = allRoles[normalizedKey];

  const isViewerLike =
    normalizedKey === "service_desk_agent" ||
    normalizedKey === "auditor" ||
    normalizedKey === "executive" ||
    userRole.toLowerCase().includes("viewer");

  const canEdit = def ? def.permissions.includes(PERMISSIONS.CI_EDIT) : !isViewerLike;
  const canApprove = def
    ? def.permissions.includes(PERMISSIONS.TASK_APPROVE)
    : !isViewerLike;

  return { isViewerLike, canEdit, canApprove, normalizedKey };
}

export function buildBlastRadiusGraphCard(
  ci: CIItem,
  context: CopilotContext
): BlastRadiusGraphCardData {
  const allCis = getAvailableCIs(context);
  const rels = getAvailableRelationships(context);
  const upstreamImpact = computeImpactAnalysis(ci.id, allCis, rels, "upstream", 2);
  const downstreamImpact = computeImpactAnalysis(ci.id, allCis, rels, "downstream", 2);

  const nodeMap = new Map<string, BlastRadiusNodeItem>();

  for (const dep of upstreamImpact?.dependentCis || []) {
    if (dep.ci.id === ci.id || nodeMap.has(dep.ci.id)) continue;
    nodeMap.set(dep.ci.id, {
      id: dep.ci.id,
      name: dep.ci.name,
      criticality: dep.ci.businessCriticality || "Tier 3 - Operational",
      depth: dep.depth,
      direction: "upstream",
      revenueDisplay:
        typeof dep.ci.revenuePerHour === "number"
          ? formatMoney(dep.ci.revenuePerHour, dep.ci.revenueCurrency || "USD", { unit: "hr" })
          : undefined,
      href: `/cis/${dep.ci.id}`,
    });
  }

  for (const dep of downstreamImpact?.dependentCis || []) {
    if (dep.ci.id === ci.id || nodeMap.has(dep.ci.id)) continue;
    nodeMap.set(dep.ci.id, {
      id: dep.ci.id,
      name: dep.ci.name,
      criticality: dep.ci.businessCriticality || "Tier 3 - Operational",
      depth: dep.depth,
      direction: "downstream",
      href: `/cis/${dep.ci.id}`,
    });
  }

  if (nodeMap.size === 0) {
    const fallbackPeers = allCis.filter((c) => c.id !== ci.id).slice(0, 5);
    fallbackPeers.forEach((peer, idx) => {
      nodeMap.set(peer.id, {
        id: peer.id,
        name: peer.name,
        criticality: peer.businessCriticality || "Tier 2 - Business Important",
        depth: 1,
        direction: idx % 2 === 0 ? "upstream" : "downstream",
        href: `/cis/${peer.id}`,
      });
    });
  }

  return {
    type: "blast_radius_graph",
    centerId: ci.id,
    centerName: ci.name,
    centerCriticality: ci.businessCriticality || "Tier 1 - Mission Critical",
    nodes: Array.from(nodeMap.values()).slice(0, 8),
    href: `/relationships?ci=${encodeURIComponent(ci.id)}`,
  };
}

export function buildTrustGaugeCard(
  context: CopilotContext,
  focusCI?: CIItem
): TrustGaugeCardData {
  const allCis = getAvailableCIs(context);
  if (focusCI) {
    const sc = focusCI.scoreComponents;
    return {
      type: "trust_gauge",
      title: `Trust Score · ${focusCI.id}`,
      score: Math.round(Number(focusCI.trustScore || 0)),
      target: 80,
      ciCount: 1,
      pillars: [
        { label: "Freshness", score: Math.round(sc?.freshness ?? focusCI.trustScore ?? 80) },
        { label: "Completeness", score: Math.round(sc?.completeness ?? focusCI.trustScore ?? 80) },
        { label: "Accuracy", score: Math.round(sc?.accuracy ?? focusCI.trustScore ?? 80) },
        { label: "Reconcile", score: Math.round(sc?.reconciliation ?? focusCI.trustScore ?? 80) },
      ],
      href: `/cis/${focusCI.id}`,
    };
  }

  const avg =
    allCis.length > 0
      ? Math.round(allCis.reduce((sum, c) => sum + Number(c.trustScore || 0), 0) / allCis.length)
      : 0;
  const pillars = computePillarsFromInventory(allCis);

  return {
    type: "trust_gauge",
    title: `${context.tenantName} Trust Score`,
    score: avg,
    target: 80,
    ciCount: allCis.length,
    pillars: [
      { label: "Freshness", score: Math.round(pillars.freshness) },
      { label: "Completeness", score: Math.round(pillars.completeness) },
      { label: "Consistency", score: Math.round(pillars.consistency) },
      { label: "Topology", score: Math.round(pillars.topology) },
      { label: "Ownership", score: Math.round(pillars.ownership) },
    ],
    href: "/settings/trust-score",
  };
}

export function buildDQBarChartCard(
  context: CopilotContext,
  scopedTasks?: DataQualityTask[]
): DQBarChartCardData {
  const tasks = (scopedTasks || getAvailableDQTasks(context)).filter(
    (t) => t.status === "Pending" || t.status === "Awaiting owner acceptance"
  );
  const severities: Array<"Critical" | "High" | "Medium" | "Low"> = [
    "Critical",
    "High",
    "Medium",
    "Low",
  ];
  const counts = severities.map((sev) => ({
    label: sev,
    count: tasks.filter((t) => t.severity === sev).length,
    severity: sev,
  }));

  return {
    type: "dq_bar_chart",
    title: "Open Data Quality Tasks by Severity",
    totalPending: tasks.length,
    bars: counts,
    href: "/data-quality",
  };
}

export function buildCoverageRingCard(
  context: CopilotContext,
  specificCampaign?: AttestationCampaign
): CoverageRingCardData {
  const allCis = getAvailableCIs(context);
  const campaigns = getAvailableCampaigns(context);
  const activeOrClosing = campaigns.filter((c) => {
    const eff = computeEffectiveCampaignStatus(c);
    return eff === "Active" || eff === "Closing";
  });
  const target = specificCampaign || activeOrClosing[0] || campaigns[0];

  if (target) {
    const stats = campaignStats(target);
    return {
      type: "coverage_ring",
      title: `${target.name} (${target.id})`,
      campaignId: target.id,
      coveragePct: stats.completionPct,
      confirmedCount: stats.confirmedCount,
      changedCount: stats.changedCount,
      retireCount: stats.retireCount,
      pendingCount: stats.pendingCount,
      overdueCount: stats.overdueCount,
      totalItems: stats.total,
      href: "/attestation-campaigns",
    };
  }

  const metrics = dashboardAttestationMetrics(campaigns, allCis, context.tenantName);
  return {
    type: "coverage_ring",
    title: "Attestation Quarterly Coverage",
    coveragePct: metrics.quarterlyCoveragePct,
    confirmedCount: metrics.confirmedCount,
    changedCount: metrics.changedCount,
    retireCount: metrics.retireRequestCount,
    pendingCount: metrics.pendingCount,
    overdueCount: metrics.overdueCount,
    totalItems:
      metrics.confirmedCount +
      metrics.changedCount +
      metrics.retireRequestCount +
      metrics.pendingCount,
    href: "/attestation-campaigns",
  };
}

export function findTopOverdueAttestor(context: CopilotContext): {
  campaign?: AttestationCampaign;
  ownerName: string;
  pendingCount: number;
  overdueCount: number;
} | null {
  const campaigns = getAvailableCampaigns(context);
  const activeOrClosing = campaigns.filter((c) => {
    const eff = computeEffectiveCampaignStatus(c);
    return eff === "Active" || eff === "Closing";
  });

  for (const camp of activeOrClosing) {
    const owners = sortOwnersByOverdueThenPendingDesc(
      ownerProgress(camp)
    ).filter((o) => o.pending > 0);
    if (owners.length > 0) {
      return {
        campaign: camp,
        ownerName: owners[0].name,
        pendingCount: owners[0].pending,
        overdueCount: owners[0].overdue,
      };
    }
  }
  return null;
}

export function buildAssignOwnerProposal(ci: CIItem): ActionProposalCardData {
  const suggestedOwner = ci.environment === "Production"
    ? "Priya Sharma (Platform Ops)"
    : "David Chen (Enterprise Architecture)";
  return {
    type: "action_proposal",
    proposalId: `act-assign-${ci.id}`,
    actionKind: "assign_owner",
    title: `Assign owner to ${ci.id}`,
    description: `${ci.name} currently has no assigned technical owner.`,
    fieldLabel: "Technical Owner",
    beforeValue: ci.owner || "Unassigned",
    afterValue: suggestedOwner,
    targetId: ci.id,
    targetName: ci.name,
    status: "pending",
    payload: {
      owner: suggestedOwner,
      previousOwner: ci.owner || "Unassigned",
    },
  };
}

export function buildCreateDQTaskProposal(
  ci: CIItem,
  issueType: DataQualityTask["issueType"] = "Stale Discovery"
): ActionProposalCardData {
  return {
    type: "action_proposal",
    proposalId: `act-dq-${ci.id}-${issueType.replace(/\s+/g, "").toLowerCase()}`,
    actionKind: "create_dq_task",
    title: `Open Data Quality task for ${ci.id}`,
    description: `Create remediation workflow task for ${ci.name}.`,
    fieldLabel: "DQ Queue",
    beforeValue: "No active AI remediation task",
    afterValue: `Pending · ${issueType} (High)`,
    targetId: ci.id,
    targetName: ci.name,
    status: "pending",
    payload: {
      ciId: ci.id,
      ciName: ci.name,
      ciClass: ci.ciClass,
      issueType,
      severity: "High",
      proposedFix: `Reconcile ${issueType.toLowerCase()} telemetry and confirm owner accountability on ${ci.name}.`,
    },
  };
}

export function buildReminderProposal(
  campaign: AttestationCampaign,
  ownerName: string,
  pendingCount: number
): ActionProposalCardData {
  const draftText = `Hi ${ownerName}, friendly reminder to complete attestation for ${pendingCount} pending CI(s) in ${campaign.name} (${campaign.id}) due ${formatDateOnly(campaign.dueDate)}.`;
  return {
    type: "action_proposal",
    proposalId: `act-remind-${campaign.id}-${ownerName.replace(/\s+/g, "_").toLowerCase()}`,
    actionKind: "draft_attestation_reminder",
    title: `Send attestation reminder to ${ownerName}`,
    description: draftText,
    fieldLabel: `Campaign ${campaign.id}`,
    beforeValue: `${pendingCount} pending CI(s) · Not reminded today`,
    afterValue: `Reminder sent to ${ownerName}`,
    targetId: campaign.id,
    targetName: campaign.name,
    status: "pending",
    payload: {
      campaignId: campaign.id,
      ownerName,
      pendingCount,
      draftText,
      previousRemindedAt: campaign.lastRemindedAt?.[ownerName],
    },
  };
}

export function collectSourceChips(cards: CopilotCard[]): CopilotSourceChip[] {
  const chips: CopilotSourceChip[] = [];
  const seen = new Set<string>();

  const push = (chip: CopilotSourceChip) => {
    const key = `${chip.kind}:${chip.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    chips.push(chip);
  };

  for (const card of cards) {
    if (card.type === "ci") {
      push({ kind: "ci", id: card.id, label: `${card.id} · ${card.name}`, href: card.href });
    } else if (card.type === "dependency") {
      push({ kind: "ci", id: card.ciId, label: `${card.ciId} · ${card.ciName}`, href: `/cis/${card.ciId}` });
    } else if (card.type === "blast_radius_graph") {
      push({ kind: "ci", id: card.centerId, label: `${card.centerId} · ${card.centerName}`, href: `/cis/${card.centerId}` });
    } else if (card.type === "task_list") {
      card.tasks.slice(0, 3).forEach((t) => {
        push({
          kind: "dq",
          id: t.id,
          label: `${t.id} (${t.ciId})`,
          href: `/data-quality?task=${encodeURIComponent(t.id)}`,
        });
      });
    } else if (card.type === "coverage_ring" && card.campaignId) {
      push({
        kind: "campaign",
        id: card.campaignId,
        label: `${card.campaignId}`,
        href: "/attestation-campaigns",
      });
    } else if (card.type === "action_proposal") {
      if (card.actionKind === "draft_attestation_reminder") {
        push({ kind: "campaign", id: card.targetId, label: card.targetId, href: "/attestation-campaigns" });
      } else {
        push({ kind: "ci", id: card.targetId, label: `${card.targetId} · ${card.targetName}`, href: `/cis/${card.targetId}` });
      }
    }
  }

  return chips.slice(0, 5);
}
