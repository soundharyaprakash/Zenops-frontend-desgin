"use client";

import { useMemo } from "react";
import { useCMDB } from "@/context/cmdb-context";
import { AuthService } from "@/services/auth-service";
import { PermissionKey, can, ResourceContext, UserContext, PolicyDecision } from "@/lib/rbac";
import { resolveTenantId } from "@/lib/attestation/selectors";

export function usePermission(permission: PermissionKey, resource?: ResourceContext): PolicyDecision {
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

  const decision = useMemo(() => {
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

    return can(userCtx, permission, resource, { audit: false });
    // Re-evaluate cleanly whenever user identity, active tenant, role, permission, or resource attributes change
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

  return decision;
}
