/**
 * ZenOps CMDB Role-Based Access Control (RBAC) - Scope Engine
 *
 * Scopes constrain WHERE a role's permissions apply.
 * Tenant Isolation: Tenant boundary is evaluated first.
 * If a resource belongs to a different tenant, it is treated as "Not Found" (404 style),
 * never leaking the existence of other tenants' records.
 */

import { PermissionKey } from "./permissions";

export type AuditCategory = "change" | "discovery" | "rbac" | "ci" | "attestation" | "general";

export interface ScopeRule {
  /** Target scope boundary */
  type: "whole_tenant" | "owned_by_me" | "owned_by_my_groups" | "service_scoped" | "connector_scoped" | "filtered";
  /** Human-readable description of this scope */
  description: string;
  /** Optional filter criteria */
  filters?: {
    classes?: string[]; // e.g. ["Server/VM", "Database"]
    environments?: string[]; // e.g. ["Production", "Staging"]
    regions?: string[]; // e.g. ["us-east-1", "eu-west-1"]
    services?: string[]; // e.g. ["Payment Processing"]
    requiresOwnedGroup?: boolean; // owner_group IN user.groups
    requiresOwnedService?: boolean; // service IN user.services
    connectorOnly?: boolean; // Only for specific discovery connector
    auditScope?: "whole_tenant" | "change_only" | "discovery_only" | "owned_only";
  };
}

export interface ResourceContext {
  id?: string;
  name?: string;
  tenantId?: string;
  tenantName?: string;
  ciClass?: string;
  environment?: string;
  region?: string;
  service?: string;
  services?: string[];
  ownerGroup?: string;
  owner?: string;
  delegatedTo?: string;
  connectorId?: string;
  field?: string;
  auditCategory?: AuditCategory;
  entityType?: string;
  [key: string]: any;
}

export interface UserContext {
  id: string;
  name: string;
  email: string;
  role: string;
  roles?: string[];
  tenantId: string;
  tenantName?: string;
  groups?: string[];
  services?: string[];
  isServiceAccount?: boolean;
  connectorId?: string;
}

/**
 * Standard Scope Definitions (YAML-like Policy Objects)
 */
export const SCOPE_POLICIES = {
  WHOLE_TENANT: {
    type: "whole_tenant",
    description: "Applies across all configuration items, services, and discovery assets in the tenant.",
  } as ScopeRule,

  OWNED_BY_ME: {
    type: "owned_by_me",
    description: "Scoped strictly to CIs where the CI owner group matches user directory groups (owner_group IN $user.groups).",
    filters: {
      requiresOwnedGroup: true,
    },
  } as ScopeRule,

  SERVICE_OWNED: {
    type: "service_scoped",
    description: "Scoped strictly to business services and downstream CIs owned by the user (service IN $user.services).",
    filters: {
      requiresOwnedService: true,
    },
  } as ScopeRule,

  CONNECTOR_STAGING: {
    type: "connector_scoped",
    description: "Scoped exclusively to raw discovery payload ingestion for the assigned connector ID.",
    filters: {
      connectorOnly: true,
    },
  } as ScopeRule,

  NON_PRODUCTION: {
    type: "filtered",
    description: "Scoped only to non-production environments (Staging, Development, Test, QA).",
    filters: {
      environments: ["Staging", "QA / Test", "Development"],
    },
  } as ScopeRule,
};

/**
 * Check whether a resource is within the user's role scope
 */
export function isResourceInScope(
  user: UserContext,
  scopeRule: ScopeRule,
  resource?: ResourceContext
): { inScope: boolean; reason?: string } {
  // If no resource is provided (e.g. general page or create action check), scope passes
  if (!resource) {
    return { inScope: true };
  }

  // 1. Mandatory Tenant Boundary (Strict Isolation)
  if (resource.tenantId && user.tenantId && resource.tenantId !== user.tenantId) {
    return {
      inScope: false,
      reason: "Resource not found (tenant boundary isolation).",
    };
  }

  // If tenant name is provided, verify match
  if (resource.tenantName && user.tenantName && resource.tenantName !== user.tenantName) {
    return {
      inScope: false,
      reason: "Resource not found (tenant boundary isolation).",
    };
  }

  // 2. Whole Tenant Scope
  if (scopeRule.type === "whole_tenant") {
    return { inScope: true };
  }

  const filters = scopeRule.filters;
  if (!filters) {
    return { inScope: true };
  }

  // 3. Owned-by-me Scope: owner_group IN user.groups OR user.email/name/delegate matches
  const normalizeIdentity = (val: string) =>
    val.replace(/\s*\([^)]*\)\s*$/, "").trim().toLowerCase();

  const matchesUserIdentity = (candidate: string | undefined): boolean => {
    if (!candidate) return false;
    const norm = normalizeIdentity(candidate);
    if (!norm) return false;
    return (
      norm === user.email.trim().toLowerCase() ||
      norm === normalizeIdentity(user.name)
    );
  };

  if (filters.requiresOwnedGroup) {
    const userGroups = user.groups || [];
    const resourceGroup = resource.ownerGroup || resource.owner_group;
    const resourceOwner = resource.owner || resource.assignedTo;

    const matchesGroup = resourceGroup && userGroups.includes(resourceGroup);
    const matchesOwner = matchesUserIdentity(resourceOwner);
    const matchesDelegate = matchesUserIdentity(resource.delegatedTo);

    if (!matchesGroup && !matchesOwner && !matchesDelegate) {
      return {
        inScope: false,
        reason: `CI ownership required: Resource group '${resourceGroup || "none"}' does not match your active groups [${userGroups.join(", ")}].`,
      };
    }
  }

  // 4. Service-Owned Scope: service IN user.services (or active delegate)
  if (filters.requiresOwnedService) {
    const userServices = user.services || [];
    const candidateServices = [
      ...(resource.services || []),
      ...(resource.service ? [resource.service] : []),
      ...(!resource.service && (!resource.services || resource.services.length === 0) && resource.name
        ? [resource.name]
        : []),
    ];

    const matchesService = candidateServices.some((rs) =>
      userServices.some((us) => us.toLowerCase() === rs.toLowerCase())
    );
    const matchesDelegate = matchesUserIdentity(resource.delegatedTo);

    if (!matchesService && !matchesDelegate) {
      const resourceService = candidateServices[0] || "unknown";
      return {
        inScope: false,
        reason: `Service ownership required: '${resourceService}' is not in your registered services list.`,
      };
    }
  }

  // 5. Environment Filter
  if (filters.environments && filters.environments.length > 0 && resource.environment) {
    const envMatch = filters.environments.some(
      (env) => env.toLowerCase() === resource.environment?.toLowerCase()
    );
    if (!envMatch) {
      return {
        inScope: false,
        reason: `Environment restricted: Role is only permitted on [${filters.environments.join(", ")}], but resource is '${resource.environment}'.`,
      };
    }
  }

  // 6. Class Filter
  if (filters.classes && filters.classes.length > 0 && resource.ciClass) {
    const classMatch = filters.classes.some(
      (cls) => cls.toLowerCase() === resource.ciClass?.toLowerCase()
    );
    if (!classMatch) {
      return {
        inScope: false,
        reason: `Class restricted: Resource class '${resource.ciClass}' is outside role allowed classes [${filters.classes.join(", ")}].`,
      };
    }
  }

  // 7. Region Filter
  if (filters.regions && filters.regions.length > 0 && resource.region) {
    const regionMatch = filters.regions.some(
      (reg) => reg.toLowerCase() === resource.region?.toLowerCase()
    );
    if (!regionMatch) {
      return {
        inScope: false,
        reason: `Region restricted: Role is only permitted in [${filters.regions.join(", ")}], but resource is in '${resource.region}'.`,
      };
    }
  }

  // 8. Connector Isolation
  if (filters.connectorOnly) {
    if (user.isServiceAccount && user.connectorId && resource.connectorId) {
      if (user.connectorId !== resource.connectorId) {
        return {
          inScope: false,
          reason: `Connector mismatch: Service account is bound to '${user.connectorId}', cannot ingest for '${resource.connectorId}'.`,
        };
      }
    }
  }

  // 9. Audit Category / Scoped Audit Stream Check
  if (resource.auditCategory && filters.auditScope && filters.auditScope !== "whole_tenant") {
    if (filters.auditScope === "change_only" && resource.auditCategory !== "change") {
      return {
        inScope: false,
        reason: "Audit scope restricted: Change Manager can inspect change and relationship audit records only.",
      };
    }
    if (filters.auditScope === "discovery_only" && resource.auditCategory !== "discovery") {
      return {
        inScope: false,
        reason: "Audit scope restricted: Discovery Admin can inspect connector and discovery audit records only.",
      };
    }
  }

  return { inScope: true };
}

/**
 * Evaluates audit.view stream scope for a principal without UI-only trusting.
 */
export function resolveAuditViewScope(roleKeys: string[]): "whole_tenant" | "change_only" | "discovery_only" | "owned_only" | "none" {
  const normalized = roleKeys.map((k) => k.trim().toLowerCase());
  const fullTenantRoles = ["cmdb_admin", "cmdb_manager", "auditor", "break_glass_admin"];
  if (normalized.some((r) => fullTenantRoles.includes(r))) return "whole_tenant";
  if (normalized.includes("change_manager")) return "change_only";
  if (normalized.includes("discovery_admin")) return "discovery_only";
  if (normalized.includes("ci_owner") || normalized.includes("service_owner") || normalized.includes("support_group_manager")) {
    return "owned_only";
  }
  return "none";
}

export function isAuditEntryVisibleToUser(
  user: UserContext,
  roleKeys: string[],
  entry: {
    tenantId?: string;
    category?: AuditCategory;
    permission?: string;
    auditFlag?: string;
    entityType?: string;
    resourceId?: string;
    resourceName?: string;
    owner?: string;
    ownerGroup?: string;
    service?: string;
    services?: string[];
  }
): boolean {
  if (entry.tenantId && user.tenantId && entry.tenantId !== user.tenantId) {
    return false;
  }

  const auditScope = resolveAuditViewScope(roleKeys);
  if (auditScope === "none") return false;
  if (auditScope === "whole_tenant") return true;

  const perm = (entry.permission || "").toLowerCase();
  const flag = (entry.auditFlag || "").toLowerCase();
  const cat = entry.category;

  if (auditScope === "change_only") {
    return (
      cat === "change" ||
      perm.includes("relationship") ||
      flag.includes("change") ||
      flag.includes("relationship") ||
      entry.entityType === "change" ||
      entry.entityType === "relationship"
    );
  }

  if (auditScope === "discovery_only") {
    return (
      cat === "discovery" ||
      perm.includes("discovery") ||
      perm.includes("staging") ||
      flag.includes("discovery") ||
      flag.includes("connector") ||
      flag.includes("staging") ||
      entry.entityType === "discovery" ||
      entry.entityType === "staging"
    );
  }

  // owned_only: CI Owner / Service Owner sees only entries for owned CIs / services
  const norm = (v?: string) => (v || "").trim().toLowerCase();
  const matchesOwnerGroup = Boolean(
    entry.ownerGroup && (user.groups || []).some((g) => g.toLowerCase() === entry.ownerGroup!.toLowerCase())
  );
  const matchesOwner = Boolean(
    entry.owner &&
      (norm(entry.owner) === norm(user.name) || norm(entry.owner) === norm(user.email))
  );
  const userServices = (user.services || []).map((s) => s.toLowerCase());
  const entryServices = [...(entry.services || []), ...(entry.service ? [entry.service] : []), ...(entry.resourceName ? [entry.resourceName] : [])];
  const matchesService = entryServices.some((s) => userServices.includes(s.toLowerCase()));

  return matchesOwnerGroup || matchesOwner || matchesService;
}
