import type { CIItem, CIRelationship, DataQualityTask } from "../../types/cmdb";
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

export type CopilotCard =
  | CICardData
  | RoleCardData
  | PermissionMatrixCardData
  | RoleCompareCardData
  | DependencyCardData
  | TaskListCardData;

export interface CopilotContext {
  tenantName: string;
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
}

export interface CopilotEngineResponse {
  text: string;
  cards: CopilotCard[];
  followUps: string[];
}

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  isStreaming?: boolean;
  cards?: CopilotCard[];
  followUps?: string[];
  timestamp: string;
  feedback?: "up" | "down" | null;
  error?: boolean;
  promptText?: string;
}
