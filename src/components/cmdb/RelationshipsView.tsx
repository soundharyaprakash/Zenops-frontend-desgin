"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { TopologyView } from "@/components/topology/TopologyView";
import { usePermission } from "@/components/rbac/usePermission";
import { AccessDenied } from "@/components/rbac/AccessDenied";
import { PERMISSIONS } from "@/lib/rbac/permissions";

function RelationshipsContent() {
  const searchParams = useSearchParams();
  const focusCiId = searchParams.get("focus") || searchParams.get("ci") || undefined;

  return <TopologyView mode="global" focusCiId={focusCiId} />;
}

export function RelationshipsView() {
  const { allowed: canViewCI, reason: denyReason } = usePermission(PERMISSIONS.CI_VIEW);

  if (!canViewCI) {
    return (
      <AccessDenied
        requiredPermission={PERMISSIONS.CI_VIEW}
        reason={denyReason || "Executive / Report Viewer role has dashboard.view only and cannot access CI relationships or topology graphs."}
      />
    );
  }

  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-200">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-text-default tracking-tight">
          CI Relationships & Topology
        </h1>
        <p className="text-sm text-text-secondary mt-1">
          Dependency Mapping, Directional Service Graphs and Architectural Criticality
        </p>
      </div>

      <Suspense fallback={<div className="h-96 rounded-xl bg-sunken animate-pulse" />}>
        <RelationshipsContent />
      </Suspense>
    </div>
  );
}

