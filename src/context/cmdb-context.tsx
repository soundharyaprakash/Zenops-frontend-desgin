"use client";

import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from "react";
import {
  CIItem,
  CIRelationship,
  DiscoverySource,
  DiscoveryRunRecord,
  ReconciliationRule,
  DataQualityTask,
  AttestationCampaign,
  AttestationItem,
  CampaignScope,
  Outcome,
  OwnerDelegation,
  CIAuditHistory,
  DashboardMetrics,
  StagingDiscoveryRecord,
  CILocation,
  FourEyesActionType,
  FourEyesApprovalRequest,
} from "@/types/cmdb";
import stagingRecordsData from "@/data/staging-records.json";
import {
  backfillCISources,
  computeEstateDiscoveryCoverage,
  deriveDiscoverySourceStats,
  extractExternalId,
  resolveSourceId,
  upsertCISourceLink,
} from "@/lib/discovery/sourceSelectors";
import {
  reconcileRecords,
  buildDiscoveryPayloadsForSource,
  type ReconcileInputRecord,
} from "@/lib/cmdb/reconcileEngine";
import {
  executeBulkReconcileImport,
  type BulkImportSummary,
} from "@/lib/cmdb/bulkReconcile";
import {
  CMDB_TENANTS_UPDATED_EVENT,
  listManagedTenants,
  TENANTS_STORAGE_KEY,
} from "@/lib/platform/tenants-store";
import { PLANS_STORAGE_KEY } from "@/lib/platform/plans-store";
import { resolveEntitlements, type ResolvedEntitlements } from "@/lib/platform/entitlements";
import {
  TenantCmdbStore,
  generateTenantDemoDataset,
  isBuiltinTenant,
} from "@/lib/cmdb/tenant-cmdb-store";
import type {
  Tenant as ManagedTenant,
  TenantPlan,
  TenantStatus,
} from "@/lib/platform/types";
import {
  backfillTenantLocations,
  deleteLocationWithReassignPure,
  getLocationDisplayName,
  getLocationFullPath,
  getSeedLocationsForTenant,
  migrateTenantLocationsAndCIs,
  normalizeCILocation,
  normalizeTenantIdForLocations,
  previewLocationsCSVImport,
  recomputeLocationPaths,
  resolveMasterLocationFromInput,
  validateLocationInput,
  type LocationDeleteImpact,
  type LocationMigrationSummary,
} from "@/lib/cmdb/locations";
import { can, validateFourEyesApprover } from "@/lib/rbac/policy";
import { mergeTest2Relationships } from "@/lib/cmdb/seed-test2-relationships";
import {
  INCIDENT_SEED_CIS,
  mergeIncidentRelationships,
  mergeIncidentSeedCIs,
} from "@/lib/cmdb/seed-incident-cis";
import {
  INITIAL_CIS,
  INITIAL_RELATIONSHIPS,
  INITIAL_DISCOVERY_SOURCES,
  INITIAL_RECONCILIATION_RULES,
  INITIAL_DATA_QUALITY_TASKS,
  INITIAL_ATTESTATION_CAMPAIGNS,
  INITIAL_AUDIT_HISTORY,
  getSeedRelationshipsForTenant,
  getSeedAuditHistoryForTenant,
} from "@/services/mock-data";
import { CMDBService } from "@/services/cmdb-service";
import {
  enrichAndReconcileTasks,
  isResolvedDQStatus,
  logAuditEvent,
  evaluateBulkApply,
} from "@/lib/governance/dataQuality";
import {
  buildAttestationItemResource,
  buildSessionUserContext,
  campaignStats,
  canUserAttestItem,
  computeEscalationCandidates,
  dashboardAttestationMetrics,
  detectDiscoveredMismatches,
  formatAttestationCsv,
  formatScopeSummary,
  generateCampaignItems,
  getActionableEscalationCandidates,
  isCriticalOrProdCI,
  isReminderRateLimited,
  matchScopeCIs,
  normalizePersonName,
  personNamesEqual,
  resolveEscalationTarget,
  resolveTenantId,
  validateChangedSubmission,
  validateRetireSubmission,
} from "@/lib/attestation/selectors";
import {
  AttestationAuthResult,
  authorizeAttestationAction,
  authorizeDelegationAction,
} from "@/lib/attestation/guards";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { AccessAuditService } from "@/lib/rbac/audit";
import { RoleHoldersService } from "@/lib/rbac/role-holders";
import {
  STORAGE_QUOTA_EVENT,
  STORAGE_QUOTA_TOAST_MESSAGE,
  safeGetItem,
  safeGetJson,
  safeRemoveItem,
  safeSetItem,
  safeSetJson,
} from "@/lib/storage";
import {
  DEFAULT_TRUST_SCORE_WEIGHTS,
  recalculateCITrustScore,
  validateTrustScoreWeights,
  type TrustScoreWeights,
} from "@/lib/cmdb-metrics/trust-score";
import { CurrencyCode, isSupportedCurrency } from "@/lib/currency";
import { isValidTimeZone } from "@/lib/timezone/timezone";

export interface ToastMessage {
  id: string;
  type: "success" | "error" | "info" | "warning" | "neutral";
  title: string;
  message?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
}

export {
  type UserRole,
  type TenantInfo,
  type ImpactAnalysisResult,
  type ImpactAnalysisDependent,
  type BlastRadiusWeights,
} from "@/types/cmdb";
import {
  UserRole,
  TenantInfo,
  ImpactAnalysisResult,
  ImpactAnalysisDependent,
  BlastRadiusWeights,
} from "@/types/cmdb";

export * from "@/lib/relationships/impact-logic";
import {
  DEFAULT_BLAST_RADIUS_WEIGHTS,
  getNormalizedDependencies,
  detectDependencyCycle,
  computeImpactAnalysis,
} from "@/lib/relationships/impact-logic";
import { AVAILABLE_TENANTS } from "@/lib/constants";
export { AVAILABLE_TENANTS } from "@/lib/constants";
import { AuthService } from "@/services/auth-service";
import { AuthSession, User } from "@/types/auth";

export type { AuthSession, User };

interface CMDBContextType {
  cis: CIItem[];
  locations: CILocation[];
  locationMigrationSummary: LocationMigrationSummary | null;
  relationships: CIRelationship[];
  discoverySources: DiscoverySource[];
  discoveryRuns: DiscoveryRunRecord[];
  reconciliationRules: ReconciliationRule[];
  dataQualityTasks: DataQualityTask[];
  attestationCampaigns: AttestationCampaign[];
  attestationDelegations: OwnerDelegation[];
  isLoaded: boolean;
  isAttestationLoaded: boolean;
  auditHistory: CIAuditHistory[];
  metrics: DashboardMetrics;
  toasts: ToastMessage[];

  // Actions
  addCI: (ci: Omit<CIItem, "id" | "createdAt" | "updatedAt">, actor?: string) => { success: boolean; ci?: CIItem; error?: string };
  bulkAddCIs: (newCIs: Omit<CIItem, "id" | "createdAt" | "updatedAt">[], actor?: string) => {
    success: boolean;
    count: number;
    items: CIItem[];
    summary?: BulkImportSummary;
  };
  updateCI: (
    id: string,
    updates: Partial<CIItem>,
    actor?: string,
    changeRecord?: string,
    options?: { silentToast?: boolean }
  ) => { success: boolean; ci?: CIItem; error?: string };
  createCopilotDQTask: (
    input: {
      ciId: string;
      ciName: string;
      ciClass: DataQualityTask["ciClass"];
      issueType: DataQualityTask["issueType"];
      proposedFix: string;
      severity: DataQualityTask["severity"];
      confidence?: number;
    },
    actor?: string
  ) => { success: boolean; task?: DataQualityTask };
  removeCopilotDQTask: (taskId: string, actor?: string) => void;
  revertAttestationReminder: (
    campaignId: string,
    ownerName: string,
    previousTimestamp?: string,
    actor?: string
  ) => void;
  retireCI: (
    id: string,
    changeRecord?: string,
    reason?: string,
    actor?: string,
    options?: { approvedBy?: string }
  ) => { success: boolean; pendingApproval?: boolean; approvalId?: string; error?: string };
  deleteCI: (id: string, actor?: string) => void;
  getCIById: (id: string) => CIItem | undefined;

  // Four-Eyes Pending Approvals
  approvalRequests: FourEyesApprovalRequest[];
  createApprovalRequest: (params: {
    actionType: FourEyesActionType;
    actionLabel: string;
    targetId: string;
    targetName: string;
    environment?: string;
    reason?: string;
    changeRecord?: string;
    payload?: Record<string, any>;
  }) => FourEyesApprovalRequest;
  approveFourEyesRequest: (
    requestId: string,
    comment?: string
  ) => { success: boolean; error?: string };
  rejectFourEyesRequest: (
    requestId: string,
    reason?: string
  ) => { success: boolean; error?: string };
  requestCiOwnerAction: (params: {
    actionType: "ci_retire" | "ci_merge";
    ci: CIItem;
    reason: string;
    changeRecord?: string;
    mergeTargetName?: string;
  }) => { success: boolean; request?: FourEyesApprovalRequest; error?: string };

  // Relationships
  addRelationship: (rel: Omit<CIRelationship, "id" | "createdAt">) => void;
  deleteRelationship: (id: string) => void;
  approveRelationship: (id: string) => void;
  rejectRelationship: (id: string) => void;
  getCIRelationships: (ciId: string) => { parents: CIRelationship[]; children: CIRelationship[] };
  getImpactAnalysis: (
    ciId: string,
    mode?: "upstream" | "downstream",
    maxDepth?: number,
    weights?: BlastRadiusWeights,
    displayCurrency?: string
  ) => ImpactAnalysisResult | null;

  // Data Quality
  approveDQTask: (taskId: string, actor?: string) => void;
  rejectDQTask: (taskId: string, actor?: string, reason?: string) => void;
  dismissDQTask: (taskId: string, category: string, reason: string, actor?: string) => void;
  applyDQTask: (taskId: string, actor?: string, fixOptionId?: string) => void;
  requestOwnerAcceptance: (taskId: string, actor?: string) => void;
  acceptOwnerAssignment: (taskId: string, actor?: string) => void;
  applyComplianceWithEvidence: (taskId: string, evidenceDoc: string, humanApprover: string, actor?: string) => void;
  bulkApplyEligibleTasks: (
    threshold?: number,
    actor?: string,
    scopedTaskIds?: string[]
  ) => { count: number; appliedIds: string[] };

  // Discovery Sources & Reconciliation Rules
  triggerDiscoveryRun: (
    sourceId: string,
    actor?: string,
    customPayloads?: ReconcileInputRecord[]
  ) => DiscoveryRunRecord | null;
  addReconciliationRule: (rule: ReconciliationRule) => void;
  updateReconciliationRule: (
    ruleId: string,
    updates: Partial<ReconciliationRule>,
    actor?: string,
    auditDetails?: {
      fieldChanged: string;
      beforeValue: string;
      afterValue: string;
      changeRecord?: string;
    }
  ) => { success: boolean; error?: string };

  // Attestations
  createAttestationCampaign: (input: {
    name: string;
    scope: CampaignScope;
    dueDate: string;
    graceDays?: number;
    recurrence?: "None" | "Quarterly";
    mode: "Draft" | "Launch";
    actor?: string;
  }) => { success: boolean; campaign?: AttestationCampaign; error?: string };
  updateDraftCampaign: (
    campaignId: string,
    updates: {
      name: string;
      scope: CampaignScope;
      dueDate: string;
      graceDays?: number;
      recurrence?: "None" | "Quarterly";
    },
    mode: "Draft" | "Launch",
    actor?: string
  ) => { success: boolean; campaign?: AttestationCampaign; error?: string };
  closeAttestationCampaign: (
    campaignId: string,
    options?: { forceCloseWithSubmitted?: boolean; actor?: string }
  ) => { success: boolean; error?: string };
  cancelAttestationCampaign: (
    campaignId: string,
    reason: string,
    actor?: string
  ) => { success: boolean; error?: string };
  sendAttestationReminder: (
    campaignId: string,
    ownerName: string,
    pendingCount: number,
    options?: string | { silentToast?: boolean }
  ) => { success: boolean; rateLimited?: boolean; error?: string };
  submitAttestationItem: (params: {
    campaignId: string;
    itemId: string;
    outcome: Outcome;
    comments?: string;
    proposedChanges?: Record<string, { oldValue: string; newValue: string }>;
    reassignTo?: string;
    retireChangeRecordId?: string;
    dependents?: string[];
    actor: string;
    isOverride?: boolean;
    overrideReason?: string;
  }) => { success: boolean; error?: string };
  bulkConfirmAttestationItems: (
    campaignId: string,
    itemIds: string[],
    comment: string,
    actor: string
  ) => { success: boolean; count: number; error?: string };
  amendAttestationItem: (params: {
    campaignId: string;
    itemId: string;
    outcome: Outcome;
    comments: string;
    proposedChanges?: Record<string, { oldValue: string; newValue: string }>;
    reassignTo?: string;
    retireChangeRecordId?: string;
    dependents?: string[];
    actor: string;
  }) => { success: boolean; error?: string };
  decideAttestationItem: (
    campaignId: string,
    itemId: string,
    decision: "Approved" | "Rejected",
    approver: string,
    reason?: string
  ) => { success: boolean; error?: string };
  reassignAttestationItem: (
    campaignId: string,
    itemId: string,
    newOwner: string,
    actor: string,
    note?: string
  ) => { success: boolean; escalatedToAdmin?: boolean; error?: string };
  escalateOverdueAttestationItems: (
    campaignId: string,
    actor?: string
  ) => { success: boolean; count: number; rateLimited?: boolean; error?: string };
  delegateAttestationItems: (
    fromOwner: string,
    toOwner: string,
    expiresAt: string,
    reason: string,
    actor?: string
  ) => { success: boolean; error?: string };
  exportAttestationCsv: (
    campaignOrId: AttestationCampaign | string
  ) => { success: boolean; csv?: string; error?: string };

  // Master Locations (Admin CRUD + Bulk Reassign + CSV Import)
  createLocation: (
    input: Partial<CILocation>,
    actor?: string
  ) => { success: boolean; location?: CILocation; error?: string; errors?: Record<string, string> };
  updateLocation: (
    id: string,
    updates: Partial<CILocation>,
    actor?: string
  ) => { success: boolean; location?: CILocation; error?: string; errors?: Record<string, string> };
  moveLocation: (
    id: string,
    newParentId: string | null,
    actor?: string
  ) => { success: boolean; error?: string };
  toggleLocationStatus: (
    id: string,
    nextStatus: "Active" | "Inactive",
    actor?: string
  ) => { success: boolean; error?: string };
  deleteLocation: (
    id: string,
    replacementLocationId?: string | null,
    actor?: string
  ) => {
    success: boolean;
    blocked?: boolean;
    impact?: LocationDeleteImpact;
    error?: string;
  };
  bulkUpdateCILocation: (
    ciIds: string[],
    locationId: string | null,
    exactPosition?: string,
    actor?: string
  ) => { success: boolean; updatedCount: number; error?: string };
  importLocationsFromCSV: (
    csvText: string,
    actor?: string
  ) => { success: boolean; importedCount: number; error?: string };

  // Toasts
  showToast: (
    type: ToastMessage["type"],
    title: string,
    message?: string,
    options?: { action?: ToastMessage["action"]; durationMs?: number }
  ) => void;
  removeToast: (id: string) => void;

  // Workspace & Role Awareness
  userRole: UserRole;
  setUserRole: (role: UserRole) => void;
  tenantDefaultCurrency: CurrencyCode;
  setTenantDefaultCurrency: (
    code: CurrencyCode,
    actor?: string
  ) => { success: boolean; error?: string };
  tenantDefaultTimezone: string | null;
  setTenantDefaultTimezone: (
    tz: string | null,
    actor?: string
  ) => { success: boolean; error?: string };
  trustScoreWeights: TrustScoreWeights;
  updateTrustScoreWeights: (
    weights: TrustScoreWeights,
    actor?: string
  ) => { success: boolean; recalculatedCount: number; error?: string };
  activeTenant: string;
  setActiveTenant: (tenant: string) => void;
  selectedEnvironment: string;
  setSelectedEnvironment: (env: string) => void;
  availableTenants: TenantInfo[];
  session: AuthSession | null;
  currentUser: AuthSession | null;
  logout: () => void;
  switchUser: (newSession: AuthSession, options?: { silent?: boolean }) => void;
  updateUserProfile: (updates: Partial<User>) => void;
  canEdit: boolean;
  canMerge: boolean;
  canRetire: boolean;
  canAdmin: boolean;
  entitlements: ResolvedEntitlements;
  activeTenantPlan: TenantPlan;
  activeTenantStatus: TenantStatus;
  hasDemoData: boolean;
  regenerateDemoData: () => void;
  clearDemoData: () => void;
  managedTenants: ManagedTenant[];
}

const CMDBContext = createContext<CMDBContextType | undefined>(undefined);

const STORAGE_KEY_PREFIX = "zenops_cmdb_";

function buildInitialDiscoveryRuns(sources: DiscoverySource[]): DiscoveryRunRecord[] {
  return sources.map((src, idx) => ({
    id: `JOB-${src.id.replace("DSC-", "")}-${1000 + idx + 1}`,
    sourceId: src.id,
    sourceName: src.name,
    actor: "Scheduled Pipeline",
    startedAt: src.lastRun,
    completedAt: src.lastRun,
    durationSec: 45 + idx * 12,
    result: src.result === "In Progress" ? "Success" : src.result,
    created: 0,
    updated: 0,
    unchanged: 0,
    conflicts: 0,
    retired: 0,
    errors: src.result === "Failed" ? 3 : 0,
    ...(src.result === "Failed" ? { errorMessage: "Auth check failed during scheduled run" } : {}),
  }));
}

export function CMDBProvider({
  children,
  initialTenant,
}: {
  children: React.ReactNode;
  initialTenant?: string;
}) {
  const [cis, setCis] = useState<CIItem[]>(INITIAL_CIS);
  const [locations, setLocations] = useState<CILocation[]>(() =>
    getSeedLocationsForTenant("ZenDev Software Technologies")
  );
  const [locationMigrationSummary, setLocationMigrationSummary] =
    useState<LocationMigrationSummary | null>(null);
  const [loadedLocationsTenant, setLoadedLocationsTenant] = useState<string | null>(null);
  const [relationships, setRelationships] = useState<CIRelationship[]>(INITIAL_RELATIONSHIPS);
  const [loadedRelsTenant, setLoadedRelsTenant] = useState<string | null>(null);
  const [discoverySources, setDiscoverySources] = useState<DiscoverySource[]>(INITIAL_DISCOVERY_SOURCES);
  const [discoveryRuns, setDiscoveryRuns] = useState<DiscoveryRunRecord[]>(() =>
    buildInitialDiscoveryRuns(INITIAL_DISCOVERY_SOURCES)
  );
  const [loadedSourcesTenant, setLoadedSourcesTenant] = useState<string | null>(null);
  const auditSeqRef = useRef(0);
  const [reconciliationRules, setReconciliationRules] = useState<ReconciliationRule[]>(INITIAL_RECONCILIATION_RULES);
  const [dataQualityTasks, setDataQualityTasks] = useState<DataQualityTask[]>(() =>
    enrichAndReconcileTasks(INITIAL_DATA_QUALITY_TASKS, INITIAL_CIS)
  );
  const dqTasksRef = useRef<DataQualityTask[]>(dataQualityTasks);
  dqTasksRef.current = dataQualityTasks;
  const cisRef = useRef<CIItem[]>(cis);
  cisRef.current = cis;
  const [loadedDQTenant, setLoadedDQTenant] = useState<string | null>(null);
  const [attestationCampaigns, setAttestationCampaigns] = useState<AttestationCampaign[]>(INITIAL_ATTESTATION_CAMPAIGNS);
  const [attestationDelegations, setAttestationDelegations] = useState<OwnerDelegation[]>([]);
  const [loadedAttTenant, setLoadedAttTenant] = useState<string | null>(null);
  const [auditHistory, setAuditHistory] = useState<CIAuditHistory[]>(INITIAL_AUDIT_HISTORY);
  const [loadedAudTenant, setLoadedAudTenant] = useState<string | null>(null);
  const [loadedCisTenant, setLoadedCisTenant] = useState<string | null>(null);
  const [loadedRulesTenant, setLoadedRulesTenant] = useState<string | null>(null);
  const [trustScoreWeights, setTrustScoreWeights] = useState<TrustScoreWeights>(
    DEFAULT_TRUST_SCORE_WEIGHTS
  );
  const [loadedWeightsTenant, setLoadedWeightsTenant] = useState<string | null>(null);
  const [approvalRequests, setApprovalRequests] = useState<FourEyesApprovalRequest[]>([]);
  const [loadedApprovalsTenant, setLoadedApprovalsTenant] = useState<string | null>(null);
  const [hydratedTenant, setHydratedTenant] = useState<string | null>(null);
  const hydratedTenantRef = useRef<string | null>(null);
  const quotaToastShownRef = useRef(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  // Authenticated Session State
  const [session, setSession] = useState<AuthSession | null>(null);

  // Enterprise Workspace & Role State
  const [userRole, setUserRoleState] = useState<UserRole>("Admin");
  const [managedTenants, setManagedTenants] = useState<ManagedTenant[]>([]);
  const [entitlementsVersion, setEntitlementsVersion] = useState(0);
  const [hasDemoData, setHasDemoData] = useState(false);
  const [activeTenant, setActiveTenantState] = useState<string>(
    initialTenant || "ZenDev Software Technologies"
  );
  const setActiveTenant = (tenant: string) => {
    const targetTenantId = resolveTenantId(tenant);
    const mergedTenants = [
      ...(session?.availableTenants && session.availableTenants.length > 0
        ? session.availableTenants
        : AVAILABLE_TENANTS),
      ...managedTenants.map((mt) => ({
        id: mt.id,
        name: mt.name,
        domain: `${mt.subdomain}.zenops.io`,
        shortName: mt.shortName || mt.name.split(/\s+/)[0],
      })),
    ];
    const matchedTenant = mergedTenants.find(
      (t) =>
        t.id === targetTenantId ||
        t.name.toLowerCase() === (tenant || "").trim().toLowerCase()
    );
    const resolvedTenantName = matchedTenant?.name || tenant;

    if (resolvedTenantName !== activeTenant) {
      hydratedTenantRef.current = null;
      setHydratedTenant(null);
      setIsLoaded(false);
    }
    setActiveTenantState(resolvedTenantName);
    if (typeof document !== "undefined") {
      document.cookie = `zenops_active_tenant=${encodeURIComponent(
        resolvedTenantName
      )}; path=/; max-age=2592000; SameSite=Lax`;
    }

    const updatedSession = AuthService.updateSessionTenant(
      resolvedTenantName,
      session?.availableTenants
    );
    if (updatedSession) {
      setSession(updatedSession);
    } else if (session) {
      setSession({
        ...session,
        tenantId: matchedTenant?.id || targetTenantId,
        tenantName: resolvedTenantName,
        tenantDomain: matchedTenant?.domain || session.tenantDomain,
      });
    }
  };
  const setUserRole = (role: UserRole) => {
    setUserRoleState(role);
    const updatedSession = AuthService.updateSessionRole(role);
    if (updatedSession) {
      setSession(updatedSession);
    } else {
      setSession((prev) => (prev ? { ...prev, role } : prev));
    }
  };
  const [selectedEnvironment, setSelectedEnvironment] = useState<string>("All");
  const [tenantDefaultCurrency, setTenantDefaultCurrencyState] = useState<CurrencyCode>("USD");
  const [tenantDefaultTimezone, setTenantDefaultTimezoneState] = useState<string | null>(null);

  const getFallbackTenantCurrency = (tenant: string): CurrencyCode =>
    tenant.includes("Choose") ? "GBP" : "USD";

  useEffect(() => {
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    const key = `zenops_tenant_currency_${tenantSlug}`;
    const saved = safeGetItem(key);
    if (saved && isSupportedCurrency(saved)) {
      setTenantDefaultCurrencyState(saved);
    } else {
      setTenantDefaultCurrencyState(getFallbackTenantCurrency(activeTenant));
    }

    const tzKey = `zenops_tenant_timezone_${tenantSlug}`;
    const savedTz = safeGetItem(tzKey);
    if (savedTz && isValidTimeZone(savedTz)) {
      setTenantDefaultTimezoneState(savedTz);
    } else {
      setTenantDefaultTimezoneState(null);
    }
  }, [activeTenant]);

  // Show one non-blocking toast if localStorage hits browser quota limits
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onQuotaExceeded = () => {
      if (quotaToastShownRef.current) return;
      quotaToastShownRef.current = true;
      showToast("warning", "Storage Full", STORAGE_QUOTA_TOAST_MESSAGE);
    };
    window.addEventListener(STORAGE_QUOTA_EVENT, onQuotaExceeded);
    return () => window.removeEventListener(STORAGE_QUOTA_EVENT, onQuotaExceeded);
  }, []);

  // Synchronize authenticated session on mount
  useEffect(() => {
    const active = AuthService.getSession();
    if (active) {
      const normalizedTenantId = resolveTenantId(active.tenantName || active.tenantId);
      const syncedSession =
        active.tenantId !== normalizedTenantId
          ? AuthService.updateSessionTenant(active.tenantName || normalizedTenantId) || {
              ...active,
              tenantId: normalizedTenantId,
            }
          : active;
      setSession(syncedSession);
      setUserRoleState(syncedSession.role);
      if (!initialTenant && syncedSession.tenantName) {
        setActiveTenantState(syncedSession.tenantName);
      }
    }
  }, []);

  // Sync managed tenants and plan entitlements from Platform Admin Control Plane
  useEffect(() => {
    if (typeof window === "undefined") return;
    const refreshFromPlatform = () => {
      setManagedTenants(listManagedTenants());
      setEntitlementsVersion((v) => v + 1);
    };
    refreshFromPlatform();

    const onTenantsUpdated = (evt: Event) => {
      refreshFromPlatform();
      const customEvt = evt as CustomEvent<{ tenant?: ManagedTenant }>;
      if (customEvt?.detail?.tenant?.name) {
        showToast(
          "info",
          "New workspace available",
          customEvt.detail.tenant.name
        );
      }
    };
    const onPlansUpdated = () => {
      setEntitlementsVersion((v) => v + 1);
    };
    const onStorage = (e: StorageEvent) => {
      if (
        !e.key ||
        e.key === TENANTS_STORAGE_KEY ||
        e.key === PLANS_STORAGE_KEY
      ) {
        refreshFromPlatform();
      }
    };

    window.addEventListener(CMDB_TENANTS_UPDATED_EVENT, onTenantsUpdated);
    window.addEventListener("zenops:platform-tenants-updated", refreshFromPlatform);
    window.addEventListener("zenops:platform-plans-updated", onPlansUpdated);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refreshFromPlatform);
    return () => {
      window.removeEventListener(CMDB_TENANTS_UPDATED_EVENT, onTenantsUpdated);
      window.removeEventListener("zenops:platform-tenants-updated", refreshFromPlatform);
      window.removeEventListener("zenops:platform-plans-updated", onPlansUpdated);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refreshFromPlatform);
    };
  }, []);

  // Filter accessible tenants to only those belonging to the authenticated user's session, merged and deduplicated by id
  const availableTenants = useMemo(() => {
    const base =
      session && session.availableTenants && session.availableTenants.length > 0
        ? session.availableTenants
        : AVAILABLE_TENANTS;
    const byId = new Map<string, TenantInfo>();
    for (const t of base) {
      byId.set(t.id.toLowerCase(), t);
    }
    for (const mt of managedTenants) {
      const key = mt.id.toLowerCase();
      const existing = byId.get(key);
      byId.set(key, {
        id: mt.id,
        name: mt.name,
        domain: `${mt.subdomain}.zenops.io`,
        shortName: mt.shortName || existing?.shortName || mt.name.split(/\s+/)[0],
      });
    }
    return Array.from(byId.values());
  }, [session, managedTenants]);

  const activeManagedTenant = useMemo(() => {
    const resolvedId = resolveTenantId(activeTenant).toLowerCase();
    const byId = managedTenants.find((t) => t.id.toLowerCase() === resolvedId);
    if (byId) return byId;
    const q = (activeTenant || "").trim().toLowerCase();
    return managedTenants.find((t) => t.name.toLowerCase() === q);
  }, [activeTenant, managedTenants]);

  const activeTenantPlan: TenantPlan = activeManagedTenant?.plan || "enterprise";
  const activeTenantStatus: TenantStatus = activeManagedTenant?.status || "active";

  const entitlements = useMemo(() => {
    void entitlementsVersion;
    return resolveEntitlements({
      planId: activeManagedTenant?.plan || "enterprise",
      hasManagedRecord: Boolean(activeManagedTenant),
      ciLimitOverride: activeManagedTenant?.ciLimit,
      featureOverrides: activeManagedTenant?.featureOverrides,
      overrides: activeManagedTenant?.overrides,
    });
  }, [activeManagedTenant, entitlementsVersion]);

  const logout = () => {
    AuthService.clearSession();
    setSession(null);
    window.location.href = "/login?banner=signed-out";
  };

  const switchUser = (newSession: AuthSession, options?: { silent?: boolean }) => {
    AuthService.setSession(newSession);
    setSession(newSession);
    setUserRoleState(newSession.role);
    setActiveTenantState(newSession.tenantName);
    if (!options?.silent) {
      showToast("success", "Persona Switched", `Active session is now ${newSession.name} (${newSession.role})`);
    }
  };

  const updateUserProfile = (updates: Partial<User>) => {
    if (!session) return;
    const updated = AuthService.updateUserProfile(session.userId, updates);
    if (updated) {
      const refreshed = AuthService.getSession();
      if (refreshed) {
        setSession(refreshed);
        setUserRoleState(refreshed.role);
        setActiveTenantState(refreshed.tenantName);
      }
      showToast("success", "Profile Saved", "Your profile details have been successfully updated.");
    }
  };

  const canEdit = userRole === "Editor" || userRole === "CMDB Owner" || userRole === "Admin";
  const canMerge = userRole === "CMDB Owner" || userRole === "Admin";
  const canRetire = userRole === "Admin" || userRole === "CMDB Owner";
  const canAdmin = userRole === "Admin";

  // Load CIs & Master Locations per tenant and run idempotent reference migration
  useEffect(() => {
    let isCurrent = true;
    hydratedTenantRef.current = null;
    setHydratedTenant(null);
    setIsLoaded(false);
    setLoadedCisTenant(null);
    setLoadedLocationsTenant(null);
    setCis([]);
    setLocations([]);
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    const tenantKey = `${STORAGE_KEY_PREFIX}cis_${tenantSlug}`;
    const locationsKey = `${STORAGE_KEY_PREFIX}locations_${tenantSlug}`;
    const migrationKey = `${STORAGE_KEY_PREFIX}loc_migration_${tenantSlug}`;
    const seedVersionKey = `${tenantKey}_seed_v`;
    const incCisSeededKey = `${STORAGE_KEY_PREFIX}inc_cis_seeded_${tenantSlug}`;
    const incRelsMergedKey = `${STORAGE_KEY_PREFIX}inc_rels_merged_${tenantSlug}`;

    // Check TenantCmdbStore bundle first (provisioned demo or empty workspaces; never built-in tenants)
    const managedList = listManagedTenants();
    const resolvedId = resolveTenantId(activeTenant).toLowerCase();
    const matchedManaged =
      managedList.find((t) => t.id.toLowerCase() === resolvedId) ||
      managedList.find((t) => t.name.toLowerCase() === activeTenant.trim().toLowerCase());
    const bundleTenantId = matchedManaged?.id || resolveTenantId(activeTenant);
    const tenantBundle = TenantCmdbStore.getBundle(bundleTenantId);
    setHasDemoData(Boolean(tenantBundle?.isDemo));

    if (tenantBundle && !safeGetJson<CIItem[] | null>(tenantKey, null)) {
      safeSetJson(`${STORAGE_KEY_PREFIX}rels_${tenantSlug}`, tenantBundle.relationships);
      safeSetJson(`${STORAGE_KEY_PREFIX}sources_${tenantSlug}`, tenantBundle.discoverySources);
      safeSetJson(`${STORAGE_KEY_PREFIX}dq_${tenantSlug}`, tenantBundle.dataQualityTasks);
      safeSetJson(`${STORAGE_KEY_PREFIX}att_v4_${tenantSlug}`, tenantBundle.attestationCampaigns);
      safeSetJson(`${STORAGE_KEY_PREFIX}aud_${tenantSlug}`, tenantBundle.auditHistory);
      safeSetItem(seedVersionKey, "3");
    }

    let storedLocations: CILocation[] | null = null;
    const parsedLocs = safeGetJson<CILocation[] | null>(
      locationsKey,
      null,
      (p): p is CILocation[] => Array.isArray(p) && p.length > 0
    );
    if (parsedLocs) {
      storedLocations = parsedLocs;
    }

    const applyTenantMigration = (rawCIs: CIItem[]) => {
      if (!isCurrent) return;
      const prepared = backfillTenantLocations(rawCIs, activeTenant);
      const migrated = migrateTenantLocationsAndCIs(activeTenant, storedLocations, prepared);
      safeSetJson(locationsKey, migrated.locations);
      safeSetJson(tenantKey, migrated.cis);
      safeSetJson(migrationKey, migrated.summary);
      setLocations(migrated.locations);
      setLocationMigrationSummary(migrated.summary);
      setLoadedLocationsTenant(activeTenant);
      setCis(migrated.cis);
      setLoadedCisTenant(activeTenant);
    };

    try {
      const parsed = safeGetJson<CIItem[] | null>(
        tenantKey,
        null,
        (p): p is CIItem[] => Array.isArray(p)
      );
      if (parsed) {
        const initialMap = new Map<string, CIItem>(INITIAL_CIS.map((c) => [c.id, c]));
        let hydrated = parsed.map((ci) => {
          const init = initialMap.get(ci.id);
          if (!init) return ci;
          let updated = ci;
          const isLegacyInrSeed =
            ci.id === "CI-1009" &&
            updated.revenuePerHour === 42000 &&
            (!updated.revenueCurrency || updated.revenueCurrency === "USD") &&
            (!updated.currency || updated.currency === "USD");
          const isLegacyEurSeed =
            ci.id === "CI-1040" &&
            updated.revenuePerHour === 28000 &&
            (!updated.revenueCurrency || updated.revenueCurrency === "USD") &&
            (!updated.currency || updated.currency === "USD");
          if (isLegacyInrSeed || isLegacyEurSeed) {
            updated = {
              ...updated,
              revenuePerHour: init.revenuePerHour,
              currency: init.currency,
              revenueCurrency: init.revenueCurrency,
              revenueSource: init.revenueSource,
              revenueValidFrom: init.revenueValidFrom,
              revenueDeclaredBy: init.revenueDeclaredBy,
              revenueDeclaredAt: init.revenueDeclaredAt,
              businessUnit: init.businessUnit,
              businessCapability: init.businessCapability,
            };
          }
          if (updated.revenuePerHour === undefined && init.revenuePerHour !== undefined) {
            updated = { ...updated, revenuePerHour: init.revenuePerHour };
          }
          if (updated.currency === undefined && init.currency !== undefined) {
            updated = { ...updated, currency: init.currency };
          }
          if (updated.revenueCurrency === undefined && init.revenueCurrency !== undefined) {
            updated = { ...updated, revenueCurrency: init.revenueCurrency };
          }
          if (updated.revenueSource === undefined && init.revenueSource !== undefined) {
            updated = { ...updated, revenueSource: init.revenueSource };
          }
          if (updated.revenueValidFrom === undefined && init.revenueValidFrom !== undefined) {
            updated = { ...updated, revenueValidFrom: init.revenueValidFrom };
          }
          if (updated.businessUnit === undefined && init.businessUnit !== undefined) {
            updated = { ...updated, businessUnit: init.businessUnit };
          }
          if (updated.businessCapability === undefined && init.businessCapability !== undefined) {
            updated = { ...updated, businessCapability: init.businessCapability };
          }
          if (updated.rtoMinutes === undefined && init.rtoMinutes !== undefined) {
            updated = { ...updated, rtoMinutes: init.rtoMinutes };
          }
          if (updated.rpoMinutes === undefined && init.rpoMinutes !== undefined) {
            updated = { ...updated, rpoMinutes: init.rpoMinutes };
          }
          if (!updated.locationId && !updated.location && init.location !== undefined) {
            updated = { ...updated, location: init.location };
          }
          return updated;
        });

        let backfillSeedList = backfillCISources(
          hydrated,
          stagingRecordsData as unknown as StagingDiscoveryRecord[],
          INITIAL_DISCOVERY_SOURCES
        );
        backfillSeedList = backfillTenantLocations(backfillSeedList, activeTenant);
        hydrated = backfillSeedList;

        const seedVersion = safeGetItem(seedVersionKey);
        if (seedVersion !== "3") {
          CMDBService.fetchCIs(activeTenant).then((seededCIs) => {
            if (!isCurrent) return;
            const incSeedIdSet = new Set(INCIDENT_SEED_CIS.map((c) => c.id));
            const existingIds = new Set(hydrated.map((c) => c.id));
            const existingNames = new Set(hydrated.map((c) => c.name.trim().toLowerCase()));
            const missingSeeded = (seededCIs || []).filter(
              (c) =>
                !incSeedIdSet.has(c.id) &&
                !existingIds.has(c.id) &&
                !existingNames.has(c.name.trim().toLowerCase())
            );
            let combinedList =
              missingSeeded.length > 0 ? [...hydrated, ...missingSeeded] : hydrated;
            if (
              activeTenant === "ZenDev Software Technologies" &&
              safeGetItem(incCisSeededKey) !== "1"
            ) {
              combinedList = mergeIncidentSeedCIs(combinedList).cis;
              safeSetItem(incCisSeededKey, "1");
            }
            const nextList = backfillCISources(
              combinedList,
              stagingRecordsData as unknown as StagingDiscoveryRecord[],
              INITIAL_DISCOVERY_SOURCES
            );
            safeSetItem(seedVersionKey, "3");
            applyTenantMigration(nextList);
          });
          return () => {
            isCurrent = false;
          };
        }

        if (
          activeTenant === "ZenDev Software Technologies" &&
          safeGetItem(incCisSeededKey) !== "1"
        ) {
          hydrated = mergeIncidentSeedCIs(hydrated).cis;
          safeSetItem(incCisSeededKey, "1");
        }

        applyTenantMigration(hydrated);
        return;
      }
    } catch {
      // fallback
    }

    if (tenantBundle && !safeGetJson<CIItem[] | null>(tenantKey, null)) {
      applyTenantMigration(tenantBundle.cis);
      return;
    }

    CMDBService.fetchCIs(activeTenant).then((tenantCIs) => {
      if (isCurrent && tenantCIs) {
        safeSetItem(seedVersionKey, "3");
        if (activeTenant === "ZenDev Software Technologies") {
          safeSetItem(incCisSeededKey, "1");
          safeSetItem(incRelsMergedKey, "1");
        }
        applyTenantMigration(tenantCIs);
      }
    });

    return () => {
      isCurrent = false;
    };
  }, [activeTenant]);

  // One-time cleanup/migration of legacy global relationship, audit, and v1 attestation keys
  useEffect(() => {
    const legacyRelsKey = `${STORAGE_KEY_PREFIX}rels`;
    const zenDevRelsKey = `${STORAGE_KEY_PREFIX}rels_ZenDev_Software_Technologies`;
    if (safeGetItem(legacyRelsKey) !== null) {
      const parsed = safeGetJson<unknown[] | null>(legacyRelsKey, null, (p): p is unknown[] =>
        Array.isArray(p)
      );
      if (parsed && parsed.length > 0 && !safeGetItem(zenDevRelsKey)) {
        safeSetJson(zenDevRelsKey, parsed);
      }
      safeRemoveItem(legacyRelsKey);
    }

    const legacyAudKey = `${STORAGE_KEY_PREFIX}aud`;
    const zenDevAudKey = `${STORAGE_KEY_PREFIX}aud_ZenDev_Software_Technologies`;
    if (safeGetItem(legacyAudKey) !== null) {
      const parsed = safeGetJson<unknown[] | null>(legacyAudKey, null, (p): p is unknown[] =>
        Array.isArray(p)
      );
      if (parsed && parsed.length > 0 && !safeGetItem(zenDevAudKey)) {
        safeSetJson(zenDevAudKey, parsed);
      }
      safeRemoveItem(legacyAudKey);
    }

    // Discard legacy counter-only attestation storage (v1 -> v2 migration)
    safeRemoveItem(`${STORAGE_KEY_PREFIX}att`);
  }, []);

  // Load audit history strictly per activeTenant
  useEffect(() => {
    setLoadedAudTenant(null);
    setAuditHistory([]);
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    const audKey = `${STORAGE_KEY_PREFIX}aud_${tenantSlug}`;

    const storedAud = safeGetJson<CIAuditHistory[] | null>(
      audKey,
      null,
      (p): p is CIAuditHistory[] => Array.isArray(p)
    );
    setAuditHistory(storedAud || getSeedAuditHistoryForTenant(activeTenant));
    setLoadedAudTenant(activeTenant);
  }, [activeTenant]);

  const latestCisRef = useRef<CIItem[]>(cis);
  latestCisRef.current = cis;

  // Load relationships strictly per activeTenant after CIs are hydrated (supports dynamic TEST2 ID resolution & idempotent merge)
  useEffect(() => {
    if (loadedCisTenant !== activeTenant) {
      setLoadedRelsTenant(null);
      setRelationships([]);
      return;
    }

    const currentCis = latestCisRef.current;
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    const relsKey = `${STORAGE_KEY_PREFIX}rels_${tenantSlug}`;
    const test2MergedKey = `${STORAGE_KEY_PREFIX}test2_rels_merged_${tenantSlug}`;
    const incRelsMergedKey = `${STORAGE_KEY_PREFIX}inc_rels_merged_${tenantSlug}`;

    const storedRels = safeGetJson<CIRelationship[] | null>(
      relsKey,
      null,
      (p): p is CIRelationship[] => Array.isArray(p)
    );

    if (!storedRels) {
      const seeded = getSeedRelationshipsForTenant(activeTenant, currentCis);
      if (activeTenant === "ZenDev Software Technologies") {
        safeSetItem(incRelsMergedKey, "1");
      }
      if (
        activeTenant === "ZenDev Software Technologies" &&
        currentCis.some((c) => c.name.startsWith("TEST2-") && !c.name.startsWith("TEST2-BS-"))
      ) {
        safeSetItem(test2MergedKey, "1");
      }
      setRelationships(seeded);
      setLoadedRelsTenant(activeTenant);
      return;
    }

    let resolvedRels = storedRels;
    if (
      activeTenant === "ZenDev Software Technologies" &&
      safeGetItem(test2MergedKey) !== "1"
    ) {
      const hasTest2Infra = currentCis.some(
        (c) => c.name.startsWith("TEST2-") && !c.name.startsWith("TEST2-BS-")
      );
      resolvedRels = mergeTest2Relationships(storedRels, currentCis);
      if (hasTest2Infra || resolvedRels.length > storedRels.length) {
        safeSetItem(test2MergedKey, "1");
      }
    }

    if (
      activeTenant === "ZenDev Software Technologies" &&
      safeGetItem(incRelsMergedKey) !== "1"
    ) {
      resolvedRels = mergeIncidentRelationships(resolvedRels, currentCis);
      safeSetItem(incRelsMergedKey, "1");
    }

    setRelationships(resolvedRels);
    setLoadedRelsTenant(activeTenant);
  }, [activeTenant, loadedCisTenant]);

  // Load Data Quality tasks strictly per activeTenant (migrating legacy ZenDev key once)
  useEffect(() => {
    setLoadedDQTenant(null);
    dqTasksRef.current = [];
    setDataQualityTasks([]);
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    const dqKey = `${STORAGE_KEY_PREFIX}dq_${tenantSlug}`;
    let parsed = safeGetJson<DataQualityTask[] | null>(
      dqKey,
      null,
      (p): p is DataQualityTask[] => Array.isArray(p)
    );
    if (!parsed && activeTenant === "ZenDev Software Technologies") {
      parsed = safeGetJson<DataQualityTask[] | null>(
        `${STORAGE_KEY_PREFIX}dq`,
        null,
        (p): p is DataQualityTask[] => Array.isArray(p)
      );
    }
    if (parsed) {
      dqTasksRef.current = parsed;
      setDataQualityTasks(parsed);
      setLoadedDQTenant(activeTenant);
      return;
    }
    const seededDQ =
      activeTenant === "ZenDev Software Technologies" ? INITIAL_DATA_QUALITY_TASKS : [];
    dqTasksRef.current = seededDQ;
    setDataQualityTasks(seededDQ);
    setLoadedDQTenant(activeTenant);
  }, [activeTenant]);

  // Load attestation campaigns & delegations strictly per activeTenant (v2)
  useEffect(() => {
    let isCurrent = true;
    setLoadedAttTenant(null);
    setAttestationCampaigns([]);
    setAttestationDelegations([]);
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    const attKey = `${STORAGE_KEY_PREFIX}att_v4_${tenantSlug}`;
    const delKey = `${STORAGE_KEY_PREFIX}att_delegations_v2_${tenantSlug}`;

    const storedDel = safeGetJson<OwnerDelegation[]>(
      delKey,
      [],
      (p): p is OwnerDelegation[] => Array.isArray(p)
    );
    setAttestationDelegations(storedDel);

    const storedAtt = safeGetJson<AttestationCampaign[] | null>(
      attKey,
      null,
      (p): p is AttestationCampaign[] =>
        Array.isArray(p) && p.every((c) => Boolean(c && Array.isArray(c.items)))
    );
    if (storedAtt) {
      setAttestationCampaigns(storedAtt);
      setLoadedAttTenant(activeTenant);
      return;
    }

    CMDBService.fetchAttestationCampaigns(activeTenant).then((tenantCampaigns) => {
      if (isCurrent) {
        setAttestationCampaigns(tenantCampaigns);
        setLoadedAttTenant(activeTenant);
      }
    });

    return () => {
      isCurrent = false;
    };
  }, [activeTenant]);

  // Load reconciliation rules, discovery sources, discovery runs, trust weights, and approvals per tenant
  useEffect(() => {
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    setLoadedSourcesTenant(null);
    setLoadedRulesTenant(null);
    setLoadedWeightsTenant(null);
    setLoadedApprovalsTenant(null);

    const storedRules = safeGetJson<ReconciliationRule[]>(
      `${STORAGE_KEY_PREFIX}rules_${tenantSlug}`,
      INITIAL_RECONCILIATION_RULES,
      (p): p is ReconciliationRule[] => Array.isArray(p)
    );
    setReconciliationRules(storedRules);
    setLoadedRulesTenant(activeTenant);

    const parsedSources = safeGetJson<DiscoverySource[]>(
      `${STORAGE_KEY_PREFIX}sources_${tenantSlug}`,
      INITIAL_DISCOVERY_SOURCES,
      (p): p is DiscoverySource[] => Array.isArray(p)
    );
    setDiscoverySources(parsedSources);

    const storedRuns = safeGetJson<DiscoveryRunRecord[] | null>(
      `${STORAGE_KEY_PREFIX}runs_${tenantSlug}`,
      null,
      (p): p is DiscoveryRunRecord[] => Array.isArray(p)
    );
    setDiscoveryRuns(storedRuns || buildInitialDiscoveryRuns(parsedSources));
    setLoadedSourcesTenant(activeTenant);

    const storedWeights = safeGetJson<Partial<TrustScoreWeights> | null>(
      `${STORAGE_KEY_PREFIX}weights_${tenantSlug}`,
      null,
      (p): p is Partial<TrustScoreWeights> => Boolean(p && typeof p === "object" && !Array.isArray(p))
    );
    if (storedWeights && validateTrustScoreWeights(storedWeights).valid) {
      setTrustScoreWeights({
        freshness: Number(storedWeights.freshness),
        completeness: Number(storedWeights.completeness),
        consistency: Number(storedWeights.consistency),
        relationships: Number(storedWeights.relationships),
        ownership: Number(storedWeights.ownership),
      });
    } else {
      setTrustScoreWeights(DEFAULT_TRUST_SCORE_WEIGHTS);
    }
    setLoadedWeightsTenant(activeTenant);

    const storedApprovals = safeGetJson<FourEyesApprovalRequest[]>(
      `${STORAGE_KEY_PREFIX}approvals_${tenantSlug}`,
      [],
      (p): p is FourEyesApprovalRequest[] => Array.isArray(p)
    );
    setApprovalRequests(storedApprovals);
    setLoadedApprovalsTenant(activeTenant);
  }, [activeTenant]);

  // Mark activeTenant hydrated ONLY after every tenant slice has completed loading
  useEffect(() => {
    const allSlicesHydrated =
      loadedCisTenant === activeTenant &&
      loadedLocationsTenant === activeTenant &&
      loadedRelsTenant === activeTenant &&
      loadedAudTenant === activeTenant &&
      loadedDQTenant === activeTenant &&
      loadedSourcesTenant === activeTenant &&
      loadedRulesTenant === activeTenant &&
      loadedAttTenant === activeTenant &&
      loadedWeightsTenant === activeTenant &&
      loadedApprovalsTenant === activeTenant;

    if (!allSlicesHydrated) {
      hydratedTenantRef.current = null;
      setHydratedTenant(null);
      setIsLoaded(false);
      return;
    }

    if (hydratedTenant !== activeTenant) {
      setHydratedTenant(activeTenant);
      setIsLoaded(true);
      return;
    }

    hydratedTenantRef.current = activeTenant;
  }, [
    activeTenant,
    hydratedTenant,
    loadedCisTenant,
    loadedLocationsTenant,
    loadedRelsTenant,
    loadedAudTenant,
    loadedDQTenant,
    loadedSourcesTenant,
    loadedRulesTenant,
    loadedAttTenant,
    loadedWeightsTenant,
    loadedApprovalsTenant,
  ]);

  // Save changes to localStorage per tenant (strictly gated on full hydration for activeTenant)
  const canPersistForTenant = (sliceTenant: string | null) =>
    isLoaded &&
    hydratedTenant === activeTenant &&
    hydratedTenantRef.current === activeTenant &&
    sliceTenant === activeTenant;

  useEffect(() => {
    if (!canPersistForTenant(loadedCisTenant) || cis.length === 0) return;
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    safeSetJson(`${STORAGE_KEY_PREFIX}cis_${tenantSlug}`, cis);
  }, [cis, activeTenant, isLoaded, hydratedTenant, loadedCisTenant]);

  useEffect(() => {
    if (!canPersistForTenant(loadedRulesTenant)) return;
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    safeSetJson(`${STORAGE_KEY_PREFIX}rules_${tenantSlug}`, reconciliationRules);
  }, [reconciliationRules, activeTenant, isLoaded, hydratedTenant, loadedRulesTenant]);

  useEffect(() => {
    if (!canPersistForTenant(loadedSourcesTenant)) return;
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    safeSetJson(`${STORAGE_KEY_PREFIX}sources_${tenantSlug}`, discoverySources);
    safeSetJson(`${STORAGE_KEY_PREFIX}runs_${tenantSlug}`, discoveryRuns);
  }, [discoverySources, discoveryRuns, activeTenant, isLoaded, hydratedTenant, loadedSourcesTenant]);

  useEffect(() => {
    if (!canPersistForTenant(loadedLocationsTenant)) return;
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    safeSetJson(`${STORAGE_KEY_PREFIX}locations_${tenantSlug}`, locations);
  }, [locations, activeTenant, isLoaded, hydratedTenant, loadedLocationsTenant]);

  useEffect(() => {
    if (!canPersistForTenant(loadedRelsTenant)) return;
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    safeSetJson(`${STORAGE_KEY_PREFIX}rels_${tenantSlug}`, relationships);
  }, [relationships, activeTenant, isLoaded, hydratedTenant, loadedRelsTenant]);

  useEffect(() => {
    if (!canPersistForTenant(loadedDQTenant)) return;
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    safeSetJson(`${STORAGE_KEY_PREFIX}dq_${tenantSlug}`, dataQualityTasks);
  }, [dataQualityTasks, activeTenant, isLoaded, hydratedTenant, loadedDQTenant]);

  useEffect(() => {
    if (!canPersistForTenant(loadedAudTenant)) return;
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    safeSetJson(`${STORAGE_KEY_PREFIX}aud_${tenantSlug}`, auditHistory);
  }, [auditHistory, activeTenant, isLoaded, hydratedTenant, loadedAudTenant]);

  useEffect(() => {
    if (!canPersistForTenant(loadedWeightsTenant)) return;
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    safeSetJson(`${STORAGE_KEY_PREFIX}weights_${tenantSlug}`, trustScoreWeights);
  }, [trustScoreWeights, activeTenant, isLoaded, hydratedTenant, loadedWeightsTenant]);

  useEffect(() => {
    if (!canPersistForTenant(loadedApprovalsTenant)) return;
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    safeSetJson(`${STORAGE_KEY_PREFIX}approvals_${tenantSlug}`, approvalRequests);
  }, [approvalRequests, activeTenant, isLoaded, hydratedTenant, loadedApprovalsTenant]);

  useEffect(() => {
    if (!canPersistForTenant(loadedAttTenant)) return;
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    safeSetJson(`${STORAGE_KEY_PREFIX}att_v4_${tenantSlug}`, attestationCampaigns);
    safeSetJson(`${STORAGE_KEY_PREFIX}att_delegations_v2_${tenantSlug}`, attestationDelegations);
  }, [
    attestationCampaigns,
    attestationDelegations,
    activeTenant,
    isLoaded,
    hydratedTenant,
    loadedAttTenant,
  ]);

  // Shared guarded DQ reconciliation + external "Auto-resolved" audit emitter (no render loops)
  const runDQReconciliation = (targetCis: CIItem[]) => {
    if (!targetCis || targetCis.length === 0) return;
    const prev = dqTasksRef.current;
    const next = enrichAndReconcileTasks(prev, targetCis);

    const prevMap = new Map(prev.map((t) => [t.id, t]));
    const changed =
      prev.length !== next.length ||
      next.some((t) => {
        const p = prevMap.get(t.id);
        return !p || p.status !== t.status || p.decidedAt !== t.decidedAt;
      });
    if (!changed) return;

    dqTasksRef.current = next;
    setDataQualityTasks(next);

    const autoResolvedEntries = next
      .filter((t) => {
        const p = prevMap.get(t.id);
        return t.status === "Auto-resolved" && p && p.status !== "Auto-resolved";
      })
      .map((t) => {
        const p = prevMap.get(t.id)!;
        return logAuditEvent({
          who: "System Reconciliation",
          role: "Automation Engine",
          task: t,
          ci: { id: t.ciId, name: t.ciName },
          oldValue: p.status,
          newValue: "Auto-resolved",
          allowed: true,
          reason: `CI defect (${t.issueType}) remediated outside the Data Quality flow; automatically resolved.`,
        });
      });

    if (autoResolvedEntries.length > 0) {
      setAuditHistory((prevAud) => [...autoResolvedEntries, ...prevAud]);
    }
  };

  // Reconcile Data Quality tasks whenever CIs change for the loaded tenant
  useEffect(() => {
    if (
      isLoaded &&
      hydratedTenant === activeTenant &&
      hydratedTenantRef.current === activeTenant &&
      cis.length > 0 &&
      loadedDQTenant === activeTenant &&
      loadedLocationsTenant === activeTenant
    ) {
      runDQReconciliation(cis);
    }
  }, [cis, activeTenant, isLoaded, hydratedTenant, loadedDQTenant, loadedLocationsTenant]);

  // Periodically re-evaluate time-based "Stale Discovery" tasks (mount, 5-min interval, tab focus)
  useEffect(() => {
    if (
      !isLoaded ||
      hydratedTenant !== activeTenant ||
      hydratedTenantRef.current !== activeTenant ||
      loadedDQTenant !== activeTenant ||
      loadedLocationsTenant !== activeTenant
    ) {
      return;
    }

    const evaluate = () => {
      if (hydratedTenantRef.current === activeTenant && cisRef.current.length > 0) {
        runDQReconciliation(cisRef.current);
      }
    };

    evaluate();
    const intervalId = window.setInterval(evaluate, 5 * 60 * 1000);
    window.addEventListener("focus", evaluate);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", evaluate);
    };
  }, [activeTenant, isLoaded, hydratedTenant, loadedDQTenant, loadedLocationsTenant]);

  const showToast = (
    type: ToastMessage["type"],
    title: string,
    message?: string,
    options?: { action?: ToastMessage["action"]; durationMs?: number }
  ) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [
      ...prev,
      { id, type, title, message, action: options?.action },
    ]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, options?.durationMs ?? 4500);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Dashboard Metrics Computed Dynamically
  const metrics = useMemo<DashboardMetrics>(() => {
    const total = cis.length;
    if (total === 0) {
      return {
        totalCIs: 0,
        operationalCIs: 0,
        nonOperationalCIs: 0,
        averageTrustScore: 0,
        staleCIPercentage: 0,
        staleCount: 0,
        duplicateRate: 0,
        duplicateSuspects: 0,
        missingOwnerCount: 0,
        missingOwnerPercent: 0,
        attestationCompletion: 0,
        completenessScore: 0,
        discoveryCoverage: 92,
        impactAccuracy: 9,
      };
    }

    const operational = cis.filter((c) => c.operationalStatus === "Operational").length;
    const nonOperational = cis.filter((c) => c.operationalStatus !== "Operational").length;
    const totalTrust = cis.reduce((acc, c) => acc + (c.trustScore || 0), 0);
    const avgTrust = Math.round(totalTrust / total);

    // Stale if lastDiscovered was > 14 days ago or trust freshness < 50
    const now = new Date().getTime();
    const staleCount = cis.filter((c) => {
      if (!c.lastDiscovered) return true;
      const days = (now - new Date(c.lastDiscovered).getTime()) / (1000 * 3600 * 24);
      return days > 14;
    }).length;
    const stalePercent = Math.round((staleCount / total) * 100);

    // Missing Owner
    const missingOwnerCount = cis.filter(
      (c) => !c.owner || c.owner.trim() === "" || c.owner.toLowerCase() === "unassigned"
    ).length;
    const missingOwnerPercent = Math.round((missingOwnerCount / total) * 100);

    // Duplicate suspects
    const duplicateTasks = dataQualityTasks.filter(
      (t) => t.issueType === "Duplicate Suspect" && !isResolvedDQStatus(t.status)
    ).length;
    const dupRate = Number(((duplicateTasks / total) * 100).toFixed(1));

    // Completeness (has owner, support group, environment, and businessCriticality)
    const completeCount = cis.filter(
      (c) =>
        c.owner &&
        c.owner !== "Unassigned" &&
        c.supportGroup &&
        c.supportGroup !== "Unassigned" &&
        c.environment &&
        c.businessCriticality
    ).length;
    const completenessScore = Math.round((completeCount / total) * 100);

    const attStats = dashboardAttestationMetrics(attestationCampaigns, cis, activeTenant);
    const derivedCoverage = computeEstateDiscoveryCoverage(cis, discoverySources) ?? 0;

    return {
      totalCIs: total,
      operationalCIs: operational,
      nonOperationalCIs: nonOperational,
      averageTrustScore: avgTrust,
      staleCIPercentage: stalePercent,
      staleCount,
      duplicateRate: dupRate,
      duplicateSuspects: duplicateTasks,
      missingOwnerCount,
      missingOwnerPercent,
      attestationCompletion: attStats.completionPct,
      completenessScore,
      discoveryCoverage: derivedCoverage,
      impactAccuracy: 9,
    };
  }, [cis, dataQualityTasks, attestationCampaigns, activeTenant, discoverySources]);

  const getCIById = (id: string) => cis.find((c) => c.id === id);

  // Helper to add audit record (deterministic ID sequence)
  const logAudit = (
    ciId: string,
    ciName: string,
    fieldChanged: string,
    beforeValue: string,
    afterValue: string,
    changedBy: string,
    changeType: CIAuditHistory["changeType"] = "Update",
    changeRecord?: string
  ) => {
    auditSeqRef.current += 1;
    const newRecord: CIAuditHistory = {
      id: `AUD-${Date.now()}-${auditSeqRef.current}`,
      ciId,
      ciName,
      fieldChanged,
      beforeValue: String(beforeValue || "—"),
      afterValue: String(afterValue || "—"),
      changedBy: changedBy || "Enterprise Admin",
      timestamp: new Date().toISOString(),
      changeType,
      changeRecord,
    };
    setAuditHistory((prev) => [newRecord, ...prev]);
  };

  // Add CI (routed through unified reconcileRecords pipeline with source "manual")
  const addCI = (
    newCI: Omit<CIItem, "id" | "createdAt" | "updatedAt">,
    actor = "Enterprise Admin"
  ) => {
    const now = new Date().toISOString();
    const nextIdNum = 1000 + cis.length + 1;
    const id = `CI-${nextIdNum}`;

    const compId = activeTenant.includes("Choose")
      ? "CMP_1009_CHOOSECY"
      : activeTenant.includes("Space")
      ? "CMP_1015_SPACEZEN"
      : "CMP_1001_ZENDEV";
    const compDomain = activeTenant.includes("Choose")
      ? "choosecy.zenops.io"
      : activeTenant.includes("Space")
      ? "spacezen.zenops.io"
      : "zendev.zenops.io";

    const sourceId = resolveSourceId(newCI.discoverySource || "manual", discoverySources);
    const sourceName =
      sourceId === "manual"
        ? "Manual Provisioning"
        : newCI.discoverySource || "Manual Provisioning";

    // Run rule-based identification / duplicate detection via reconcileRecords
    const reconcileResult = reconcileRecords(
      [
        {
          ...newCI,
          sourceId,
          sourceName,
          lastSeen: now,
        },
      ],
      reconciliationRules,
      cis,
      {
        discoverySources,
        nowIso: now,
        company: newCI.company || activeTenant,
        companyId: newCI.company_id || compId,
        sysDomain: newCI.sys_domain || compDomain,
      }
    );

    const matchedInfo = reconcileResult.toUpdate[0]
      ? {
          id: reconcileResult.toUpdate[0].existingCiId,
          name: reconcileResult.toUpdate[0].ciName,
          matchedKey: reconcileResult.toUpdate[0].matchedKey,
        }
      : reconcileResult.unchanged[0]
      ? {
          id: reconcileResult.unchanged[0].ciId,
          name: reconcileResult.unchanged[0].ciName,
          matchedKey: reconcileResult.unchanged[0].matchedKey,
        }
      : null;

    const hasOwner = Boolean(newCI.owner && newCI.owner.trim() !== "" && newCI.owner !== "Unassigned");
    const hasSupport = Boolean(
      newCI.supportGroup && newCI.supportGroup.trim() !== "" && newCI.supportGroup !== "Unassigned"
    );
    const isLive =
      newCI.operationalStatus === "Operational" ||
      newCI.lifecycleStatus === "In Use" ||
      newCI.lifecycleStatus === "Live";

    const proposed = reconcileResult.toCreate[0]?.proposedCI;
    const qualityFlags = [...(proposed?.qualityFlags || newCI.qualityFlags || [])];
    const scoreReasons = [...(proposed?.scoreReasons || newCI.scoreReasons || [])];

    if (matchedInfo && !qualityFlags.includes("Duplicate Suspect")) {
      qualityFlags.push("Duplicate Suspect");
      scoreReasons.push(`Matches reconciliation rule identifier key of ${matchedInfo.id}`);
    }

    // Resolve & validate locationId against active tenant master locations
    let resolvedLocId: string | null = newCI.locationId ?? null;
    if (!resolvedLocId && newCI.location) {
      const normLoc = normalizeCILocation(newCI.location);
      if (normLoc && locations.some((l) => l.id === normLoc.id)) {
        resolvedLocId = normLoc.id;
      }
    }
    if (resolvedLocId) {
      const targetLoc = locations.find((l) => l.id === resolvedLocId);
      if (!targetLoc) {
        showToast("error", "Invalid Location", "Selected location does not belong to the active tenant.");
        return { success: false, error: "Invalid tenant locationId" };
      }
      if ((targetLoc.status || "Active") === "Inactive") {
        showToast("error", "Inactive Location", `Location '${targetLoc.name}' is Inactive and cannot be assigned to new CIs.`);
        return { success: false, error: "Cannot assign Inactive location" };
      }
    }

    const { location: _discardLegacyLoc, ...restNewCI } = newCI;

    const baseItem: CIItem = {
      ...restNewCI,
      id,
      locationId: resolvedLocId,
      company: newCI.company || activeTenant,
      company_id: newCI.company_id || compId,
      sys_domain: newCI.sys_domain || compDomain,
      discoverySource: sourceName,
      sources: [
        {
          sourceId,
          externalId: extractExternalId({
            id,
            serialNumber: newCI.serialNumber,
            identificationKeys: newCI.identificationKeys,
          }),
          lastSeen: now,
        },
      ],
      firstDiscovered: newCI.firstDiscovered || now,
      lastDiscovered: newCI.lastDiscovered || now,
      lastVerified: newCI.lastVerified || now,
      qualityFlags,
      scoreReasons,
      createdAt: now,
      updatedAt: now,
    };

    const recalc = recalculateCITrustScore(baseItem, new Date(now), trustScoreWeights);
    const calculatedTrustScore =
      isLive && (!hasOwner || !hasSupport)
        ? Math.min(recalc.trustScore, 55)
        : recalc.trustScore;

    const createdItem: CIItem = {
      ...baseItem,
      trustScore: calculatedTrustScore,
      scoreComponents: recalc.scoreComponents,
      scoreReasons: scoreReasons.length > 0 ? scoreReasons : recalc.scoreReasons,
    };

    setCis((prev) => [createdItem, ...prev]);

    // Audit log
    logAudit(id, createdItem.name, "lifecycleStatus", "None", createdItem.lifecycleStatus, actor, "Create");

    const tasksToAdd: DataQualityTask[] = [];
    if (matchedInfo) {
      tasksToAdd.push({
        id: `DQ-DUP-${nextIdNum}`,
        ciId: id,
        ciName: createdItem.name,
        ciClass: createdItem.ciClass,
        issueType: "Duplicate Suspect",
        proposedFix: `Rule matched identifier key (${matchedInfo.matchedKey}) with existing CI ${matchedInfo.name} (${matchedInfo.id}). Merge or assign distinct identifier.`,
        confidence: 92,
        approver: "Elena Rostova (Data Steward)",
        status: "Pending",
        severity: "High",
        createdAt: now,
      });
    }

    // Rule: Missing ownership creates a Data Quality Task
    if (isLive && (!hasOwner || !hasSupport)) {
      tasksToAdd.push({
        id: `DQ-OWN-${nextIdNum}`,
        ciId: id,
        ciName: createdItem.name,
        ciClass: createdItem.ciClass,
        issueType: !hasOwner ? "Missing Required Ownership" : "Unassigned Support Group",
        proposedFix: `Assign primary owner and support group based on ${createdItem.environment} department ownership.`,
        confidence: 88,
        approver: "Platform Governance Team",
        status: "Pending",
        severity: "Critical",
        createdAt: now,
      });
    }

    if (tasksToAdd.length > 0) {
      setDataQualityTasks((prev) => [...tasksToAdd, ...prev]);
      showToast(
        "warning",
        matchedInfo ? "CI Created with Duplicate Alert" : "CI Created with Ownership Flags",
        matchedInfo
          ? `Created ${id}, but reconciliation rules flagged a duplicate key match (${matchedInfo.matchedKey}).`
          : `Created ${id}. Trust score is ${calculatedTrustScore}% and a Data Quality Task was opened.`
      );
    } else {
      showToast("success", "Configuration Item Created", `${createdItem.name} (${id}) has been added to the CMDB.`);
    }

    return { success: true, ci: createdItem };
  };

  // Bulk Add CIs (from CSV or external ingestion — routed through reconcileRecords)
  const bulkAddCIs = (
    newCIsList: Omit<CIItem, "id" | "createdAt" | "updatedAt">[],
    actor = "Enterprise Admin (CSV Import)"
  ) => {
    if (!newCIsList || newCIsList.length === 0) {
      showToast("error", "No Items Provided", "No valid configuration items to import.");
      return { success: false, count: 0, items: [] };
    }

    const res = executeBulkReconcileImport({
      newCIsList,
      existingCis: cis,
      reconciliationRules,
      discoverySources,
      locations,
      activeTenant,
      actor,
      existingDQTasks: dataQualityTasks,
      trustScoreWeights,
    });

    setCis(res.nextCis);

    if (res.newDQTasks.length > 0) {
      setDataQualityTasks((prev) => [...res.newDQTasks, ...prev]);
    }

    res.auditEntries.forEach((entry) => {
      logAudit(
        entry.ciId,
        entry.ciName,
        entry.fieldChanged,
        entry.beforeValue,
        entry.afterValue,
        entry.changedBy,
        entry.changeType
      );
    });

    showToast(
      "success",
      "Bulk Import Complete",
      `${res.summary.created} created, ${res.summary.mergedUpdated} merged/updated, ${res.summary.duplicateSuspect} duplicate suspect.`
    );

    return {
      success: true,
      count: res.createdItems.length + res.summary.mergedUpdated,
      items: res.createdItems,
      summary: res.summary,
    };
  };

  // Update CI (routed through reconcileRecords for precedence, duplicate checks & trust recalculation)
  const updateCI = (
    id: string,
    updates: Partial<CIItem>,
    actor = "Enterprise Admin",
    changeRecord?: string,
    options?: { silentToast?: boolean }
  ) => {
    const existing = cis.find((c) => c.id === id);
    if (!existing) {
      showToast("error", "Error", `CI ${id} not found.`);
      return { success: false, error: "CI not found" };
    }

    const now = new Date().toISOString();
    const locationsMap = new Map(locations.map((l) => [l.id, l]));

    // Validate new locationId if changed
    if (updates.locationId !== undefined && updates.locationId !== existing.locationId && updates.locationId !== null) {
      const targetLoc = locationsMap.get(updates.locationId);
      if (!targetLoc) {
        showToast("error", "Invalid Location", "Selected location does not belong to the active tenant.");
        return { success: false, error: "Invalid tenant locationId" };
      }
      if ((targetLoc.status || "Active") === "Inactive") {
        showToast("error", "Inactive Location", `Location '${targetLoc.name}' is Inactive and cannot be newly assigned.`);
        return { success: false, error: "Cannot assign Inactive location" };
      }
    }

    // Track changed fields for Audit History
    const auditEntries: Array<{ field: string; before: string; after: string }> = [];
    const fieldsToTrack: (keyof CIItem)[] = [
      "name",
      "lifecycleStatus",
      "operationalStatus",
      "environment",
      "businessCriticality",
      "owner",
      "supportGroup",
      "exactPosition",
      "dataClassification",
      "trustScore",
      "discoverySource",
      "revenuePerHour",
      "currency",
      "revenueCurrency",
      "revenueSource",
      "revenueValidFrom",
      "businessUnit",
      "businessCapability",
      "rtoMinutes",
      "rpoMinutes",
    ];

    fieldsToTrack.forEach((field) => {
      if (updates[field] !== undefined && updates[field] !== existing[field]) {
        auditEntries.push({
          field,
          before: String(existing[field] ?? "—"),
          after: String(updates[field] ?? "—"),
        });
      }
    });

    if (updates.locationId !== undefined && updates.locationId !== existing.locationId) {
      auditEntries.push({
        field: "locationId",
        before: getLocationDisplayName(existing, "Unassigned", locationsMap),
        after: getLocationDisplayName({ locationId: updates.locationId }, "Unassigned", locationsMap),
      });
    }

    const editSourceId = resolveSourceId(
      updates.discoverySource || "manual",
      discoverySources
    );
    const reconcileRes = reconcileRecords(
      [
        {
          id,
          sourceId: editSourceId,
          sourceName:
            editSourceId === "manual"
              ? "Manual Provisioning"
              : updates.discoverySource,
          lastSeen: now,
          ciClass: updates.ciClass ?? existing.ciClass,
          ...updates,
        },
      ],
      reconciliationRules,
      cis,
      {
        discoverySources,
        nowIso: now,
        isExplicitEdit: true,
      }
    );

    const reconciledCI = reconcileRes.toUpdate[0]?.mergedCI;
    const isLive =
      (updates.operationalStatus ?? existing.operationalStatus) === "Operational" ||
      (updates.lifecycleStatus ?? existing.lifecycleStatus) === "In Use" ||
      (updates.lifecycleStatus ?? existing.lifecycleStatus) === "Live";
    const currentOwner = updates.owner ?? existing.owner;
    const currentSupport = updates.supportGroup ?? existing.supportGroup;
    const missingOwner = !currentOwner || currentOwner.trim() === "" || currentOwner === "Unassigned";
    const missingSupport = !currentSupport || currentSupport.trim() === "" || currentSupport === "Unassigned";

    let newTrustScore =
      updates.trustScore ?? reconciledCI?.trustScore ?? existing.trustScore;

    // Rule: Missing ownership or support group on Live CI lowers Trust Score
    if (isLive && (missingOwner || missingSupport)) {
      newTrustScore = Math.min(newTrustScore, 50);
    }

    const { location: _discardLegacyUpdateLoc, ...sanitizedUpdates } = updates;
    const mergedBase = { ...(reconciledCI || existing), ...sanitizedUpdates };
    delete mergedBase.location;

    const updatedItem: CIItem = {
      ...mergedBase,
      sources: upsertCISourceLink(reconciledCI?.sources || existing.sources, {
        sourceId: editSourceId,
        externalId: extractExternalId({ ...existing, ...updates }),
        lastSeen: now,
      }),
      trustScore: newTrustScore,
      updatedAt: now,
    };

    setCis((prev) => prev.map((c) => (c.id === id ? updatedItem : c)));

    if (reconcileRes.conflicts.length > 0) {
      const dupTasks: DataQualityTask[] = reconcileRes.conflicts.map(
        (conflict, idx) => ({
          id: `DQ-UPD-${id.replace("CI-", "")}-${auditSeqRef.current + idx + 1}`,
          ciId: id,
          ciName: updatedItem.name,
          ciClass: updatedItem.ciClass,
          issueType: conflict.issueType,
          proposedFix: conflict.proposedFix,
          confidence: conflict.confidence,
          approver: "Elena Rostova (Data Steward)",
          status: "Pending",
          severity: conflict.severity,
          createdAt: now,
        })
      );
      setDataQualityTasks((prev) => [...dupTasks, ...prev]);
    }

    // Rule: Live CI missing Owner or Support Group creates a Data Quality Task
    if (isLive && (missingOwner || missingSupport)) {
      const issueType = missingOwner ? "Missing Required Ownership" : "Unassigned Support Group";
      const alreadyOpen = dataQualityTasks.some(
        (t) =>
          t.ciId === id &&
          t.issueType === issueType &&
          (t.status === "Pending" ||
            t.status === "Open" ||
            t.status === "Approved" ||
            t.status === "Awaiting owner acceptance")
      );
      if (!alreadyOpen) {
        const ownTask: DataQualityTask = {
          id: `DQ-OWN-${id.replace("CI-", "")}-${auditSeqRef.current + 1}`,
          ciId: id,
          ciName: updatedItem.name,
          ciClass: updatedItem.ciClass,
          issueType,
          proposedFix: `Assign primary owner and support group based on ${updatedItem.environment} department ownership.`,
          confidence: 88,
          approver: "Platform Governance Team",
          status: "Pending",
          severity: "High",
          createdAt: now,
        };
        setDataQualityTasks((prev) => [ownTask, ...prev]);
      }
    }

    // Record audits
    if (auditEntries.length === 0) {
      logAudit(id, updatedItem.name, "updatedAt", existing.updatedAt, now, actor, "Update", changeRecord);
    } else {
      auditEntries.forEach((entry) => {
        logAudit(id, updatedItem.name, entry.field, entry.before, entry.after, actor, "Update", changeRecord);
      });
    }

    if (!options?.silentToast) {
      showToast("success", "CI Updated", `${updatedItem.name} has been updated successfully.`);
    }
    return { success: true, ci: updatedItem };
  };

  const createCopilotDQTask: CMDBContextType["createCopilotDQTask"] = (
    input,
    actor = "ZenOps Copilot"
  ) => {
    const now = new Date().toISOString();
    const task: DataQualityTask = {
      id: `DQ-AI-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      ciId: input.ciId,
      ciName: input.ciName,
      ciClass: input.ciClass,
      issueType: input.issueType,
      proposedFix: input.proposedFix,
      confidence: input.confidence ?? 90,
      approver: "Elena Rostova",
      approverRole: "Data Steward · Platform Governance",
      status: "Pending",
      severity: input.severity,
      createdAt: now,
    };
    setDataQualityTasks((prev) => [task, ...prev]);
    logAudit(
      input.ciId,
      input.ciName,
      "dataQualityTask",
      "None",
      `${task.id}: ${input.issueType}`,
      actor,
      "Create",
      "COPILOT-ACTION"
    );
    return { success: true, task };
  };

  const removeCopilotDQTask: CMDBContextType["removeCopilotDQTask"] = (
    taskId,
    actor = "ZenOps Copilot"
  ) => {
    const target = dataQualityTasks.find((t) => t.id === taskId);
    setDataQualityTasks((prev) => prev.filter((t) => t.id !== taskId));
    if (target) {
      logAudit(
        target.ciId,
        target.ciName,
        "dataQualityTask",
        `${target.id}: ${target.issueType}`,
        "Reverted (Undo)",
        actor,
        "Update",
        "COPILOT-UNDO"
      );
    }
  };

  const revertAttestationReminder: CMDBContextType["revertAttestationReminder"] = (
    campaignId,
    ownerName,
    previousTimestamp,
    actor = "ZenOps Copilot"
  ) => {
    const campaign = attestationCampaigns.find((c) => c.id === campaignId);
    setAttestationCampaigns((prev) =>
      prev.map((c) => {
        if (c.id !== campaignId) return c;
        const nextMap = { ...(c.lastRemindedAt || {}) };
        if (previousTimestamp) {
          nextMap[ownerName] = previousTimestamp;
        } else {
          delete nextMap[ownerName];
        }
        return { ...c, lastRemindedAt: nextMap };
      })
    );
    if (campaign) {
      logAudit(
        campaignId,
        campaign.name,
        "attestationReminder",
        `Reminder sent to ${ownerName}`,
        "Reverted (Undo)",
        actor,
        "Attestation",
        "COPILOT-UNDO"
      );
    }
  };

  // Create a Four-Eyes pending approval request
  const createApprovalRequest = (params: {
    actionType: FourEyesActionType;
    actionLabel: string;
    targetId: string;
    targetName: string;
    environment?: string;
    reason?: string;
    changeRecord?: string;
    payload?: Record<string, any>;
  }): FourEyesApprovalRequest => {
    const req: FourEyesApprovalRequest = {
      id: `APR-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      actionType: params.actionType,
      actionLabel: params.actionLabel,
      targetId: params.targetId,
      targetName: params.targetName,
      environment: params.environment || "Production",
      tenantId: resolveTenantId(activeTenant),
      requesterId: session?.userId || "USR-DEMO",
      requesterName: session?.name || "Demo User",
      requesterRole: String(userRole || session?.role || "CMDB Administrator"),
      requestedAt: new Date().toISOString(),
      status: "Pending",
      reason: params.reason,
      changeRecord: params.changeRecord,
      payload: params.payload,
    };

    setApprovalRequests((prev) => [req, ...prev]);

    logAudit(
      params.targetId,
      params.targetName,
      "fourEyesRequest",
      "Requested",
      `Pending Second Approver (${req.id})`,
      `${req.requesterName} (${req.requesterRole})`,
      "Policy",
      params.changeRecord || params.reason
    );

    showToast(
      "info",
      "Pending Four-Eyes Approval",
      `${params.actionLabel} for ${params.targetName} requires a second approver under Governance -> Pending Approvals.`
    );

    return req;
  };

  // Retire CI
  const retireCI = (
    id: string,
    changeRecord?: string,
    reason?: string,
    actor = "Enterprise Admin",
    options?: { approvedBy?: string }
  ) => {
    const existing = cis.find((c) => c.id === id);
    if (!existing) {
      showToast("error", "Error", "CI not found.");
      return { success: false, error: "CI not found" };
    }

    // Rule: Production CI retirement requires a Change Record
    if (existing.environment === "Production" && (!changeRecord || changeRecord.trim() === "")) {
      showToast(
        "error",
        "Change Record Required",
        "Retirement of Production CIs requires an approved Change Record (e.g. CHG-XXXX)."
      );
      return { success: false, error: "Production retirement requires a Change Record" };
    }

    // Four-Eyes rule for Production retires unless already dual-approved
    if (existing.environment === "Production" && !options?.approvedBy) {
      const pending = createApprovalRequest({
        actionType: "ci_retire",
        actionLabel: "Retire Production CI",
        targetId: existing.id,
        targetName: existing.name,
        environment: existing.environment,
        reason: reason || "Production CI retirement",
        changeRecord,
        payload: {
          ciId: existing.id,
          changeRecord,
          reason,
          actor,
        },
      });
      return { success: true, pendingApproval: true, approvalId: pending.id };
    }

    const now = new Date().toISOString();
    const updated: CIItem = {
      ...existing,
      lifecycleStatus: "Retired",
      operationalStatus: "Non-operational",
      changeRecord: changeRecord || existing.changeRecord,
      updatedAt: now,
    };

    setCis((prev) => prev.map((c) => (c.id === id ? updated : c)));

    // Flag connected relationships as stale when a CI is retired
    setRelationships((prev) =>
      prev.map((rel) =>
        rel.parentCiId === id || rel.childCiId === id
          ? {
              ...rel,
              status: "stale",
              notes: `${rel.notes ? rel.notes + " | " : ""}Endpoint ${id} retired (${changeRecord || "No CR"})`,
            }
          : rel
      )
    );

    const auditActor = options?.approvedBy
      ? `${actor} (Second Approver: ${options.approvedBy})`
      : actor;

    logAudit(
      id,
      existing.name,
      "lifecycleStatus",
      existing.lifecycleStatus,
      "Retired",
      auditActor,
      "Retire",
      changeRecord
    );

    logAudit(
      id,
      existing.name,
      "operationalStatus",
      existing.operationalStatus,
      "Non-operational",
      auditActor,
      "Retire",
      changeRecord
    );

    showToast(
      "success",
      "CI Retired Successfully",
      `${existing.name} (${id}) is now set to Retired under Change Record ${changeRecord || "N/A"}.`
    );
    return { success: true };
  };

  const approveFourEyesRequest = (
    requestId: string,
    comment?: string
  ): { success: boolean; error?: string } => {
    const req = approvalRequests.find((r) => r.id === requestId);
    if (!req) {
      return { success: false, error: "Approval request not found." };
    }
    if (req.status !== "Pending") {
      return { success: false, error: "Request has already been decided." };
    }

    const approverId = session?.userId || "USR-DEMO";
    const approverName = session?.name || "Demo User";
    const approverEmail = session?.email || "approver@zenops.local";
    const approverRole = String(userRole || session?.role || "CMDB Administrator");
    const currentTenantId = resolveTenantId(activeTenant);

    // Item 8: Validate second approver via RBAC policy engine (must hold task.approve,
    // belong to the same tenant, must NOT be the requester, and CMDB Admin is blocked by SoD).
    const approverValidation = validateFourEyesApprover({
      approver: {
        id: approverId,
        name: approverName,
        email: approverEmail,
        role: approverRole,
        tenantId: resolveTenantId(session?.tenantId || currentTenantId),
        groups: session?.groups || [],
        services: session?.services || [],
      },
      requesterId: req.requesterId,
      requesterName: req.requesterName,
      requesterRole: req.requesterRole,
      tenantId: currentTenantId,
      targetName: req.targetName,
      actionType: req.actionType,
    });

    if (!approverValidation.allowed) {
      showToast("error", "Dual Custody Blocked", approverValidation.reason);
      return { success: false, error: approverValidation.reason };
    }

    const nowIso = new Date().toISOString();
    const approverLabel = `${approverName} (${approverRole})`;

    // Execute underlying action
    if (req.actionType === "ci_retire") {
      const exec = retireCI(
        req.payload?.ciId || req.targetId,
        req.payload?.changeRecord || req.changeRecord || "CHG-FOUR-EYES",
        req.payload?.reason || req.reason,
        req.requesterName,
        { approvedBy: approverLabel }
      );
      if (!exec.success) {
        return { success: false, error: exec.error || "Failed to execute CI retire." };
      }
    } else if (req.actionType === "ci_merge") {
      const targetId = req.payload?.ciId || req.targetId;
      const targetCI = cis.find(
        (c) => c.id === targetId || c.name.toLowerCase() === req.targetName.toLowerCase()
      );
      if (targetCI) {
        setCis((prev) =>
          prev.map((c) =>
            c.id === targetCI.id
              ? {
                  ...c,
                  qualityFlags: (c.qualityFlags || []).filter(
                    (f) => f !== "Duplicate Suspect"
                  ),
                  updatedAt: nowIso,
                }
              : c
          )
        );
      }
      logAudit(
        req.targetId,
        req.targetName,
        "ireMerge",
        "Pending Four-Eyes Merge",
        `Merged (Approved by ${approverLabel})`,
        approverLabel,
        "Reconcile",
        comment || req.reason
      );
    } else if (req.actionType === "role_assign") {
      const roleKey = String(req.payload?.newRoleKey || req.targetId);
      const roleName = String(req.payload?.newRoleName || req.targetName);
      const targetUserName = String(req.payload?.targetUserName || req.targetName);
      const targetUserEmail = String(req.payload?.targetUserEmail || "");

      const secEntry = AccessAuditService.append({
        actorId: approverId,
        actorEmail: session?.email || "approver@zenops.local",
        actorName: approverName,
        actorRole: approverRole,
        permission: PERMISSIONS.ROLES_ASSIGN,
        tenantId: resolveTenantId(activeTenant),
        allowed: true,
        reason: `Dual-custody approved privileged role assignment '${roleName}' (${roleKey}) for ${targetUserName}${targetUserEmail ? ` (${targetUserEmail})` : ""}. Requested by ${req.requesterName}.`,
        auditFlag: "ROLE_ASSIGNMENT_APPROVED",
        metadata: {
          requestId: req.id,
          roleKey,
          targetUserName,
          targetUserEmail,
          requester: req.requesterName,
          secondApprover: approverLabel,
        },
      });

      RoleHoldersService.addRoleChange({
        timestamp: nowIso,
        roleKey,
        roleName,
        action: "assigned",
        assignedBy: req.requesterName,
        secondApprover: approverLabel,
        reason: `Assigned '${roleName}' to ${targetUserName} (Four-Eyes Approved)`,
        auditLogId: secEntry.id,
        version: 1,
      });

      logAudit(
        req.targetId,
        req.targetName,
        "roleAssignment",
        "Pending Dual Custody",
        `Role '${roleName}' assigned to ${targetUserName} (Approved by ${approverLabel})`,
        approverLabel,
        "Policy",
        comment || req.reason
      );
    }

    setApprovalRequests((prev) =>
      prev.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: "Approved",
              decidedBy: approverName,
              decidedByRole: approverRole,
              decidedAt: nowIso,
              decisionReason: comment || "Approved under Four-Eyes dual custody.",
            }
          : r
      )
    );

    logAudit(
      req.id,
      req.targetName,
      "fourEyesDecision",
      "Pending",
      `Approved by ${approverLabel}`,
      approverLabel,
      "Policy",
      comment || req.changeRecord
    );

    showToast(
      "success",
      "Four-Eyes Request Approved",
      `${req.actionLabel} for ${req.targetName} approved by ${approverName} (${approverRole}).`
    );
    return { success: true };
  };

  const rejectFourEyesRequest = (
    requestId: string,
    reason?: string
  ): { success: boolean; error?: string } => {
    const req = approvalRequests.find((r) => r.id === requestId);
    if (!req) {
      return { success: false, error: "Approval request not found." };
    }
    if (req.status !== "Pending") {
      return { success: false, error: "Request has already been decided." };
    }

    const reviewerName = session?.name || "Demo User";
    const reviewerRole = String(userRole || session?.role || "CMDB Administrator");
    const reviewerId = session?.userId || "USR-DEMO";

    const sameIdentity =
      reviewerId === req.requesterId &&
      reviewerName.toLowerCase() === req.requesterName.toLowerCase() &&
      reviewerRole.toLowerCase() === req.requesterRole.toLowerCase();
    if (sameIdentity) {
      const msg =
        "Four-eyes violation: the requester cannot reject/decide their own request. Switch user or role first.";
      showToast("error", "Dual Custody Blocked", msg);
      return { success: false, error: msg };
    }

    const nowIso = new Date().toISOString();
    const reviewerLabel = `${reviewerName} (${reviewerRole})`;

    setApprovalRequests((prev) =>
      prev.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: "Rejected",
              decidedBy: reviewerName,
              decidedByRole: reviewerRole,
              decidedAt: nowIso,
              decisionReason: reason || "Rejected during four-eyes review.",
            }
          : r
      )
    );

    logAudit(
      req.id,
      req.targetName,
      "fourEyesDecision",
      "Pending",
      `Rejected by ${reviewerLabel}`,
      reviewerLabel,
      "Policy",
      reason || "Rejected by second reviewer"
    );

    showToast(
      "warning",
      "Four-Eyes Request Rejected",
      `${req.actionLabel} for ${req.targetName} was rejected.`
    );
    return { success: true };
  };

  const requestCiOwnerAction = (params: {
    actionType: "ci_retire" | "ci_merge";
    ci: CIItem;
    reason: string;
    changeRecord?: string;
    mergeTargetName?: string;
  }): { success: boolean; request?: FourEyesApprovalRequest; error?: string } => {
    const { actionType, ci, reason, changeRecord, mergeTargetName } = params;
    if (!reason.trim()) {
      return { success: false, error: "Justification reason is required." };
    }

    const actionLabel =
      actionType === "ci_retire"
        ? ci.environment === "Production"
          ? "Production CI Retire Request (Steward + Four-Eyes)"
          : "CI Retire Request (Data Steward Queue)"
        : ci.environment === "Production"
        ? "Production CI Merge Request (Steward + Four-Eyes)"
        : "CI Merge Request (Data Steward Queue)";

    const created = createApprovalRequest({
      actionType,
      actionLabel,
      targetId: ci.id,
      targetName: ci.name,
      environment: ci.environment,
      reason: reason.trim(),
      changeRecord: changeRecord?.trim() || "CHG-OWNER-REQ",
      payload: {
        ciId: ci.id,
        changeRecord: changeRecord?.trim() || "CHG-OWNER-REQ",
        reason: reason.trim(),
        mergeTargetName,
        requestedByRole: "ci_owner",
        stewardQueue: true,
      },
    });

    showToast(
      "info",
      "Submitted to Steward Queue",
      `${actionLabel} for ${ci.name} added to Pending Approvals.`
    );
    return { success: true, request: created };
  };

  const deleteCI = (id: string, actor = "Enterprise Admin") => {
    const existing = cis.find((c) => c.id === id);
    if (!existing) return;
    setCis((prev) => prev.filter((c) => c.id !== id));
    setRelationships((prev) =>
      prev.filter((r) => r.parentCiId !== id && r.childCiId !== id)
    );
    logAudit(id, existing.name, "status", existing.lifecycleStatus, "Deleted", actor, "Retire");
    showToast("info", "CI Removed", `${existing.name} has been deleted from the CMDB.`);
  };

  const recalcTrustForCiIds = (ciIds: string[]) => {
    const idSet = new Set(ciIds);
    const now = new Date();
    setCis((prev) =>
      prev.map((ci) => {
        if (!idSet.has(ci.id)) return ci;
        const recalc = recalculateCITrustScore(ci, now, trustScoreWeights);
        return {
          ...ci,
          trustScore: recalc.trustScore,
          scoreComponents: recalc.scoreComponents,
          scoreReasons: recalc.scoreReasons,
        };
      })
    );
  };

  // Relationships
  const addRelationship = (rel: Omit<CIRelationship, "id" | "createdAt">) => {
    if (!canEdit) {
      showToast("error", "Permission Denied", "You need editor or administrator privileges to add relationship edges.");
      return;
    }
    const id = `REL-${Date.now().toString().slice(-4)}`;
    const nowIso = new Date().toISOString();
    const newRel: CIRelationship = {
      ...rel,
      id,
      createdAt: nowIso,
      source: rel.source || "manual",
      status: rel.status || "active",
      lastSeen: rel.lastSeen || nowIso,
      lastConfirmed: rel.lastConfirmed || nowIso,
    };
    setRelationships((prev) => [...prev, newRel]);
    recalcTrustForCiIds([rel.parentCiId, rel.childCiId]);
    showToast(
      "success",
      "Relationship Linked",
      `${rel.parentCiName} → ${rel.childCiName} (${rel.relationshipType})`
    );
  };

  const deleteRelationship = (id: string) => {
    if (!canEdit) {
      showToast("error", "Permission Denied", "You need editor or administrator privileges to delete relationship edges.");
      return;
    }
    const target = relationships.find((r) => r.id === id);
    setRelationships((prev) => prev.filter((r) => r.id !== id));
    if (target) {
      recalcTrustForCiIds([target.parentCiId, target.childCiId]);
    }
    showToast("info", "Relationship Removed", "Dependency link disconnected.");
  };

  const approveRelationship = (id: string) => {
    if (!canEdit) {
      showToast("error", "Permission Denied", "You need editor or administrator privileges to approve relationships.");
      return;
    }
    const target = relationships.find((r) => r.id === id);
    const nowIso = new Date().toISOString();
    setRelationships((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, status: "active", lastSeen: nowIso, lastConfirmed: nowIso } : r
      )
    );
    if (target) {
      recalcTrustForCiIds([target.parentCiId, target.childCiId]);
    }
    showToast("success", "Relationship Approved", "Discovered edge has been approved and activated.");
  };

  const rejectRelationship = (id: string) => {
    if (!canEdit) {
      showToast("error", "Permission Denied", "You need editor or administrator privileges to reject relationships.");
      return;
    }
    const target = relationships.find((r) => r.id === id);
    setRelationships((prev) => prev.filter((r) => r.id !== id));
    if (target) {
      recalcTrustForCiIds([target.parentCiId, target.childCiId]);
    }
    showToast("info", "Relationship Rejected", "Pending relationship edge was rejected and removed.");
  };

  const getCIRelationships = (ciId: string) => {
    const parents = relationships.filter((r) => r.childCiId === ciId);
    const children = relationships.filter((r) => r.parentCiId === ciId);
    return { parents, children };
  };

  // Impact Analysis (Full Cycle-Safe BFS with Depth, Paths, and Typed Weights)
  const getImpactAnalysis = (
    ciId: string,
    mode: "upstream" | "downstream" = "upstream",
    maxDepth = 6,
    weights: BlastRadiusWeights = DEFAULT_BLAST_RADIUS_WEIGHTS,
    displayCurrency: string = "USD"
  ): ImpactAnalysisResult | null => {
    return computeImpactAnalysis(
      ciId,
      cis,
      relationships,
      mode,
      maxDepth,
      weights,
      displayCurrency as any
    );
  };

  // Optimistic DQ mutation helper with immediate persistence & rollback on error
  const commitDQMutation = (
    updater: (prev: DataQualityTask[]) => DataQualityTask[],
    actionLabel: string
  ): boolean => {
    const snapshot = dqTasksRef.current;
    const next = updater(snapshot);
    dqTasksRef.current = next;
    setDataQualityTasks(next);
    if (!isLoaded || hydratedTenantRef.current !== activeTenant || loadedDQTenant !== activeTenant) {
      return true;
    }
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    safeSetJson(`${STORAGE_KEY_PREFIX}dq_${tenantSlug}`, next);
    return true;
  };

  // Data Quality Tasks Actions
  const approveDQTask = (taskId: string, actor = "Elena Rostova") => {
    const task = dataQualityTasks.find((t) => t.id === taskId);
    if (!task) return;

    const ok = commitDQMutation(
      (prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, status: "Approved", decidedAt: new Date().toISOString() } : t
        ),
      "Approve Task"
    );
    if (!ok) return;

    const auditEntry = logAuditEvent({
      who: actor,
      role: "Data Steward",
      task: taskId,
      ci: { id: task.ciId, name: task.ciName },
      oldValue: task.status,
      newValue: "Approved",
      allowed: true,
      reason: `Governance fix proposal for ${task.ciName} approved by steward`,
    });
    setAuditHistory((prev) => [auditEntry, ...prev]);

    showToast("success", "Task Approved", `Data Quality Task ${taskId} for ${task.ciName} has been approved.`);
  };

  const rejectDQTask = (taskId: string, actor = "Elena Rostova", reason = "Rejected by data steward") => {
    const task = dataQualityTasks.find((t) => t.id === taskId);
    if (!task) return;

    const ok = commitDQMutation(
      (prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, status: "Rejected", decidedAt: new Date().toISOString() } : t
        ),
      "Reject Task"
    );
    if (!ok) return;

    const auditEntry = logAuditEvent({
      who: actor,
      role: "Data Steward",
      task: taskId,
      ci: { id: task.ciId, name: task.ciName },
      oldValue: task.status,
      newValue: "Rejected",
      allowed: true,
      reason,
    });
    setAuditHistory((prev) => [auditEntry, ...prev]);

    showToast("info", "Task Rejected", `Data Quality Task ${taskId} was marked as rejected.`);
  };

  const dismissDQTask = (
    taskId: string,
    category: string,
    reason: string,
    actor = "Elena Rostova"
  ) => {
    const task = dataQualityTasks.find((t) => t.id === taskId);
    if (!task) return;

    const ok = commitDQMutation(
      (prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: "Dismissed",
                dismissCategory: category,
                dismissReason: reason,
                decidedAt: new Date().toISOString(),
              }
            : t
        ),
      "Dismiss Task"
    );
    if (!ok) return;

    const auditEntry = logAuditEvent({
      who: actor,
      role: "Data Steward",
      task: taskId,
      ci: { id: task.ciId, name: task.ciName },
      oldValue: task.status,
      newValue: `Dismissed (${category})`,
      allowed: true,
      reason,
    });
    setAuditHistory((prev) => [auditEntry, ...prev]);

    showToast("info", "Task Dismissed", `Task ${taskId} dismissed (${category}). Reason recorded in audit trail.`);
  };

  const requestOwnerAcceptance = (taskId: string, actor = "Elena Rostova") => {
    const task = dataQualityTasks.find((t) => t.id === taskId);
    if (!task) return;

    const proposedOwnerName = task.proposedOwner?.name || "David Chen (Enterprise Architect)";

    const ok = commitDQMutation(
      (prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, status: "Awaiting owner acceptance" } : t
        ),
      "Request Owner Acceptance"
    );
    if (!ok) return;

    const auditEntry = logAuditEvent({
      who: actor,
      role: "Data Steward",
      task: taskId,
      ci: { id: task.ciId, name: task.ciName },
      oldValue: "Unassigned",
      newValue: `Awaiting acceptance by ${proposedOwnerName}`,
      allowed: true,
      reason: "Sent proposed ownership assignment to designated owner",
    });
    setAuditHistory((prev) => [auditEntry, ...prev]);

    showToast(
      "info",
      "Owner Acceptance Requested",
      `Assignment dispatched to ${proposedOwnerName}. Awaiting owner confirmation.`
    );
  };

  const acceptOwnerAssignment = (taskId: string, actor = "David Chen") => {
    const task = dataQualityTasks.find((t) => t.id === taskId);
    if (!task) return;

    const ok = commitDQMutation(
      (prev) =>
        prev.map((t) =>
          t.id === taskId
            ? { ...t, status: "Applied", decidedAt: new Date().toISOString() }
            : t
        ),
      "Accept Ownership"
    );
    if (!ok) return;

    const target = cis.find((c) => c.id === task.ciId);
    const ownerName = task.proposedOwner?.name || "David Chen (Enterprise Architect)";
    const teamName = task.proposedOwner?.team || "Core Infrastructure & Cloud Ops";

    if (target) {
      updateCI(
        target.id,
        {
          owner: ownerName,
          supportGroup: teamName,
          trustScore: Math.min(95, (target.trustScore || 45) + 25),
        },
        actor
      );
    }

    const auditEntry = logAuditEvent({
      who: actor,
      role: "CI Owner",
      task: taskId,
      ci: { id: task.ciId, name: task.ciName },
      oldValue: "Unassigned",
      newValue: `${ownerName} (${teamName})`,
      allowed: true,
      reason: "Owner accepted technical stewardship and support group assignment",
    });
    setAuditHistory((prev) => [auditEntry, ...prev]);

    showToast(
      "success",
      "Ownership Accepted & Applied",
      `Ownership confirmed by ${ownerName}. Trust score restored (+25 pts).`
    );
  };

  const applyComplianceWithEvidence = (
    taskId: string,
    evidenceDoc: string,
    humanApprover: string,
    actor = "Amara Okafor"
  ) => {
    const task = dataQualityTasks.find((t) => t.id === taskId);
    if (!task) return;

    const ok = commitDQMutation(
      (prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: "Applied",
                evidenceRef: evidenceDoc,
                approver: humanApprover,
                decidedAt: new Date().toISOString(),
              }
            : t
        ),
      "Apply Compliance Fix"
    );
    if (!ok) return;

    const target = cis.find((c) => c.id === task.ciId);
    if (target) {
      updateCI(
        target.id,
        {
          complianceFlags: Array.from(new Set([...(target.complianceFlags || []), "NIST-800-53"])),
          trustScore: Math.min(100, (target.trustScore || 80) + 10),
        },
        humanApprover
      );
    }

    const auditEntry = logAuditEvent({
      who: humanApprover,
      role: "Compliance Officer",
      task: taskId,
      ci: { id: task.ciId, name: task.ciName },
      oldValue: "None (Uncertified)",
      newValue: `NIST-800-53 (Evidence: ${evidenceDoc})`,
      allowed: true,
      reason: `Attested by ${humanApprover} with linked audit evidence`,
    });
    setAuditHistory((prev) => [auditEntry, ...prev]);

    showToast(
      "success",
      "Compliance Flag Applied",
      `NIST-800-53 certification applied for ${task.ciName}. Linked evidence: ${evidenceDoc}`
    );
  };

  const applyDQTask = (taskId: string, actor = "Marcus Vance", fixOptionId?: string) => {
    const task = dataQualityTasks.find((t) => t.id === taskId);
    if (!task) return;

    const target = cis.find((c) => c.id === task.ciId);

    // If an alternative fix option was selected: "retire"
    if (fixOptionId === "retire") {
      const ok = commitDQMutation(
        (prev) =>
          prev.map((t) =>
            t.id === taskId ? { ...t, status: "Applied", decidedAt: new Date().toISOString() } : t
          ),
        "Apply Task"
      );
      if (!ok) return;

      if (target) {
        retireCI(
          target.id,
          "DQ-DECOM-CHOSEN",
          "Decommissioned via Data Quality Staleness alternative choice",
          actor
        );
      }

      const auditEntry = logAuditEvent({
        who: actor,
        role: "CMDB Manager",
        task: taskId,
        ci: { id: task.ciId, name: task.ciName },
        oldValue: target?.operationalStatus || "Operational",
        newValue: "Retired (End of Life)",
        allowed: true,
        reason: "Asset retired per Data Quality staleness review",
      });
      setAuditHistory((prev) => [auditEntry, ...prev]);

      showToast("warning", "CI Retired", `${task.ciName} has been decommissioned and marked as Retired.`);
      return;
    }

    if (task.issueType === "Missing Required Ownership" || task.issueType === "Unassigned Support Group") {
      requestOwnerAcceptance(taskId, actor);
      return;
    }
    if (task.issueType === "Compliance Mismatch") {
      applyComplianceWithEvidence(
        taskId,
        task.evidenceRef || "https://vault.zenops.io/compliance/SOC2_Equinix_DC1_Certification_2026.pdf",
        task.approver || "Amara Okafor",
        actor
      );
      return;
    }

    const ok = commitDQMutation(
      (prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, status: "Applied", decidedAt: new Date().toISOString() } : t
        ),
      "Apply Task"
    );
    if (!ok) return;

    if (target) {
      if (task.issueType === "Stale Discovery") {
        updateCI(
          target.id,
          {
            lastDiscovered: new Date().toISOString(),
            trustScore: Math.min(100, (target.trustScore || 50) + 16),
          },
          actor
        );
      } else if (task.issueType === "Attribute Conflict") {
        updateCI(
          target.id,
          {
            trustScore: Math.min(100, (target.trustScore || 70) + 15),
          },
          actor
        );
      } else if (task.issueType === "Duplicate Suspect") {
        updateCI(
          target.id,
          {
            lifecycleStatus: "In Use",
            trustScore: Math.min(100, (target.trustScore || 70) + 12),
          },
          actor
        );
      }
    }

    const auditEntry = logAuditEvent({
      who: actor,
      role: "CMDB Manager",
      task: taskId,
      ci: { id: task.ciId, name: task.ciName },
      oldValue: task.diff?.before || "Degraded",
      newValue: task.diff?.after || "Restored",
      allowed: true,
      reason: task.proposedFix,
    });
    setAuditHistory((prev) => [auditEntry, ...prev]);

    showToast("success", "Remediation Applied", `Proposed fix for ${task.ciName} applied. CI trust score restored.`);
  };

  const bulkApplyEligibleTasks = (
    threshold = 85,
    actor = "Bulk Auto-Remediator",
    scopedTaskIds?: string[]
  ) => {
    const taskPool =
      scopedTaskIds !== undefined
        ? dataQualityTasks.filter((t) => scopedTaskIds.includes(t.id))
        : dataQualityTasks;
    const evaluation = evaluateBulkApply(taskPool, threshold, cis);
    const eligible = evaluation.eligibleTasks;
    const appliedIds = eligible.map((t) => t.id);
    const appliedIdSet = new Set(appliedIds);

    const ok = commitDQMutation(
      (prev) =>
        prev.map((t) =>
          appliedIdSet.has(t.id) ? { ...t, status: "Applied", decidedAt: new Date().toISOString() } : t
        ),
      "Bulk Apply"
    );
    if (!ok) return { count: 0, appliedIds: [] };

    eligible.forEach((task) => {
      const target = cis.find((c) => c.id === task.ciId);
      if (target) {
        if (task.issueType === "Stale Discovery") {
          updateCI(
            target.id,
            {
              lastDiscovered: new Date().toISOString(),
              trustScore: Math.min(100, (target.trustScore || 50) + 16),
            },
            actor
          );
        } else if (task.issueType === "Attribute Conflict") {
          updateCI(
            target.id,
            {
              trustScore: Math.min(100, (target.trustScore || 70) + 15),
            },
            actor
          );
        } else if (task.issueType === "Duplicate Suspect") {
          updateCI(
            target.id,
            {
              trustScore: Math.min(100, (target.trustScore || 70) + 12),
            },
            actor
          );
        }
      }

      const auditEntry = logAuditEvent({
        who: actor,
        role: "Automation",
        task: task.id,
        ci: { id: task.ciId, name: task.ciName },
        oldValue: task.diff?.before || "Degraded",
        newValue: task.diff?.after || "Restored",
        allowed: true,
        reason: `Auto-applied high-confidence (${task.confidence}%) low-risk remediation`,
      });
      setAuditHistory((prev) => [auditEntry, ...prev]);
    });

    showToast(
      "success",
      "Bulk Remediations Applied",
      `Successfully applied ${eligible.length} safe high-confidence remediations across ${activeTenant}.`
    );

    return { count: eligible.length, appliedIds };
  };

  // Discovery Run: RBAC checked, routes payloads through reconcileRecords, applies creates/updates/conflicts/pending edges + writes per-CI & summary audit logs
  const triggerDiscoveryRun = (
    sourceId: string,
    actor?: string,
    customPayloads?: ReconcileInputRecord[]
  ): DiscoveryRunRecord | null => {
    const source = discoverySources.find((s) => s.id === sourceId);
    if (!source) return null;

    const resolvedActor = actor || session?.name || "Discovery Admin";

    // RBAC check when authenticated session is active (or legacy admin/merge guard)
    if (session) {
      const userCtx = buildSessionUserContext(
        { ...session, role: userRole || session.role },
        activeTenant
      );
      const decision = userCtx
        ? can(userCtx, PERMISSIONS.DISCOVERY_CONFIGURE)
        : { allowed: false, reason: "Missing active user session" };
      if (!decision.allowed) {
        const denyReason = decision.reason || "Permission 'discovery.configure' denied.";
        logAudit(
          source.id,
          source.name,
          "permissionDenied",
          PERMISSIONS.DISCOVERY_CONFIGURE,
          `Denied: ${denyReason}`,
          resolvedActor,
          "Reconcile",
          source.id
        );
        showToast("error", "Permission Denied", denyReason);
        return null;
      }
    } else if (!canAdmin && !canMerge) {
      showToast("error", "Permission Denied", "Insufficient permissions to trigger discovery scans.");
      return null;
    }

    const nowIso = new Date().toISOString();
    const jobNum = 1000 + discoveryRuns.length + 1;
    const jobId = `JOB-${source.id.replace("DSC-", "")}-${jobNum}`;

    const compId = activeTenant.includes("Choose")
      ? "CMP_1009_CHOOSECY"
      : activeTenant.includes("Space")
      ? "CMP_1015_SPACEZEN"
      : "CMP_1001_ZENDEV";
    const compDomain = activeTenant.includes("Choose")
      ? "choosecy.zenops.io"
      : activeTenant.includes("Space")
      ? "spacezen.zenops.io"
      : "zendev.zenops.io";

    const stagingList = (stagingRecordsData as unknown as StagingDiscoveryRecord[]).filter(
      (rec) =>
        resolveTenantId(rec.tenantId || rec.companyId || rec.companyName || "CMP_1001_ZENDEV") ===
        compId
    );
    const payloads =
      customPayloads ??
      buildDiscoveryPayloadsForSource(source, stagingList, cis, nowIso);

    const result = reconcileRecords(payloads, reconciliationRules, cis, {
      discoverySources,
      locations,
      nowIso,
      company: activeTenant,
      companyId: compId,
      sysDomain: compDomain,
    });

    // Apply creates & updates to CI list deterministically
    let nextIdNum = 1000 + cis.length;
    const createdCIs: CIItem[] = result.toCreate.map((cand) => {
      nextIdNum += 1;
      const newId = cand.proposedCI.id || `CI-${nextIdNum}`;
      return {
        ...cand.proposedCI,
        id: newId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    });

    const updatesById = new Map(
      result.toUpdate.map((u) => [u.existingCiId, u.mergedCI])
    );
    const recalcNow = new Date(nowIso);
    const updatedCIsList = [
      ...createdCIs.map((c) => {
        const recalc = recalculateCITrustScore(c, recalcNow, trustScoreWeights);
        return {
          ...c,
          trustScore: recalc.trustScore,
          scoreComponents: recalc.scoreComponents,
          scoreReasons: recalc.scoreReasons,
        };
      }),
      ...cis.map((c) => {
        const merged = updatesById.get(c.id);
        if (!merged) return c;
        const recalc = recalculateCITrustScore(merged, recalcNow, trustScoreWeights);
        return {
          ...merged,
          trustScore: recalc.trustScore,
          scoreComponents: recalc.scoreComponents,
          scoreReasons: recalc.scoreReasons,
        };
      }),
    ];

    setCis(updatedCIsList);

    // Per-CI audit logs
    createdCIs.forEach((created) => {
      logAudit(
        created.id,
        created.name,
        "lifecycleStatus",
        "None",
        created.lifecycleStatus,
        source.name,
        "Create",
        jobId
      );
    });
    result.toUpdate.forEach((upd) => {
      if (upd.diffs.length === 0) {
        logAudit(
          upd.existingCiId,
          upd.ciName,
          "lastDiscovered",
          "—",
          nowIso,
          source.name,
          "Reconcile",
          jobId
        );
      } else {
        upd.diffs.forEach((d) => {
          logAudit(
            upd.existingCiId,
            upd.ciName,
            d.field,
            d.before,
            d.after,
            source.name,
            "Reconcile",
            jobId
          );
        });
      }
    });

    // Convert conflicts into Data Quality Tasks
    if (result.conflicts.length > 0) {
      const existingTaskKeys = new Set(
        dataQualityTasks
          .filter((t) => t.status === "Pending" || t.status === "Awaiting owner acceptance")
          .map((t) => `${t.ciId}:${t.issueType}:${t.diff?.field || ""}`)
      );
      const newTasks: DataQualityTask[] = [];
      result.conflicts.forEach((conflict, idx) => {
        const key = `${conflict.existingCiId}:${conflict.issueType}:${conflict.field}`;
        if (existingTaskKeys.has(key)) return;
        existingTaskKeys.add(key);
        newTasks.push({
          id: `DQ-REC-${jobNum}-${idx + 1}`,
          ciId: conflict.existingCiId,
          ciName: conflict.ciName,
          ciClass: conflict.ciClass,
          issueType: conflict.issueType,
          proposedFix: conflict.proposedFix,
          confidence: conflict.confidence,
          approver: "Elena Rostova (Data Steward)",
          status: "Pending",
          severity: conflict.severity,
          createdAt: nowIso,
          diff: {
            field: conflict.field,
            before: conflict.currentValue,
            after: conflict.incomingValue,
          },
        });
      });
      if (newTasks.length > 0) {
        setDataQualityTasks((prev) => [...newTasks, ...prev]);
      }
    }

    // Add newly discovered relationships as pending-review edges
    if (result.discoveredRelationships.length > 0) {
      const allById = new Map(updatedCIsList.map((c) => [c.id, c]));
      const existingEdgeKeys = new Set(
        relationships.map(
          (r) => `${r.parentCiId}:${r.childCiId}:${r.relationshipType}`
        )
      );
      const pendingEdges: CIRelationship[] = [];
      let relSeq = relationships.length;
      result.discoveredRelationships.forEach((rel) => {
        const parent = allById.get(rel.parentCiId);
        const child = allById.get(rel.childCiId);
        if (!parent || !child) return;
        const edgeKey = `${parent.id}:${child.id}:${rel.relationshipType}`;
        if (existingEdgeKeys.has(edgeKey)) return;
        existingEdgeKeys.add(edgeKey);
        relSeq += 1;
        pendingEdges.push({
          id: `REL-DISC-${jobNum}-${relSeq}`,
          parentCiId: parent.id,
          parentCiName: parent.name,
          parentCiClass: parent.ciClass,
          childCiId: child.id,
          childCiName: child.name,
          childCiClass: child.ciClass,
          relationshipType: rel.relationshipType,
          direction: rel.direction,
          criticalityWeight: rel.criticalityWeight,
          notes: rel.notes,
          createdAt: nowIso,
          source: "discovered",
          confidence: rel.confidence,
          lastSeen: nowIso,
          status: "pending-review",
        });
      });
      if (pendingEdges.length > 0) {
        setRelationships((prev) => [...pendingEdges, ...prev]);
      }
    }

    const runResultStatus: DiscoveryRunRecord["result"] =
      result.conflicts.length > 0 ? "Partial" : "Success";

    const runRecord: DiscoveryRunRecord = {
      id: jobId,
      sourceId: source.id,
      sourceName: source.name,
      actor: resolvedActor,
      startedAt: nowIso,
      completedAt: nowIso,
      durationSec: 8 + payloads.length,
      result: runResultStatus,
      created: createdCIs.length,
      updated: result.toUpdate.length,
      unchanged: result.unchanged.length,
      conflicts: result.conflicts.length,
      retired: 0,
      errors: 0,
    };

    const nextRuns = [runRecord, ...discoveryRuns];
    setDiscoveryRuns(nextRuns);
    setDiscoverySources((prev) =>
      prev.map((s) => {
        if (s.id !== sourceId) return s;
        const derived = deriveDiscoverySourceStats(
          { ...s, lastRun: nowIso },
          updatedCIsList,
          nextRuns,
          dataQualityTasks,
          prev
        );
        return {
          ...s,
          lastRun: nowIso,
          result: runResultStatus,
          cisDiscovered: derived.cisDiscovered,
          cisUpdated: derived.cisUpdated ?? 0,
        };
      })
    );

    // One summary audit entry for the discovery scan
    logAudit(
      source.id,
      source.name,
      "discoveryScan",
      source.lastRun || "idle",
      `Scan ${jobId} completed: created ${runRecord.created}, updated ${runRecord.updated}, unchanged ${runRecord.unchanged}`,
      resolvedActor,
      "Reconcile",
      jobId
    );

    showToast(
      runRecord.conflicts > 0 ? "warning" : "success",
      "Discovery Scan Completed",
      `${source.name} (${jobId}): ${runRecord.created} created, ${runRecord.updated} updated, ${runRecord.unchanged} unchanged${
        runRecord.conflicts > 0 ? `, ${runRecord.conflicts} conflicts queued` : ""
      }.`
    );

    return runRecord;
  };

  // Attestations (per-CI item model, lifecycle, owner review, approvals, delegation)
  const guardOrDenyAttestation = (auth: AttestationAuthResult): { actor?: string; error?: string } => {
    if (auth.allowed && auth.actor) {
      return { actor: auth.actor };
    }
    if (auth.missingSession) {
      showToast(
        "error",
        "Authentication Required",
        auth.error || "Sign in with an active session to continue."
      );
      return { error: auth.error || "Authentication required: No active user session." };
    }
    if (auth.deniedAudit) {
      logAudit(
        auth.deniedAudit.targetId,
        auth.deniedAudit.targetName,
        "permissionDenied",
        auth.deniedAudit.permission,
        `Denied: ${auth.deniedAudit.reason}`,
        auth.deniedAudit.actor,
        "Attestation",
        auth.deniedAudit.targetId
      );
    }
    showToast("error", "Permission Denied", auth.error || "Insufficient RBAC permissions.");
    return { error: auth.error || "Permission denied." };
  };

  const applyConfirmedToCI = (
    ciId: string,
    campaignId: string,
    actor: string,
    attestStatus: "Confirmed" | "Changed"
  ) => {
    const nowIso = new Date().toISOString();
    setCis((prev) =>
      prev.map((c) => {
        if (c.id !== ciId) return c;
        const nextCi: CIItem = {
          ...c,
          lastVerified: nowIso,
          attestationStatus: attestStatus,
          attestedBy: actor,
          attestationCampaignId: campaignId,
          updatedAt: nowIso,
        };
        const recalc = recalculateCITrustScore(nextCi, new Date(), trustScoreWeights);
        return {
          ...nextCi,
          trustScore: recalc.trustScore,
          scoreComponents: recalc.scoreComponents,
        };
      })
    );
  };

  const createAttestationCampaign: CMDBContextType["createAttestationCampaign"] = (input) => {
    const auth = guardOrDenyAttestation(
      authorizeAttestationAction({
        session,
        activeTenant,
        permission: PERMISSIONS.ATTESTATION_MANAGE,
        resource: { tenantId: input.scope.tenantId },
        targetId: "ATC-NEW",
        targetName: input.name.trim() || "New Campaign",
      })
    );
    if (!auth.actor) return { success: false, error: auth.error };

    const matched = matchScopeCIs(input.scope, cis, locations);
    if (matched.length === 0) {
      showToast("error", "Cannot Create Campaign", "0 CIs matched the selected scope filters.");
      return { success: false, error: "0 CIs matched the selected scope." };
    }

    const nowIso = new Date().toISOString();
    const year = new Date().getUTCFullYear();
    const nextNum = attestationCampaigns.length + 1;
    const id = `ATC-${year}-${String(nextNum).padStart(3, "0")}`;
    const actor = auth.actor;
    const scopeSummary = formatScopeSummary(input.scope, locations);

    const items =
      input.mode === "Launch"
        ? generateCampaignItems(id, matched, attestationCampaigns, actor, nowIso)
        : [];

    const campaign: AttestationCampaign = {
      id,
      name: input.name.trim(),
      scope: input.scope,
      scopeSummary,
      status: input.mode === "Launch" ? "Active" : "Draft",
      dueDate: input.dueDate,
      graceDays: input.graceDays ?? 7,
      createdBy: actor,
      createdAt: nowIso,
      launchedAt: input.mode === "Launch" ? nowIso : undefined,
      recurrence: input.recurrence || "None",
      lastRemindedAt: {},
      items,
    };

    setAttestationCampaigns((prev) => [campaign, ...prev]);

    if (input.mode === "Launch") {
      logAudit(
        id,
        campaign.name,
        "attestationLaunched",
        "Draft",
        `Active (${items.length} CIs)`,
        actor,
        "Attestation",
        id
      );
      showToast(
        "success",
        "Campaign Launched",
        `${campaign.name} (${id}) launched with ${items.length} CI items.`
      );
    } else {
      logAudit(id, campaign.name, "campaignCreated", "None", "Draft", actor, "Attestation", id);
      showToast("success", "Draft Saved", `${campaign.name} saved as Draft.`);
    }

    return { success: true, campaign };
  };

  const updateDraftCampaign: CMDBContextType["updateDraftCampaign"] = (
    campaignId,
    updates,
    mode
  ) => {
    const existing = attestationCampaigns.find((c) => c.id === campaignId);
    const auth = guardOrDenyAttestation(
      authorizeAttestationAction({
        session,
        activeTenant,
        permission: PERMISSIONS.ATTESTATION_MANAGE,
        resource: existing ? { tenantId: existing.scope.tenantId } : undefined,
        targetId: campaignId,
        targetName: existing?.name || campaignId,
      })
    );
    if (!auth.actor) return { success: false, error: auth.error };

    if (!existing || existing.status !== "Draft") {
      return { success: false, error: "Only Draft campaigns can be edited." };
    }

    const matched = matchScopeCIs(updates.scope, cis, locations);
    if (matched.length === 0) {
      showToast("error", "Scope Empty", "0 CIs matched the selected scope filters.");
      return { success: false, error: "0 CIs matched the selected scope." };
    }

    const nowIso = new Date().toISOString();
    const actor = auth.actor;
    const items =
      mode === "Launch"
        ? generateCampaignItems(campaignId, matched, attestationCampaigns, actor, nowIso)
        : [];

    const updated: AttestationCampaign = {
      ...existing,
      name: updates.name.trim(),
      scope: updates.scope,
      scopeSummary: formatScopeSummary(updates.scope, locations),
      dueDate: updates.dueDate,
      graceDays: updates.graceDays ?? existing.graceDays,
      recurrence: updates.recurrence || existing.recurrence,
      status: mode === "Launch" ? "Active" : "Draft",
      launchedAt: mode === "Launch" ? nowIso : undefined,
      items,
    };

    setAttestationCampaigns((prev) => prev.map((c) => (c.id === campaignId ? updated : c)));

    if (mode === "Launch") {
      logAudit(
        campaignId,
        updated.name,
        "attestationLaunched",
        "Draft",
        `Active (${items.length} CIs)`,
        actor,
        "Attestation",
        campaignId
      );
      showToast("success", "Campaign Launched", `${updated.name} is now Active (${items.length} CIs).`);
    } else {
      showToast("success", "Draft Updated", `${updated.name} changes saved.`);
    }

    return { success: true, campaign: updated };
  };

  const closeAttestationCampaign: CMDBContextType["closeAttestationCampaign"] = (
    campaignId,
    options
  ) => {
    const existing = attestationCampaigns.find((c) => c.id === campaignId);
    const auth = guardOrDenyAttestation(
      authorizeAttestationAction({
        session,
        activeTenant,
        permission: PERMISSIONS.ATTESTATION_MANAGE,
        resource: existing ? { tenantId: existing.scope.tenantId } : undefined,
        targetId: campaignId,
        targetName: existing?.name || campaignId,
      })
    );
    if (!auth.actor) return { success: false, error: auth.error };

    if (!existing) return { success: false, error: "Campaign not found." };
    if (existing.status !== "Active" && existing.status !== "Closing") {
      return { success: false, error: "Only Active or Closing campaigns can be closed." };
    }

    const stats = campaignStats(existing);
    if (stats.submittedCount > 0 && !options?.forceCloseWithSubmitted) {
      const msg = `${stats.submittedCount} submitted item(s) still await steward approval.`;
      showToast("warning", "Approvals Pending", msg);
      return { success: false, error: msg };
    }

    const nowIso = new Date().toISOString();
    const actor = auth.actor;

    const closedItems: AttestationItem[] = existing.items.map((item) => {
      if (item.status !== "Pending") return item;
      return {
        ...item,
        status: "Unattested",
        history: [
          ...item.history,
          {
            at: nowIso,
            actor,
            action: "closed_as_unattested",
            note: "Marked Unattested at campaign close",
          },
        ],
      };
    });

    setAttestationCampaigns((prev) =>
      prev.map((c) =>
        c.id === campaignId
          ? { ...c, status: "Closed", closedAt: nowIso, items: closedItems }
          : c
      )
    );

    logAudit(
      campaignId,
      existing.name,
      "attestationClosed",
      existing.status,
      `Closed (${stats.pendingCount} marked Unattested)`,
      actor,
      "Attestation",
      campaignId
    );
    showToast(
      "success",
      "Campaign Closed",
      `${existing.name} closed; ${stats.pendingCount} pending item(s) marked Unattested.`
    );
    return { success: true };
  };

  const cancelAttestationCampaign: CMDBContextType["cancelAttestationCampaign"] = (
    campaignId,
    reason
  ) => {
    const existing = attestationCampaigns.find((c) => c.id === campaignId);
    const auth = guardOrDenyAttestation(
      authorizeAttestationAction({
        session,
        activeTenant,
        permission: PERMISSIONS.ATTESTATION_MANAGE,
        resource: existing ? { tenantId: existing.scope.tenantId } : undefined,
        targetId: campaignId,
        targetName: existing?.name || campaignId,
      })
    );
    if (!auth.actor) return { success: false, error: auth.error };

    if (!reason || !reason.trim()) {
      return { success: false, error: "Cancellation reason is required." };
    }
    if (!existing) return { success: false, error: "Campaign not found." };
    if (existing.status !== "Draft" && existing.status !== "Active") {
      return { success: false, error: "Only Draft or Active campaigns can be cancelled." };
    }

    const nowIso = new Date().toISOString();
    const actor = auth.actor;

    setAttestationCampaigns((prev) =>
      prev.map((c) =>
        c.id === campaignId
          ? { ...c, status: "Cancelled", cancelledAt: nowIso, cancelReason: reason.trim() }
          : c
      )
    );

    logAudit(
      campaignId,
      existing.name,
      "attestationCancelled",
      existing.status,
      `Cancelled (${reason.trim()})`,
      actor,
      "Attestation",
      campaignId
    );
    showToast("neutral", "Campaign Cancelled", `${existing.name} cancelled.`);
    return { success: true };
  };

  const sendAttestationReminder: CMDBContextType["sendAttestationReminder"] = (
    campaignId,
    ownerName,
    pendingCount,
    options
  ) => {
    const silentToast = typeof options === "object" && Boolean(options?.silentToast);
    const campaign = attestationCampaigns.find((c) => c.id === campaignId);
    const auth = guardOrDenyAttestation(
      authorizeAttestationAction({
        session,
        activeTenant,
        permission: PERMISSIONS.ATTESTATION_MANAGE,
        resource: campaign ? { tenantId: campaign.scope.tenantId } : undefined,
        targetId: campaignId,
        targetName: campaign ? `${campaign.name} (${ownerName})` : campaignId,
      })
    );
    if (!auth.actor) return { success: false, error: auth.error };

    if (!campaign) return { success: false, error: "Campaign not found." };
    if (campaign.status !== "Active" && campaign.status !== "Closing") {
      return { success: false, error: "Reminders only apply to Active or Closing campaigns." };
    }
    if (pendingCount <= 0) {
      return { success: false, error: "Owner has no pending items." };
    }
    if (isReminderRateLimited(campaign, ownerName)) {
      showToast("warning", "Reminder already sent today", `${ownerName} was already reminded within the last 24 hours.`);
      return { success: false, rateLimited: true };
    }

    const nowIso = new Date().toISOString();
    const sender = auth.actor;

    setAttestationCampaigns((prev) =>
      prev.map((c) =>
        c.id === campaignId
          ? {
              ...c,
              lastRemindedAt: {
                ...(c.lastRemindedAt || {}),
                [ownerName]: nowIso,
              },
            }
          : c
      )
    );

    logAudit(
      campaignId,
      campaign.name,
      "attestationReminder",
      `${pendingCount} pending CI(s)`,
      `Reminder sent to ${ownerName}`,
      sender,
      "Attestation",
      `ATT-REMIND-${campaignId}`
    );

    if (!silentToast) {
      showToast(
        "success",
        `Reminder sent to ${ownerName}`,
        `Notified ${ownerName} regarding ${pendingCount} pending CI(s) in ${campaignId}.`
      );
    }
    return { success: true };
  };

  const submitAttestationItem: CMDBContextType["submitAttestationItem"] = (params) => {
    const {
      campaignId,
      itemId,
      outcome,
      comments,
      proposedChanges,
      reassignTo,
      retireChangeRecordId,
      dependents,
      isOverride,
      overrideReason,
    } = params;

    const campaign = attestationCampaigns.find((c) => c.id === campaignId);
    const item = campaign?.items.find((i) => i.id === itemId);
    const ci = item ? cis.find((c) => c.id === item.ciId) : undefined;

    const itemResource =
      item && campaign
        ? buildAttestationItemResource(item, ci, campaign, session?.name, attestationDelegations)
        : undefined;

    const auth = guardOrDenyAttestation(
      authorizeAttestationAction({
        session,
        activeTenant,
        permission: isOverride ? PERMISSIONS.ATTESTATION_MANAGE : PERMISSIONS.CI_ATTEST,
        resource: isOverride
          ? campaign
            ? { tenantId: campaign.scope.tenantId }
            : undefined
          : itemResource,
        targetId: campaignId,
        targetName: item ? `${item.ciName} (${item.ciId})` : campaignId,
      })
    );
    if (!auth.actor) return { success: false, error: auth.error };
    const actor = auth.actor;

    if (!campaign) return { success: false, error: "Campaign not found." };
    if (campaign.status !== "Active" && campaign.status !== "Closing") {
      return { success: false, error: "Campaign is not open for attestation submissions." };
    }

    if (!item) return { success: false, error: "Attestation item not found." };
    if (item.status !== "Pending") {
      return {
        success: false,
        error: "Submitted responses are immutable. Use Amend to log a correction.",
      };
    }

    if (isOverride) {
      if (!overrideReason || !overrideReason.trim()) {
        return { success: false, error: "Override reason is mandatory." };
      }
    } else {
      const access = canUserAttestItem(item, actor, attestationDelegations);
      if (!access.isOwner && !access.isDelegate) {
        const err = `Permission denied: ${actor} is not the assigned owner (${item.assignedOwner}) or an active delegate.`;
        logAudit(
          campaignId,
          `${item.ciName} (${item.ciId})`,
          "permissionDenied",
          PERMISSIONS.CI_ATTEST,
          `Denied: ${err}`,
          actor,
          "Attestation",
          campaignId
        );
        showToast("error", "Permission Denied", err);
        return { success: false, error: err };
      }
    }

    if (outcome === "Changed") {
      const check = validateChangedSubmission(proposedChanges, comments);
      if (!check.valid) return { success: false, error: check.error };
    } else if (outcome === "Retire") {
      const check = validateRetireSubmission(ci, retireChangeRecordId);
      if (!check.valid) return { success: false, error: check.error };
    } else if (outcome === "NotMine") {
      if (!reassignTo || !reassignTo.trim()) {
        return { success: false, error: "Please select a suggested owner or 'Unknown'." };
      }
    }

    const nowIso = new Date().toISOString();
    const isConfirmed = outcome === "Confirmed";
    const requiresStewardReview =
      isConfirmed && isCriticalOrProdCI(ci, item.environment);
    const autoApproveConfirmed = isConfirmed && !requiresStewardReview;

    const updatedItem: AttestationItem = {
      ...item,
      status: autoApproveConfirmed ? "Approved" : "Submitted",
      outcome,
      comments: comments?.trim() || undefined,
      proposedChanges: outcome === "Changed" ? proposedChanges : undefined,
      reassignTo: outcome === "NotMine" ? reassignTo?.trim() : undefined,
      retireRequest:
        outcome === "Retire"
          ? {
              dependents: dependents || [],
              changeRecordId: retireChangeRecordId?.trim() || undefined,
            }
          : undefined,
      submittedBy: actor,
      submittedAt: nowIso,
      decidedBy: autoApproveConfirmed ? "Auto-Approved (Confirmed)" : undefined,
      decidedAt: autoApproveConfirmed ? nowIso : undefined,
      onBehalfOf: isOverride ? item.assignedOwner : undefined,
      overrideReason: isOverride ? overrideReason?.trim() : undefined,
      history: [
        ...item.history,
        {
          at: nowIso,
          actor,
          action: isOverride
            ? `override_${outcome}`
            : requiresStewardReview
            ? "submitted_Confirmed_critical_review"
            : `submitted_${outcome}`,
          note: isOverride
            ? `On behalf of ${item.assignedOwner}: ${overrideReason?.trim()}`
            : requiresStewardReview
            ? comments?.trim() || "Queued for steward sign-off (Production/Critical CI)"
            : comments?.trim(),
        },
      ],
    };

    setAttestationCampaigns((prev) =>
      prev.map((c) =>
        c.id === campaignId
          ? { ...c, items: c.items.map((i) => (i.id === itemId ? updatedItem : i)) }
          : c
      )
    );

    if (autoApproveConfirmed) {
      applyConfirmedToCI(item.ciId, campaignId, actor, "Confirmed");
    } else if (outcome === "Confirmed" || outcome === "Changed" || outcome === "Retire") {
      recalcTrustForCiIds([item.ciId]);
    }

    logAudit(
      campaignId,
      `${item.ciName} (${item.ciId})`,
      isOverride ? "attestationOverride" : `attestationSubmitted(${outcome})`,
      "Pending",
      isOverride
        ? `${outcome} by ${actor} on behalf of ${item.assignedOwner}`
        : `${outcome} (${updatedItem.status})`,
      actor,
      "Attestation",
      retireChangeRecordId?.trim() || campaignId
    );

    showToast(
      "success",
      isOverride ? "Admin Override Recorded" : `Response Submitted (${outcome})`,
      autoApproveConfirmed
        ? `${item.ciName} confirmed live and CI verification date updated.`
        : requiresStewardReview
        ? `${item.ciName} confirmed by owner — routed to Steward review (Production/Critical CI).`
        : `${item.ciName} submitted for Data Steward review.`
    );
    return { success: true };
  };

  const bulkConfirmAttestationItems: CMDBContextType["bulkConfirmAttestationItems"] = (
    campaignId,
    itemIds,
    comment
  ) => {
    const campaign = attestationCampaigns.find((c) => c.id === campaignId);
    const auth = guardOrDenyAttestation(
      authorizeAttestationAction({
        session,
        activeTenant,
        permission: PERMISSIONS.CI_ATTEST,
        targetId: campaignId,
        targetName: campaign ? `${campaign.name} (Bulk Confirm)` : campaignId,
      })
    );
    if (!auth.actor) return { success: false, count: 0, error: auth.error };
    const actor = auth.actor;

    if (itemIds.length === 0) return { success: false, count: 0, error: "No items selected." };
    if (itemIds.length > 25) {
      return { success: false, count: 0, error: "Bulk confirmation is capped at 25 items per action." };
    }
    if (!comment || !comment.trim()) {
      return { success: false, count: 0, error: "A comment is required for bulk confirmation." };
    }

    if (!campaign) return { success: false, count: 0, error: "Campaign not found." };

    const targetItems = campaign.items.filter((i) => itemIds.includes(i.id));
    for (const item of targetItems) {
      if (item.status !== "Pending") {
        return { success: false, count: 0, error: `Item ${item.ciId} is not Pending.` };
      }
      const ci = cis.find((c) => c.id === item.ciId);
      const itemResource = buildAttestationItemResource(
        item,
        ci,
        campaign,
        actor,
        attestationDelegations
      );
      const itemAuth = guardOrDenyAttestation(
        authorizeAttestationAction({
          session,
          activeTenant,
          permission: PERMISSIONS.CI_ATTEST,
          resource: itemResource,
          targetId: campaignId,
          targetName: `${item.ciName} (${item.ciId})`,
        })
      );
      if (!itemAuth.actor) {
        return { success: false, count: 0, error: itemAuth.error };
      }
      const access = canUserAttestItem(item, actor, attestationDelegations);
      if (!access.isOwner && !access.isDelegate) {
        const err = `You do not own ${item.ciId}.`;
        logAudit(
          campaignId,
          `${item.ciName} (${item.ciId})`,
          "permissionDenied",
          PERMISSIONS.CI_ATTEST,
          `Denied: ${err}`,
          actor,
          "Attestation",
          campaignId
        );
        showToast("error", "Permission Denied", err);
        return { success: false, count: 0, error: err };
      }
      if (detectDiscoveredMismatches(ci).length > 0) {
        return {
          success: false,
          count: 0,
          error: `${item.ciName} has discovered-value mismatches and cannot be bulk confirmed.`,
        };
      }
    }

    const nowIso = new Date().toISOString();
    const idSet = new Set(itemIds);
    const ciMap = new Map(cis.map((c) => [c.id, c]));
    const autoApprovedCiIds = new Set<string>();
    let stewardQueuedCount = 0;

    setAttestationCampaigns((prev) =>
      prev.map((c) => {
        if (c.id !== campaignId) return c;
        return {
          ...c,
          items: c.items.map((item) => {
            if (!idSet.has(item.id)) return item;
            const targetCi = ciMap.get(item.ciId);
            const requiresStewardReview = isCriticalOrProdCI(targetCi, item.environment);
            if (!requiresStewardReview) {
              autoApprovedCiIds.add(item.ciId);
            } else {
              stewardQueuedCount++;
            }
            return {
              ...item,
              status: requiresStewardReview ? "Submitted" : "Approved",
              outcome: "Confirmed",
              comments: comment.trim(),
              submittedBy: actor,
              submittedAt: nowIso,
              decidedBy: requiresStewardReview ? undefined : "Auto-Approved (Bulk Confirmed)",
              decidedAt: requiresStewardReview ? undefined : nowIso,
              history: [
                ...item.history,
                {
                  at: nowIso,
                  actor,
                  action: requiresStewardReview
                    ? "bulk_confirmed_critical_review"
                    : "bulk_confirmed",
                  note: comment.trim(),
                },
              ],
            };
          }),
        };
      })
    );

    setCis((prev) =>
      prev.map((c) => {
        if (!autoApprovedCiIds.has(c.id)) return c;
        const nextCi: CIItem = {
          ...c,
          lastVerified: nowIso,
          attestationStatus: "Confirmed",
          attestedBy: actor,
          attestationCampaignId: campaignId,
          updatedAt: nowIso,
        };
        const recalc = recalculateCITrustScore(nextCi, new Date(), trustScoreWeights);
        return { ...nextCi, trustScore: recalc.trustScore, scoreComponents: recalc.scoreComponents };
      })
    );

    targetItems.forEach((item) => {
      logAudit(
        campaignId,
        `${item.ciName} (${item.ciId})`,
        "attestationSubmitted(Confirmed)",
        "Pending",
        `Confirmed via bulk action (${comment.trim()})`,
        actor,
        "Attestation",
        campaignId
      );
    });

    showToast(
      "success",
      `Confirmed ${targetItems.length} CI(s)`,
      stewardQueuedCount > 0
        ? `${autoApprovedCiIds.size} non-critical auto-approved; ${stewardQueuedCount} Production/Critical CI(s) routed to Steward review.`
        : `Individually audited ${targetItems.length} confirmed CIs in ${campaignId}.`
    );
    return { success: true, count: targetItems.length };
  };

  const amendAttestationItem: CMDBContextType["amendAttestationItem"] = (params) => {
    const {
      campaignId,
      itemId,
      outcome,
      comments,
      proposedChanges,
      reassignTo,
      retireChangeRecordId,
      dependents,
    } = params;

    const campaign = attestationCampaigns.find((c) => c.id === campaignId);
    const item = campaign?.items.find((i) => i.id === itemId);
    const ci = item ? cis.find((c) => c.id === item.ciId) : undefined;
    const itemResource =
      item && campaign
        ? buildAttestationItemResource(item, ci, campaign, session?.name, attestationDelegations)
        : undefined;

    const auth = guardOrDenyAttestation(
      authorizeAttestationAction({
        session,
        activeTenant,
        permission: PERMISSIONS.CI_ATTEST,
        resource: itemResource,
        targetId: campaignId,
        targetName: item ? `${item.ciName} (${item.ciId})` : campaignId,
      })
    );
    if (!auth.actor) return { success: false, error: auth.error };
    const actor = auth.actor;

    if (!campaign || !item) return { success: false, error: "Attestation item not found." };
    if (!comments.trim()) return { success: false, error: "Amendment note is required." };

    const access = canUserAttestItem(item, actor, attestationDelegations);
    if (!access.isOwner && !access.isDelegate) {
      const err = "Only the assigned owner or delegate can amend this response.";
      logAudit(
        campaignId,
        `${item.ciName} (${item.ciId})`,
        "permissionDenied",
        PERMISSIONS.CI_ATTEST,
        `Denied: ${err}`,
        actor,
        "Attestation",
        campaignId
      );
      showToast("error", "Permission Denied", err);
      return { success: false, error: err };
    }

    if (outcome === "Changed") {
      const check = validateChangedSubmission(proposedChanges, comments);
      if (!check.valid) return { success: false, error: check.error };
    } else if (outcome === "Retire") {
      const check = validateRetireSubmission(ci, retireChangeRecordId);
      if (!check.valid) return { success: false, error: check.error };
    }

    const nowIso = new Date().toISOString();
    const prevSummary = `${item.outcome || "None"} (${item.status})`;
    const isConfirmed = outcome === "Confirmed";
    const requiresStewardReview =
      isConfirmed && isCriticalOrProdCI(ci, item.environment);
    const autoApproveConfirmed = isConfirmed && !requiresStewardReview;

    const updatedItem: AttestationItem = {
      ...item,
      status: autoApproveConfirmed ? "Approved" : "Submitted",
      outcome,
      comments: comments.trim(),
      proposedChanges: outcome === "Changed" ? proposedChanges : item.proposedChanges,
      reassignTo: outcome === "NotMine" ? reassignTo : item.reassignTo,
      retireRequest:
        outcome === "Retire"
          ? { dependents: dependents || [], changeRecordId: retireChangeRecordId?.trim() }
          : item.retireRequest,
      decidedBy: autoApproveConfirmed ? "Auto-Approved (Amended)" : undefined,
      decidedAt: autoApproveConfirmed ? nowIso : undefined,
      history: [
        ...item.history,
        {
          at: nowIso,
          actor,
          action: "Amendment",
          note: `Amended from ${prevSummary} to ${outcome}: ${comments.trim()}`,
        },
      ],
    };

    setAttestationCampaigns((prev) =>
      prev.map((c) =>
        c.id === campaignId
          ? { ...c, items: c.items.map((i) => (i.id === itemId ? updatedItem : i)) }
          : c
      )
    );

    if (autoApproveConfirmed) {
      applyConfirmedToCI(item.ciId, campaignId, actor, "Confirmed");
    } else if (outcome === "Confirmed" || outcome === "Changed" || outcome === "Retire") {
      recalcTrustForCiIds([item.ciId]);
    }

    logAudit(
      campaignId,
      `${item.ciName} (${item.ciId})`,
      "attestationAmended",
      prevSummary,
      `${outcome}: ${comments.trim()}`,
      actor,
      "Attestation",
      campaignId
    );
    showToast("info", "Amendment Logged", `Added amendment entry for ${item.ciName} without overwriting history.`);
    return { success: true };
  };

  const decideAttestationItem: CMDBContextType["decideAttestationItem"] = (
    campaignId,
    itemId,
    decision,
    _approverInput,
    reason
  ) => {
    const campaign = attestationCampaigns.find((c) => c.id === campaignId);
    const item = campaign?.items.find((i) => i.id === itemId);
    const auth = guardOrDenyAttestation(
      authorizeAttestationAction({
        session,
        activeTenant,
        permission: PERMISSIONS.ATTESTATION_APPROVE,
        resource: campaign ? { tenantId: campaign.scope.tenantId } : undefined,
        targetId: campaignId,
        targetName: item ? `${item.ciName} (${item.ciId})` : campaignId,
      })
    );
    if (!auth.actor) return { success: false, error: auth.error };
    const approver = auth.actor;

    if (!campaign || !item) return { success: false, error: "Attestation item not found." };
    if (item.status !== "Submitted") {
      return { success: false, error: "Only Submitted items can be approved or rejected." };
    }

    // Segregation of duties: submitter cannot approve/decide their own item
    if (personNamesEqual(item.submittedBy, approver)) {
      const err = "Segregation of Duties: Submitter cannot approve their own attestation item.";
      logAudit(
        campaignId,
        `${item.ciName} (${item.ciId})`,
        "permissionDenied",
        PERMISSIONS.ATTESTATION_APPROVE,
        `Denied: ${err}`,
        approver,
        "Attestation",
        campaignId
      );
      showToast("error", "SoD Violation Blocked", err);
      return { success: false, error: err };
    }

    if (decision === "Rejected" && (!reason || !reason.trim())) {
      return { success: false, error: "Rejection reason is required." };
    }

    const nowIso = new Date().toISOString();

    if (decision === "Rejected") {
      setAttestationCampaigns((prev) =>
        prev.map((c) =>
          c.id === campaignId
            ? {
                ...c,
                items: c.items.map((i) =>
                  i.id === itemId
                    ? {
                        ...i,
                        status: "Rejected",
                        decidedBy: approver,
                        decidedAt: nowIso,
                        history: [
                          ...i.history,
                          { at: nowIso, actor: approver, action: "rejected", note: reason?.trim() },
                        ],
                      }
                    : i
                ),
              }
            : c
        )
      );

      logAudit(
        campaignId,
        `${item.ciName} (${item.ciId})`,
        "attestationRejected",
        `Submitted (${item.outcome})`,
        `Rejected: ${reason?.trim()}`,
        approver,
        "Attestation",
        campaignId
      );
      showToast("neutral", "Response Rejected", `${item.ciName} ${item.outcome} proposal rejected.`);
      return { success: true };
    }

    // Approved flow
    if (item.outcome === "Changed" && item.proposedChanges) {
      const targetCi = cis.find((c) => c.id === item.ciId);
      const patch: Partial<CIItem> = {};
      Object.entries(item.proposedChanges).forEach(([field, delta]) => {
        if (delta && delta.newValue !== delta.oldValue) {
          (patch as Record<string, unknown>)[field] = delta.newValue;
          if (targetCi) {
            logAudit(
              item.ciId,
              item.ciName,
              field,
              delta.oldValue,
              delta.newValue,
              approver,
              "Attestation",
              campaignId
            );
          }
        }
      });

      setCis((prev) =>
        prev.map((c) => {
          if (c.id !== item.ciId) return c;
          const nextCi: CIItem = {
            ...c,
            ...patch,
            lastVerified: nowIso,
            attestationStatus: "Changed",
            attestedBy: item.submittedBy || approver,
            attestationCampaignId: campaignId,
            updatedAt: nowIso,
          };
          const recalc = recalculateCITrustScore(nextCi, new Date(), trustScoreWeights);
          return {
            ...nextCi,
            trustScore: recalc.trustScore,
            scoreComponents: recalc.scoreComponents,
          };
        })
      );
    } else if (item.outcome === "Retire") {
      // Never delete or directly retire the CI; mark lifecycle as Retire Requested
      const cr = item.retireRequest?.changeRecordId;
      setCis((prev) =>
        prev.map((c) =>
          c.id === item.ciId
            ? {
                ...c,
                lifecycleStatus: "Retire Requested",
                attestationStatus: "Retire Requested",
                attestationCampaignId: campaignId,
                changeRecord: cr || c.changeRecord,
                updatedAt: nowIso,
              }
            : c
        )
      );
      logAudit(
        item.ciId,
        item.ciName,
        "lifecycleStatus",
        "In Use",
        "Retire Requested",
        approver,
        "Attestation",
        cr || campaignId
      );
    } else if (item.outcome === "Confirmed") {
      applyConfirmedToCI(
        item.ciId,
        campaignId,
        item.submittedBy || approver,
        "Confirmed"
      );
      logAudit(
        item.ciId,
        item.ciName,
        "attestationStatus",
        "Submitted (Confirmed)",
        "Confirmed",
        approver,
        "Attestation",
        campaignId
      );
    }

    setAttestationCampaigns((prev) =>
      prev.map((c) =>
        c.id === campaignId
          ? {
              ...c,
              items: c.items.map((i) =>
                i.id === itemId
                  ? {
                      ...i,
                      status: "Approved",
                      decidedBy: approver,
                      decidedAt: nowIso,
                      history: [
                        ...i.history,
                        {
                          at: nowIso,
                          actor: approver,
                          action: `approved_${i.outcome}`,
                          note: reason?.trim() || "Approved by Data Steward",
                        },
                      ],
                    }
                  : i
              ),
            }
          : c
      )
    );

    logAudit(
      campaignId,
      `${item.ciName} (${item.ciId})`,
      "attestationApproved",
      `Submitted (${item.outcome})`,
      `Approved by ${approver}`,
      approver,
      "Attestation",
      item.retireRequest?.changeRecordId || campaignId
    );
    showToast("success", "Attestation Approved", `${item.ciName} (${item.outcome}) approved and applied.`);
    return { success: true };
  };

  const reassignAttestationItem: CMDBContextType["reassignAttestationItem"] = (
    campaignId,
    itemId,
    newOwner,
    _actorInput,
    note
  ) => {
    const campaign = attestationCampaigns.find((c) => c.id === campaignId);
    const item = campaign?.items.find((i) => i.id === itemId);
    const auth = guardOrDenyAttestation(
      authorizeAttestationAction({
        session,
        activeTenant,
        permission: PERMISSIONS.ATTESTATION_MANAGE,
        resource: campaign ? { tenantId: campaign.scope.tenantId } : undefined,
        targetId: campaignId,
        targetName: item ? `${item.ciName} (${item.ciId})` : campaignId,
      })
    );
    if (!auth.actor) return { success: false, error: auth.error };
    const actor = auth.actor;

    const cleanNew = normalizePersonName(newOwner) || newOwner.trim();
    if (!cleanNew) return { success: false, error: "Target owner is required." };

    if (!campaign || !item) return { success: false, error: "Item not found." };

    const nowIso = new Date().toISOString();
    const prevOwner = item.assignedOwner;
    const prevCount = item.reassignCount ?? 0;
    const nextCount = prevCount + 1;
    const hitLimit = prevCount >= 2;
    const finalOwner = hitLimit ? "CMDB Administrator" : cleanNew;
    const finalOwnerSource: AttestationItem["ownerSource"] = hitLimit
      ? "cmdb_admin"
      : item.ownerSource;

    setAttestationCampaigns((prev) =>
      prev.map((c) =>
        c.id === campaignId
          ? {
              ...c,
              items: c.items.map((i) =>
                i.id === itemId
                  ? {
                      ...i,
                      assignedOwner: finalOwner,
                      ownerSource: finalOwnerSource,
                      reassignCount: nextCount,
                      status: "Pending",
                      outcome: null,
                      reassignTo: undefined,
                      submittedBy: undefined,
                      submittedAt: undefined,
                      decidedBy: undefined,
                      decidedAt: undefined,
                      history: [
                        ...i.history,
                        {
                          at: nowIso,
                          actor,
                          action: hitLimit ? "escalated_reassign_limit" : "reassigned",
                          note: hitLimit
                            ? `Reassign limit reached (previous reassignCount=${prevCount}): escalated from ${prevOwner} to CMDB Administrator${
                                note ? ` (${note})` : ""
                              }`
                            : `${prevOwner} -> ${cleanNew}${note ? ` (${note})` : ""}`,
                        },
                      ],
                    }
                  : i
              ),
            }
          : c
      )
    );

    if (hitLimit) {
      logAudit(
        campaignId,
        `${item.ciName} (${item.ciId})`,
        "escalated_reassign_limit",
        `${prevOwner} (reassignCount=${prevCount})`,
        `CMDB Administrator (reassignCount=${nextCount})`,
        actor,
        "Attestation",
        campaignId
      );
      showToast(
        "warning",
        "Auto-Escalated to CMDB Administrator",
        `${item.ciName} hit the 2x NotMine/reassign limit and was escalated to CMDB Administrator.`
      );
      return { success: true, escalatedToAdmin: true };
    }

    logAudit(
      campaignId,
      `${item.ciName} (${item.ciId})`,
      "attestationReassigned",
      prevOwner,
      cleanNew,
      actor,
      "Attestation",
      campaignId
    );
    showToast("success", "Item Reassigned", `${item.ciName} returned to Pending for ${cleanNew}.`);
    return { success: true, escalatedToAdmin: false };
  };

  const escalateOverdueAttestationItems: CMDBContextType["escalateOverdueAttestationItems"] = (
    campaignId
  ) => {
    const campaign = attestationCampaigns.find((c) => c.id === campaignId);
    const auth = guardOrDenyAttestation(
      authorizeAttestationAction({
        session,
        activeTenant,
        permission: PERMISSIONS.ATTESTATION_MANAGE,
        resource: campaign ? { tenantId: campaign.scope.tenantId } : undefined,
        targetId: campaignId,
        targetName: campaign ? `${campaign.name} (Overdue Escalation)` : campaignId,
      })
    );
    if (!auth.actor) return { success: false, count: 0, error: auth.error };

    if (!campaign) return { success: false, count: 0, error: "Campaign not found." };

    const now = new Date();
    const allCandidates = computeEscalationCandidates(campaign, now);
    if (allCandidates.length === 0) {
      return {
        success: false,
        count: 0,
        error: "No pending items are overdue by more than 3 days.",
      };
    }

    const actionable = getActionableEscalationCandidates(campaign, now);
    if (actionable.length === 0) {
      showToast(
        "warning",
        "Escalation already sent today",
        `All ${allCandidates.length} overdue item(s) in ${campaignId} were already escalated within the last 24 hours.`
      );
      return { success: false, count: 0, rateLimited: true };
    }

    const nowIso = now.toISOString();
    const sender = auth.actor;
    const ciMap = new Map(cis.map((c) => [c.id, c]));
    const targetIds = new Set(actionable.map((i) => i.id));
    const escalationTargets: string[] = [];

    setAttestationCampaigns((prev) =>
      prev.map((c) => {
        if (c.id !== campaignId) return c;
        return {
          ...c,
          items: c.items.map((item) => {
            if (!targetIds.has(item.id)) return item;
            const target = resolveEscalationTarget(item, ciMap.get(item.ciId));
            escalationTargets.push(target);
            return {
              ...item,
              escalatedAt: nowIso,
              escalatedTo: target,
              history: [
                ...item.history,
                {
                  at: nowIso,
                  actor: sender,
                  action: "escalated_overdue",
                  note: `Escalated >3d overdue CI to ${target}`,
                },
              ],
            };
          }),
        };
      })
    );

    const uniqueTargets = Array.from(new Set(escalationTargets));
    logAudit(
      campaignId,
      campaign.name,
      "attestationEscalated",
      `${actionable.length} overdue (>3d) pending CI(s)`,
      `Escalated to ${uniqueTargets.join(", ") || "Support Ops"}`,
      sender,
      "Attestation",
      `ATT-ESC-${campaignId}`
    );

    showToast(
      "success",
      "Escalation sent (mock)",
      `Escalated ${actionable.length} overdue CI(s) in ${campaignId} to manager/support lead.`
    );
    return { success: true, count: actionable.length };
  };

  const delegateAttestationItems: CMDBContextType["delegateAttestationItems"] = (
    fromOwner,
    toOwner,
    expiresAt,
    reason
  ) => {
    const auth = guardOrDenyAttestation(
      authorizeDelegationAction({
        session,
        activeTenant,
        fromOwner,
      })
    );
    if (!auth.actor) return { success: false, error: auth.error };
    const actor = auth.actor;

    if (!toOwner.trim()) return { success: false, error: "Select a delegate recipient." };
    if (personNamesEqual(fromOwner, toOwner)) {
      return { success: false, error: "Cannot delegate items to yourself." };
    }
    const expMs = new Date(`${expiresAt}T23:59:59Z`).getTime();
    if (!expiresAt || isNaN(expMs) || expMs <= Date.now()) {
      return { success: false, error: "Delegation expiry date must be in the future." };
    }

    const nowIso = new Date().toISOString();
    const delegation: OwnerDelegation = {
      id: `DEL-${Date.now()}`,
      fromOwner: normalizePersonName(fromOwner) || fromOwner,
      toOwner: normalizePersonName(toOwner) || toOwner,
      tenantId: resolveTenantId(activeTenant),
      expiresAt,
      reason: reason?.trim() || "Out of office delegation",
      createdAt: nowIso,
    };

    setAttestationDelegations((prev) => [delegation, ...prev]);

    logAudit(
      "ATC-DELEGATE",
      `Delegation: ${delegation.fromOwner}`,
      "attestationDelegated",
      delegation.fromOwner,
      `${delegation.toOwner} (until ${expiresAt})`,
      actor,
      "Attestation",
      delegation.id
    );
    showToast(
      "success",
      "Delegation Active",
      `Pending tasks delegated from ${delegation.fromOwner} to ${delegation.toOwner} until ${expiresAt}.`
    );
    return { success: true };
  };

  const exportAttestationCsv: CMDBContextType["exportAttestationCsv"] = (campaignOrId) => {
    const campaign =
      typeof campaignOrId === "string"
        ? attestationCampaigns.find((c) => c.id === campaignOrId)
        : campaignOrId;
    const targetId = typeof campaignOrId === "string" ? campaignOrId : campaignOrId.id;
    const auth = guardOrDenyAttestation(
      authorizeAttestationAction({
        session,
        activeTenant,
        permission: PERMISSIONS.ATTESTATION_VIEW,
        resource: campaign ? { tenantId: campaign.scope.tenantId } : undefined,
        targetId,
        targetName: campaign ? `${campaign.name} (CSV Export)` : targetId,
      })
    );
    if (!auth.actor) return { success: false, error: auth.error };
    if (!campaign) return { success: false, error: "Campaign not found." };
    return { success: true, csv: formatAttestationCsv(campaign) };
  };

  // Reconciliation Rules mutations
  const addReconciliationRule = (rule: ReconciliationRule) => {
    setReconciliationRules((prev) => [rule, ...prev]);
  };

  const updateReconciliationRule = (
    ruleId: string,
    updates: Partial<ReconciliationRule>,
    actor = "Enterprise Admin",
    auditDetails?: {
      fieldChanged: string;
      beforeValue: string;
      afterValue: string;
      changeRecord?: string;
    }
  ): { success: boolean; error?: string } => {
    const existing = reconciliationRules.find((r) => r.id === ruleId);
    if (!existing) {
      return { success: false, error: `Reconciliation rule ${ruleId} was not found.` };
    }

    try {
      setReconciliationRules((prev) =>
        prev.map((r) => (r.id === ruleId ? { ...r, ...updates } : r))
      );
      if (auditDetails) {
        logAudit(
          ruleId,
          existing.name,
          auditDetails.fieldChanged,
          auditDetails.beforeValue,
          auditDetails.afterValue,
          actor,
          "Reconcile",
          auditDetails.changeRecord || `IRE Rule ${ruleId}`
        );
      }
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : "Failed to persist rule order.",
      };
    }
  };

  // ---------------------------------------------------------------------------
  // MASTER LOCATION ADMIN CRUD, RBAC ENFORCEMENT & AUDIT HISTORY
  // ---------------------------------------------------------------------------
  const authorizeLocationManage = (actionLabel: string, actor?: string) => {
    const tenantId = normalizeTenantIdForLocations(activeTenant);
    const decision = can(
      {
        id: session?.userId || "USR-DEMO",
        name: actor || session?.name || "Demo User",
        email: session?.email || "demo@zenops.local",
        role: userRole || session?.role || "Admin",
        tenantId,
        tenantName: activeTenant,
        groups: session?.groups || [],
        services: session?.services || [],
        isServiceAccount: session?.isServiceAccount,
        connectorId: session?.connectorId,
      },
      PERMISSIONS.LOCATION_MANAGE
    );
    if (!decision.allowed) {
      const msg = decision.reason || `Permission '${PERMISSIONS.LOCATION_MANAGE}' is required to ${actionLabel}.`;
      logAudit(
        "LOCATION-RBAC",
        "Master Locations",
        "permissionDenied",
        PERMISSIONS.LOCATION_MANAGE,
        `Denied: ${msg}`,
        actor || session?.name || "Demo User",
        "Policy"
      );
      showToast("error", "Permission Denied", msg);
      return { allowed: false, reason: msg };
    }
    return { allowed: true as const };
  };

  const createLocation = (input: Partial<CILocation>, actor?: string) => {
    const resolvedActor = actor || session?.name || "CMDB Administrator";
    const auth = authorizeLocationManage("create locations", resolvedActor);
    if (!auth.allowed) return { success: false, error: auth.reason };

    const validation = validateLocationInput(input, locations);
    if (!validation.valid) {
      const firstErr = Object.values(validation.errors)[0] || "Invalid location input.";
      showToast("error", "Validation Failed", firstErr);
      return { success: false, error: firstErr, errors: validation.errors };
    }

    const now = new Date().toISOString();
    const tenantId = normalizeTenantIdForLocations(activeTenant);
    const id =
      input.id ||
      `loc-${(input.code || input.name || "site")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36).slice(-4)}`;

    const newRecord: CILocation = {
      ...input,
      id,
      tenantId,
      name: (input.name || "").trim(),
      code: (input.code || "").trim().toUpperCase(),
      type: input.type!,
      parentId: input.parentId || null,
      status: input.status || "Active",
      createdAt: now,
      createdBy: resolvedActor,
      updatedAt: now,
      updatedBy: resolvedActor,
    };

    const nextList = recomputeLocationPaths([...locations, newRecord]);
    const createdWithPath = nextList.find((l) => l.id === id) || newRecord;
    setLocations(nextList);

    logAudit(
      id,
      createdWithPath.name,
      "location",
      "None",
      `${createdWithPath.path || createdWithPath.name} (${createdWithPath.code})`,
      resolvedActor,
      "Create"
    );
    showToast("success", "Location Created", `${createdWithPath.name} added to master catalog.`);
    return { success: true, location: createdWithPath };
  };

  const updateLocation = (id: string, updates: Partial<CILocation>, actor?: string) => {
    const resolvedActor = actor || session?.name || "CMDB Administrator";
    const auth = authorizeLocationManage("update locations", resolvedActor);
    if (!auth.allowed) return { success: false, error: auth.reason };

    const existing = locations.find((l) => l.id === id);
    if (!existing) {
      return { success: false, error: "Location not found in active tenant." };
    }

    const mergedCandidate: CILocation = {
      ...existing,
      ...updates,
      id: existing.id,
      tenantId: existing.tenantId,
    };

    const validation = validateLocationInput(mergedCandidate, locations, id);
    if (!validation.valid) {
      const firstErr = Object.values(validation.errors)[0] || "Invalid location update.";
      showToast("error", "Validation Failed", firstErr);
      return { success: false, error: firstErr, errors: validation.errors };
    }

    const now = new Date().toISOString();
    const updatedRecord: CILocation = {
      ...mergedCandidate,
      name: mergedCandidate.name.trim(),
      code: (mergedCandidate.code || "").trim().toUpperCase(),
      updatedAt: now,
      updatedBy: resolvedActor,
    };

    const nextList = recomputeLocationPaths(
      locations.map((l) => (l.id === id ? updatedRecord : l))
    );
    const finalRecord = nextList.find((l) => l.id === id) || updatedRecord;
    setLocations(nextList);

    const trackedFields: (keyof CILocation)[] = [
      "name",
      "code",
      "type",
      "parentId",
      "status",
      "addressLine1",
      "city",
      "postalCode",
      "timezone",
      "cloudProvider",
      "regionCode",
      "contactName",
    ];
    let loggedAny = false;
    trackedFields.forEach((field) => {
      if (updates[field] !== undefined && String(updates[field] ?? "") !== String(existing[field] ?? "")) {
        loggedAny = true;
        logAudit(
          id,
          finalRecord.name,
          field,
          String(existing[field] ?? "—"),
          String(finalRecord[field] ?? "—"),
          resolvedActor,
          "Update"
        );
      }
    });
    if (!loggedAny) {
      logAudit(id, finalRecord.name, "updatedAt", existing.updatedAt || "—", now, resolvedActor, "Update");
    }

    showToast("success", "Location Updated", `${finalRecord.name} updated across all linked CIs.`);
    return { success: true, location: finalRecord };
  };

  const moveLocation = (id: string, newParentId: string | null, actor?: string) => {
    const resolvedActor = actor || session?.name || "CMDB Administrator";
    const auth = authorizeLocationManage("move locations", resolvedActor);
    if (!auth.allowed) return { success: false, error: auth.reason };

    const existing = locations.find((l) => l.id === id);
    if (!existing) return { success: false, error: "Location not found." };

    const candidate: CILocation = { ...existing, parentId: newParentId };
    const validation = validateLocationInput(candidate, locations, id);
    if (!validation.valid) {
      const firstErr = Object.values(validation.errors)[0] || "Invalid parent location.";
      showToast("error", "Move Blocked", firstErr);
      return { success: false, error: firstErr };
    }

    const oldPath = getLocationFullPath(existing, existing.name);
    const now = new Date().toISOString();
    const nextList = recomputeLocationPaths(
      locations.map((l) =>
        l.id === id ? { ...l, parentId: newParentId, updatedAt: now, updatedBy: resolvedActor } : l
      )
    );
    const moved = nextList.find((l) => l.id === id)!;
    setLocations(nextList);

    logAudit(id, moved.name, "parentId", oldPath, moved.path || moved.name, resolvedActor, "Update");
    showToast("success", "Location Moved", `${moved.name} moved to ${moved.path}.`);
    return { success: true };
  };

  const toggleLocationStatus = (id: string, nextStatus: "Active" | "Inactive", actor?: string) => {
    const resolvedActor = actor || session?.name || "CMDB Administrator";
    const auth = authorizeLocationManage(`${nextStatus.toLowerCase()} locations`, resolvedActor);
    if (!auth.allowed) return { success: false, error: auth.reason };

    const existing = locations.find((l) => l.id === id);
    if (!existing) return { success: false, error: "Location not found." };

    const prevStatus = existing.status || "Active";
    if (prevStatus === nextStatus) return { success: true };

    const now = new Date().toISOString();
    const nextList = recomputeLocationPaths(
      locations.map((l) =>
        l.id === id ? { ...l, status: nextStatus, updatedAt: now, updatedBy: resolvedActor } : l
      )
    );
    setLocations(nextList);
    logAudit(id, existing.name, "status", prevStatus, nextStatus, resolvedActor, "Update");
    showToast(
      nextStatus === "Inactive" ? "warning" : "success",
      `Location ${nextStatus === "Inactive" ? "Deactivated" : "Activated"}`,
      `${existing.name} is now ${nextStatus}.`
    );
    return { success: true };
  };

  const deleteLocation = (
    id: string,
    replacementLocationId?: string | null,
    actor?: string
  ) => {
    const resolvedActor = actor || session?.name || "CMDB Administrator";
    const auth = authorizeLocationManage("delete locations", resolvedActor);
    if (!auth.allowed) return { success: false, error: auth.reason };

    const target = locations.find((l) => l.id === id);
    if (!target) return { success: false, error: "Location not found." };

    const res = deleteLocationWithReassignPure(locations, cis, id, replacementLocationId);
    if (!res.success) {
      if (res.error) showToast("error", "Delete Blocked", res.error);
      return {
        success: false,
        blocked: res.blocked,
        impact: res.impact,
        error: res.error,
      };
    }

    setLocations(res.locations);
    if (res.reassignedCICount > 0) {
      setCis(res.cis);
    }

    const repName = replacementLocationId
      ? locations.find((l) => l.id === replacementLocationId)?.name || replacementLocationId
      : "None";

    logAudit(
      id,
      target.name,
      "locationDelete",
      target.path || target.name,
      res.reassignedCICount > 0 || res.reparentedChildrenCount > 0
        ? `Deleted (reassigned ${res.reassignedCICount} CIs, re-parented ${res.reparentedChildrenCount} children -> ${repName})`
        : "Deleted (unused location)",
      resolvedActor,
      "Retire"
    );

    showToast(
      "success",
      "Location Deleted",
      res.reassignedCICount > 0
        ? `Removed ${target.name} and reassigned ${res.reassignedCICount} CI(s) to ${repName}.`
        : `Removed ${target.name} from master catalog.`
    );
    return { success: true, impact: res.impact };
  };

  const bulkUpdateCILocation = (
    ciIds: string[],
    locationId: string | null,
    exactPosition?: string,
    actor?: string
  ) => {
    const resolvedActor = actor || session?.name || "Enterprise Admin";
    if (!ciIds || ciIds.length === 0) {
      return { success: false, updatedCount: 0, error: "No CIs selected." };
    }

    const locMap = new Map(locations.map((l) => [l.id, l]));
    if (locationId) {
      const targetLoc = locMap.get(locationId);
      if (!targetLoc) {
        showToast("error", "Invalid Location", "Target location does not belong to the active tenant.");
        return { success: false, updatedCount: 0, error: "Invalid tenant location" };
      }
      if ((targetLoc.status || "Active") === "Inactive") {
        showToast("error", "Inactive Location", `Location '${targetLoc.name}' is Inactive and cannot be assigned.`);
        return { success: false, updatedCount: 0, error: "Target location is Inactive" };
      }
    }

    const idSet = new Set(ciIds);
    const now = new Date().toISOString();
    let updatedCount = 0;

    setCis((prev) =>
      prev.map((ci) => {
        if (!idSet.has(ci.id)) return ci;
        updatedCount += 1;
        const { location: _l, ...rest } = ci;
        return {
          ...rest,
          locationId: locationId || null,
          ...(exactPosition !== undefined ? { exactPosition: exactPosition || undefined } : {}),
          updatedAt: now,
        };
      })
    );

    const newLabel = locationId ? locMap.get(locationId)?.name || locationId : "Unassigned";
    logAudit(
      ciIds.slice(0, 3).join(","),
      `Bulk Location Update (${ciIds.length} CIs)`,
      "locationId",
      "Multiple",
      newLabel,
      resolvedActor,
      "Update"
    );

    showToast(
      "success",
      "Bulk Location Updated",
      `Assigned ${ciIds.length} CI(s) to ${newLabel}.`
    );
    return { success: true, updatedCount: ciIds.length };
  };

  const importLocationsFromCSV = (csvText: string, actor?: string) => {
    const resolvedActor = actor || session?.name || "CMDB Administrator";
    const auth = authorizeLocationManage("import locations", resolvedActor);
    if (!auth.allowed) return { success: false, importedCount: 0, error: auth.reason };

    const preview = previewLocationsCSVImport(csvText, locations, activeTenant);
    const validRows = preview.filter((r) => r.valid);
    if (validRows.length === 0) {
      showToast("error", "CSV Import Failed", "No valid location rows found to import.");
      return { success: false, importedCount: 0, error: "No valid rows found." };
    }

    const now = new Date().toISOString();
    const toAdd: CILocation[] = validRows.map((r) => ({
      ...(r.parsed as CILocation),
      createdAt: now,
      createdBy: resolvedActor,
      updatedAt: now,
      updatedBy: resolvedActor,
    }));

    const nextList = recomputeLocationPaths([...locations, ...toAdd]);
    setLocations(nextList);

    logAudit(
      "LOC-BULK-IMPORT",
      `${toAdd.length} Master Locations`,
      "csvImport",
      `${locations.length} locations`,
      `${nextList.length} locations (+${toAdd.length} imported)`,
      resolvedActor,
      "Create"
    );

    showToast("success", "Locations Imported", `Imported ${toAdd.length} location record(s).`);
    return { success: true, importedCount: toAdd.length };
  };

  const setTenantDefaultCurrency = (
    code: CurrencyCode,
    actor?: string
  ): { success: boolean; error?: string } => {
    const resolvedActor = actor || session?.name || "CMDB Administrator";
    const roleStr = String(userRole || "");
    const isAllowed =
      canAdmin ||
      roleStr === "Admin" ||
      roleStr === "CMDB Administrator" ||
      roleStr === "Break-glass Administrator";
    if (!isAllowed) {
      const msg = "Only Administrators can modify the tenant default display currency.";
      logAudit(
        "TENANT-CURRENCY",
        activeTenant,
        "permissionDenied",
        tenantDefaultCurrency,
        code,
        resolvedActor,
        "Policy",
        msg
      );
      showToast("error", "Admin Permission Required", msg);
      return { success: false, error: msg };
    }
    if (!isSupportedCurrency(code)) {
      return { success: false, error: `Unsupported currency: ${code}` };
    }
    const before = tenantDefaultCurrency;
    setTenantDefaultCurrencyState(code);
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    safeSetItem(`zenops_tenant_currency_${tenantSlug}`, code);
    if (before !== code) {
      logAudit(
        "TENANT-CURRENCY",
        activeTenant,
        "tenantDefaultCurrency",
        before,
        code,
        resolvedActor,
        "Update",
        "Settings > General > Currency"
      );
    }
    showToast(
      "success",
      "Tenant Default Currency Updated",
      `${activeTenant} default display currency set to ${code}.`
    );
    return { success: true };
  };

  const setTenantDefaultTimezone = (
    tz: string | null,
    actor?: string
  ): { success: boolean; error?: string } => {
    const resolvedActor = actor || session?.name || "CMDB Administrator";
    const roleStr = String(userRole || "");
    const isAllowed =
      canAdmin ||
      roleStr === "Admin" ||
      roleStr === "CMDB Administrator" ||
      roleStr === "Break-glass Administrator";
    if (!isAllowed) {
      const msg = "Only Administrators can modify the tenant default timezone.";
      logAudit(
        "TENANT-TIMEZONE",
        activeTenant,
        "tenantDefaultTimezone",
        tenantDefaultTimezone || "Device Auto",
        tz || "Device Auto",
        resolvedActor,
        "Policy",
        "RBAC Denied"
      );
      showToast("error", "Permission Denied", msg);
      return { success: false, error: msg };
    }
    const nextTz = tz && isValidTimeZone(tz) ? tz.trim() : null;
    const before = tenantDefaultTimezone || "Device Auto";
    const after = nextTz || "Device Auto";
    setTenantDefaultTimezoneState(nextTz);
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    const tzKey = `zenops_tenant_timezone_${tenantSlug}`;
    if (nextTz) {
      safeSetItem(tzKey, nextTz);
    } else {
      safeRemoveItem(tzKey);
    }
    if (before !== after) {
      logAudit(
        "TENANT-TIMEZONE",
        activeTenant,
        "tenantDefaultTimezone",
        before,
        after,
        resolvedActor,
        "Update",
        "Settings > General > Timezone"
      );
    }
    showToast(
      "success",
      "Tenant Default Timezone Updated",
      `${activeTenant} default timezone set to ${after}.`
    );
    return { success: true };
  };

  const updateTrustScoreWeights = (
    weights: TrustScoreWeights,
    actor?: string
  ): { success: boolean; recalculatedCount: number; error?: string } => {
    const validation = validateTrustScoreWeights(weights);
    if (!validation.valid) {
      const msg = validation.error || "Total weight sum must equal exactly 100%.";
      showToast("error", "Invalid Weights", msg);
      return { success: false, recalculatedCount: 0, error: msg };
    }

    const normalized: TrustScoreWeights = {
      freshness: Number(weights.freshness),
      completeness: Number(weights.completeness),
      consistency: Number(weights.consistency),
      relationships: Number(weights.relationships),
      ownership: Number(weights.ownership),
    };

    const prevSummary = `F:${trustScoreWeights.freshness}% C:${trustScoreWeights.completeness}% I:${trustScoreWeights.consistency}% T:${trustScoreWeights.relationships}% O:${trustScoreWeights.ownership}%`;
    const nextSummary = `F:${normalized.freshness}% C:${normalized.completeness}% I:${normalized.consistency}% T:${normalized.relationships}% O:${normalized.ownership}%`;

    const now = new Date();
    const count = cis.length;
    const recalculatedCIs = cis.map((ci) => {
      const recalc = recalculateCITrustScore(ci, now, normalized);
      return {
        ...ci,
        trustScore: recalc.trustScore,
        scoreComponents: recalc.scoreComponents,
        attestationExpired: recalc.attestationExpired,
      };
    });

    setTrustScoreWeights(normalized);
    setCis(recalculatedCIs);

    const resolvedActor = actor || session?.name || "CMDB Administrator";
    logAudit(
      "TRUST-SCORE-POLICY",
      activeTenant,
      "trustWeights",
      prevSummary,
      nextSummary,
      resolvedActor,
      "Policy",
      `Trust score weights updated, ${count} CIs recalculated`
    );

    showToast(
      "success",
      "Trust Weights Saved",
      `Updated 5-pillar Trust Score weights for ${activeTenant}. ${count} CI${count === 1 ? "" : "s"} recalculated.`
    );

    return { success: true, recalculatedCount: count };
  };

  const regenerateDemoData = () => {
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    const matched = availableTenants.find(
      (t) => t.name.toLowerCase() === activeTenant.trim().toLowerCase()
    );
    const tenantId = activeManagedTenant?.id || matched?.id || resolveTenantId(activeTenant);
    if (isBuiltinTenant(tenantId)) return;
    const domain =
      (activeManagedTenant ? `${activeManagedTenant.subdomain}.zenops.io` : matched?.domain) ||
      "workspace.zenops.io";
    const bundle = generateTenantDemoDataset(
      tenantId,
      activeTenant,
      domain,
      activeTenantPlan
    );
    TenantCmdbStore.saveBundle(bundle);
    safeSetJson(`${STORAGE_KEY_PREFIX}cis_${tenantSlug}`, bundle.cis);
    safeSetJson(`${STORAGE_KEY_PREFIX}rels_${tenantSlug}`, bundle.relationships);
    safeSetJson(`${STORAGE_KEY_PREFIX}sources_${tenantSlug}`, bundle.discoverySources);
    safeSetJson(`${STORAGE_KEY_PREFIX}dq_${tenantSlug}`, bundle.dataQualityTasks);
    safeSetJson(`${STORAGE_KEY_PREFIX}att_v4_${tenantSlug}`, bundle.attestationCampaigns);
    safeSetJson(`${STORAGE_KEY_PREFIX}aud_${tenantSlug}`, bundle.auditHistory);
    setCis(bundle.cis);
    setRelationships(bundle.relationships);
    setDiscoverySources(bundle.discoverySources);
    setDataQualityTasks(bundle.dataQualityTasks);
    setAttestationCampaigns(bundle.attestationCampaigns);
    setAuditHistory(bundle.auditHistory);
    setHasDemoData(true);
    showToast("success", "Demo data regenerated", `Loaded ${bundle.cis.length} demo CIs for ${activeTenant}.`);
  };

  const clearDemoData = () => {
    const tenantSlug = activeTenant.replace(/\s+/g, "_");
    const matched = availableTenants.find(
      (t) => t.name.toLowerCase() === activeTenant.trim().toLowerCase()
    );
    const tenantId = activeManagedTenant?.id || matched?.id || resolveTenantId(activeTenant);
    if (isBuiltinTenant(tenantId)) return;
    const domain =
      (activeManagedTenant ? `${activeManagedTenant.subdomain}.zenops.io` : matched?.domain) ||
      "workspace.zenops.io";
    TenantCmdbStore.saveBundle({
      tenantId,
      tenantName: activeTenant,
      domain,
      planId: activeTenantPlan,
      isDemo: false,
      generatedAt: new Date().toISOString(),
      cis: [],
      relationships: [],
      discoverySources: [],
      dataQualityTasks: [],
      attestationCampaigns: [],
      auditHistory: [],
    });
    safeSetJson(`${STORAGE_KEY_PREFIX}cis_${tenantSlug}`, []);
    safeSetJson(`${STORAGE_KEY_PREFIX}rels_${tenantSlug}`, []);
    safeSetJson(`${STORAGE_KEY_PREFIX}sources_${tenantSlug}`, []);
    safeSetJson(`${STORAGE_KEY_PREFIX}dq_${tenantSlug}`, []);
    safeSetJson(`${STORAGE_KEY_PREFIX}att_v4_${tenantSlug}`, []);
    safeSetJson(`${STORAGE_KEY_PREFIX}aud_${tenantSlug}`, []);
    setCis([]);
    setRelationships([]);
    setDiscoverySources([]);
    setDataQualityTasks([]);
    setAttestationCampaigns([]);
    setAuditHistory([]);
    setHasDemoData(false);
    showToast("info", "Demo data cleared", `${activeTenant} now has an empty CMDB workspace.`);
  };

  return (
    <CMDBContext.Provider
      value={{
        cis,
        locations,
        locationMigrationSummary,
        relationships,
        discoverySources,
        discoveryRuns,
        reconciliationRules,
        dataQualityTasks,
        attestationCampaigns,
        attestationDelegations,
        isLoaded,
        isAttestationLoaded: isLoaded && loadedAttTenant === activeTenant,
        auditHistory,
        metrics,
        toasts,
        addCI,
        bulkAddCIs,
        updateCI,
        createCopilotDQTask,
        removeCopilotDQTask,
        revertAttestationReminder,
        retireCI,
        deleteCI,
        getCIById,
        approvalRequests,
        createApprovalRequest,
        approveFourEyesRequest,
        rejectFourEyesRequest,
        requestCiOwnerAction,
        addRelationship,
        deleteRelationship,
        approveRelationship,
        rejectRelationship,
        getCIRelationships,
        getImpactAnalysis,
        approveDQTask,
        rejectDQTask,
        dismissDQTask,
        applyDQTask,
        requestOwnerAcceptance,
        acceptOwnerAssignment,
        applyComplianceWithEvidence,
        bulkApplyEligibleTasks,
        triggerDiscoveryRun,
        addReconciliationRule,
        updateReconciliationRule,
        createAttestationCampaign,
        updateDraftCampaign,
        closeAttestationCampaign,
        cancelAttestationCampaign,
        sendAttestationReminder,
        submitAttestationItem,
        bulkConfirmAttestationItems,
        amendAttestationItem,
        decideAttestationItem,
        reassignAttestationItem,
        escalateOverdueAttestationItems,
        delegateAttestationItems,
        exportAttestationCsv,
        createLocation,
        updateLocation,
        moveLocation,
        toggleLocationStatus,
        deleteLocation,
        bulkUpdateCILocation,
        importLocationsFromCSV,
        showToast,
        removeToast,
        userRole,
        setUserRole,
        tenantDefaultCurrency,
        setTenantDefaultCurrency,
        tenantDefaultTimezone,
        setTenantDefaultTimezone,
        trustScoreWeights,
        updateTrustScoreWeights,
        activeTenant,
        setActiveTenant,
        selectedEnvironment,
        setSelectedEnvironment,
        availableTenants,
        session,
        currentUser: session,
        logout,
        switchUser,
        updateUserProfile,
        canEdit,
        canMerge,
        canRetire,
        canAdmin,
        entitlements,
        activeTenantPlan,
        activeTenantStatus,
        hasDemoData,
        regenerateDemoData,
        clearDemoData,
        managedTenants,
      }}
    >
      {children}
    </CMDBContext.Provider>
  );
}

export function useCMDB() {
  const context = useContext(CMDBContext);
  if (!context) {
    throw new Error("useCMDB must be used within a CMDBProvider");
  }
  return context;
}
