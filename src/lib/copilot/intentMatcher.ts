import { CMDB_KNOWLEDGE_BASE, findPartialKnowledgeMatches } from "./knowledge";
import type { CopilotContext } from "./types";

export type CopilotIntentId =
  | "greeting_help"
  | "attestation_overdue"
  | "attestation_reminder"
  | "attestation_summary"
  | "role_compare"
  | "rbac_action"
  | "rbac_sod"
  | "rbac_role_detail"
  | "rbac_matrix"
  | "ci_blast_radius"
  | "ci_topology_spof"
  | "ci_owner_dependency"
  | "dq_ci_issues"
  | "dq_most_issues"
  | "dq_who_fixes"
  | "dq_score_formula"
  | "dq_health_snapshot"
  | "dq_tasks"
  | "inventory_query"
  | "kb_how_to_create_ci"
  | "kb_relationship_types"
  | "kb_knowledge"
  | "plan_overview"
  | "plan_compare"
  | "plan_raise_request";

export interface NormalizedCopilotQuery {
  raw: string;
  cleaned: string;
  tokens: string[];
  canonicalTokens: string[];
  hasContextPronoun: boolean;
  isSelfPermissionCheck: boolean;
  isConceptQuestion: boolean;
  hasExplicitCIId: boolean;
}

export interface ScoredIntentMatch {
  id: CopilotIntentId;
  label: string;
  score: number;
  kbId?: string;
}

export const INTENT_MATCH_THRESHOLD = 4.5;

const SYNONYM_MAP: Record<string, string> = {
  // CI / configuration item / asset
  ci: "ci",
  cis: "ci",
  configuration: "configuration",
  config: "configuration",
  asset: "ci",
  assets: "ci",
  item: "ci",
  items: "ci",
  record: "ci",
  records: "ci",
  // Create
  create: "create",
  creating: "create",
  add: "create",
  adding: "create",
  new: "create",
  register: "create",
  registering: "create",
  onboard: "create",
  onboarding: "create",
  provision: "create",
  // Edit
  edit: "edit",
  editing: "edit",
  update: "edit",
  updating: "edit",
  modify: "edit",
  modifying: "edit",
  change: "edit",
  changing: "edit",
  patch: "edit",
  // Delete / Retire
  delete: "delete",
  deleting: "delete",
  remove: "delete",
  removing: "delete",
  retire: "delete",
  retiring: "delete",
  retirement: "delete",
  decommission: "delete",
  decommissioning: "delete",
  archive: "delete",
  // Approve
  approve: "approve",
  approving: "approve",
  approval: "approve",
  approvals: "approve",
  // Owner
  owner: "owner",
  owners: "owner",
  owns: "owner",
  owned: "owner",
  responsible: "owner",
  assigned: "owner",
  unowned: "ownerless",
  ownerless: "ownerless",
  unassigned: "ownerless",
  // Roles & Permissions
  role: "role",
  roles: "role",
  permission: "role",
  permissions: "role",
  access: "role",
  rbac: "role",
  privilege: "role",
  privileges: "role",
  rights: "role",
  allowed: "role",
  // Relationships
  depend: "relationship",
  depends: "relationship",
  depending: "relationship",
  dependency: "relationship",
  dependencies: "relationship",
  relationship: "relationship",
  relationships: "relationship",
  relation: "relationship",
  relations: "relationship",
  edge: "relationship",
  edges: "relationship",
  upstream: "relationship",
  downstream: "relationship",
  connects: "relationship",
  connected: "relationship",
  // Impact & SPOF
  impact: "impact",
  blast: "impact",
  radius: "impact",
  outage: "impact",
  propagate: "impact",
  propagation: "impact",
  spof: "spof",
  // Data Quality & Trust Score
  quality: "dq",
  dq: "dq",
  hygiene: "dq",
  task: "dq",
  tasks: "dq",
  defect: "dq",
  defects: "dq",
  issue: "dq",
  issues: "dq",
  remediation: "dq",
  fix: "dq",
  stale: "stale",
  trust: "trust_score",
  score: "trust_score",
  formula: "trust_score",
  calculated: "trust_score",
  calculate: "trust_score",
  calculation: "trust_score",
  // Inventory attributes
  class: "ci_class",
  classes: "ci_class",
  type: "ci_class",
  types: "ci_class",
  lifecycle: "lifecycle",
  status: "lifecycle",
  operational: "lifecycle",
  state: "lifecycle",
  states: "lifecycle",
  environment: "environment",
  environments: "environment",
  prod: "production",
  production: "production",
  staging: "staging",
  stage: "staging",
  dev: "development",
  development: "development",
  critical: "criticality",
  criticality: "criticality",
  tier: "criticality",
  orphan: "orphan",
  unlinked: "orphan",
  // Attestation
  attest: "attestation",
  attested: "attestation",
  attestation: "attestation",
  attestations: "attestation",
  attestor: "attestation",
  attestors: "attestation",
  campaign: "attestation",
  campaigns: "attestation",
  certify: "attestation",
  certification: "attestation",
  coverage: "attestation",
  remind: "remind",
  reminder: "remind",
  reminders: "remind",
};

const OUT_OF_SCOPE_TOPICS = [
  "weather",
  "forecast",
  "temperature",
  "rain",
  "joke",
  "funny",
  "recipe",
  "cook",
  "cooking",
  "dinner",
  "breakfast",
  "cricket",
  "football",
  "soccer",
  "movie",
  "movies",
  "song",
  "lyrics",
  "horoscope",
  "stock price",
  "bitcoin",
  "crypto",
];

/**
 * Normalizes user free-text input: lowercases, strips punctuation, expands CMDB synonyms,
 * and flags pronoun/self-check/conceptual phrasing.
 */
export function normalizeCopilotQuery(userText: string): NormalizedCopilotQuery {
  const raw = userText.trim();
  const lower = raw.toLowerCase();
  const hasExplicitCIId = /\bci-\d+\b/i.test(raw);

  // Preserve hyphenated CI IDs & compound terms nicely while stripping general punctuation
  const cleaned = lower
    .replace(/['"`?!.,;:()[\]{}]/g, " ")
    .replace(/\bconfiguration\s+items?\b/g, "configuration item")
    .replace(/\bdata\s+quality\b/g, "data_quality")
    .replace(/\bsingle\s+points?\s+of\s+failure\b/g, "spof")
    .replace(/\s+/g, " ")
    .trim();

  const rawTokens = cleaned ? cleaned.split(" ") : [];
  const tokens = rawTokens.filter(Boolean);

  const canonicalSet = new Set<string>();
  for (const tok of tokens) {
    if (tok === "data_quality") {
      canonicalSet.add("dq");
      canonicalSet.add("data_quality");
      continue;
    }
    canonicalSet.add(SYNONYM_MAP[tok] || tok);
  }
  if (cleaned.includes("configuration item")) {
    canonicalSet.add("ci");
  }
  if (cleaned.includes("business critical")) {
    canonicalSet.add("criticality");
  }

  const hasContextPronoun = /\b(this|it|its|current|viewing|selected)\b/i.test(lower);
  const isSelfPermissionCheck =
    /\b(can i|am i allowed|do i have|may i|my role|my permission|my access)\b/i.test(lower);
  const isConceptQuestion =
    /^(what is|what are|what does|define|explain|meaning of)\b/i.test(lower) ||
    /\b(mean|meaning|definition)\b/i.test(lower);

  return {
    raw,
    cleaned,
    tokens,
    canonicalTokens: Array.from(canonicalSet),
    hasContextPronoun,
    isSelfPermissionCheck,
    isConceptQuestion,
    hasExplicitCIId,
  };
}

export function isClearlyOutOfScope(norm: NormalizedCopilotQuery): boolean {
  const hasCmdbSignal = norm.canonicalTokens.some((t) =>
    [
      "ci",
      "cmdb",
      "create",
      "edit",
      "delete",
      "approve",
      "owner",
      "ownerless",
      "role",
      "relationship",
      "impact",
      "spof",
      "dq",
      "data_quality",
      "trust_score",
      "attestation",
      "ci_class",
      "lifecycle",
      "environment",
      "criticality",
      "ire",
      "reconcile",
      "reconciliation",
      "discovery",
      "sod",
      "csdm",
      "itil",
    ].includes(t)
  );
  if (hasCmdbSignal || norm.hasExplicitCIId) return false;

  return OUT_OF_SCOPE_TOPICS.some((topic) => norm.cleaned.includes(topic));
}

interface IntentRule {
  id: CopilotIntentId;
  label: string;
  kbId?: string;
  keywords: Array<[string, number]>;
  synonyms: Array<[string, number]>;
  phrases: Array<[string, number]>;
  dynamicScore?: (norm: NormalizedCopilotQuery, ctx: CopilotContext) => number;
}

const INTENT_RULES: IntentRule[] = [
  {
    id: "greeting_help",
    label: "What can ZenOps Copilot help me with?",
    keywords: [
      ["hi", 5.5],
      ["hello", 5.5],
      ["hey", 5.5],
      ["thanks", 5.5],
      ["thank", 5],
      ["help", 5],
      ["capabilities", 5.5],
    ],
    synonyms: [],
    phrases: [
      ["what can you do", 8],
      ["what do you do", 7.5],
      ["how can you help", 7.5],
      ["thank you", 6],
      ["good morning", 5.5],
      ["good afternoon", 5.5],
    ],
  },
  {
    id: "attestation_reminder",
    label: "Draft reminder for overdue attestors",
    keywords: [
      ["remind", 5],
      ["reminder", 5],
      ["draft", 4],
    ],
    synonyms: [
      ["attestation", 3],
      ["remind", 5],
    ],
    phrases: [
      ["draft reminder", 8],
      ["send reminder", 7.5],
      ["attestation reminder", 8],
    ],
    dynamicScore: (norm, ctx) =>
      ctx.pageKey === "attestation-campaigns" && norm.canonicalTokens.includes("remind") ? 2 : 0,
  },
  {
    id: "attestation_overdue",
    label: "Which attestors are overdue?",
    keywords: [
      ["overdue", 4.5],
      ["attestor", 5],
      ["attestors", 5],
    ],
    synonyms: [["attestation", 3.5]],
    phrases: [
      ["attestors are overdue", 8],
      ["overdue attestors", 8],
      ["overdue attestation", 7],
    ],
    dynamicScore: (norm, ctx) =>
      ctx.pageKey === "attestation-campaigns" && norm.tokens.includes("overdue") ? 2.5 : 0,
  },
  {
    id: "attestation_summary",
    label: "Show campaign health summary",
    keywords: [
      ["attest", 4.5],
      ["attestation", 5],
      ["campaign", 5],
      ["campaigns", 5],
      ["coverage", 4.5],
      ["certify", 4.5],
      ["certification", 4.5],
    ],
    synonyms: [["attestation", 4.5]],
    phrases: [
      ["campaign health", 7.5],
      ["attestation summary", 7.5],
      ["attestation coverage", 7.5],
    ],
  },
  {
    id: "role_compare",
    label: "Compare Admin vs Viewer roles",
    keywords: [
      ["compare", 5.5],
      ["versus", 5.5],
      ["vs", 5],
      ["difference", 4.5],
    ],
    synonyms: [["role", 2.5]],
    phrases: [
      ["difference between", 4.5],
      ["compare admin", 7.5],
      ["compare cmdb", 7],
    ],
    dynamicScore: (norm) => {
      if (norm.cleaned.includes("asset")) return -5;
      return 0;
    },
  },
  {
    id: "rbac_action",
    label: "Who can create, edit, or delete a CI?",
    keywords: [
      ["who", 2.5],
      ["allowed", 3],
      ["permission", 3],
      ["permissions", 3],
      ["rule", 2],
      ["rules", 2],
    ],
    synonyms: [
      ["create", 2.5],
      ["edit", 2.5],
      ["delete", 2.5],
      ["approve", 2.5],
      ["role", 2.5],
      ["ci", 1.5],
    ],
    phrases: [
      ["who can create", 8.5],
      ["who can add", 8],
      ["who can edit", 8.5],
      ["who can update", 8],
      ["who can modify", 8],
      ["who can delete", 8.5],
      ["who can remove", 8],
      ["who can retire", 8.5],
      ["who can approve", 8.5],
      ["can i create", 8.5],
      ["can i add", 8],
      ["can i edit", 8.5],
      ["can i update", 8],
      ["can i delete", 8.5],
      ["can i remove", 8],
      ["can i retire", 8.5],
      ["can i approve", 8.5],
      ["am i allowed", 7.5],
    ],
    dynamicScore: (norm) => {
      let bonus = 0;
      if (norm.isSelfPermissionCheck) bonus += 3.5;
      if (
        norm.tokens.includes("who") &&
        (norm.canonicalTokens.includes("create") ||
          norm.canonicalTokens.includes("edit") ||
          norm.canonicalTokens.includes("delete") ||
          norm.canonicalTokens.includes("approve"))
      ) {
        bonus += 4;
      }
      if (norm.tokens.includes("how")) bonus -= 3.5;
      return bonus;
    },
  },
  {
    id: "rbac_sod",
    label: "Explain Separation of Duties (SoD) rules",
    keywords: [
      ["sod", 7],
      ["separation", 5],
      ["duties", 4],
      ["four-eyes", 5.5],
      ["custody", 4.5],
    ],
    synonyms: [["role", 1.5]],
    phrases: [
      ["separation of duties", 8.5],
      ["sod rules", 8.5],
      ["four eyes", 7.5],
    ],
  },
  {
    id: "rbac_role_detail",
    label: "Inspect a specific CMDB role",
    keywords: [
      ["steward", 3.5],
      ["auditor", 3.5],
      ["executive", 3.5],
      ["administrator", 3.5],
      ["manager", 3],
      ["viewer", 3],
    ],
    synonyms: [["role", 2.5]],
    phrases: [
      ["tell me about", 4.5],
      ["role details", 6],
    ],
    dynamicScore: (norm) => {
      if (norm.cleaned.includes("compare") || norm.cleaned.includes(" vs ") || norm.cleaned.includes("difference")) {
        return -5;
      }
      return 0;
    },
  },
  {
    id: "rbac_matrix",
    label: "Show RBAC permission matrix",
    keywords: [
      ["matrix", 6.5],
      ["rbac", 5.5],
      ["roles", 4.5],
      ["role", 4],
      ["permissions", 4.5],
      ["access", 3],
    ],
    synonyms: [["role", 3.5]],
    phrases: [
      ["permission matrix", 8.5],
      ["rbac matrix", 8.5],
      ["role permissions", 7],
    ],
  },
  {
    id: "kb_how_to_create_ci",
    label: "How do I add or create a new CI?",
    kbId: "how_to_create_ci",
    keywords: [
      ["how", 3],
      ["steps", 4],
      ["mandatory", 4.5],
      ["required", 4],
      ["fields", 4],
      ["guide", 3.5],
    ],
    synonyms: [
      ["create", 3.5],
      ["ci", 2.5],
    ],
    phrases: [
      ["how do i add", 8.5],
      ["how do i create", 8.5],
      ["how to add", 8.5],
      ["how to create", 8.5],
      ["add a new ci", 8],
      ["create a new ci", 8],
      ["create a ci", 7.5],
      ["onboard a ci", 7.5],
      ["mandatory fields", 7.5],
    ],
    dynamicScore: (norm) => {
      if (norm.isSelfPermissionCheck || norm.tokens[0] === "who") return -4;
      return 0;
    },
  },
  {
    id: "kb_relationship_types",
    label: "What are the CI relationship types?",
    kbId: "ci_relationship_types",
    keywords: [
      ["types", 3],
      ["kinds", 2.5],
      ["depends", 2.5],
      ["runs", 2.5],
      ["hosted", 2.5],
      ["connects", 2.5],
    ],
    synonyms: [
      ["relationship", 3.5],
      ["ci_class", 2],
    ],
    phrases: [
      ["relationship types", 9.5],
      ["types of relationships", 9],
      ["ci relationship types", 9.5],
      ["depends on", 4.5],
      ["runs on", 4.5],
      ["hosted on", 4.5],
      ["connects to", 4.5],
    ],
  },
  {
    id: "ci_topology_spof",
    label: "Show single points of failure and top dependencies",
    keywords: [
      ["spof", 7.5],
      ["spofs", 7.5],
      ["single", 3],
      ["most", 2.5],
      ["interconnected", 5],
      ["hub", 4],
    ],
    synonyms: [
      ["spof", 7],
      ["relationship", 2.5],
    ],
    phrases: [
      ["single point of failure", 9],
      ["single points of failure", 9],
      ["most dependencies", 8.5],
      ["explain this graph", 9],
      ["explain graph", 8],
    ],
  },
  {
    id: "ci_blast_radius",
    label: "Analyze blast radius and outage impact",
    keywords: [
      ["blast", 4.5],
      ["radius", 4.5],
      ["impact", 4.5],
      ["outage", 5],
      ["propagate", 4.5],
      ["mean", 2.5],
      ["fails", 5],
      ["breaks", 4.5],
    ],
    synonyms: [
      ["impact", 4],
      ["ci", 1.5],
    ],
    phrases: [
      ["blast radius", 7.5],
      ["impact analysis", 7.5],
      ["goes down", 7],
      ["what breaks", 8],
      ["what does blast radius mean", 8.5],
      ["what is blast radius", 8],
    ],
    dynamicScore: (norm, ctx) =>
      ctx.pageKey === "ci-360" && norm.hasContextPronoun && norm.canonicalTokens.includes("impact")
        ? 3
        : 0,
  },
  {
    id: "dq_ci_issues",
    label: "Show Data Quality issues for this CI",
    keywords: [
      ["issues", 3],
      ["defects", 3],
      ["tasks", 2.5],
    ],
    synonyms: [["dq", 3]],
    phrases: [
      ["data quality issues does", 7.5],
      ["issues does", 6.5],
      ["its data quality", 7.5],
      ["data quality issues on", 7],
    ],
    dynamicScore: (norm, ctx) => {
      if (norm.cleaned.includes("most issues")) return -6;
      if (norm.hasExplicitCIId && norm.canonicalTokens.includes("dq")) return 5;
      if ((ctx.pageKey === "ci-360" || ctx.pageKey === "ci-edit") && norm.hasContextPronoun && norm.canonicalTokens.includes("dq")) {
        return 5.5;
      }
      return -2;
    },
  },
  {
    id: "dq_most_issues",
    label: "Which CIs have the most Data Quality issues?",
    keywords: [
      ["most", 3.5],
      ["top", 2],
      ["worst", 3.5],
      ["offenders", 4.5],
    ],
    synonyms: [
      ["dq", 3],
      ["ci", 2],
    ],
    phrases: [
      ["most issues", 8.5],
      ["most data quality", 8.5],
      ["worst quality", 7.5],
    ],
  },
  {
    id: "dq_who_fixes",
    label: "Who should fix Data Quality tasks?",
    keywords: [
      ["who", 3],
      ["fix", 3.5],
      ["remediate", 4],
    ],
    synonyms: [["dq", 2.5]],
    phrases: [
      ["who should fix", 8.5],
      ["fix these", 7.5],
      ["how to fix", 6],
    ],
  },
  {
    id: "dq_score_formula",
    label: "How is Data Quality / Trust Score calculated?",
    kbId: "data_quality_score_calc",
    keywords: [
      ["calculated", 4.5],
      ["calculate", 4.5],
      ["computed", 4.5],
      ["formula", 5],
      ["weights", 4.5],
      ["trust", 4],
      ["score", 4],
      ["pillars", 4.5],
    ],
    synonyms: [
      ["trust_score", 4.5],
      ["dq", 2.5],
    ],
    phrases: [
      ["data quality score", 8.5],
      ["trust score", 7.5],
      ["how is data quality score calculated", 9.5],
      ["how is trust score calculated", 9.5],
      ["score calculated", 8.5],
    ],
  },
  {
    id: "dq_health_snapshot",
    label: "Summarize today's CMDB health",
    keywords: [
      ["health", 5.5],
      ["attention", 5.5],
      ["summary", 3],
      ["snapshot", 4],
      ["today", 3],
    ],
    synonyms: [["dq", 2]],
    phrases: [
      ["cmdb health", 8.5],
      ["needs my attention", 8.5],
      ["health snapshot", 7.5],
    ],
  },
  {
    id: "dq_tasks",
    label: "Summarize pending Data Quality tasks",
    keywords: [
      ["overdue", 3.5],
      ["pending", 3.5],
      ["hygiene", 4.5],
      ["remediation", 4.5],
      ["data_quality", 4.5],
    ],
    synonyms: [["dq", 4]],
    phrases: [
      ["data quality", 6],
      ["pending tasks", 7],
      ["tasks are overdue", 7.5],
    ],
    dynamicScore: (norm, ctx) =>
      ctx.pageKey === "data-quality" && norm.canonicalTokens.includes("dq") ? 1.5 : 0,
  },
  {
    id: "inventory_query",
    label: "Filter or count CIs by owner, environment, criticality, or class",
    keywords: [
      ["which", 2.5],
      ["list", 3],
      ["count", 4],
      ["many", 3.5],
      ["production", 3.5],
      ["staging", 3.5],
      ["development", 3.5],
      ["stale", 4],
      ["orphan", 4.5],
      ["unlinked", 4.5],
    ],
    synonyms: [
      ["ownerless", 5.5],
      ["production", 3],
      ["staging", 3],
      ["development", 3],
      ["criticality", 3.5],
      ["ci_class", 2.5],
      ["lifecycle", 2.5],
      ["stale", 3.5],
      ["orphan", 4],
      ["ci", 2],
    ],
    phrases: [
      ["no owner", 8.5],
      ["without owner", 8.5],
      ["missing owner", 8.5],
      ["without an owner", 8.5],
      ["no relationships", 8.5],
      ["without relationships", 8.5],
      ["which production cis", 8.5],
      ["production cis are critical", 9],
      ["business-critical cis", 8.5],
      ["business critical cis", 8.5],
      ["how many cis", 7.5],
      ["how many servers", 7.5],
      ["how many databases", 7.5],
      ["cis by class", 7.5],
      ["cis by status", 7.5],
      ["cis by environment", 7.5],
      ["stale cis", 7.5],
    ],
    dynamicScore: (norm) => {
      if (norm.isConceptQuestion && !norm.cleaned.includes("which")) return -3;
      return 0;
    },
  },
  {
    id: "ci_owner_dependency",
    label: "Check CI owner and dependencies",
    keywords: [
      ["owns", 5],
      ["owner", 4.5],
      ["upstream", 4],
      ["downstream", 4],
    ],
    synonyms: [
      ["owner", 4],
      ["relationship", 3.5],
      ["ci", 1.5],
    ],
    phrases: [
      ["who owns", 8.5],
      ["owns this", 8],
      ["depends on it", 8],
      ["depend on", 7],
      ["dependencies of", 8],
      ["show dependencies", 8],
    ],
    dynamicScore: (norm, ctx) => {
      let bonus = 0;
      if (norm.hasExplicitCIId) bonus += 4;
      if (
        (ctx.pageKey === "ci-360" || ctx.pageKey === "ci-edit") &&
        norm.hasContextPronoun &&
        (norm.canonicalTokens.includes("owner") || norm.canonicalTokens.includes("relationship"))
      ) {
        bonus += 3.5;
      }
      if (norm.cleaned.includes("relationship types")) bonus -= 6;
      if (norm.cleaned.includes("no owner") || norm.cleaned.includes("without owner") || norm.cleaned.includes("missing owner")) {
        bonus -= 5;
      }
      if (norm.cleaned.includes("no relationships") || norm.cleaned.includes("without relationships")) {
        bonus -= 5;
      }
      return bonus;
    },
  },
  {
    id: "plan_overview",
    label: "What is included in my current plan?",
    keywords: [
      ["plan", 4.5],
      ["plans", 3.5],
      ["subscription", 4.5],
      ["tier", 3.5],
      ["entitlement", 4.5],
      ["entitlements", 4.5],
      ["limit", 4],
      ["limits", 4],
      ["quota", 4],
      ["included", 3.5],
      ["usage", 3],
      ["addon", 3.5],
      ["addons", 3.5],
      ["pricing", 3.5],
    ],
    synonyms: [],
    phrases: [
      ["current plan", 8.5],
      ["my plan", 7.5],
      ["included in my", 8],
      ["plan limits", 8],
      ["ci usage", 7],
      ["ci limit", 7],
    ],
    dynamicScore: (_norm, ctx) => (ctx.pageKey === "plan-addons" ? 2.5 : 0),
  },
  {
    id: "plan_compare",
    label: "Compare Small, Mid-level, and Enterprise plans",
    keywords: [
      ["compare", 4],
      ["upgrade", 3.5],
      ["small", 2.5],
      ["mid", 2.5],
      ["enterprise", 2.5],
      ["pricing", 3.5],
      ["price", 3.5],
      ["addon", 4],
      ["addons", 4],
      ["available", 2.5],
    ],
    synonyms: [],
    phrases: [
      ["compare small", 9],
      ["compare plans", 8.5],
      ["what add-ons", 8.5],
      ["upgrades are available", 8.5],
      ["add-ons or upgrades", 8.5],
      ["small vs", 8],
      ["mid vs", 8],
    ],
    dynamicScore: (_norm, ctx) => (ctx.pageKey === "plan-addons" ? 2 : 0),
  },
  {
    id: "plan_raise_request",
    label: "Request a new feature or plan upgrade",
    keywords: [
      ["request", 4.5],
      ["raise", 4],
      ["submit", 3.5],
      ["custom", 3.5],
      ["customization", 4.5],
      ["feature", 3.5],
      ["upgrade", 3.5],
      ["addon", 3],
      ["unlock", 3.5],
    ],
    synonyms: [],
    phrases: [
      ["raise a request", 9.5],
      ["raise request", 9],
      ["request a feature", 9.5],
      ["request feature", 9],
      ["request a new feature", 10],
      ["plan upgrade", 8],
      ["custom development", 9],
      ["request an add-on", 9],
      ["request add-on", 9],
    ],
    dynamicScore: (_norm, ctx) => (ctx.pageKey === "plan-addons" ? 2.5 : 0),
  },
];

// Dynamically append static Knowledge Base concept rules so all KB topics participate in unified scoring
const KB_INTENT_RULES: IntentRule[] = CMDB_KNOWLEDGE_BASE.filter(
  (e) => e.id !== "how_to_create_ci" && e.id !== "ci_relationship_types" && e.id !== "data_quality_score_calc"
).map((entry) => ({
  id: "kb_knowledge",
  kbId: entry.id,
  label: entry.question,
  keywords: entry.keywords.map((kw) => [kw, 2.2]),
  synonyms: entry.synonyms.map((syn) => [syn, 1.5]),
  phrases: entry.phrases.map((ph) => [ph, 8.5]),
  dynamicScore: (norm) => (norm.isConceptQuestion ? 1.5 : 0),
}));

const ALL_SCORED_RULES: IntentRule[] = [...INTENT_RULES, ...KB_INTENT_RULES];

/**
 * Scores every intent + knowledge entry against the normalized query using keywords,
 * expanded synonyms, exact phrase boosts, and current page context.
 */
export function scoreCopilotIntents(
  norm: NormalizedCopilotQuery,
  context: CopilotContext
): ScoredIntentMatch[] {
  const tokenSet = new Set(norm.tokens);
  const canonicalSet = new Set(norm.canonicalTokens);
  const scored: ScoredIntentMatch[] = [];

  for (const rule of ALL_SCORED_RULES) {
    let score = 0;

    for (const [kw, w] of rule.keywords) {
      if (tokenSet.has(kw)) {
        score += w;
      }
    }

    for (const [syn, w] of rule.synonyms) {
      if (canonicalSet.has(syn)) {
        score += w;
      }
    }

    for (const [phrase, w] of rule.phrases) {
      if (norm.cleaned.includes(phrase)) {
        score += w;
      }
    }

    if (rule.dynamicScore) {
      score += rule.dynamicScore(norm, context);
    }

    if (score > 0) {
      scored.push({
        id: rule.id,
        label: rule.label,
        score: Number(score.toFixed(2)),
        kbId: rule.kbId,
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score);
}

/**
 * Extracts up to 2 related follow-up labels from top runner-up scored intents.
 */
export function getRunnerUpFollowUps(
  ranked: ScoredIntentMatch[],
  primary: ScoredIntentMatch
): string[] {
  const result: string[] = [];
  for (const item of ranked) {
    if (item.id === primary.id && item.kbId === primary.kbId) continue;
    if (!result.includes(item.label)) {
      result.push(item.label);
    }
    if (result.length >= 2) break;
  }
  return result;
}

/**
 * Finds the 3 closest intent/knowledge prompts for smart "Did you mean...?" fallbacks.
 */
export function getClosestIntentSuggestions(
  norm: NormalizedCopilotQuery,
  ranked: ScoredIntentMatch[],
  fallbackPool: string[]
): { suggestions: string[]; partialAnswer?: string } {
  const picked: string[] = [];
  for (const item of ranked) {
    if (!picked.includes(item.label)) picked.push(item.label);
    if (picked.length >= 3) break;
  }

  const partialKb = findPartialKnowledgeMatches(norm.tokens, 3);
  for (const entry of partialKb) {
    if (!picked.includes(entry.question)) picked.push(entry.question);
    if (picked.length >= 3) break;
  }

  for (const q of fallbackPool) {
    if (!picked.includes(q)) picked.push(q);
    if (picked.length >= 5) break;
  }

  const partialAnswer =
    partialKb.length > 0
      ? `Related CMDB topic (**${partialKb[0].title}**): ${partialKb[0].answer.split("\n")[0]}`
      : undefined;

  return {
    suggestions: picked.slice(0, 5),
    partialAnswer,
  };
}
