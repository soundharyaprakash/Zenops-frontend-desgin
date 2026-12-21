"use client";

import React from "react";
import { ArrowRight, CheckCircle2, ShieldAlert, Sparkles, XCircle } from "lucide-react";
import { useCMDB } from "@/context/cmdb-context";
import { useCopilot } from "./CopilotProvider";
import { usePermission } from "@/components/rbac/usePermission";
import { usePermissionStrict } from "@/lib/rbac/usePermissionStrict";
import { PERMISSIONS, type ResourceContext } from "@/lib/rbac";
import { resolveTenantId } from "@/lib/attestation/selectors";
import type { ActionProposalCardData } from "@/lib/copilot/types";

interface ActionProposalCardProps {
  messageId: string;
  card: ActionProposalCardData;
}

export function ActionProposalCard({ messageId, card }: ActionProposalCardProps) {
  const { cis, activeTenant } = useCMDB();
  const { applyActionProposal, dismissActionProposal } = useCopilot();

  const status = card.status || "pending";
  const targetCI = cis.find((c) => c.id === card.targetId);
  const tenantId = resolveTenantId(activeTenant);

  const requiredPermission =
    card.actionKind === "draft_attestation_reminder"
      ? PERMISSIONS.ATTESTATION_MANAGE
      : card.actionKind === "submit_plan_request"
      ? PERMISSIONS.PLAN_MANAGE
      : PERMISSIONS.CI_EDIT;

  const resource: ResourceContext =
    card.actionKind === "draft_attestation_reminder" ||
    card.actionKind === "submit_plan_request"
      ? { tenantId }
      : targetCI
      ? {
          id: targetCI.id,
          tenantId: resolveTenantId(targetCI.company_id || targetCI.company || tenantId),
          name: targetCI.name,
          environment: targetCI.environment,
          owner: targetCI.owner,
          ownerGroup: targetCI.supportGroup,
        }
      : { id: card.targetId, tenantId, name: card.targetName };

  // Check RBAC via canonical usePermission hook (strict for financial/plan actions)
  const standardDecision = usePermission(requiredPermission, resource);
  const strictPlanDecision = usePermissionStrict(PERMISSIONS.PLAN_MANAGE, resource);
  const decision =
    card.actionKind === "submit_plan_request" ? strictPlanDecision : standardDecision;

  const isApplied = status === "applied";
  const isDismissed = status === "dismissed";

  return (
    <div
      data-testid={`copilot-action-card-${card.actionKind}`}
      className="rounded-xl bg-surface dark:bg-raised border border-primary/25 dark:ring-1 dark:ring-primary/30 p-3 shadow-xs space-y-2.5 text-xs"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
          <p className="font-bold text-default text-xs truncate">{card.title}</p>
        </div>

        {isApplied && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-bold shrink-0">
            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
            Applied
          </span>
        )}
        {isDismissed && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sunken dark:bg-overlay text-muted text-[10.5px] font-semibold shrink-0">
            <XCircle className="w-3 h-3" aria-hidden="true" />
            Dismissed
          </span>
        )}
      </div>

      {card.description && (
        <p className="text-[11px] text-secondary leading-snug">{card.description}</p>
      )}

      {/* Before -> After Preview */}
      <div className="rounded-lg bg-sunken/80 dark:bg-overlay/80 border border-border/70 dark:border-white/10 p-2 space-y-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted block">
          {card.fieldLabel}
        </span>
        <div className="flex items-center gap-2 flex-wrap text-[11.5px]">
          <span className="px-1.5 py-0.5 rounded bg-surface dark:bg-raised text-secondary line-through decoration-muted">
            {card.beforeValue}
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
          <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold">
            {card.afterValue}
          </span>
        </div>
      </div>

      {!decision.allowed && status === "pending" && (
        <div
          role="alert"
          className="flex items-start gap-1.5 p-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300"
        >
          <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="leading-snug">{decision.reason}</span>
        </div>
      )}

      {status === "pending" && (
        <div className="flex items-center justify-end gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => dismissActionProposal(messageId, card.proposalId)}
            className="px-2.5 py-1 rounded-lg bg-sunken hover:bg-border/60 dark:bg-overlay text-secondary hover:text-default font-medium text-[11.5px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Dismiss
          </button>
          <button
            type="button"
            disabled={!decision.allowed}
            onClick={() => applyActionProposal(messageId, card)}
            title={!decision.allowed ? decision.reason : "Apply change to CMDB state"}
            className="px-3 py-1 rounded-lg bg-primary hover:bg-primary-hover text-white font-semibold text-[11.5px] transition-colors disabled:opacity-45 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
          >
            {card.actionKind === "submit_plan_request" ? "Submit Request" : "Apply"}
          </button>
        </div>
      )}
    </div>
  );
}
