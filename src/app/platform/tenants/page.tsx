"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Building2, RotateCcw } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { Button } from "@/components/ui/Button";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { useCMDB } from "@/context/cmdb-context";
import { useLocationFilter } from "@/lib/location/location-context";
import { safeGetItem, safeSetItem } from "@/lib/storage";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import { TenantKpiStrip } from "@/components/platform/tenants/TenantKpiStrip";
import {
  TenantToolbar,
  type TenantSortOption,
  type TenantViewMode,
} from "@/components/platform/tenants/TenantToolbar";
import { TenantCard } from "@/components/platform/tenants/TenantCard";
import { TenantTable } from "@/components/platform/tenants/TenantTable";
import { TenantDetailDrawer } from "@/components/platform/tenants/TenantDetailDrawer";
import { AddOrganizationWizard } from "@/components/platform/tenants/AddOrganizationWizard";
import type { Tenant, TenantPlan, TenantStatus } from "@/lib/platform/types";

const VIEW_MODE_STORAGE_KEY = "zenops_platform_tenants_view_mode";

export default function PlatformTenantsPage() {
  const { showToast } = useCMDB();
  const { selectedLocationIds } = useLocationFilter();
  const {
    tenants,
    hydrated,
    isSubdomainAvailable,
    createTenant,
    deleteTenant,
    restoreTenant,
    changePlan,
    suspendTenant,
    reactivateTenant,
    resetMockData,
  } = usePlatformTenants();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | TenantStatus>("all");
  const [planFilter, setPlanFilter] = useState<"all" | TenantPlan>("all");
  const [sortBy, setSortBy] = useState<TenantSortOption>("created_desc");
  const [viewMode, setViewMode] = useState<TenantViewMode>("grid");
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Tenant | null>(null);

  useEffect(() => {
    const saved = safeGetItem(VIEW_MODE_STORAGE_KEY);
    if (saved === "grid" || saved === "list") {
      setViewMode(saved);
    }
  }, []);

  const handleViewModeChange = (mode: TenantViewMode) => {
    setViewMode(mode);
    safeSetItem(VIEW_MODE_STORAGE_KEY, mode);
  };

  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tenants.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (planFilter !== "all" && t.plan !== planFilter) return false;
      if (selectedLocationIds.length > 0 && t.locationId) {
        const locMatch = selectedLocationIds.some(
          (id) => id === t.locationId || id.toLowerCase().includes(t.locationId!.toLowerCase())
        );
        if (!locMatch) return false;
      }
      if (q) {
        const hay = `${t.id} ${t.name} ${t.subdomain} ${t.adminName} ${t.adminEmail}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "name_asc":
          return a.name.localeCompare(b.name);
        case "usage_desc":
          return b.ciUsed / Math.max(1, b.ciLimit) - a.ciUsed / Math.max(1, a.ciLimit);
        case "ci_used_desc":
          return b.ciUsed - a.ciUsed;
        case "created_desc":
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });
  }, [tenants, search, statusFilter, planFilter, sortBy, selectedLocationIds]);

  const selectedTenant = useMemo(
    () => tenants.find((t) => t.id === selectedTenantId) || null,
    [tenants, selectedTenantId]
  );

  const handleExportCsv = () => {
    const headers = [
      "ID",
      "Name",
      "Subdomain",
      "Plan",
      "Status",
      "CI Used",
      "CI Limit",
      "Admin Name",
      "Admin Email",
      "Workspace Mode",
      "Created At",
    ];
    const escapeCell = (val: string | number) =>
      `"${String(val).replace(/"/g, '""')}"`;

    const rows = filteredTenants.map((t) =>
      [
        t.id,
        t.name,
        `${t.subdomain}.zenops.io`,
        t.plan,
        t.status,
        t.ciUsed,
        t.ciLimit,
        t.adminName,
        t.adminEmail,
        t.workspaceMode,
        t.createdAt,
      ]
        .map(escapeCell)
        .join(",")
    );

    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "zenops-platform-tenants.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("success", "CSV exported", `${filteredTenants.length} organizations exported.`);
  };

  const handleResetDemoData = () => {
    resetMockData();
    showToast("info", "Demo tenants reset", "Restored seeded organization dataset.");
  };

  if (!hydrated) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-card" />
          ))}
        </div>
        <Skeleton className="h-14 rounded-card" />
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-48 rounded-card" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-default">Tenants</h1>
          <p className="text-xs text-secondary mt-1">
            Provision, monitor, and govern isolated customer workspaces across the control plane.
          </p>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
          onClick={handleResetDemoData}
        >
          Reset demo data
        </Button>
      </div>

      {/* KPI Strip */}
      <TenantKpiStrip tenants={tenants} />

      {/* Filter & Action Toolbar */}
      <TenantToolbar
        search={search}
        onSearchChange={setSearch}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        planFilter={planFilter}
        onPlanFilterChange={setPlanFilter}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        viewMode={viewMode}
        onViewModeChange={handleViewModeChange}
        onExportCsv={handleExportCsv}
        onOpenAddWizard={() => setWizardOpen(true)}
      />

      {/* Result Count */}
      <div className="flex items-center justify-between text-xs text-muted">
        <span className="tabular-nums">
          Showing <strong className="text-default">{filteredTenants.length}</strong> of{" "}
          <strong className="text-default">{tenants.length}</strong> organizations
        </span>
      </div>

      {/* Grid / List / Empty */}
      {filteredTenants.length === 0 ? (
        <EmptyState
          icon={<Building2 className="w-5 h-5" />}
          title="No matching organizations"
          description="Try clearing your search or status/plan filters, or add a new organization."
          action={
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("all");
                  setPlanFilter("all");
                }}
              >
                Clear filters
              </Button>
              <Button type="button" variant="primary" size="sm" onClick={() => setWizardOpen(true)}>
                + Add Organization
              </Button>
            </div>
          }
        />
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredTenants.map((tenant) => (
            <TenantCard
              key={tenant.id}
              tenant={tenant}
              onClick={() => setSelectedTenantId(tenant.id)}
            />
          ))}
        </div>
      ) : (
        <TenantTable
          tenants={filteredTenants}
          onSelectTenant={(tenant) => setSelectedTenantId(tenant.id)}
        />
      )}

      {/* Quick Detail Drawer */}
      <TenantDetailDrawer
        tenant={selectedTenant}
        onClose={() => setSelectedTenantId(null)}
        onChangePlan={(id, nextPlan) => {
          changePlan(id, nextPlan, true);
          showToast("success", "Plan updated", `Switched ${id} to ${nextPlan}.`);
        }}
        onToggleStatus={(t) => {
          if (t.status === "suspended") {
            reactivateTenant(t.id, "Reactivated from Tenants drawer");
            showToast("success", "Organization reactivated", `${t.name} is active.`);
          } else {
            suspendTenant(t.id, "Suspended from Tenants drawer");
            showToast("warning", "Organization suspended", `${t.name} has been suspended.`);
          }
        }}
        onRequestDelete={(t) => setDeleteTarget(t)}
      />

      {/* Delete Organization Confirm Dialog */}
      <Modal isOpen={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} size="sm">
        <ModalHeader
          title={`Delete ${deleteTarget?.name || "organization"}?`}
          subtitle={deleteTarget ? `${deleteTarget.subdomain}.zenops.io · ${deleteTarget.id}` : undefined}
          onClose={() => setDeleteTarget(null)}
        />
        <ModalBody className="text-xs text-secondary">
          This removes the organization from the Control Plane directory. You can undo immediately after deleting.
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              if (!deleteTarget) return;
              const removed = deleteTenant(deleteTarget.id);
              setDeleteTarget(null);
              setSelectedTenantId(null);
              if (removed) {
                showToast(
                  "warning",
                  "Organization deleted",
                  `${removed.name} removed.`,
                  {
                    durationMs: 6000,
                    action: {
                      label: "Undo",
                      onClick: () => {
                        restoreTenant(removed);
                        showToast("success", "Organization restored", `${removed.name} is back.`);
                      },
                    },
                  }
                );
              }
            }}
          >
            Delete Organization
          </Button>
        </ModalFooter>
      </Modal>

      {/* Add Organization 3-Step Wizard */}
      <AddOrganizationWizard
        isOpen={wizardOpen}
        onClose={() => setWizardOpen(false)}
        isSubdomainAvailable={isSubdomainAvailable}
        onCreateTenant={createTenant}
        onNotify={(type, title, msg) => showToast(type, title, msg)}
      />
    </div>
  );
}
