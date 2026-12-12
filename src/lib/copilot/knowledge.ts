export interface CMDBKnowledgeEntry {
  id: string;
  title: string;
  question: string;
  keywords: string[];
  synonyms: string[];
  phrases: string[];
  answer: string;
  followUps: string[];
}

/**
 * Static CMDB, ITIL v4 & ZenOps platform knowledge base.
 * Used by the scoring intent matcher for conceptual, workflow, and governance Q&A.
 */
export const CMDB_KNOWLEDGE_BASE: CMDBKnowledgeEntry[] = [
  {
    id: "what_is_cmdb",
    title: "Configuration Management Database (CMDB)",
    question: "What is a CMDB?",
    keywords: ["cmdb", "configuration", "management", "database", "purpose", "overview"],
    synonyms: ["cmdb", "ci"],
    phrases: [
      "what is a cmdb",
      "what is cmdb",
      "define cmdb",
      "explain cmdb",
      "purpose of cmdb",
      "meaning of cmdb",
    ],
    answer:
      "A **CMDB (Configuration Management Database)** is a central system of record storing **Configuration Items (CIs)** and the architectural **relationships** between them.\n\n" +
      "- **Core Purpose**: Provides end-to-end visibility from infrastructure and applications up to revenue-bearing **Business Services**.\n" +
      "- **Key Capabilities in ZenOps**: Multi-source ingestion & **IRE reconciliation**, dependency **blast radius** modeling, weighted **Trust & Data Quality** governance, owner **attestation campaigns**, and strict **RBAC / Four-Eyes** controls.",
    followUps: [
      "What is a Configuration Item (CI)?",
      "What are CI relationship types?",
      "How does ZenOps reconciliation work?",
    ],
  },
  {
    id: "what_is_ci",
    title: "Configuration Item (CI)",
    question: "What is a Configuration Item (CI)?",
    keywords: ["configuration", "item", "ci", "asset", "entity", "record", "attributes"],
    synonyms: ["ci"],
    phrases: [
      "what is a ci",
      "what is configuration item",
      "what is a configuration item",
      "define configuration item",
      "explain configuration item",
    ],
    answer:
      "A **Configuration Item (CI)** is any managed component required to deliver an IT service — from servers, databases, containers, and network switches to applications, cloud resources, and Tier 0 Business Services.\n\n" +
      "- **Identity**: Uniquely tracked via **Identification Keys** (`fqdn`, `ipAddress`, `macAddress`, `serialNumber`, `cloudResourceId`, `uuid`).\n" +
      "- **Accountability**: Tracks `owner`, `supportGroup`, `environment`, `businessCriticality`, `location`, `lifecycleStatus`, and weighted `trustScore`.",
    followUps: [
      "What CI classes exist in ZenOps?",
      "How do I add a new CI?",
      "What is a CMDB?",
    ],
  },
  {
    id: "cmdb_vs_itam",
    title: "CMDB vs IT Asset Management (ITAM)",
    question: "What is the difference between a CMDB and Asset Management?",
    keywords: ["asset", "itam", "management", "difference", "vs", "financial", "procurement"],
    synonyms: ["ci", "cmdb"],
    phrases: [
      "cmdb vs asset",
      "asset management",
      "difference between cmdb and asset",
      "itam vs cmdb",
    ],
    answer:
      "While **IT Asset Management (ITAM)** focuses on the financial, contractual, and procurement lifecycle of owned hardware/software, a **CMDB** focuses on operational state, service dependencies, and change risk:\n\n" +
      "- **ITAM Lens**: Purchase orders, depreciation, warranties, cost centers, vendor contracts, license counts.\n" +
      "- **CMDB Lens**: Live dependencies (`Depends on`, `Runs on`), incident root cause, **blast radius**, compliance flags, and operational health.",
    followUps: [
      "What is a CMDB?",
      "What does blast radius mean?",
      "What are CI lifecycle states?",
    ],
  },
  {
    id: "itil_v4_config",
    title: "ITIL v4 Service Configuration Management",
    question: "How does ITIL v4 Service Configuration Management work?",
    keywords: ["itil", "itilv4", "v4", "service", "configuration", "governance", "practice"],
    synonyms: ["cmdb", "ci"],
    phrases: [
      "itil",
      "itil v4",
      "service configuration management",
      "itil configuration",
    ],
    answer:
      "Under **ITIL v4**, the **Service Configuration Management** practice ensures accurate, reliable information on the configuration of services and the CIs supporting them is available when and where needed:\n\n" +
      "- **Identify & Control**: Define CI classes, identification rules, and Four-Eyes change approvals.\n" +
      "- **Status Accounting**: Maintain lifecycle states, operational status, and immutable audit trails.\n" +
      "- **Verify & Audit**: Run automated Data Quality checks and periodic **Owner Attestation Campaigns**.",
    followUps: [
      "What is CSDM service mapping?",
      "Explain CMDB baseline and reconciliation",
      "Show campaign health summary",
    ],
  },
  {
    id: "how_to_create_ci",
    title: "How to Create a Configuration Item (CI)",
    question: "How do I add or create a new CI?",
    keywords: ["create", "add", "new", "register", "onboard", "step", "mandatory", "required", "form", "bulk"],
    synonyms: ["create", "ci", "owner"],
    phrases: [
      "how to create",
      "how do i add",
      "how do i create",
      "add a new ci",
      "create a ci",
      "create configuration item",
      "onboard a ci",
      "mandatory fields",
      "required fields",
    ],
    answer:
      "Follow these steps to register a new Configuration Item in ZenOps:\n\n" +
      "1. Open **Configuration Items** (`/cis`) and click **Create CI** (or go directly to `/cis/new`), or switch to **Bulk Upload** for CSV/XLSX/JSON/YAML imports.\n" +
      "2. Choose the **CI Class** (`Application`, `Database`, `Server/VM`, `Cloud Resource`, `Network Device`, `Security Devices`, `Container/Pod`, or `Business Service`).\n" +
      "3. Enter **mandatory fields**: **CI Name** (always required), plus **Technical Owner** and **Support Group** (strictly required before saving any live `Operational` or `In Use` CI).\n" +
      "4. Set **Environment** (`Production`, `Staging`, `QA`, `Test`, `Development`, `DR`), **Business Criticality** (`Tier 1`–`Tier 4`), **Master Location**, and **Identification Keys** (`FQDN`, `IP`, `MAC`, `Serial`).\n" +
      "5. Click **Create CI** — ZenOps runs **IRE reconciliation** automatically, computes your Trust Score, and lets you map **Relationships** under `/relationships`.",
    followUps: [
      "Who can create a configuration item?",
      "What CI classes exist in ZenOps?",
      "What are CI relationship types?",
    ],
  },
  {
    id: "ci_classes_types",
    title: "CMDB CI Classes & Taxonomy",
    question: "What CI classes and types exist?",
    keywords: ["class", "classes", "type", "types", "schema", "hierarchy", "taxonomy", "inheritance"],
    synonyms: ["ci_class", "ci"],
    phrases: [
      "ci classes",
      "ci types",
      "types of cis",
      "class hierarchy",
      "what classes",
    ],
    answer:
      "ZenOps models infrastructure and services across a ServiceNow-style class hierarchy rooted at `cmdb_ci` (inspectable under `/settings/classes`):\n\n" +
      "- **Tier 0 Services**: `Business Service`, `Service Offering`\n" +
      "- **Tier 1 Applications**: `Application`, `SaaS Subscription`\n" +
      "- **Tier 2 Compute**: `Server/VM`, `Container/Pod`, `Cloud Resource`\n" +
      "- **Tier 3 Data**: `Database` (plus storage/backup vaults)\n" +
      "- **Tier 4 Network & Security**: `Network Device` (switches, routers, load balancers) and `Security Devices` (firewalls, WAFs, IDS/IPS)",
    followUps: [
      "How many CIs are in each class?",
      "What is CSDM service mapping?",
      "What are CI relationship types?",
    ],
  },
  {
    id: "ci_lifecycle_states",
    title: "CI Lifecycle & Operational States",
    question: "What are CI lifecycle and operational states?",
    keywords: ["lifecycle", "operational", "status", "state", "states", "retired", "in use", "degraded", "offline"],
    synonyms: ["lifecycle", "ci"],
    phrases: [
      "lifecycle state",
      "lifecycle states",
      "operational status",
      "ci status",
      "ci states",
    ],
    answer:
      "ZenOps separates administrative **Lifecycle Status** from live runtime **Operational Status**:\n\n" +
      "- **Lifecycle Status**: `Planned / In Build` -> `In Use` -> `Under Maintenance` -> `Retire Requested` -> `Retired` -> `Disposed` (Production retirements require **Four-Eyes** dual approval).\n" +
      "- **Operational Status**: `Operational`, `Degraded`, `Maintenance`, `Offline`, `Non-operational`.",
    followUps: [
      "Show CIs by status",
      "Can I delete or retire a CI?",
      "What is a Configuration Item (CI)?",
    ],
  },
  {
    id: "ci_relationship_types",
    title: "CI Relationship Types",
    question: "What are the CI relationship types?",
    keywords: ["relationship", "relationships", "edge", "edges", "depends on", "runs on", "hosted on", "connects to", "contains", "provides to"],
    synonyms: ["relationship", "ci"],
    phrases: [
      "relationship types",
      "ci relationship types",
      "types of relationships",
      "depends on",
      "runs on",
      "hosted on",
      "connects to",
    ],
    answer:
      "ZenOps topology maps CIs using normalized directional dependency edges in `/relationships`:\n\n" +
      "- **`Depends on` / `Runs on` / `Hosted on` / `Managed by`**: Source (Parent) depends on Target (Child) — e.g., *App Runs on Server* or *DB Hosted on VPC*.\n" +
      "- **`Contains` / `Provides to`**: Reversed structural dependency — *VPC Contains Subnet* means *Subnet* relies on *VPC*.\n" +
      "- **`Connects to`**: Bidirectional network peer link (permitted between routers/switches without triggering false cycles).\n" +
      "- **Edge Status**: Only **`active`** edges count toward Blast Radius & SPOF detection; `pending-review` (discovered AI) and `stale` (>30d) edges are excluded until approved.",
    followUps: [
      "What does blast radius mean?",
      "Which CI has the most dependencies?",
      "Show single points of failure",
    ],
  },
  {
    id: "ci_criticality_and_env",
    title: "Business Criticality & Environments",
    question: "What are Business Criticality tiers and Environments?",
    keywords: ["critical", "criticality", "tier", "environment", "production", "staging", "dev", "development", "qa", "dr"],
    synonyms: ["criticality", "environment", "ci"],
    phrases: [
      "business criticality",
      "criticality tiers",
      "what environments",
      "production vs staging",
      "tier 1",
    ],
    answer:
      "ZenOps classifies blast risk and governance strictness using **Business Criticality** and **Environment**:\n\n" +
      "- **Business Criticality**: `Tier 1 - Mission Critical` (highest revenue exposure; triggers Steward review during attestation), `Tier 2 - Business Critical`, `Tier 3 - Operational`, `Tier 4 - Administrative`.\n" +
      "- **Environments**: `Production` (enforces Four-Eyes approval for merges/retires & strict CR tracking), `Staging`, `QA`, `Test`, `Development`, `DR`.",
    followUps: [
      "Which production CIs are critical?",
      "What does blast radius mean?",
      "Explain SoD rules",
    ],
  },
  {
    id: "impact_blast_radius",
    title: "Impact Analysis & Blast Radius",
    question: "What does blast radius mean?",
    keywords: ["blast", "radius", "impact", "analysis", "upstream", "downstream", "spof", "revenue", "exposure"],
    synonyms: ["impact", "relationship"],
    phrases: [
      "what does blast radius mean",
      "what is blast radius",
      "explain blast radius",
      "what is impact analysis",
      "how is blast radius calculated",
    ],
    answer:
      "**Blast Radius** measures the upstream cascade impact across active CMDB dependencies if a CI fails:\n\n" +
      "- **Upstream BFS (U1 / U2 / U3...)**: Walks outward from the failed CI through dependents up to **Tier 0 Business Services** (`computeImpactAnalysis`).\n" +
      "- **Blast Radius Score (0–100)**: Scales with affected Tier 0 services (`min(100, 34 * Tier0Count)`) — classified as **Severe (>=75)**, **High (>=40)**, **Moderate (>0)**, or **Low (0)**.\n" +
      "- **Revenue at Risk**: Sums hourly revenue exposure of impacted Business Services in your active display currency, alongside **SPOF detection** (sole active providers whose failure hits Tier 0).",
    followUps: [
      "Show single points of failure",
      "What is the blast radius of the top CI?",
      "What are CI relationship types?",
    ],
  },
  {
    id: "data_quality_score_calc",
    title: "Data Quality & Trust Score Calculation",
    question: "How is the Data Quality / Trust Score calculated?",
    keywords: ["data quality", "trust", "score", "calculated", "calculate", "formula", "weights", "pillar", "pillars"],
    synonyms: ["trust_score", "dq"],
    phrases: [
      "how is data quality score calculated",
      "how is trust score calculated",
      "trust score formula",
      "data quality score",
      "what is data quality",
      "what is a baseline",
    ],
    answer:
      "Every CI maintains a **0–100% Trust Score** combining **5 weighted governance pillars** configurable under `/settings/trust-score` (must sum to 100%):\n\n" +
      "- **Telemetry Freshness (default 30%)**: Recency of `lastDiscovered` / `lastVerified` scans (flags `Stale Discovery` after 14 days).\n" +
      "- **Attribute Completeness (default 25%)**: Presence of required fields, OS/specs, and valid active Master Location.\n" +
      "- **Identifier Consistency & IRE (default 20%)**: Clean `identificationKeys` with zero multi-source conflicts or duplicate suspects.\n" +
      "- **Topology & Relationship Mapping (default 15%)**: Active upstream/downstream links in `/relationships`.\n" +
      "- **Ownership Designation (default 10%)**: Assigned technical `owner` and `supportGroup` (unassigned live CIs are capped at 55% trust).",
    followUps: [
      "Summarize today's CMDB health",
      "Summarize pending Data Quality tasks",
      "Which CIs have the most issues?",
    ],
  },
  {
    id: "reconciliation_discovery",
    title: "Discovery, Baseline & IRE Reconciliation",
    question: "How do Discovery and IRE Reconciliation work?",
    keywords: ["reconcile", "reconciliation", "ire", "discovery", "baseline", "duplicate", "staging", "connector", "precedence"],
    synonyms: ["dq"],
    phrases: [
      "reconciliation work",
      "what is reconciliation",
      "what is ire",
      "identification and reconciliation",
      "what is discovery",
      "cmdb baseline",
    ],
    answer:
      "ZenOps prevents duplicate or overwritten records using a 5-stage **Discovery & IRE Reconciliation** pipeline (`/discovery-sources`, `/staging`, `/reconciliation-rules`, `/ire-console`):\n\n" +
      "1. **Ingestion**: Cloud, Kubernetes, Agent, and CSV/JSON feeds land in Raw Staging.\n" +
      "2. **Identification (IRE)**: Incoming payloads match existing CIs via priority-ordered keys (`macAddress` -> `serialNumber` -> `fqdn` / `ipAddress` -> `cloudResourceId` -> `name`).\n" +
      "3. **Source Precedence**: Authoritative source rankings decide attribute winners; lower-trust overrides open **Attribute Conflict** or **Duplicate Suspect** tasks instead of silently corrupting your **CMDB baseline**.",
    followUps: [
      "Summarize pending Data Quality tasks",
      "What is a Configuration Item (CI)?",
      "Who can edit reconciliation rules?",
    ],
  },
  {
    id: "csdm_service_mapping",
    title: "CSDM-Style Service Mapping",
    question: "What is CSDM-style service mapping?",
    keywords: ["csdm", "service", "mapping", "business service", "tier 0", "architecture", "layers"],
    synonyms: ["relationship", "ci"],
    phrases: [
      "service mapping",
      "csdm",
      "tier 0",
      "business service mapping",
    ],
    answer:
      "ZenOps organizes CIs into a 5-tier **CSDM-style Service Mapping** stack visible on `/relationships` and `/services`:\n\n" +
      "- **Tier 0**: **Business Services** & **Service Offerings** (hourly revenue exposure, RTO/RPO targets)\n" +
      "- **Tier 1**: **Applications** & **SaaS Subscriptions**\n" +
      "- **Tier 2**: **Compute** (`Server/VM`, `Container/Pod`, `Cloud Resource`)\n" +
      "- **Tier 3**: **Data** (`Database`, storage vaults)\n" +
      "- **Tier 4**: **Network & Security** (`Network Device`, `Security Devices` — routers, switches, firewalls, WAFs, load balancers)",
    followUps: [
      "Show business-critical CIs",
      "Show single points of failure",
      "What does blast radius mean?",
    ],
  },
];

/**
 * Find up to `limit` knowledge entries overlapping query tokens for partial fallback suggestions.
 */
export function findPartialKnowledgeMatches(
  tokens: string[],
  limit: number = 3
): CMDBKnowledgeEntry[] {
  if (tokens.length === 0) return [];
  const tokenSet = new Set(tokens);
  const scored: Array<{ entry: CMDBKnowledgeEntry; hits: number }> = [];

  for (const entry of CMDB_KNOWLEDGE_BASE) {
    let hits = 0;
    for (const kw of entry.keywords) {
      if (tokenSet.has(kw) || tokens.some((t) => kw.includes(t) && t.length >= 3)) {
        hits += 1;
      }
    }
    if (hits > 0) {
      scored.push({ entry, hits });
    }
  }

  return scored
    .sort((a, b) => b.hits - a.hits)
    .slice(0, limit)
    .map((s) => s.entry);
}
