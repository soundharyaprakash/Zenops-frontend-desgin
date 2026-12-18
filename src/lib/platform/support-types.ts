export type SupportRequestType = "access" | "role_escalation";

export type SupportRequestStatus = "pending" | "approved" | "denied" | "expired";

export type SupportScope = "read_only" | "limited_write" | "full";

export type SupportDurationOption = "10s" | "15m" | "1h" | "4h" | "8h";

export interface SupportRequest {
  id: string;
  tenantId: string;
  requesterName: string;
  requesterEmail: string;
  type: SupportRequestType;
  scope: SupportScope;
  reason: string;
  requestedDuration: SupportDurationOption;
  status: SupportRequestStatus;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  currentRole?: string;
  requestedRole?: string;
}

export type SupportSessionStatus = "active" | "ended" | "expired";

export interface SupportSession {
  id: string;
  tenantId: string;
  scope: SupportScope;
  reason: string;
  startedAt: string;
  expiresAt: string;
  status: SupportSessionStatus;
  startedBy: string;
  endedAt?: string;
}
