"use client";

import React from "react";
import Link from "next/link";
import { Crosshair, ExternalLink, Flame, X } from "lucide-react";
import type { LayoutGraphNode } from "@/lib/cmdb/graphLayout";
import { OperationalBadge } from "@/components/ui/Lozenge";
import { Button } from "@/components/ui/Button";

export interface NodeDetailsDrawerProps {
  node: LayoutGraphNode | null;
  relationshipCount: number;
  isSimulatingThisNode: boolean;
  onClose: () => void;
  onSetFocus: (ciId: string) => void;
  onSimulateFailure: (ciId: string) => void;
}

export function NodeDetailsDrawer({
  node,
  relationshipCount,
  isSimulatingThisNode,
  onClose,
  onSetFocus,
  onSimulateFailure,
}: NodeDetailsDrawerProps) {
  if (!node || node.isCollapsedGroup) return null;

  return (
    <aside
      aria-label={`Details for ${node.name}`}
      className="w-full sm:w-72 shrink-0 rounded-xl bg-surface ring-1 ring-border p-4 space-y-4 shadow-raised animate-fade-in-up"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-muted font-medium">
            {node.ciClass}
          </p>
          <h4 className="text-sm font-semibold text-default break-words mt-0.5">
            {node.name}
          </h4>
          <p className="text-[11px] font-mono text-muted">{node.id}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close node details"
          className="p-1 rounded-md text-muted hover:text-default hover:bg-sunken transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <dl className="grid grid-cols-2 gap-2.5 text-xs border-y border-border/60 py-3">
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted">Status</dt>
          <dd className="mt-1">
            <OperationalBadge status={node.operationalStatus} />
          </dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted">Relationships</dt>
          <dd className="mt-1 font-mono font-medium tabular-nums text-default">
            {relationshipCount} total &middot; {node.dependentCount} dep
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[11px] uppercase tracking-wide text-muted">Owner</dt>
          <dd className="mt-0.5 text-secondary font-medium truncate">
            {node.owner || "Unassigned"}
          </dd>
        </div>
      </dl>

      <div className="space-y-2">
        <Link href={`/cis/${encodeURIComponent(node.id)}`} className="block">
          <Button
            size="xs"
            variant="primary"
            className="w-full justify-center"
            rightIcon={<ExternalLink className="w-3.5 h-3.5" />}
          >
            Open CI 360
          </Button>
        </Link>

        {!node.isFocus && (
          <Button
            size="xs"
            variant="secondary"
            className="w-full justify-center"
            leftIcon={<Crosshair className="w-3.5 h-3.5" />}
            onClick={() => onSetFocus(node.id)}
          >
            Set as focus
          </Button>
        )}

        <Button
          size="xs"
          variant={isSimulatingThisNode ? "danger" : "outline"}
          className="w-full justify-center"
          leftIcon={<Flame className="w-3.5 h-3.5" />}
          onClick={() => onSimulateFailure(node.id)}
        >
          {isSimulatingThisNode ? "Stop Simulation" : "Simulate failure"}
        </Button>
      </div>
    </aside>
  );
}
