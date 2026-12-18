"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, TrendingUp } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import type { PlatformPlanConfig } from "@/lib/platform/plans-store";
import type { Tenant, TenantPlan } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

interface UpgradeCandidatesTableProps {
  tenants: Tenant[];
  plans: Record<TenantPlan, PlatformPlanConfig>;
  onUpgradeTenant: (tenant: Tenant, nextPlan: TenantPlan) => void;
}

function getNextPlan(current: TenantPlan): TenantPlan | null {
  if (current === "small") return "mid";
  if (current === "mid") return "enterprise";
  return null;
}

export function UpgradeCandidatesTable({
  tenants,
  plans,
  onUpgradeTenant,
}: UpgradeCandidatesTableProps) {
  const [confirmCandidate, setConfirmCandidate] = useState<{
    tenant: Tenant;
    nextPlan: TenantPlan;
  } | null>(null);

  const candidates = useMemo(
    () =>
      tenants
        .filter((t) => {
          const pct = (t.ciUsed / Math.max(1, t.ciLimit)) * 100;
          return pct > 80 && t.status !== "suspended";
        })
        .sort(
          (a, b) =>
            b.ciUsed / Math.max(1, b.ciLimit) - a.ciUsed / Math.max(1, a.ciLimit)
        ),
    [tenants]
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-default flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-primary" />
            Upgrade Candidates (&gt;80% CI Quota)
          </h2>
          <p className="text-xs text-secondary mt-0.5">
            Tenants approaching or exceeding their current CI limit.
          </p>
        </div>
        <span className="text-xs font-mono text-muted tabular-nums">
          {candidates.length} candidates
        </span>
      </div>

      {candidates.length === 0 ? (
        <EmptyState
          title="No tenants above 80% CI quota"
          description="All active organizations have comfortable capacity headroom."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="px-4 py-2.5">Organization</TableHead>
              <TableHead className="px-4 py-2.5 min-w-[200px]">CI Usage</TableHead>
              <TableHead className="px-4 py-2.5">Current Plan</TableHead>
              <TableHead className="px-4 py-2.5">Suggested Tier</TableHead>
              <TableHead className="px-4 py-2.5 text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {candidates.map((tenant) => {
              const pct = Math.round((tenant.ciUsed / Math.max(1, tenant.ciLimit)) * 100);
              const over = tenant.ciUsed > tenant.ciLimit;
              const nextPlan = getNextPlan(tenant.plan);

              return (
                <TableRow key={tenant.id} className="hover:bg-sunken/40 transition-colors">
                  <TableCell className="px-4 py-3">
                    <Link
                      href={`/platform/tenants/${tenant.id}`}
                      className="font-semibold text-default hover:text-primary inline-flex items-center gap-1"
                    >
                      {tenant.name}
                      <ArrowUpRight className="w-3 h-3 text-muted" />
                    </Link>
                    <p className="text-[11px] font-mono text-muted">
                      {tenant.subdomain}.zenops.io
                    </p>
                  </TableCell>

                  <TableCell className="px-4 py-3">
                    <div className="space-y-1 max-w-[220px]">
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                        <span className={cn("font-semibold", over ? "text-danger" : "text-warning")}>
                          {tenant.ciUsed.toLocaleString()} / {tenant.ciLimit.toLocaleString()}
                        </span>
                        <span className="text-muted">{pct}%</span>
                      </div>
                      <ProgressBar
                        value={Math.min(tenant.ciUsed, tenant.ciLimit)}
                        max={Math.max(1, tenant.ciLimit)}
                        variant={over ? "danger" : "warning"}
                        size="xs"
                      />
                    </div>
                  </TableCell>

                  <TableCell className="px-4 py-3">
                    <Lozenge appearance="subtle" variant="neutral" size="sm">
                      {plans[tenant.plan].name}
                    </Lozenge>
                  </TableCell>

                  <TableCell className="px-4 py-3">
                    {nextPlan ? (
                      <Lozenge appearance="subtle" variant="info" size="sm">
                        {plans[nextPlan].name} ({plans[nextPlan].ciLimit.toLocaleString()} CIs)
                      </Lozenge>
                    ) : (
                      <Lozenge appearance="subtle" variant="warning" size="sm">
                        Custom quota override
                      </Lozenge>
                    )}
                  </TableCell>

                  <TableCell className="px-4 py-3 text-right">
                    {nextPlan ? (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => setConfirmCandidate({ tenant, nextPlan })}
                      >
                        Upgrade
                      </Button>
                    ) : (
                      <Link href={`/platform/tenants/${tenant.id}`}>
                        <Button type="button" variant="outline" size="sm">
                          Adjust quota
                        </Button>
                      </Link>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <Modal
        isOpen={Boolean(confirmCandidate)}
        onClose={() => setConfirmCandidate(null)}
        size="sm"
      >
        <ModalHeader
          title="Confirm tenant upgrade"
          subtitle={
            confirmCandidate
              ? `${confirmCandidate.tenant.name} → ${plans[confirmCandidate.nextPlan].name}`
              : undefined
          }
          onClose={() => setConfirmCandidate(null)}
        />
        {confirmCandidate && (
          <ModalBody className="text-xs text-secondary space-y-2">
            <p>
              Upgrades <strong className="text-default">{confirmCandidate.tenant.name}</strong> from{" "}
              <strong className="text-default">{plans[confirmCandidate.tenant.plan].name}</strong> to{" "}
              <strong className="text-primary">{plans[confirmCandidate.nextPlan].name}</strong> and
              updates its CI limit to{" "}
              <strong className="font-mono text-default tabular-nums">
                {plans[confirmCandidate.nextPlan].ciLimit.toLocaleString()}
              </strong>{" "}
              CIs.
            </p>
          </ModalBody>
        )}
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setConfirmCandidate(null)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
            onClick={() => {
              if (!confirmCandidate) return;
              onUpgradeTenant(confirmCandidate.tenant, confirmCandidate.nextPlan);
              setConfirmCandidate(null);
            }}
          >
            Confirm Upgrade
          </Button>
        </ModalFooter>
      </Modal>
    </div>
  );
}
