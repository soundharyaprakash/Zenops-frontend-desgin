import type { CIItem, CIRelationship, DataQualityTask } from "../../types/cmdb";
import type { AttestationCampaign } from "../attestation/types";
import type { CopilotPageEntity, CopilotPageKey } from "./pageContext";

export interface CICardData {
  type: "ci";
  id: string;
  name: string;
  ciClass: string;
  sysClassName?: string;
  environment: string;
  operationalStatus: string;
  lifecycleStatus: string;
  owner: string;
  supportGroup?: string;
  trustScore: number;
  ipAddress?: string;
  macAddress?: string;
  location?: string;
  href: string;
}

export interface RolePermissionItem {
  key: string;
  label: string;
  category: string;
  riskLevel: string;
}

export interface RoleHolderSummary {
  id: string;
  name: string;
  email: string;
  title: string;
  assignmentSource: string;
}

export interface RoleCardData {
  type: "role";
  key: string;
  name: string;
  description: string;
  scopeType: string;
  scopeDescription: string;
  userCount: number;
  permissions: RolePermissionItem[];
  holders: RoleHolderSummary[];
  sodWarnings: string[];
  href: string;
}

export interface PermissionMatrixRow {
  roleKey: string;
  roleName: string;
  view: boolean;
  edit: boolean;
  approve: boolean;
  deleteOrRetire: boolean;
  admin: boolean;
  sodNote?: string;
}

export interface PermissionMatrixCardData {
  type: "permission_matrix";
  title: string;
  rows: PermissionMatrixRow[];
  href: string;
}

export interface RoleCompareSummary {
  key: string;
  name: string;
  description: string;
  scopeLabel: string;
  userCount: number;
  permissionCount: number;
}

export interface RoleCompareDiffRow {
  key: string;
  label: string;
  leftHas: boolean;
  rightHas: boolean;
  isDifferent: boolean;
  note?: string;
}

export interface RoleCompareCardData {
  type: "role_compare";
  leftRole: RoleCompareSummary;
  rightRole: RoleCompareSummary;
  diffs: RoleCompareDiffRow[];
  sodSummary?: string;
  href: string;
}

export interface DependentServiceSummary {
  id: string;
  name: string;
  criticality: string;
  depth: number;
  revenueDisplay?: string;
}

export interface DependencyCardData {
  type: "dependency";
  ciId: string;
  ciName: string;
  upstreamCount: number;
  downstreamCount: number;
  blastRadiusScore: number;
  riskLevel: "Severe" | "High" | "Moderate" | "Low";
  revenueAtRiskFormatted: string;
  topBusinessServices: DependentServiceSummary[];
  href: string;
}

export interface TaskCardItem {
  id: string;
  ciId: string;
  ciName: string;
  issueType: string;
  severity: "Critical" | "High" | "Medium" | "Low";
  confidence: number;
  proposedFix: string;
  status: string;
}

export interface TaskListCardData {
  type: "task_list";
  title: string;
  totalPendingCount: number;
  tasks: TaskCardItem[];
  href: string;
}

export type CopilotActionKind =
  | "assign_owner"
  | "create_dq_task"
  | "draft_attestation_reminder"
  | "submit_plan_request";

export interface ActionProposalCardData {
  type: "action_proposal";
  proposalId: string;
  actionKind: CopilotActionKind;
  title: string;
  description?: string;
  fieldLabel: string;
  beforeValue: string;
  afterValue: string;
  targetId: string;
  targetName: string;
  status?: "pending" | "applied" | "dismissed";
  payload: {
    owner?: string;
    previousOwner?: string;
    ciId?: string;
    ciName?: string;
    ciClass?: DataQualityTask["ciClass"];
    issueType?: DataQualityTask["issueType"];
    severity?: DataQualityTask["severity"];
    proposedFix?: string;
    campaignId?: string;
    ownerName?: string;
    pendingCount?: number;
    draftText?: string;
    previousRemindedAt?: string;
    requestType?: "add_feature" | "upgrade_plan" | "custom_development" | "other";
    featureKey?: string;
    targetPlan?: "small" | "mid" | "enterprise";
    requestTitle?: string;
    requestMessage?: string;
    requestPriority?: "normal" | "urgent";
  };
}

export interface BlastRadiusNodeItem {
  id: string;
  name: string;
  criticality: string;
  depth: number;
  direction: "upstream" | "downstream";
  revenueDisplay?: string;
  href: string;
}

export interface BlastRadiusGraphCardData {
  type: "blast_radius_graph";
  centerId: string;
  centerName: string;
  centerCriticality: string;
  nodes: BlastRadiusNodeItem[];
  href: string;
}

export interface TrustGaugeCardData {
  type: "trust_gauge";
  title: string;
  score: number;
  target?: number;
  ciCount: number;
  pillars: Array<{
    label: string;
    score: number;
  }>;
  href: string;
}

export interface DQBarChartCardData {
  type: "dq_bar_chart";
  title: string;
  totalPending: number;
  bars: Array<{
    label: string;
    count: number;
    severity: "Critical" | "High" | "Medium" | "Low";
  }>;
  href: string;
}

export interface CoverageRingCardData {
  type: "coverage_ring";
  title: string;
  campaignId?: string;
  coveragePct: number;
  confirmedCount: number;
  changedCount: number;
  retireCount: number;
  pendingCount: number;
  overdueCount: number;
  totalItems: number;
  href: string;
}

export type CopilotCard =
  | CICardData
  | RoleCardData
  | PermissionMatrixCardData
  | RoleCompareCardData
  | DependencyCardData
  | TaskListCardData
  | ActionProposalCardData
  | BlastRadiusGraphCardData
  | TrustGaugeCardData
  | DQBarChartCardData
  | CoverageRingCardData;

export interface CopilotSourceChip {
  kind: "ci" | "dq" | "campaign" | "service" | "role";
  id: string;
  label: string;
  href: string;
}

export interface CopilotContext {
  tenantName: string;
  tenantId?: string;
  activePlan?: "small" | "mid" | "enterprise";
  userRole: string;
  userName?: string;
  userEmail?: string;
  currentRoute: string;
  pageTitle: string;
  pageKey?: CopilotPageKey;
  pageLabel?: string;
  entity?: CopilotPageEntity;
  ciId?: string;
  ciName?: string;
  dismissedContext?: boolean;
  cis?: CIItem[];
  relationships?: CIRelationship[];
  dataQualityTasks?: DataQualityTask[];
  attestationCampaigns?: AttestationCampaign[];
}

export interface CopilotEngineResponse {
  text: string;
  cards: CopilotCard[];
  followUps: string[];
  reasoningSteps?: string[];
  sources?: CopilotSourceChip[];
}

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  isStreaming?: boolean;
  reasoningSteps?: string[];
  reasoningDone?: boolean;
  cards?: CopilotCard[];
  sources?: CopilotSourceChip[];
  followUps?: string[];
  timestamp: string;
  feedback?: "up" | "down" | null;
  error?: boolean;
  promptText?: string;
}
