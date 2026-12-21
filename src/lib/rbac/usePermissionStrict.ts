"use client";

import { useMemo } from "react";
import { useCMDB } from "@/context/cmdb-context";
import { AuthService } from "@/services/auth-service";
import { PermissionKey, can, ResourceContext, UserContext, PolicyDecision } from "@/lib/rbac";
import { resolveTenantId } from "@/lib/attestation/selectors";

/**
 * Evaluates a permission strictly, ignoring audit-only mode bypasses.
 * Financial and billing actions must remain enforced even when RBAC mode is "audit-only".
 */
export function evaluatePermissionStrict(
  user: UserContext,
  permission: PermissionKey,
  resource?: ResourceContext,
  options?: { audit?: boolean }
): PolicyDecision {
  const decision = can(user, permission, resource, options);
  if (decision.allowed && decision.isAuditOnlyBypass) {
    return {
      ...decision,
      allowed: false,
      reason: decision.reason || "Action requires strict authorization (audit-only bypass blocked).",
    };
  }
  return decision;
}

/**
 * React hook for strict permission checks that never allow audit-only mode bypasses.
 */
export function usePermissionStrict(
  permission: PermissionKey,
  resource?: ResourceContext
): PolicyDecision {
  const { session, userRole, activeTenant } = useCMDB();
  const activeSession = session || AuthService.getSession();
  const effectiveTenantName =
    activeTenant || activeSession?.tenantName || "ZenDev Software Technologies";
  const effectiveTenantId = resolveTenantId(
    activeTenant || activeSession?.tenantId || "CMP_1001_ZENDEV"
  );
  const effectiveRole = userRole || activeSession?.role || "Admin";
  const groupsKey = (activeSession?.groups || []).join("|");
  const servicesKey = (activeSession?.services || []).join("|");

  return useMemo(() => {
    const userCtx: UserContext = {
      id: activeSession?.userId || "USR-DEMO",
      name: activeSession?.name || "Demo User",
      email: activeSession?.email || "demo@zenops.local",
      role: effectiveRole,
      tenantId: effectiveTenantId,
      tenantName: effectiveTenantName,
      groups: activeSession?.groups || [],
      services: activeSession?.services || [],
      isServiceAccount: activeSession?.isServiceAccount,
      connectorId: activeSession?.connectorId,
    };

    return evaluatePermissionStrict(userCtx, permission, resource, { audit: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeSession?.userId,
    activeSession?.name,
    activeSession?.email,
    activeSession?.isServiceAccount,
    activeSession?.connectorId,
    groupsKey,
    servicesKey,
    effectiveRole,
    effectiveTenantId,
    effectiveTenantName,
    permission,
    resource?.id,
    resource?.tenantId,
    resource?.name,
    resource?.environment,
    resource?.owner,
    resource?.ownerGroup,
    resource?.owner_group,
    resource?.assignedTo,
    resource?.service,
    resource?.connectorId,
    resource?.ruleAuthorId,
    resource?.author,
    resource?.targetUserId,
    resource?.targetRoleKey,
  ]);
}
