"use client";

import React, { useMemo } from "react";
import { Download, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Lozenge } from "@/components/ui/Lozenge";
import { Button } from "@/components/ui/Button";
import { Can } from "@/components/rbac/Can";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import {
  campaignStats,
  computeEffectiveCampaignStatus,
  formatShortDate,
  getNextQuarterStartDate,
} from "@/lib/attestation/selectors";
import { AttestationCampaign } from "@/types/cmdb";

interface CampaignHistoryTableProps {
  campaigns: AttestationCampaign[];
  onOpenWorkspace: (campaignId: string) => void;
  onExportCsv: (campaign: AttestationCampaign) => void;
}

export function CampaignHistoryTable({
  campaigns,
  onOpenWorkspace,
  onExportCsv,
}: CampaignHistoryTableProps) {
  const rows = useMemo(
    () =>
      campaigns.map((camp) => ({
        campaign: camp,
        effStatus: computeEffectiveCampaignStatus(camp),
        stats: campaignStats(camp),
      })),
    [campaigns]
  );

  if (rows.length === 0) {
    return (
      <Card className="bg-surface border-border p-10 text-center">
        <p className="text-sm font-semibold text-text-default">No closed or cancelled campaigns yet</p>
        <p className="text-xs text-text-muted mt-1">
          Completed or cancelled attestation cycles will appear here with archived evidence exports.
        </p>
      </Card>
    );
  }

  return (
    <Card className="bg-surface border-border overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-sunken border-b border-border text-text-muted font-semibold">
            <tr>
              <th className="py-3 px-4">ID</th>
              <th className="py-3 px-4">Campaign name</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Closed date</th>
              <th className="py-3 px-4">Reviewed %</th>
              <th className="py-3 px-4">Certified %</th>
              <th className="py-3 px-4">Unattested</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {rows.map(({ campaign, effStatus, stats }) => {
              const archivedDate = campaign.closedAt || campaign.cancelledAt;
              const reassigned2xItems = (campaign.items || []).filter(
                (i) => (i.reassignCount ?? 0) >= 2
              ).length;
              const nextQuarterDate =
                effStatus === "Closed" && campaign.recurrence === "Quarterly"
                  ? getNextQuarterStartDate(campaign)
                  : null;
              return (
                <tr key={campaign.id} className="hover:bg-sunken/40 transition-colors">
                  <td className="py-3 px-4 font-mono text-text-secondary whitespace-nowrap">
                    {campaign.id}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-text-default">{campaign.name}</span>
                      {reassigned2xItems > 0 && (
                        <Lozenge
                          appearance="subtle"
                          variant="warning"
                          size="xs"
                          title={`${reassigned2xItems} item(s) reached the Reassigned 2x limit`}
                        >
                          Reassigned 2x
                        </Lozenge>
                      )}
                    </div>
                    {campaign.cancelReason && (
                      <span className="text-[11px] text-text-muted block mt-0.5">
                        Reason: {campaign.cancelReason}
                      </span>
                    )}
                    {nextQuarterDate && (
                      <span className="text-[11px] text-text-secondary block mt-0.5">
                        Next campaign:{" "}
                        <strong className="font-mono text-text-default">
                          {nextQuarterDate}
                        </strong>{" "}
                        (scheduled, mock)
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <Lozenge
                      appearance="subtle"
                      variant={effStatus === "Closed" ? "success" : "neutral"}
                      size="xs"
                    >
                      {effStatus}
                    </Lozenge>
                  </td>
                  <td className="py-3 px-4 font-mono text-text-secondary whitespace-nowrap">
                    {archivedDate ? formatShortDate(archivedDate) : campaign.dueDate}
                  </td>
                  <td className="py-3 px-4 font-mono font-semibold text-text-default whitespace-nowrap">
                    {stats.completionPct}% ({stats.completedCount}/{stats.total})
                  </td>
                  <td className="py-3 px-4 font-mono font-semibold text-success whitespace-nowrap">
                    {stats.certifiedPct}% ({stats.certifiedCount}/{stats.total})
                  </td>
                  <td className="py-3 px-4 font-mono text-text-secondary whitespace-nowrap">
                    {stats.unattestedCount}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <Button
                        size="xs"
                        variant="secondary"
                        leftIcon={<ShieldCheck className="w-3.5 h-3.5 text-primary" />}
                        onClick={() => onOpenWorkspace(campaign.id)}
                      >
                        Open workspace
                      </Button>
                      <Can permission={PERMISSIONS.ATTESTATION_VIEW}>
                        <Button
                          size="xs"
                          variant="secondary"
                          leftIcon={<Download className="w-3.5 h-3.5" />}
                          onClick={() => onExportCsv(campaign)}
                        >
                          Export CSV
                        </Button>
                      </Can>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
