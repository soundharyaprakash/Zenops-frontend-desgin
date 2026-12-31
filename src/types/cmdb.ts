export type CIClass =
  | "Server/VM"
  | "Container/Pod"
  | "Database"
  | "Application"
  | "Network Device"
  | "Security Devices"
  | "Network"
  | "Cloud Resource"
  | "Storage"
  | "Endpoint"
  | "SaaS Subscription"
  | "Business Service"
  | "Service Offering";

export type LifecycleStatus =
  | "Requested"
  | "Pipeline"
  | "Ordered"
  | "Built/Installed"
  | "In Stock"
  | "In Test"
  | "Live"
  | "In Use"
  | "In Maintenance"
  | "Maintenance"
  | "Decommissioning"
  | "Retire Requested"
  | "Retired"
  | "Disposed";

export type OperationalStatus =
  | "Operational"
  | "Degraded"
  | "Maintenance"
  | "Non-operational"
  | "Offline"
  | "Unknown";

export type Environment =
  | "Production"
  | "Staging"
  | "QA / Test"
  | "Development"
  | "DR / Disaster Recovery";

export type BusinessCriticality =
  | "Tier 0 - Mission Critical"
  | "Tier 1 - Mission Critical"
  | "Tier 2 - Business Critical"
  | "Tier 2 - Business Operational"
  | "Tier 3 - Business Operational"
  | "Tier 4 - Non-Critical";

export type RevenueFigureSource =
  | "Declared by owner"
  | "Finance validated"
  | "Estimated";

export type DataClassification =
  | "Public"
  | "Internal"
  | "Confidential"
  | "Restricted"
  | "PII / PCI";

export interface IdentificationKeys {
  macAddress?: string;
  ipAddress?: string;
  fqdn?: string;
  cloudResourceId?: string;
  uuid?: string;
  serialNumber?: string;
  clusterName?: string;
  namespace?: string;
  workloadName?: string;
  workloadKind?: string;
  [key: string]: any;
}

export interface ScoreComponents {
  completeness: number; // 0-100
  freshness: number;    // 0-100
  accuracy: number;     // 0-100
  reconciliation: number; // 0-100
}

export interface DynamicAttributes {
  // Server / VM
  hostname?: string;
  osName?: string;
  osVersion?: string;
  cpuCores?: number;
  ramGb?: number;
  diskGb?: number;
  ipAddress?: string;
  fqdn?: string;
  virtualizationType?: string;
  isVirtual?: boolean;

  // Container / Pod
  clusterName?: string;
  namespace?: string;
  containerImage?: string;
  imageTag?: string;
  podReplicas?: number;
  restartCount?: number;
  cpuLimit?: string;
  memLimit?: string;
  orchestratorVersion?: string;

  // Database
  dbEngine?: string;
  dbVersion?: string;
  instanceName?: string;
  port?: number;
  dbInstanceCount?: number;
  backupPolicy?: string;
  replicationRole?: string;
  storageGb?: number;
  connectionString?: string;
  encryptionEnabled?: boolean;

  // Application
  appName?: string;
  appVersion?: string;
  runtimeStack?: string;
  architectureType?: string;
  apiEndpoint?: string;
  repositoryUrl?: string;
  deploymentType?: string;
  releaseOwner?: string;
  slaTier?: string;
  activeUsers?: number;
  releaseCycle?: string;

  // Network Device
  deviceType?: "Switch" | "Router" | "Firewall" | "Load Balancer" | "Gateway";
  firmwareVersion?: string;
  portCount?: number;
  managementIp?: string;
  interfaces?: string;
  vlans?: string;
  vlanCount?: number;
  redundancyPair?: string;
  highAvailability?: boolean;

  // Cloud Resource
  cloudProvider?: "AWS" | "Azure" | "GCP" | "DigitalOcean";
  region?: string;
  zone?: string;
  accountId?: string;
  resourceType?: string;
  arn?: string;
  instanceType?: string;
  vpcId?: string;
  tags?: string;

  // SaaS Subscription
  vendor?: string;
  vendorPortalUrl?: string;
  licenseType?: string;
  totalSeats?: number;
  assignedSeats?: number;
  adminContact?: string;
  renewalDate?: string;
  ssoEnabled?: boolean;
  ssoProvider?: string;
  billingCycle?: "Monthly" | "Annual" | "Multi-Year";

  // Business Service
  serviceTier?: "Gold" | "Silver" | "Bronze" | "Platinum";
  serviceOwner?: string;
  businessOwner?: string;
  technicalOwner?: string;
  businessHours?: string;
  rto?: string;
  rpo?: string;
  revenuePerHour?: number;
  userCount?: number;
  slaReference?: string;
  disasterRecoveryPlan?: string;

  // Service Offering
  parentService?: string;
  targetAudience?: string;
  pricingModel?: string;
  priceCost?: string;
  slaCommitment?: string;
  availabilityTarget?: string;
  supportHours?: string;
  supportWindow?: string;
  provisioningTime?: string;
  requestCatalogItem?: string;

  // Catch-all for extra attributes
  [key: string]: any;
}

export interface RelatedITSMRecord {
  id: string;
  type: "Incident" | "Change" | "Problem" | "Request";
  number: string;
  shortDescription: string;
  priority: "P1" | "P2" | "P3" | "P4";
  state: "New" | "In Progress" | "Pending Approval" | "Scheduled" | "Resolved" | "Closed";
  assignedTo?: string;
  openedAt: string;
}

export interface BusinessServiceItem {
  id: string;
  name: string;
  owner: string;
  technicalOwner?: string;
  tier: "Tier 0 - Mission Critical" | "Tier 1 - High" | "Tier 2 - Medium" | "Tier 3 - Low";
  serviceTier?: string;
  trustScore: number;
  ciCount: number;
  availabilityTarget: string;
  rto: string;
  rpo: string;
  revenuePerHour?: number | string;
  currency?: string;
  userCount: number;
  slaReference: string;
  operationalStatus: OperationalStatus;
  status?: string;
  warning?: string;
  companyId?: string;
  tenantId?: string;
  description?: string;
  businessOwner?: string;
  dependentCIs?: string[];
}

export interface StagingDiscoveryRecord {
  id: string;
  source: string;
  rawPayload: Record<string, any>;
  receivedAt: string;
  reconcileStatus: "New" | "Matched" | "Needs review" | "Rejected";
  matchedCiId?: string;
  companyId: string;
  tenantId?: string;
  companyName: string;
  sourceFeed?: string;
  className?: string;
  externalId?: string;
  status?: "Pending" | "Processed" | "Error" | string;
  discoveredAt?: string;
  payload?: Record<string, any>;
}

export interface IREPayloadItem {
  className: string;
  values: Record<string, any>;
}

export interface IREPayload {
  source: string;
  company_id?: string;
  items: IREPayloadItem[];
}

export interface IRESimulationResult {
  matchedRule: string;
  action: "Create" | "Update" | "Review Required";
  confidenceScore: number;
  winningAttributes: { field: string; winnerSource: string; source?: string; weight: number; value: any }[];
  resultingCI: Partial<CIItem>;
  matchedCI?: CIItem;
  auditEntry: Record<string, any>;
}

export type ConfigurationItem = CIItem;
export type BusinessService = BusinessServiceItem;

export type CILocationType =
  | "Region"
  | "Country"
  | "Zone"
  | "City"
  | "Site"
  | "Office"
  | "Data Center"
  | "Colo"
  | "Cloud Region"
  | "Remote"
  | "Building"
  | "Floor"
  | "Room"
  | "Rack";

export type LocationStatus = "Active" | "Inactive";
export type CloudProviderType = "AWS" | "Azure" | "GCP" | "Other";

export interface CILocation {
  id: string;
  tenantId?: string;
  name: string;
  code?: string;
  type: CILocationType;
  parentId?: string | null;
  path?: string;
  status?: LocationStatus;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  country?: string;
  region?: string;
  postalCode?: string;
  latitude?: number | null;
  longitude?: number | null;
  timezone?: string;
  cloudProvider?: CloudProviderType;
  regionCode?: string;
  isOptional?: boolean;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  notes?: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface CISourceLink {
  sourceId: string;
  externalId: string;
  lastSeen: string;
}

export interface CIItem {
  id: string;
  sys_id?: string;
  name: string;
  sys_class_name?: string;
  sys_class_path?: string;
  company?: string;
  company_id?: string;
  sys_domain?: string;
  department?: string;
  ciClass: CIClass;
  description: string;
  lifecycleStatus: LifecycleStatus;
  install_status?: string | number;
  operationalStatus: OperationalStatus;
  environment: Environment;
  businessCriticality: BusinessCriticality;

  // Ownership
  owner: string;
  owned_by?: string;
  managed_by?: string;
  supported_by?: string;
  supportGroup: string;
  support_group?: string;
  assignment_group?: string;
  vendor?: string;
  manufacturer?: string;
  model?: string;
  model_id?: string;
  serialNumber?: string;
  serial_number?: string;
  assetTag?: string;
  asset_tag?: string;
  locationId?: string | null;
  exactPosition?: string;
  location?: CILocation | string;
  costCenter?: string;
  cost_center?: string;
  installDate?: string;
  warrantyEnd?: string;
  warranty_expiration?: string;

  // Hardware & OS Specs
  os?: string;
  os_version?: string;
  cpu_name?: string;
  cpu_count?: number;
  cpu_core_count?: number;
  cpu_speed?: string;
  ram?: string;
  disk_space?: string;
  form_factor?: string;

  // Network & Identifiers
  ip_address?: string;
  mac_address?: string;
  fqdn?: string;
  default_gateway?: string;
  dns_domain?: string;
  correlation_id?: string;

  // Financial & Asset
  po_number?: string;
  invoice_number?: string;
  purchase_date?: string;
  cost?: number;
  currency?: string;
  revenuePerHour?: number;
  revenueCurrency?: string;
  revenueSource?: RevenueFigureSource;
  revenueValidFrom?: string;
  revenueDeclaredBy?: string;
  revenueDeclaredAt?: string;
  businessUnit?: string;
  businessCapability?: string;
  rtoMinutes?: number;
  rpoMinutes?: number;
  gl_account?: string;
  lease_id?: string;

  // Security & Compliance
  dataClassification: DataClassification;
  complianceFlags: string[];
  identificationKeys: IdentificationKeys;
  maintenance_schedule?: string;
  skip_sync?: boolean;
  unverified?: boolean;
  fault_count?: number;
  hardware_status?: string;
  tags?: string[];
  watch_list?: string[];

  // Data Quality & Discovery
  discoverySource: string;
  sources?: CISourceLink[];
  firstDiscovered: string;
  lastDiscovered: string;
  lastVerified: string;
  attestationStatus?: "Confirmed" | "Changed" | "Retire Requested" | "Unattested";
  attestedBy?: string;
  attestationCampaignId?: string;
  sourceRanking: number; // 1-5
  trustScore: number;    // 0-100
  scoreComponents: ScoreComponents;
  scoreReasons: string[];
  qualityFlags: string[];

  // Dynamic Attributes
  attributes: DynamicAttributes;
  classAttributes?: Record<string, any>;
  isManual?: boolean;
  field_sources?: Record<string, { source: string; timestamp: string; conflict?: boolean }>;
  related_records?: RelatedITSMRecord[];

  // Metadata
  changeRecord?: string;
  createdAt: string;
  updatedAt: string;
}

export type RelationshipType =
  | "Depends on"
  | "Hosted on"
  | "Runs on"
  | "Connects to"
  | "Contains"
  | "Backs up"
  | "Used by"
  | "Owned by"
  | "Provides to"
  | "Managed by";

export type DirectionType = "Upstream" | "Downstream" | "Bidirectional";
export type CriticalityWeight = "Critical" | "High" | "Medium" | "Low";
export type RelationshipSource = "manual" | "discovered" | "imported";
export type RelationshipStatus = "active" | "stale" | "retired" | "pending-review" | "pending";

export interface CIRelationship {
  id: string;
  parentCiId: string;
  parentCiName: string;
  parentCiClass: CIClass;
  childCiId: string;
  childCiName: string;
  childCiClass: CIClass;
  relationshipType: RelationshipType;
  direction: DirectionType;
  criticalityWeight: CriticalityWeight;
  notes?: string;
  createdAt: string;
  // Discovered / Audit metadata
  source?: RelationshipSource;
  confidence?: number;
  lastSeen?: string;
  /** `lastSeen` is the source of truth for staleness; `lastConfirmed` is reserved for future backend persistence. */
  lastConfirmed?: string;
  numericWeight?: number;
  status?: RelationshipStatus;
}

export interface BlastRadiusWeights {
  baseScore: number;
  dependentWeight: number;
  tier0Weight: number;
  tier1Weight: number;
  tier2Weight: number;
  minScore: number;
  maxScore: number;
}

export interface ImpactAnalysisDependent {
  ci: CIItem;
  relationship: CIRelationship;
  depth: number;
  path: string[];
  impactSeverity: "Severe" | "High" | "Moderate" | "Low";
}

export interface ImpactAnalysisResult {
  targetCi: CIItem;
  dependentCis: ImpactAnalysisDependent[];
  affectedBusinessServices: CIItem[];
  blastRadiusScore: number; // 0-100
  riskLevel: "Severe" | "High" | "Moderate" | "Low";
  riskExplanation: string;
  impactSummary: string;
  revenueAtRisk?: number;
  revenueAtRiskFormatted?: string;
  impactedPaths?: { depth: number; path: string[]; ci: CIItem }[];
  rootCauseCandidates?: { ci: CIItem; depth: number; path: string[] }[];
}

export interface DiscoverySource {
  id: string;
  name: string;
  type: "Cloud Provider" | "Agent-based" | "Network Scanner" | "Kubernetes Operator" | "API Integration" | "Directory Service";
  credentialsRef: string;
  scope: string;
  schedule: string;
  lastRun: string;
  result: "Success" | "Partial" | "Failed" | "In Progress";
  cisDiscovered: number;
  cisUpdated: number;
  status: "Active" | "Paused" | "Error";
}

export interface DiscoveryRunRecord {
  id: string;
  sourceId: string;
  sourceName: string;
  actor: string;
  startedAt: string;
  completedAt: string;
  durationSec: number;
  result: "Success" | "Partial" | "Failed";
  created: number;
  updated: number;
  unchanged: number;
  conflicts: number;
  retired: number;
  errors: number;
  errorMessage?: string;
}

export interface ReconciliationRule {
  id: string;
  name: string;
  ciClass: CIClass;
  identifierAttributes: string[];
  sourcePriority: string[];
  mergeAction:
    | "Auto Merge"
    | "Require Approval"
    | "Overwrite"
    | "Create Alias"
    | "Update"
    | "Merge duplicates"
    | "Create new"
    | "Send to review";
  staleThreshold: number; // in days
  active: boolean;
  matchCount?: number;
  author?: string;
  authorId?: string;
  approvalStatus?: "Draft" | "Pending Approval" | "Approved";
  approvedBy?: string;
}

export type DataQualityStatus =
  | "Open"
  | "Pending"
  | "Approved"
  | "Rejected"
  | "Applied"
  | "Auto-resolved"
  | "Awaiting owner acceptance"
  | "Dismissed";

export interface DataQualityDiff {
  field: string;
  before: string;
  after: string;
}

export interface AlternativeFixOption {
  id: string;
  label: string;
  description: string;
  actionType: "remediate" | "retire";
  isDestructive?: boolean;
}

export interface DataQualityTask {
  id: string;
  ciId: string;
  ciName: string;
  ciClass: CIClass;
  issueType:
    | "Missing Required Ownership"
    | "Stale Discovery"
    | "Attribute Conflict"
    | "Duplicate Suspect"
    | "Compliance Mismatch"
    | "Unassigned Support Group"
    | "Missing Location";
  proposedFix: string;
  confidence: number;
  confidenceBasis?: string;
  approver: string;
  approverRole?: string;
  status: DataQualityStatus;
  severity: "Critical" | "High" | "Medium" | "Low";
  createdAt: string;
  dueDate?: string;
  decidedAt?: string;
  dismissReason?: string;
  dismissCategory?: string;
  evidenceRef?: string;
  diff?: DataQualityDiff;
  scoreGain?: number;
  alternativeFixes?: AlternativeFixOption[];
  proposedOwner?: {
    name: string;
    team: string;
    email?: string;
  };
}

export type {
  CampaignStatus,
  ItemStatus,
  Outcome,
  CampaignScope,
  AttestationItem,
  AttestationItemHistoryEntry,
  AttestationCampaign,
  OwnerDelegation,
} from "../lib/attestation/types";

export interface CIAuditHistory {
  id: string;
  ciId: string;
  ciName: string;
  fieldChanged: string;
  beforeValue: string;
  afterValue: string;
  changedBy: string;
  timestamp: string;
  changeRecord?: string;
  changeType: "Update" | "Create" | "Retire" | "Reconcile" | "Attestation" | "Policy";
}

export interface DashboardMetrics {
  totalCIs: number;
  operationalCIs: number;
  nonOperationalCIs: number;
  averageTrustScore: number;
  staleCIPercentage: number;
  staleCount?: number;
  duplicateRate: number;
  duplicateSuspects?: number;
  missingOwnerCount?: number;
  missingOwnerPercent?: number;
  attestationCompletion: number;
  completenessScore?: number;
  discoveryCoverage?: number;
  impactAccuracy?: number;
}

export type StandardRole =
  | "CMDB Manager"
  | "CMDB Administrator"
  | "Data Steward"
  | "Discovery / Integration Admin"
  | "CI Owner"
  | "Service Owner"
  | "Support Group Manager"
  | "Service Desk Agent"
  | "Change Manager"
  | "Incident / Problem Analyst"
  | "Auditor"
  | "Executive / Report Viewer"
  | "Integration service account"
  | "Break-glass Administrator";

export type LegacyRole = "Admin" | "CMDB Owner" | "Editor" | "Viewer";

export type UserRole = StandardRole | LegacyRole;

export interface TenantInfo {
  id: string;
  name: string;
  domain: string;
  shortName: string;
}

export type FourEyesActionType = "ci_retire" | "ci_merge" | "role_assign";

export interface FourEyesApprovalRequest {
  id: string;
  actionType: FourEyesActionType;
  actionLabel: string;
  targetId: string;
  targetName: string;
  environment: string;
  tenantId: string;
  requesterId: string;
  requesterName: string;
  requesterRole: string;
  requestedAt: string;
  status: "Pending" | "Approved" | "Rejected";
  reason?: string;
  changeRecord?: string;
  decidedBy?: string;
  decidedByRole?: string;
  decidedAt?: string;
  decisionReason?: string;
  payload?: Record<string, any>;
}

