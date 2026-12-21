"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  Download,
  Edit2,
  FolderTree,
  GitBranch,
  History,
  Info,
  Lock,
  MapPin,
  Move,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  CILocation,
  CILocationType,
  CloudProviderType,
  LocationStatus,
} from "@/types/cmdb";
import { useCMDB } from "@/context/cmdb-context";
import {
  ALL_LOCATION_TYPES,
  ALLOWED_PARENTS_BY_TYPE,
  buildMasterLocationTree,
  exportLocationsToCSV,
  getDescendantLocationIds,
  getLocationDeleteImpact,
  isSiteOrLowerLocationType,
  MasterLocationNode,
  previewLocationsCSVImport,
  validateLocationInput,
} from "@/lib/cmdb/locations";
import { getLocationTypeIcon } from "@/components/cmdb/LocationFilterDropdown";
import { LocationPicker } from "@/components/cmdb/LocationPicker";
import { usePermission } from "@/components/rbac/usePermission";
import { AccessDenied } from "@/components/rbac/AccessDenied";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { cn } from "@/lib/utils";
import { useTimezone } from "@/lib/timezone/timezone-context";

interface LocationFormState {
  name: string;
  code: string;
  type: CILocationType;
  parentId: string | null;
  status: LocationStatus;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  latitude: string;
  longitude: string;
  timezone: string;
  cloudProvider: CloudProviderType;
  regionCode: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  notes: string;
}

const EMPTY_FORM: LocationFormState = {
  name: "",
  code: "",
  type: "Site",
  parentId: null,
  status: "Active",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  country: "",
  postalCode: "",
  latitude: "",
  longitude: "",
  timezone: "Asia/Kolkata",
  cloudProvider: "AWS",
  regionCode: "",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  notes: "",
};

const SAMPLE_CSV = `code,name,type,parentCode,status,addressLine1,city,state,country,postalCode,latitude,longitude,timezone,cloudProvider,regionCode,contactName,contactEmail,contactPhone,notes
IN-MAA-DC2,Chennai DC2,Data Center,CITY-IN-MAA,Active,"OMR IT Highway, Sholinganallur",Chennai,Tamil Nadu,India,600119,12.9010,80.2279,Asia/Kolkata,,,Vikram Menon,chennai-dc2@zendev.io,+91-44-4100-9000,Tier III primary Chennai DC
IN-MAA-DC2-R1,Rack A01,Rack,IN-MAA-DC2,Active,,,,India,,,,,Asia/Kolkata,,,,Core routing rack`;

function filterTree(
  nodes: MasterLocationNode[],
  query: string,
  statusFilter: string,
  tabFilter: "all" | "sites" | "cloud" = "all"
): MasterLocationNode[] {
  const result: MasterLocationNode[] = [];
  for (const node of nodes) {
    const loc = node.location;
    const childMatches = filterTree(node.children, query, statusFilter, tabFilter);
    const statusOk = statusFilter === "All" || (loc.status || "Active") === statusFilter;
    const isCloudNode = loc.type === "Cloud Region";
    const tabOk =
      tabFilter === "all" ||
      (tabFilter === "cloud" ? isCloudNode : !isCloudNode);
    const queryOk =
      !query ||
      loc.name.toLowerCase().includes(query) ||
      (loc.code || "").toLowerCase().includes(query) ||
      loc.type.toLowerCase().includes(query) ||
      (loc.path || "").toLowerCase().includes(query) ||
      (loc.regionCode || "").toLowerCase().includes(query);

    if ((statusOk && tabOk && queryOk) || childMatches.length > 0) {
      result.push({
        ...node,
        children:
          childMatches.length > 0
            ? childMatches
            : query || tabFilter !== "all"
            ? []
            : node.children,
      });
    }
  }
  return result;
}

export function LocationsManagementView() {
  const { formatDateTime } = useTimezone();
  const {
    cis,
    locations,
    locationMigrationSummary,
    auditHistory,
    activeTenant,
    createLocation,
    updateLocation,
    moveLocation,
    toggleLocationStatus,
    deleteLocation,
    importLocationsFromCSV,
    showToast,
  } = useCMDB();

  const { allowed: canView, reason: denyReason } = usePermission(PERMISSIONS.LOCATION_VIEW);
  const { allowed: canManage } = usePermission(PERMISSIONS.LOCATION_MANAGE);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | "Active" | "Inactive">("All");
  const [tabFilter, setTabFilter] = useState<"all" | "sites" | "cloud">("all");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showMigrationDetails, setShowMigrationDetails] = useState(false);

  // Form Modal State (Add / Edit)
  const [formOpen, setFormOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<CILocation | null>(null);
  const [form, setForm] = useState<LocationFormState>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Move Modal State
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveTargetParentId, setMoveTargetParentId] = useState<string | null>(null);

  // Delete + Reassign Modal State
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [replacementId, setReplacementId] = useState<string | null>(null);

  // CSV Bulk Import Modal State
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState("");

  const masterTree = useMemo(
    () => buildMasterLocationTree(locations, cis),
    [locations, cis]
  );

  // Expand initial hierarchy on tenant load
  useEffect(() => {
    const initial: Record<string, boolean> = {};
    masterTree.nodesById.forEach((n) => {
      initial[n.location.id] = n.depth < 3;
    });
    setExpanded(initial);
    if (!selectedId || !masterTree.byId.has(selectedId)) {
      const firstRoot = masterTree.roots[0]?.location.id || null;
      setSelectedId(firstRoot);
    }
  }, [activeTenant, masterTree.roots.length]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    if (tab === "cloud") {
      setTabFilter("cloud");
      const firstCloud = locations.find((l) => l.type === "Cloud Region");
      if (firstCloud) setSelectedId(firstCloud.id);
    } else if (tab === "sites") {
      setTabFilter("sites");
    }
  }, [activeTenant]);

  const q = searchQuery.trim().toLowerCase();
  const visibleRoots = useMemo(
    () => filterTree(masterTree.roots, q, statusFilter, tabFilter),
    [masterTree.roots, q, statusFilter, tabFilter]
  );

  const visibleNavList = useMemo(() => {
    const items: Array<{ id: string; hasChildren: boolean; isExpanded: boolean }> = [];
    const walk = (node: MasterLocationNode, depth: number) => {
      const hasChildren = node.children.length > 0;
      const isExpanded = q !== "" || (expanded[node.location.id] ?? depth < 3);
      items.push({ id: node.location.id, hasChildren, isExpanded });
      if (hasChildren && isExpanded) {
        node.children.forEach((c) => walk(c, depth + 1));
      }
    };
    visibleRoots.forEach((r) => walk(r, 0));
    return items;
  }, [visibleRoots, expanded, q]);

  const treeNodeRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const handleTreeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (visibleNavList.length === 0) return;
    const currentIdx = visibleNavList.findIndex((item) => item.id === selectedId);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = visibleNavList[Math.min(visibleNavList.length - 1, currentIdx + 1)];
      if (next) {
        setSelectedId(next.id);
        treeNodeRefs.current[next.id]?.focus();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prevIdx = currentIdx <= 0 ? 0 : currentIdx - 1;
      const prev = visibleNavList[prevIdx];
      if (prev) {
        setSelectedId(prev.id);
        treeNodeRefs.current[prev.id]?.focus();
      }
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const curr = visibleNavList[currentIdx];
      if (curr && curr.hasChildren) {
        e.preventDefault();
        setExpanded((prev) => ({ ...prev, [curr.id]: e.key === "ArrowRight" }));
      }
    } else if ((e.key === " " || e.key === "Enter") && currentIdx >= 0) {
      const curr = visibleNavList[currentIdx];
      if (curr && curr.hasChildren) {
        e.preventDefault();
        setExpanded((prev) => ({ ...prev, [curr.id]: !curr.isExpanded }));
      }
    }
  };

  const selectedNode = selectedId ? masterTree.nodesById.get(selectedId) || null : null;
  const selectedLoc = selectedNode?.location || null;

  const deleteImpact = useMemo(
    () => (selectedLoc ? getLocationDeleteImpact(locations, cis, selectedLoc.id) : null),
    [locations, cis, selectedLoc]
  );

  const excludeSelfAndDescendants = useMemo(() => {
    if (!selectedLoc) return new Set<string>();
    return new Set([selectedLoc.id, ...getDescendantLocationIds(locations, selectedLoc.id)]);
  }, [locations, selectedLoc]);

  const editingExcludeIds = useMemo(() => {
    if (!editingLocation) return new Set<string>();
    return new Set([editingLocation.id, ...getDescendantLocationIds(locations, editingLocation.id)]);
  }, [locations, editingLocation]);

  const locationAudits = useMemo(() => {
    if (!selectedLoc) return [];
    return auditHistory
      .filter((a) => a.ciId === selectedLoc.id || a.ciId === "LOC-BULK-IMPORT")
      .slice(0, 8);
  }, [auditHistory, selectedLoc]);

  const csvPreviewRows = useMemo(
    () => (importOpen && csvText.trim() ? previewLocationsCSVImport(csvText, locations, activeTenant) : []),
    [importOpen, csvText, locations, activeTenant]
  );

  const validParentsForFormType = useMemo(() => {
    const allowed = ALLOWED_PARENTS_BY_TYPE[form.type] || [];
    return locations.filter(
      (l) => allowed.includes(l.type) && !editingExcludeIds.has(l.id)
    );
  }, [form.type, locations, editingExcludeIds]);

  const validParentsForMove = useMemo(() => {
    if (!selectedLoc) return [];
    const allowed = ALLOWED_PARENTS_BY_TYPE[selectedLoc.type] || [];
    return locations.filter(
      (l) => allowed.includes(l.type) && !excludeSelfAndDescendants.has(l.id)
    );
  }, [selectedLoc, locations, excludeSelfAndDescendants]);

  if (!canView) {
    return (
      <AccessDenied
        requiredPermission={PERMISSIONS.LOCATION_VIEW}
        reason={denyReason || "Your active role does not allow viewing tenant master locations."}
      />
    );
  }

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    masterTree.nodesById.forEach((_, id) => {
      next[id] = true;
    });
    setExpanded(next);
  };

  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    masterTree.nodesById.forEach((_, id) => {
      next[id] = false;
    });
    setExpanded(next);
  };

  const openCreateModal = (parentLoc?: CILocation | null) => {
    const defaultChildType: CILocationType = parentLoc
      ? (ALL_LOCATION_TYPES.find((t) =>
          (ALLOWED_PARENTS_BY_TYPE[t] || []).includes(parentLoc.type)
        ) || "Site")
      : "Region";

    setEditingLocation(null);
    setForm({
      ...EMPTY_FORM,
      type: defaultChildType,
      parentId: parentLoc ? parentLoc.id : null,
      city: parentLoc?.city || "",
      country: parentLoc?.country || "",
      timezone: parentLoc?.timezone || "Asia/Kolkata",
    });
    setFormErrors({});
    setFormOpen(true);
  };

  const openEditModal = (loc: CILocation) => {
    setEditingLocation(loc);
    setForm({
      name: loc.name || "",
      code: loc.code || "",
      type: loc.type,
      parentId: loc.parentId || null,
      status: loc.status || "Active",
      addressLine1: loc.addressLine1 || "",
      addressLine2: loc.addressLine2 || "",
      city: loc.city || "",
      state: loc.state || "",
      country: loc.country || "",
      postalCode: loc.postalCode || "",
      latitude: loc.latitude !== undefined && loc.latitude !== null ? String(loc.latitude) : "",
      longitude: loc.longitude !== undefined && loc.longitude !== null ? String(loc.longitude) : "",
      timezone: loc.timezone || "",
      cloudProvider: loc.cloudProvider || "AWS",
      regionCode: loc.regionCode || "",
      contactName: loc.contactName || "",
      contactEmail: loc.contactEmail || "",
      contactPhone: loc.contactPhone || "",
      notes: loc.notes || "",
    });
    setFormErrors({});
    setFormOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const isCloud = form.type === "Cloud Region";
    const showExact = isSiteOrLowerLocationType(form.type);

    const payload: Partial<CILocation> = {
      name: form.name,
      code: form.code,
      type: form.type,
      parentId: form.parentId || null,
      status: form.status,
      addressLine1: showExact && !isCloud ? form.addressLine1.trim() || undefined : undefined,
      addressLine2: showExact && !isCloud ? form.addressLine2.trim() || undefined : undefined,
      city: form.city.trim() || undefined,
      state: showExact && !isCloud ? form.state.trim() || undefined : undefined,
      country: form.country.trim() || undefined,
      postalCode: showExact && !isCloud ? form.postalCode.trim() || undefined : undefined,
      latitude:
        showExact && !isCloud && form.latitude.trim() !== ""
          ? Number(form.latitude)
          : null,
      longitude:
        showExact && !isCloud && form.longitude.trim() !== ""
          ? Number(form.longitude)
          : null,
      timezone: form.timezone.trim() || undefined,
      cloudProvider: isCloud ? form.cloudProvider : undefined,
      regionCode: isCloud ? form.regionCode.trim() || undefined : undefined,
      contactName: form.contactName.trim() || undefined,
      contactEmail: form.contactEmail.trim() || undefined,
      contactPhone: form.contactPhone.trim() || undefined,
      notes: form.notes.trim() || undefined,
    };

    const validation = validateLocationInput(payload, locations, editingLocation?.id);
    if (!validation.valid) {
      setFormErrors(validation.errors);
      return;
    }

    if (editingLocation) {
      const res = updateLocation(editingLocation.id, payload);
      if (res.success) {
        setFormOpen(false);
        if (res.location) setSelectedId(res.location.id);
      } else if (res.errors) {
        setFormErrors(res.errors);
      }
    } else {
      const res = createLocation(payload);
      if (res.success) {
        setFormOpen(false);
        if (res.location) {
          setSelectedId(res.location.id);
          if (res.location.parentId) {
            setExpanded((prev) => ({ ...prev, [res.location!.parentId!]: true }));
          }
        }
      } else if (res.errors) {
        setFormErrors(res.errors);
      }
    }
  };

  const handleConfirmMove = () => {
    if (!selectedLoc) return;
    const res = moveLocation(selectedLoc.id, moveTargetParentId);
    if (res.success) {
      setMoveOpen(false);
      if (moveTargetParentId) {
        setExpanded((prev) => ({ ...prev, [moveTargetParentId]: true }));
      }
    }
  };

  const handleConfirmDelete = () => {
    if (!selectedLoc) return;
    const res = deleteLocation(selectedLoc.id, replacementId);
    if (res.success) {
      setDeleteOpen(false);
      setReplacementId(null);
      setSelectedId(masterTree.roots[0]?.location.id || null);
    }
  };

  const handleExportCSV = () => {
    const csv = exportLocationsToCSV(locations);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.setAttribute(
      "download",
      `zenops-locations-${activeTenant.toLowerCase().replace(/\s+/g, "-")}.csv`
    );
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("success", "Locations Exported", `Exported ${locations.length} master location records.`);
  };

  const handleImportSubmit = () => {
    const res = importLocationsFromCSV(csvText);
    if (res.success) {
      setImportOpen(false);
      setCsvText("");
    }
  };

  const renderTreeNode = (node: MasterLocationNode, depth: number) => {
    const loc = node.location;
    const hasChildren = node.children.length > 0;
    const isExpanded = q !== "" || (expanded[loc.id] ?? depth < 3);
    const isSelected = selectedId === loc.id;
    const isInactive = (loc.status || "Active") === "Inactive";

    return (
      <div key={loc.id} className="space-y-0.5">
        <div
          ref={(el) => {
            treeNodeRefs.current[loc.id] = el;
          }}
          role="treeitem"
          aria-selected={isSelected}
          aria-expanded={hasChildren ? isExpanded : undefined}
          tabIndex={isSelected ? 0 : -1}
          className={cn(
            "flex items-center gap-1 rounded-md px-1.5 py-1.5 text-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
            isSelected
              ? "bg-primary/10 border border-primary/30 text-text-default"
              : "hover:bg-sunken/80 text-text-secondary border border-transparent"
          )}
          style={{ paddingLeft: `${Math.min(depth * 14 + 6, 84)}px` }}
          onClick={() => setSelectedId(loc.id)}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((prev) => ({ ...prev, [loc.id]: !isExpanded }));
              }}
              className="p-0.5 text-text-muted hover:text-text-default rounded flex-shrink-0"
              aria-label={`Toggle ${loc.name}`}
            >
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <span className="w-4 flex-shrink-0" />
          )}

          <div className="flex-1 flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              {getLocationTypeIcon(loc.type)}
              <span
                className={cn(
                  "truncate",
                  isSelected ? "font-semibold text-primary" : "font-medium text-text-default",
                  isInactive && "line-through text-text-muted"
                )}
              >
                {loc.name}
              </span>
              {loc.code && (
                <span className="hidden xl:inline font-mono text-[10px] text-text-muted bg-sunken px-1 rounded">
                  {loc.code}
                </span>
              )}
              {isInactive && (
                <span className="text-[9.5px] uppercase px-1 rounded bg-warning-bg text-warning border border-warning/30 flex-shrink-0">
                  Inactive
                </span>
              )}
            </div>

            <span
              className="font-mono text-[10.5px] text-text-muted bg-sunken px-1.5 py-0.5 rounded flex-shrink-0"
              title={`${node.directCount} direct + ${node.totalCount - node.directCount} in children`}
            >
              {node.totalCount}
            </span>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="space-y-0.5">
            {node.children.map((c) => renderTreeNode(c, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const needsReplacementForDelete =
    Boolean(deleteImpact && (deleteImpact.totalAffectedCIs > 0 || deleteImpact.childLocations > 0));

  return (
    <div className="space-y-5 pb-16 text-text-default animate-fade-in-up">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-default">
              Locations Master Catalog
            </h1>
            <Lozenge appearance="subtle" variant="info" size="sm">
              {locations.length} Locations
            </Lozenge>
            <span className="inline-flex items-center gap-1.5 text-xs text-text-muted bg-sunken px-2.5 py-0.5 rounded border border-border/60">
              <Lock className="w-3.5 h-3.5 text-text-muted" />
              {activeTenant}
            </span>
            {!canManage && (
              <Lozenge appearance="subtle" variant="neutral" size="sm">
                Read-Only
              </Lozenge>
            )}
          </div>
          <p className="text-sm text-text-secondary mt-1">
            Tenant-scoped Region-to-Rack master hierarchy. Updates automatically propagate to all linked CIs, filters, and exports.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Download className="w-3.5 h-3.5" />}
            onClick={handleExportCSV}
          >
            Export CSV
          </Button>
          {canManage && (
            <>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Upload className="w-3.5 h-3.5" />}
                onClick={() => {
                  setCsvText("");
                  setImportOpen(true);
                }}
              >
                Import CSV
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus className="w-4 h-4" />}
                onClick={() => openCreateModal(null)}
              >
                Add Location
              </Button>
            </>
          )}
        </div>
      </div>

      {/* MIGRATION SUMMARY STRIP */}
      {locationMigrationSummary && (
        <div className="rounded-lg border border-border bg-surface p-3 text-xs flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-success flex-shrink-0" />
              <span className="font-semibold text-text-default">CI Location Reference Migration:</span>
              <span className="text-text-secondary">
                {locationMigrationSummary.mappedCount} of {locationMigrationSummary.totalCIs} CIs linked to master `locationId`
                {locationMigrationSummary.createdMasterCount > 0
                  ? ` (+${locationMigrationSummary.createdMasterCount} migrated master records)`
                  : ""}
                {locationMigrationSummary.unassignedCount > 0
                  ? ` • ${locationMigrationSummary.unassignedCount} Unassigned`
                  : ""}
              </span>
            </div>
            {locationMigrationSummary.unmatched.length > 0 && (
              <button
                type="button"
                onClick={() => setShowMigrationDetails((p) => !p)}
                className="text-primary font-semibold hover:underline"
              >
                {showMigrationDetails
                  ? "Hide unmatched"
                  : `${locationMigrationSummary.unmatched.length} unmatched -> Unassigned`}
              </button>
            )}
          </div>
          {showMigrationDetails && locationMigrationSummary.unmatched.length > 0 && (
            <div className="pt-2 border-t border-border/60 text-[11px] text-text-secondary space-y-1">
              {locationMigrationSummary.unmatched.map((u) => (
                <div key={u.ciId} className="flex items-center gap-2">
                  <span className="font-mono text-primary">{u.ciId}</span>
                  <span>({u.ciName}):</span>
                  <span className="italic text-text-muted">&ldquo;{u.rawLocation}&rdquo; -&gt; Unassigned</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SPLIT WORKSPACE: LEFT TREE + RIGHT DETAIL PANEL */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE: HIERARCHICAL TREE */}
        <Card className="lg:col-span-5 bg-surface border-border shadow-card overflow-hidden">
          <CardHeader className="pb-3 border-b border-border/60 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderTree className="w-4 h-4 text-primary" />
                <CardTitle className="text-sm font-bold">Hierarchy Explorer</CardTitle>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={expandAll}
                  className="text-text-muted hover:text-text-default px-1.5 py-0.5 rounded hover:bg-sunken"
                >
                  Expand all
                </button>
                <span className="text-border">|</span>
                <button
                  type="button"
                  onClick={collapseAll}
                  className="text-text-muted hover:text-text-default px-1.5 py-0.5 rounded hover:bg-sunken"
                >
                  Collapse
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, code, type..."
                  className="w-full pl-8 pr-7 py-1.5 text-xs bg-surface dark:bg-sunken border border-border rounded-input text-text-default placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/25"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-default"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "All" | "Active" | "Inactive")}
                className="bg-surface border border-border rounded-input px-2 py-1.5 text-xs text-text-default focus:outline-none focus:ring-2 focus:ring-primary/25"
              >
                <option value="All">All Status</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>

            <div className="flex items-center gap-1 pt-1">
              {(["all", "sites", "cloud"] as const).map((tabKey) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setTabFilter(tabKey)}
                  className={cn(
                    "px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors",
                    tabFilter === tabKey
                      ? "bg-primary/15 text-primary font-semibold"
                      : "text-text-muted hover:text-text-default hover:bg-sunken"
                  )}
                >
                  {tabKey === "all" ? "All" : tabKey === "sites" ? "Sites" : "Cloud Regions"}
                </button>
              ))}
            </div>
          </CardHeader>

          <CardContent
            role="tree"
            aria-label="Master locations tree"
            onKeyDown={handleTreeKeyDown}
            className="p-2 max-h-[600px] overflow-y-auto space-y-0.5"
          >
            {visibleRoots.length === 0 ? (
              <div className="py-10 text-center text-xs text-text-muted">
                No matching locations in {activeTenant}.
              </div>
            ) : (
              visibleRoots.map((r) => renderTreeNode(r, 0))
            )}
          </CardContent>
        </Card>

        {/* RIGHT PANE: DETAIL PANEL */}
        <div className="lg:col-span-7 space-y-4">
          {selectedLoc && selectedNode ? (
            <Card className="bg-surface border-border shadow-card">
              <CardHeader className="border-b border-border/60 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {getLocationTypeIcon(selectedLoc.type)}
                      <h2 className="text-lg font-bold text-text-default truncate">
                        {selectedLoc.name}
                      </h2>
                      <Lozenge appearance="subtle" variant="info" size="xs">
                        {selectedLoc.type}
                      </Lozenge>
                      <Lozenge
                        appearance="subtle"
                        variant={(selectedLoc.status || "Active") === "Active" ? "success" : "warning"}
                        size="xs"
                      >
                        {selectedLoc.status || "Active"}
                      </Lozenge>
                      {selectedLoc.code && (
                        <span className="font-mono text-xs bg-sunken px-2 py-0.5 rounded border border-border text-text-secondary">
                          {selectedLoc.code}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-text-muted flex items-center gap-1.5 flex-wrap">
                      <GitBranch className="w-3.5 h-3.5 text-text-muted flex-shrink-0" />
                      <span>{selectedLoc.path || selectedLoc.name}</span>
                    </p>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1.5 flex-wrap flex-shrink-0">
                      <Button
                        variant="secondary"
                        size="xs"
                        leftIcon={<Plus className="w-3.5 h-3.5" />}
                        onClick={() => openCreateModal(selectedLoc)}
                      >
                        Add Child
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        leftIcon={<Edit2 className="w-3.5 h-3.5" />}
                        onClick={() => openEditModal(selectedLoc)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        leftIcon={<Move className="w-3.5 h-3.5" />}
                        onClick={() => {
                          setMoveTargetParentId(selectedLoc.parentId || null);
                          setMoveOpen(true);
                        }}
                      >
                        Move
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        leftIcon={
                          (selectedLoc.status || "Active") === "Active" ? (
                            <PauseCircle className="w-3.5 h-3.5 text-warning" />
                          ) : (
                            <PlayCircle className="w-3.5 h-3.5 text-success" />
                          )
                        }
                        onClick={() =>
                          toggleLocationStatus(
                            selectedLoc.id,
                            (selectedLoc.status || "Active") === "Active" ? "Inactive" : "Active"
                          )
                        }
                      >
                        {(selectedLoc.status || "Active") === "Active" ? "Deactivate" : "Reactivate"}
                      </Button>
                      <Button
                        variant="danger"
                        size="xs"
                        leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                        onClick={() => {
                          setReplacementId(null);
                          setDeleteOpen(true);
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  )}
                </div>
              </CardHeader>

              <CardContent className="pt-4 space-y-5 text-sm">
                {/* CI COUNT & INVENTORY LINK */}
                <div className="p-3.5 rounded-lg bg-sunken/70 border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                      CIs at this location
                    </p>
                    <div className="flex items-baseline gap-2.5 mt-0.5">
                      <span className="text-2xl font-bold font-mono text-text-default">
                        {selectedNode.totalCount}
                      </span>
                      <span className="text-xs text-text-secondary">
                        ({selectedNode.directCount} direct • {selectedNode.totalCount - selectedNode.directCount} in {selectedNode.descendantIds.length} child nodes)
                      </span>
                    </div>
                  </div>
                  <Link href={`/cis?location=${encodeURIComponent(selectedLoc.id)}`}>
                    <Button
                      variant="primary"
                      size="xs"
                      rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                    >
                      View CIs at Location
                    </Button>
                  </Link>
                </div>

                {/* ADDRESS / CLOUD DETAILS */}
                {selectedLoc.type === "Cloud Region" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted block">
                        Cloud Provider
                      </span>
                      <p className="font-medium text-text-default mt-0.5 flex items-center gap-1.5">
                        <Cloud className="w-3.5 h-3.5 text-brand-blue" />
                        {selectedLoc.cloudProvider || "—"}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted block">
                        Region Code
                      </span>
                      <p className="font-mono text-text-default mt-0.5">
                        {selectedLoc.regionCode || "—"}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted block">
                        Timezone
                      </span>
                      <p className="text-text-default mt-0.5">{selectedLoc.timezone || "UTC"}</p>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted block">
                        Physical Address
                      </span>
                      <p className="text-text-default mt-0.5">
                        {[
                          selectedLoc.addressLine1,
                          selectedLoc.addressLine2,
                          selectedLoc.city,
                          selectedLoc.state,
                          selectedLoc.postalCode,
                          selectedLoc.country,
                        ]
                          .filter(Boolean)
                          .join(", ") || "Not specified"}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted block">
                          Coordinates (Lat / Lng)
                        </span>
                        <p className="font-mono text-xs text-text-default mt-0.5">
                          {selectedLoc.latitude !== undefined &&
                          selectedLoc.latitude !== null &&
                          selectedLoc.longitude !== undefined &&
                          selectedLoc.longitude !== null
                            ? `${selectedLoc.latitude}, ${selectedLoc.longitude}`
                            : "—"}
                        </p>
                      </div>
                      <div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted block">
                          Timezone
                        </span>
                        <p className="text-xs text-text-default mt-0.5">
                          {selectedLoc.timezone || "—"}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* SITE CONTACT & NOTES */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-border/60 text-xs">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted block">
                      Site Contact
                    </span>
                    <p className="text-text-default font-medium mt-0.5">
                      {selectedLoc.contactName || "—"}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted block">
                      Contact Email
                    </span>
                    <p className="text-text-default mt-0.5">{selectedLoc.contactEmail || "—"}</p>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted block">
                      Contact Phone
                    </span>
                    <p className="font-mono text-text-default mt-0.5">
                      {selectedLoc.contactPhone || "—"}
                    </p>
                  </div>
                </div>

                {selectedLoc.notes && (
                  <div className="p-2.5 rounded bg-sunken/50 border border-border/60 text-xs text-text-secondary">
                    <span className="font-semibold text-text-default">Notes: </span>
                    {selectedLoc.notes}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60 text-[11px] text-text-muted">
                  <span>
                    Created: {selectedLoc.createdAt ? formatDateTime(selectedLoc.createdAt) : "—"} by{" "}
                    {selectedLoc.createdBy || "System Seed"}
                  </span>
                  <span>
                    Updated: {selectedLoc.updatedAt ? formatDateTime(selectedLoc.updatedAt) : "—"} by{" "}
                    {selectedLoc.updatedBy || "System Seed"}
                  </span>
                </div>

                {/* RECENT AUDIT TRAIL FOR THIS LOCATION */}
                {locationAudits.length > 0 && (
                  <div className="pt-3 border-t border-border/60 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-text-default">
                      <History className="w-3.5 h-3.5 text-primary" />
                      <span>Location Audit Trail</span>
                    </div>
                    <div className="space-y-1.5">
                      {locationAudits.map((aud) => (
                        <div
                          key={aud.id}
                          className="p-2 rounded bg-sunken/40 border border-border/50 text-[11px] flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <span className="font-semibold text-text-default">{aud.fieldChanged}</span>
                            {": "}
                            <span className="text-text-muted line-through mr-1">{aud.beforeValue}</span>
                            <span className="text-primary font-medium">-&gt; {aud.afterValue}</span>
                          </div>
                          <span className="text-text-muted font-mono">
                            {aud.changedBy} • {formatDateTime(aud.timestamp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card className="bg-surface border-border p-10 text-center text-sm text-text-muted">
              Select a location from the hierarchy tree to inspect details.
            </Card>
          )}
        </div>
      </div>

      {/* ADD / EDIT LOCATION MODAL */}
      <Modal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingLocation ? `Edit ${editingLocation.name}` : "Create Master Location"}
        description="Maintain Region-to-Rack hierarchy, unique tenant code, and local address or cloud metadata."
        size="lg"
        footer={
          <ModalFooter>
            <Button type="button" variant="secondary" size="sm" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="location-master-form" variant="primary" size="sm">
              {editingLocation ? "Save Changes" : "Create Location"}
            </Button>
          </ModalFooter>
        }
      >
        <form id="location-master-form" onSubmit={handleSaveForm} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Input
                label="Location Name *"
                placeholder="e.g. Chennai DC1"
                value={form.name}
                onChange={(e) => {
                  setForm((p) => ({ ...p, name: e.target.value }));
                  if (formErrors.name) setFormErrors((p) => ({ ...p, name: "" }));
                }}
              />
              {formErrors.name && <p className="text-xs text-danger mt-1">{formErrors.name}</p>}
            </div>

            <div>
              <Input
                label="Unique Tenant Code *"
                placeholder="e.g. IN-MAA-DC1"
                value={form.code}
                onChange={(e) => {
                  setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }));
                  if (formErrors.code) setFormErrors((p) => ({ ...p, code: "" }));
                }}
              />
              {formErrors.code && <p className="text-xs text-danger mt-1">{formErrors.code}</p>}
            </div>

            <div>
              <Select
                label="Location Type *"
                value={form.type}
                onChange={(e) => {
                  const nextType = e.target.value as CILocationType;
                  setForm((p) => ({ ...p, type: nextType }));
                  if (formErrors.type || formErrors.parentId) {
                    setFormErrors((p) => ({ ...p, type: "", parentId: "" }));
                  }
                }}
              >
                {ALL_LOCATION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
              {formErrors.type && <p className="text-xs text-danger mt-1">{formErrors.type}</p>}
            </div>

            <div>
              <Select
                label="Parent Location"
                value={form.parentId || ""}
                onChange={(e) => {
                  setForm((p) => ({ ...p, parentId: e.target.value || null }));
                  if (formErrors.parentId) setFormErrors((p) => ({ ...p, parentId: "" }));
                }}
              >
                {(ALLOWED_PARENTS_BY_TYPE[form.type] || []).includes("ROOT") && (
                  <option value="">None (Top-Level Root)</option>
                )}
                {validParentsForFormType.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.path || p.name} ({p.type})
                  </option>
                ))}
              </Select>
              {formErrors.parentId && <p className="text-xs text-danger mt-1">{formErrors.parentId}</p>}
            </div>
          </div>

          {form.type === "Cloud Region" ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-sunken/60 border border-border">
              <Select
                label="Cloud Provider"
                value={form.cloudProvider}
                onChange={(e) => setForm((p) => ({ ...p, cloudProvider: e.target.value as CloudProviderType }))}
              >
                <option value="AWS">AWS</option>
                <option value="Azure">Azure</option>
                <option value="GCP">GCP</option>
                <option value="Other">Other</option>
              </Select>
              <Input
                label="Region Code"
                placeholder="e.g. ap-south-1"
                value={form.regionCode}
                onChange={(e) => setForm((p) => ({ ...p, regionCode: e.target.value }))}
              />
              <Input
                label="Timezone"
                placeholder="e.g. Asia/Kolkata"
                value={form.timezone}
                onChange={(e) => setForm((p) => ({ ...p, timezone: e.target.value }))}
              />
            </div>
          ) : (
            isSiteOrLowerLocationType(form.type) && (
              <div className="space-y-3 p-3 rounded-lg bg-sunken/60 border border-border">
                <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Exact Site / Local Details (Optional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Address Line 1"
                    value={form.addressLine1}
                    onChange={(e) => setForm((p) => ({ ...p, addressLine1: e.target.value }))}
                  />
                  <Input
                    label="Address Line 2"
                    value={form.addressLine2}
                    onChange={(e) => setForm((p) => ({ ...p, addressLine2: e.target.value }))}
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Input
                    label="City"
                    value={form.city}
                    onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                  />
                  <Input
                    label="State / Province"
                    value={form.state}
                    onChange={(e) => setForm((p) => ({ ...p, state: e.target.value }))}
                  />
                  <Input
                    label="Country"
                    value={form.country}
                    onChange={(e) => setForm((p) => ({ ...p, country: e.target.value }))}
                  />
                  <Input
                    label="Postal Code"
                    value={form.postalCode}
                    onChange={(e) => setForm((p) => ({ ...p, postalCode: e.target.value }))}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <Input
                      label="Latitude (-90 to 90)"
                      type="number"
                      step="any"
                      value={form.latitude}
                      onChange={(e) => setForm((p) => ({ ...p, latitude: e.target.value }))}
                    />
                    {formErrors.latitude && <p className="text-xs text-danger mt-1">{formErrors.latitude}</p>}
                  </div>
                  <div>
                    <Input
                      label="Longitude (-180 to 180)"
                      type="number"
                      step="any"
                      value={form.longitude}
                      onChange={(e) => setForm((p) => ({ ...p, longitude: e.target.value }))}
                    />
                    {formErrors.longitude && <p className="text-xs text-danger mt-1">{formErrors.longitude}</p>}
                  </div>
                  <Input
                    label="Timezone"
                    placeholder="e.g. Asia/Kolkata"
                    value={form.timezone}
                    onChange={(e) => setForm((p) => ({ ...p, timezone: e.target.value }))}
                  />
                </div>
              </div>
            )
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Contact Name"
              value={form.contactName}
              onChange={(e) => setForm((p) => ({ ...p, contactName: e.target.value }))}
            />
            <div>
              <Input
                label="Contact Email"
                value={form.contactEmail}
                onChange={(e) => setForm((p) => ({ ...p, contactEmail: e.target.value }))}
              />
              {formErrors.contactEmail && (
                <p className="text-xs text-danger mt-1">{formErrors.contactEmail}</p>
              )}
            </div>
            <Input
              label="Contact Phone"
              value={form.contactPhone}
              onChange={(e) => setForm((p) => ({ ...p, contactPhone: e.target.value }))}
            />
          </div>

          <Input
            label="Operational Notes"
            value={form.notes}
            onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
          />
        </form>
      </Modal>

      {/* MOVE (RE-PARENT) MODAL */}
      <Modal
        isOpen={moveOpen && Boolean(selectedLoc)}
        onClose={() => setMoveOpen(false)}
        title={`Move ${selectedLoc?.name || "Location"}`}
        description="Re-parent this location within the tenant hierarchy. All descendant paths update automatically."
        size="md"
        footer={
          <ModalFooter>
            <Button variant="secondary" size="sm" onClick={() => setMoveOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleConfirmMove}>
              Move Location
            </Button>
          </ModalFooter>
        }
      >
        {selectedLoc && (
          <div className="space-y-3">
            <div className="p-2.5 rounded bg-sunken text-xs text-text-secondary">
              Current Path: <strong className="text-text-default">{selectedLoc.path || selectedLoc.name}</strong>
            </div>
            <Select
              label="New Parent Location"
              value={moveTargetParentId || ""}
              onChange={(e) => setMoveTargetParentId(e.target.value || null)}
            >
              {(ALLOWED_PARENTS_BY_TYPE[selectedLoc.type] || []).includes("ROOT") && (
                <option value="">None (Top-Level Root)</option>
              )}
              {validParentsForMove.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.path || p.name} ({p.type})
                </option>
              ))}
            </Select>
          </div>
        )}
      </Modal>

      {/* DELETE + MANDATORY REASSIGN MODAL */}
      <Modal
        isOpen={deleteOpen && Boolean(selectedLoc)}
        onClose={() => setDeleteOpen(false)}
        title={`Delete ${selectedLoc?.name || "Location"}`}
        description="Deleting an active location with linked CIs or children requires reassigning them first."
        size="md"
        footer={
          <ModalFooter>
            <Button variant="secondary" size="sm" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            {selectedLoc && (selectedLoc.status || "Active") === "Active" && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  toggleLocationStatus(selectedLoc.id, "Inactive");
                  setDeleteOpen(false);
                }}
              >
                Deactivate Instead
              </Button>
            )}
            <Button
              variant="danger"
              size="sm"
              disabled={needsReplacementForDelete && !replacementId}
              onClick={handleConfirmDelete}
            >
              {needsReplacementForDelete ? "Reassign & Delete" : "Delete Location"}
            </Button>
          </ModalFooter>
        }
      >
        {selectedLoc && deleteImpact && (
          <div className="space-y-4 text-xs">
            {needsReplacementForDelete ? (
              <>
                <div className="p-3 rounded-lg bg-danger-bg/60 border border-danger/30 text-text-default flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-danger flex-shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold text-danger">
                      Delete Blocked Until Reassigned
                    </p>
                    <p className="text-text-secondary">
                      <strong>{deleteImpact.directCIs}</strong> direct CI(s),{" "}
                      <strong>{deleteImpact.descendantCIs}</strong> descendant CI(s), and{" "}
                      <strong>{deleteImpact.childLocations}</strong> child location(s) reference{" "}
                      <strong>{selectedLoc.name}</strong>.
                    </p>
                    <p className="text-text-muted">
                      Safer option: click <strong>Deactivate Instead</strong> to hide it from new assignments while keeping existing CI history intact.
                    </p>
                  </div>
                </div>

                <LocationPicker
                  label="Select Replacement Active Location *"
                  value={replacementId}
                  onChange={setReplacementId}
                  allowUnassigned={false}
                  excludeIds={excludeSelfAndDescendants}
                  placeholder="Choose active replacement location..."
                />
              </>
            ) : (
              <div className="p-3 rounded-lg bg-sunken border border-border text-text-secondary flex items-start gap-2">
                <Info className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                <span>
                  <strong>{selectedLoc.name}</strong> has 0 linked CIs and 0 child locations. It can be safely removed.
                </span>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* CSV BULK IMPORT MODAL */}
      <Modal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        title="Bulk Import Master Locations (CSV)"
        description="Paste CSV rows or load a sample template. Codes must be unique per tenant and parent codes must exist."
        size="lg"
        footer={
          <ModalFooter>
            <Button variant="secondary" size="sm" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!csvPreviewRows.some((r) => r.valid)}
              onClick={handleImportSubmit}
            >
              Import {csvPreviewRows.filter((r) => r.valid).length} Valid Row(s)
            </Button>
          </ModalFooter>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-muted">
              Columns: <code className="text-primary">code,name,type,parentCode,status,addressLine1,city,state,country,postalCode,latitude,longitude,timezone,...</code>
            </span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setCsvText(SAMPLE_CSV)}
            >
              Load Sample CSV
            </Button>
          </div>

          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="Paste CSV content with header row..."
            className="w-full font-mono text-xs bg-surface dark:bg-sunken border border-border rounded-md p-2.5 text-text-default focus:outline-none focus:ring-2 focus:ring-primary/25"
          />

          {csvPreviewRows.length > 0 && (
            <div className="border border-border rounded-md overflow-hidden">
              <div className="bg-sunken px-3 py-1.5 font-semibold text-text-default border-b border-border">
                Validation Preview ({csvPreviewRows.filter((r) => r.valid).length} valid,{" "}
                {csvPreviewRows.filter((r) => !r.valid).length} error)
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-border/60">
                {csvPreviewRows.map((row) => (
                  <div
                    key={row.rowNumber}
                    className="px-3 py-2 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-text-muted mr-2">Row {row.rowNumber}:</span>
                      <span className="font-semibold text-text-default">
                        {row.parsed.name || "—"}
                      </span>{" "}
                      <span className="font-mono text-text-muted">({row.parsed.code || "no code"})</span>
                      <span className="ml-2 text-text-secondary">{row.parsed.type}</span>
                    </div>
                    {row.valid ? (
                      <span className="text-success font-semibold flex-shrink-0">Valid</span>
                    ) : (
                      <span className="text-danger text-right">{row.errors.join(" ")}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
