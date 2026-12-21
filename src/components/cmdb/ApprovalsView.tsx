"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Lock,
  UserCheck,
  GitMerge,
  AlertOctagon,
  Shield,
  History,
  ArrowRight,
} from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Button,
  Lozenge,
} from "@/components/ui";
import { useCMDB } from "@/context/cmdb-context";
import { usePermission } from "@/components/rbac/usePermission";
import { AccessDenied } from "@/components/rbac/AccessDenied";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { cn } from "@/lib/utils";
import { useTimezone } from "@/lib/timezone/timezone-context";
import type { FourEyesActionType, FourEyesApprovalRequest } from "@/types/cmdb";

const ACTION_ICONS: Record<FourEyesActionType, React.ComponentType<{ className?: string }>> = {
  ci_retire: AlertOctagon,
  ci_merge: GitMerge,
  role_assign: Shield,
};

export function ApprovalsView() {
  const { formatDateTime } = useTimezone();
  const {
    activeTenant,
    session,
    userRole,
    approvalRequests,
    approveFourEyesRequest,
    rejectFourEyesRequest,
  } = useCMDB();

  const [tab, setTab] = useState<"pending" | "history">("pending");
  const [rejectionNotes, setRejectionNotes] = useState<Record<string, string>>({});

  // RBAC gating: view/approve requires governance/CMDB permissions (Executive / Viewer denied)
  const { allowed: canViewCI } = usePermission(PERMISSIONS.CI_VIEW);
  const { allowed: canRetire } = usePermission(PERMISSIONS.CI_RETIRE);
  const { allowed: canMerge } = usePermission(PERMISSIONS.CI_MERGE);
  const { allowed: canAssignRole } = usePermission(PERMISSIONS.ROLES_ASSIGN);
  const { allowed: canApproveRules } = usePermission(PERMISSIONS.RULES_APPROVE);
  const { allowed: canApproveAttest } = usePermission(PERMISSIONS.ATTESTATION_APPROVE);

  const canAccessApprovals =
    canViewCI &&
    (canRetire || canMerge || canAssignRole || canApproveRules || canApproveAttest || userRole !== "Viewer");

  const pendingList = useMemo(
    () => approvalRequests.filter((r) => r.status === "Pending"),
    [approvalRequests]
  );

  const decidedList = useMemo(
    () => approvalRequests.filter((r) => r.status !== "Pending"),
    [approvalRequests]
  );

  if (!canAccessApprovals) {
    return (
      <AccessDenied
        requiredPermission={PERMISSIONS.CI_RETIRE}
        title="Pending Approvals Access Restricted"
        reason="Your active role has read-only or dashboard-only scope and cannot review Four-Eyes dual-custody approval requests."
      />
    );
  }

  const currentUserId = session?.userId || "USR-DEMO";
  const currentUserName = session?.name || "Demo User";
  const currentUserRole = String(userRole || session?.role || "CMDB Administrator");

  const isSameRequester = (req: FourEyesApprovalRequest): boolean =>
    currentUserId === req.requesterId &&
    currentUserName.toLowerCase() === req.requesterName.toLowerCase() &&
    currentUserRole.toLowerCase() === req.requesterRole.toLowerCase();

  const displayed = tab === "pending" ? pendingList : decidedList;

  return (
    <div className="space-y-6 pb-12 text-text-default animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-default">
              Pending Four-Eyes Approvals
            </h1>
            <Lozenge
              appearance={pendingList.length > 0 ? "bold" : "subtle"}
              variant={pendingList.length > 0 ? "warning" : "success"}
              size="sm"
            >
              {pendingList.length} Pending
            </Lozenge>
            <span className="inline-flex items-center gap-1.5 text-xs text-text-muted bg-sunken px-2.5 py-0.5 rounded border border-border/60">
              <Lock className="w-3.5 h-3.5 text-text-muted" />
              {activeTenant}
            </span>
          </div>
          <p className="text-sm text-text-secondary mt-1">
            Dual-custody queue for Production CI retirements, Production IRE merges, and privileged role assignments
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-text-muted bg-sunken px-3 py-1.5 rounded-md border border-border">
          <UserCheck className="w-4 h-4 text-primary shrink-0" />
          <span>
            Reviewing as <strong className="text-text-default">{currentUserName}</strong> ({currentUserRole})
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-border pb-2">
        <button
          type="button"
          onClick={() => setTab("pending")}
          className={cn(
            "px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5",
            tab === "pending"
              ? "bg-selected text-primary border border-primary/20"
              : "text-text-secondary hover:bg-sunken"
          )}
        >
          <Clock className="w-3.5 h-3.5" />
          Pending Requests ({pendingList.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("history")}
          className={cn(
            "px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5",
            tab === "history"
              ? "bg-selected text-primary border border-primary/20"
              : "text-text-secondary hover:bg-sunken"
          )}
        >
          <History className="w-3.5 h-3.5" />
          Decision History ({decidedList.length})
        </button>
      </div>

      {/* Request List */}
      {displayed.length === 0 ? (
        <Card className="bg-surface border-border">
          <CardContent className="py-12 text-center space-y-3">
            <div className="w-11 h-11 rounded-full bg-sunken mx-auto flex items-center justify-center text-text-muted">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-text-default">
              {tab === "pending" ? "No Pending Four-Eyes Requests" : "No Completed Approval Decisions"}
            </h3>
            <p className="text-xs text-text-secondary max-w-md mx-auto">
              {tab === "pending"
                ? `Production CI retirements, Production attribute merges, and privileged role assignments in ${activeTenant} will appear here for independent second-person approval.`
                : "Approved and rejected four-eyes requests will be logged here with second-approver attribution."}
            </p>
            <div className="pt-1 flex items-center justify-center gap-3 text-xs">
              <Link href="/cis" className="text-primary hover:underline font-semibold inline-flex items-center gap-1">
                Go to CI Inventory <ArrowRight className="w-3 h-3" />
              </Link>
              <Link href="/settings/security/roles" className="text-primary hover:underline font-semibold inline-flex items-center gap-1">
                Go to Roles & RBAC <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {displayed.map((req) => {
            const Icon = ACTION_ICONS[req.actionType] || ShieldCheck;
            const selfBlocked = req.status === "Pending" && isSameRequester(req);
            const isProd = req.environment === "Production";

            return (
              <Card key={req.id} className="bg-surface border-border shadow-card">
                <CardHeader className="pb-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <CardTitle className="text-sm font-bold text-text-default">
                            {req.actionLabel}: <span className="text-primary">{req.targetName}</span>
                          </CardTitle>
                          <span className="font-mono text-[11px] text-text-muted bg-sunken px-1.5 py-0.5 rounded border border-border">
                            {req.targetId}
                          </span>
                          <Lozenge
                            variant={isProd ? "danger" : "neutral"}
                            appearance={isProd ? "bold" : "subtle"}
                            size="xs"
                          >
                            {req.environment}
                          </Lozenge>
                          {req.status !== "Pending" && (
                            <Lozenge
                              variant={req.status === "Approved" ? "success" : "danger"}
                              appearance="bold"
                              size="xs"
                            >
                              {req.status}
                            </Lozenge>
                          )}
                        </div>
                        <CardDescription className="text-xs text-text-secondary">
                          Request <span className="font-mono">{req.id}</span> &bull; Requested by{" "}
                          <strong className="text-text-default">{req.requesterName}</strong> ({req.requesterRole}) &bull;{" "}
                          <span suppressHydrationWarning>{formatDateTime(req.requestedAt)}</span>
                        </CardDescription>
                      </div>
                    </div>

                    {req.status === "Pending" && (
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={selfBlocked}
                          onClick={() => rejectFourEyesRequest(req.id, rejectionNotes[req.id])}
                          leftIcon={<XCircle className="w-3.5 h-3.5 text-danger" />}
                        >
                          Reject
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={selfBlocked}
                          onClick={() => approveFourEyesRequest(req.id, rejectionNotes[req.id])}
                          leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                        >
                          Approve & Execute
                        </Button>
                      </div>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="pt-0 space-y-2.5 text-xs">
                  <div className="flex flex-wrap gap-3 text-text-secondary bg-sunken/70 p-2.5 rounded-md border border-border/60">
                    {req.changeRecord && (
                      <span>
                        <strong className="text-text-default">Change Record:</strong>{" "}
                        <span className="font-mono">{req.changeRecord}</span>
                      </span>
                    )}
                    {req.reason && (
                      <span>
                        <strong className="text-text-default">Reason:</strong> {req.reason}
                      </span>
                    )}
                  </div>

                  {req.status === "Pending" && selfBlocked && (
                    <div className="flex items-center gap-2 p-2.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        <strong>Dual Custody Hold:</strong> You initiated this request as{" "}
                        <span className="font-semibold">{req.requesterName} ({req.requesterRole})</span>. Switch user or role in the top-right profile menu so an independent second approver can decide.
                      </span>
                    </div>
                  )}

                  {req.status === "Pending" && !selfBlocked && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={rejectionNotes[req.id] || ""}
                        onChange={(e) =>
                          setRejectionNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Optional approval or rejection comment..."
                        className="flex-1 bg-surface border border-border rounded-md px-2.5 py-1.5 text-xs text-text-default focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                  )}

                  {req.status !== "Pending" && (
                    <div className="text-[11px] text-text-muted pt-1 border-t border-border/50 flex flex-wrap justify-between gap-2">
                      <span>
                        Decided by <strong className="text-text-default">{req.decidedBy}</strong> ({req.decidedByRole})
                        {req.decisionReason ? ` — ${req.decisionReason}` : ""}
                      </span>
                      {req.decidedAt && (
                        <span suppressHydrationWarning>{formatDateTime(req.decidedAt)}</span>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
