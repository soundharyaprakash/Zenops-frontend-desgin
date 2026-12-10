export type CampaignStatus =
  | "Draft"
  | "Active"
  | "Closing"
  | "Closed"
  | "Cancelled";

export type ItemStatus =
  | "Pending"
  | "Submitted"
  | "Approved"
  | "Rejected"
  | "Unattested";

export type Outcome = "Confirmed" | "Changed" | "Retire" | "NotMine";

export interface CampaignScope {
  tenantId: string;
  ciClasses: string[];        // empty = all
  environments: string[];     // empty = all
  excludeLifecycle: string[]; // default ["Retired", "Decommissioning"]
  locationIds?: string[];     // empty/undefined = all
  savedFilterLabel?: string;
}

export interface AttestationItemHistoryEntry {
  at: string;
  actor: string;
  action: string;
  note?: string;
}

export interface AttestationItem {
  id: string;
  campaignId: string;
  ciId: string;
  ciName: string;
  ciClass?: string;
  environment?: string;
  assignedOwner: string; // resolved owner
  ownerSource: "ci_owner" | "support_group_manager" | "cmdb_admin";
  status: ItemStatus;
  outcome: Outcome | null;
  comments?: string;
  proposedChanges?: Record<string, { oldValue: string; newValue: string }>;
  reassignTo?: string;
  retireRequest?: { dependents: string[]; changeRecordId?: string };
  submittedBy?: string;
  submittedAt?: string;
  decidedBy?: string;
  decidedAt?: string; // approver for Changed / Retire
  reassignCount?: number; // increments per admin reassign; 3rd auto-escalates to CMDB Admin
  escalatedAt?: string; // ISO timestamp of latest overdue escalation (24h rate limit)
  escalatedTo?: string; // target manager / support group lead
  overlap?: boolean;  // true if CI is also in another Active/Closing campaign
  onBehalfOf?: string;
  overrideReason?: string;
  history: AttestationItemHistoryEntry[];
}

export interface AttestationCampaign {
  id: string; // ATC-YYYY-NNN
  name: string;
  scope: CampaignScope;
  scopeSummary: string;
  status: CampaignStatus;
  dueDate: string;
  graceDays: number; // default 7
  createdBy: string;
  createdAt: string;
  launchedAt?: string;
  closedAt?: string;
  cancelledAt?: string;
  cancelReason?: string;
  recurrence?: "None" | "Quarterly";
  lastRemindedAt?: Record<string, string>; // ownerName -> ISO timestamp
  items: AttestationItem[];
}

export interface OwnerDelegation {
  id: string;
  fromOwner: string;
  toOwner: string;
  tenantId: string;
  expiresAt: string; // ISO date/datetime
  reason?: string;
  createdAt: string;
}
