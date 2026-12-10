"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  ExternalLink,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  X,
  AlertTriangle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { usePermission } from "@/components/rbac/usePermission";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { COMMON_OWNERS } from "@/lib/constants";
import {
  formatShortDate,
  normalizePersonName,
  personNamesEqual,
} from "@/lib/attestation/selectors";
import { AttestationCampaign, AttestationItem, CIItem } from "@/types/cmdb";

interface ReviewResponsesPanelProps {
  campaigns: AttestationCampaign[];
  cis: CIItem[];
  currentUserName: string;
  onDecideItem: (
    campaignId: string,
    itemId: string,
    decision: "Approved" | "Rejected",
    approver: string,
    reason?: string
  ) => { success: boolean; error?: string };
  onReassignItem: (
    campaignId: string,
    itemId: string,
    newOwner: string,
    actor: string,
    note?: string
  ) => { success: boolean; error?: string };
}

export function ReviewResponsesPanel({
  campaigns,
  cis,
  currentUserName,
  onDecideItem,
  onReassignItem,
}: ReviewResponsesPanelProps) {
  const { allowed: canApprove } = usePermission(PERMISSIONS.ATTESTATION_APPROVE);
  const { allowed: canManage } = usePermission(PERMISSIONS.ATTESTATION_MANAGE);

  const [rejectingItemId, setRejectingItemId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [reassignDraft, setReassignDraft] = useState<Record<string, string>>({});
  const [filterMode, setFilterMode] = useState<"pending" | "decided">("pending");

  const ownerOptions = useMemo(() => {
    const set = new Set<string>();
    cis.forEach((c) => {
      const n = normalizePersonName(c.owner);
      if (n && n.toLowerCase() !== "unassigned") set.add(n);
    });
    COMMON_OWNERS.forEach((o) => set.add(normalizePersonName(o)));
    return Array.from(set).sort();
  }, [cis]);

  const queueItems = useMemo(() => {
    const list: Array<{ campaign: AttestationCampaign; item: AttestationItem }> = [];
    for (const camp of campaigns) {
      if (camp.status === "Draft" || camp.status === "Cancelled") continue;
      for (const item of camp.items || []) {
        if (filterMode === "pending") {
          if (item.status === "Submitted") {
            list.push({ campaign: camp, item });
          }
        } else if (
          (item.status === "Approved" || item.status === "Rejected") &&
          !(
            item.outcome === "Confirmed" &&
            item.decidedBy?.startsWith("Auto-Approved")
          )
        ) {
          list.push({ campaign: camp, item });
        }
      }
    }
    return list;
  }, [campaigns, filterMode]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-surface border border-border">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-text-default">
              Steward Approval & Reassignment Queue
            </h2>
            {!canApprove && !canManage && (
              <Lozenge appearance="subtle" variant="warning">
                Read-Only (Requires attestation.approve)
              </Lozenge>
            )}
          </div>
          <p className="text-xs text-text-secondary mt-0.5">
            Approve or reject Changed attributes and Retire requests, or reassign Not my CI submissions. Submitter self-approval is strictly blocked by SoD.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            size="xs"
            variant={filterMode === "pending" ? "primary" : "outline"}
            onClick={() => setFilterMode("pending")}
          >
            Awaiting Review
          </Button>
          <Button
            size="xs"
            variant={filterMode === "decided" ? "primary" : "outline"}
            onClick={() => setFilterMode("decided")}
          >
            Decided History
          </Button>
        </div>
      </div>

      {queueItems.length === 0 ? (
        <Card className="bg-surface border-border">
          <CardContent className="py-10 text-center text-xs text-text-muted">
            {filterMode === "pending"
              ? "No Submitted Changed, Retire, or Not my CI items awaiting steward review."
              : "No approved or rejected non-Confirmed decisions yet."}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {queueItems.map(({ campaign, item }) => {
            const isSelfSubmission = personNamesEqual(item.submittedBy, currentUserName);
            const selectedReassign =
              reassignDraft[item.id] ??
              (item.reassignTo && item.reassignTo !== "Unknown" ? item.reassignTo : "");

            return (
              <Card key={item.id} className="bg-surface border-border">
                <CardHeader className="pb-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs text-text-muted">{campaign.id}</span>
                      <Link
                        href={`/cis/${item.ciId}`}
                        className="text-sm font-bold text-primary hover:underline inline-flex items-center gap-1"
                      >
                        {item.ciName}
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                      <Lozenge
                        appearance="bold"
                        variant={
                          item.outcome === "Retire"
                            ? "danger"
                            : item.outcome === "Changed"
                            ? "info"
                            : "warning"
                        }
                        size="xs"
                      >
                        {item.outcome === "Confirmed"
                          ? "Confirmation – Critical CI"
                          : item.outcome}
                      </Lozenge>
                      <Lozenge
                        appearance="subtle"
                        variant={
                          item.status === "Approved"
                            ? "success"
                            : item.status === "Rejected"
                            ? "danger"
                            : "info"
                        }
                        size="xs"
                      >
                        {item.status}
                      </Lozenge>
                      {(item.reassignCount ?? 0) >= 2 && (
                        <Lozenge
                          appearance="subtle"
                          variant="warning"
                          size="xs"
                          title="Next reassign auto-escalates to CMDB Administrator"
                        >
                          Reassigned 2x
                        </Lozenge>
                      )}
                    </div>
                    <p className="text-xs text-text-muted">
                      Submitted by <strong className="text-text-default">{item.submittedBy}</strong>{" "}
                      {item.submittedAt ? `on ${formatShortDate(item.submittedAt)}` : ""} &bull;{" "}
                      {item.ciId}
                    </p>
                  </div>

                  {/* Action Buttons */}
                  {item.status === "Submitted" && (
                    <div className="flex items-center gap-2 flex-wrap">
                      {item.outcome === "NotMine" ? (
                        canManage || canApprove ? (
                          <div className="flex items-center gap-1.5">
                            <select
                              value={selectedReassign}
                              onChange={(e) =>
                                setReassignDraft((p) => ({ ...p, [item.id]: e.target.value }))
                              }
                              className="bg-surface border border-border rounded px-2 py-1 text-xs"
                            >
                              <option value="">Select owner...</option>
                              {ownerOptions.map((o) => (
                                <option key={o} value={o}>
                                  {o}
                                </option>
                              ))}
                            </select>
                            <Button
                              size="xs"
                              variant="primary"
                              disabled={!selectedReassign}
                              leftIcon={<UserPlus className="w-3 h-3" />}
                              onClick={() =>
                                onReassignItem(
                                  campaign.id,
                                  item.id,
                                  selectedReassign,
                                  currentUserName,
                                  "NotMine steward reassignment"
                                )
                              }
                            >
                              Reassign & Reopen
                            </Button>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-text-muted">
                            <Lock className="w-3.5 h-3.5" /> Read-only
                          </span>
                        )
                      ) : !canApprove ? (
                        <span className="inline-flex items-center gap-1 text-xs text-text-muted">
                          <Lock className="w-3.5 h-3.5" /> Steward approval required
                        </span>
                      ) : isSelfSubmission ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs font-semibold">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          SoD Blocked: Submitter cannot approve own item
                        </span>
                      ) : (
                        <>
                          <Button
                            size="xs"
                            variant="primary"
                            leftIcon={<Check className="w-3 h-3" />}
                            onClick={() =>
                              onDecideItem(campaign.id, item.id, "Approved", currentUserName)
                            }
                          >
                            {item.outcome === "Retire"
                              ? "Approve Retire Request"
                              : "Approve & Apply"}
                          </Button>
                          <Button
                            size="xs"
                            variant="outline"
                            leftIcon={<X className="w-3 h-3 text-rose-500" />}
                            onClick={() => {
                              setRejectingItemId(item.id);
                              setRejectReason("");
                            }}
                          >
                            Reject
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </CardHeader>

                <CardContent className="text-xs space-y-2">
                  {item.comments && (
                    <p className="text-text-secondary">
                      Comment: <span className="text-text-default">&ldquo;{item.comments}&rdquo;</span>
                    </p>
                  )}

                  {item.outcome === "Changed" && item.proposedChanges && (
                    <div className="p-2.5 rounded-lg bg-sunken/70 border border-border space-y-1">
                      <span className="font-bold text-[11px] uppercase text-text-muted block">
                        Proposed CI Updates
                      </span>
                      {Object.entries(item.proposedChanges)
                        .filter(([, v]) => v.newValue !== v.oldValue)
                        .map(([field, delta]) => (
                          <div key={field} className="flex items-center gap-2 font-mono text-[11px]">
                            <span className="text-primary font-semibold">{field}:</span>
                            <span className="text-rose-500 line-through">{delta.oldValue}</span>
                            <span className="text-text-muted">&rarr;</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                              {delta.newValue}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}

                  {item.outcome === "Retire" && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/25 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-300">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>
                          Approval transitions CI lifecycle to &ldquo;Retire Requested&rdquo; (never deleted).
                        </span>
                      </div>
                      <p className="text-[11px] text-text-secondary">
                        Change Record:{" "}
                        <strong className="font-mono text-text-default">
                          {item.retireRequest?.changeRecordId || "N/A (Non-Prod)"}
                        </strong>{" "}
                        &bull; Dependents:{" "}
                        {item.retireRequest?.dependents?.length
                          ? item.retireRequest.dependents.join(", ")
                          : "None recorded"}
                      </p>
                    </div>
                  )}

                  {item.outcome === "Confirmed" && (
                    <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>
                          Critical / Production CI confirmation requires Data Steward approval before CI certification updates.
                        </span>
                      </div>
                    </div>
                  )}

                  {item.outcome === "NotMine" && (
                    <div className="space-y-1">
                      <p className="text-text-secondary">
                        Owner suggested reassigning to:{" "}
                        <strong className="text-text-default">{item.reassignTo || "Unknown"}</strong>
                      </p>
                      {(item.reassignCount ?? 0) >= 2 && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                          Item has reached Reassigned 2x — the next reassign will auto-escalate to CMDB Administrator.
                        </p>
                      )}
                    </div>
                  )}

                  {rejectingItemId === item.id && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        placeholder="Mandatory rejection reason..."
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        className="flex-1 bg-surface border border-border rounded px-2 py-1.5 text-xs"
                      />
                      <div className="flex gap-1.5 shrink-0">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => setRejectingItemId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="xs"
                          variant="primary"
                          disabled={!rejectReason.trim()}
                          onClick={() => {
                            onDecideItem(
                              campaign.id,
                              item.id,
                              "Rejected",
                              currentUserName,
                              rejectReason.trim()
                            );
                            setRejectingItemId(null);
                          }}
                        >
                          Confirm Reject
                        </Button>
                      </div>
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
