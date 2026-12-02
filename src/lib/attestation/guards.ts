import { can } from "../rbac/policy";
import { PermissionKey, PERMISSIONS } from "../rbac/permissions";
import type { ResourceContext } from "../rbac/scope";
import {
  buildSessionUserContext,
  normalizePersonName,
  personNamesEqual,
  SessionLike,
} from "./selectors";

export interface DeniedAuditPayload {
  targetId: string;
  targetName: string;
  permission: PermissionKey;
  actor: string;
  reason: string;
}

export interface AttestationAuthResult {
  allowed: boolean;
  actor?: string;
  error?: string;
  missingSession?: boolean;
  deniedAudit?: DeniedAuditPayload;
}

/**
 * Shared RBAC + session guard for attestation mutations.
 * - Missing session: blocks with missingSession=true and emits no audit payload.
 * - Unauthorized session: blocks with error and prepares an immutable permissionDenied audit entry.
 */
export function authorizeAttestationAction(params: {
  session: SessionLike | null | undefined;
  activeTenant?: string;
  permission: PermissionKey;
  resource?: ResourceContext;
  targetId: string;
  targetName: string;
}): AttestationAuthResult {
  const { session, activeTenant, permission, resource, targetId, targetName } = params;
  const userCtx = buildSessionUserContext(session, activeTenant);

  if (!userCtx) {
    return {
      allowed: false,
      missingSession: true,
      error: "Authentication required: No active user session.",
    };
  }

  const actor = normalizePersonName(userCtx.name) || userCtx.name;
  const decision = can(userCtx, permission, resource);

  if (!decision.allowed) {
    const reason = decision.reason || `Missing required permission '${permission}'.`;
    return {
      allowed: false,
      actor,
      error: `Permission denied: ${reason}`,
      deniedAudit: {
        targetId,
        targetName,
        permission,
        actor,
        reason,
      },
    };
  }

  return { allowed: true, actor };
}

/**
 * Authorizes attestation item delegation:
 * - Admin delegation for another owner requires attestation.manage.
 * - Self-delegation requires ci.attest (or attestation.manage).
 */
export function authorizeDelegationAction(params: {
  session: SessionLike | null | undefined;
  activeTenant?: string;
  fromOwner: string;
}): AttestationAuthResult {
  const { session, activeTenant, fromOwner } = params;
  const userCtx = buildSessionUserContext(session, activeTenant);

  if (!userCtx) {
    return {
      allowed: false,
      missingSession: true,
      error: "Authentication required: No active user session.",
    };
  }

  const actor = normalizePersonName(userCtx.name) || userCtx.name;
  const isSelf = personNamesEqual(fromOwner, actor);
  const manageDecision = can(userCtx, PERMISSIONS.ATTESTATION_MANAGE);

  if (!isSelf) {
    if (!manageDecision.allowed) {
      const reason =
        manageDecision.reason || "Admin delegation for another owner requires attestation.manage.";
      return {
        allowed: false,
        actor,
        error: `Permission denied: ${reason}`,
        deniedAudit: {
          targetId: "ATC-DELEGATE",
          targetName: `Delegation: ${normalizePersonName(fromOwner) || fromOwner}`,
          permission: PERMISSIONS.ATTESTATION_MANAGE,
          actor,
          reason,
        },
      };
    }
    return { allowed: true, actor };
  }

  if (manageDecision.allowed) {
    return { allowed: true, actor };
  }

  const attestDecision = can(userCtx, PERMISSIONS.CI_ATTEST);
  if (!attestDecision.allowed) {
    const reason =
      attestDecision.reason ||
      "Delegating your own pending tasks requires ci.attest or attestation.manage.";
    return {
      allowed: false,
      actor,
      error: `Permission denied: ${reason}`,
      deniedAudit: {
        targetId: "ATC-DELEGATE",
        targetName: `Delegation: ${normalizePersonName(fromOwner) || fromOwner}`,
        permission: PERMISSIONS.CI_ATTEST,
        actor,
        reason,
      },
    };
  }

  return { allowed: true, actor };
}
