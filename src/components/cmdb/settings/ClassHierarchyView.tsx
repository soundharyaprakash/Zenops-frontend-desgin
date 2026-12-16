"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Layers,
  Server,
  Database,
  Cloud,
  Radio,
  FileCode,
  Lock,
  Shield,
  Briefcase,
  type LucideIcon,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Lozenge } from "@/components/ui/Lozenge";
import { Button } from "@/components/ui/Button";
import { useCMDB } from "@/context/cmdb-context";
import { usePermission } from "@/components/rbac/usePermission";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import {
  CLASS_HIERARCHY_TREE,
  countCIsForClassNode,
  type ClassSchemaNode,
} from "@/lib/cmdb/classHierarchy";
import { cn } from "@/lib/utils";

function getNodeIcon(nodeId: string): LucideIcon {
  switch (nodeId) {
    case "cmdb_ci_hardware":
    case "cmdb_ci_server":
      return Server;
    case "cmdb_ci_network_switch":
      return Radio;
    case "cmdb_ci_security_device":
      return Shield;
    case "cmdb_ci_appl":
      return FileCode;
    case "cmdb_ci_database":
      return Database;
    case "cmdb_ci_cloud":
      return Cloud;
    case "cmdb_ci_service":
      return Briefcase;
    default:
      return Layers;
  }
}

export function ClassHierarchyView() {
  const { cis, activeTenant } = useCMDB();
  const { allowed: canViewCIs, reason: ciViewDenyReason } = usePermission(PERMISSIONS.CI_VIEW);
  const [selectedNode, setSelectedNode] = useState<ClassSchemaNode | null>(null);

  const hierarchy = CLASS_HIERARCHY_TREE;

  return (
    <div className="space-y-6 pb-12 text-text-default">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-default">
              Class Hierarchy & Schema Designer
            </h1>
            <Lozenge appearance="subtle" variant="info" size="sm">
              ServiceNow Compatible
            </Lozenge>
            <span className="inline-flex items-center gap-1.5 text-xs text-text-muted bg-sunken px-2.5 py-1 rounded border border-border/60">
              <Lock className="w-3.5 h-3.5 text-text-muted" />
              {activeTenant}
            </span>
          </div>
          <p className="text-sm text-text-secondary mt-1">
            Browse object inheritance trees, parent-child schema relationships, and inherited attribute fields
          </p>
        </div>
      </div>

      {/* 2-Column Browser: Tree on Left, Attribute Schema on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 space-y-4">
          <Card className="bg-surface border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold">Class Inheritance Tree</CardTitle>
              <CardDescription className="text-sm">Select a node to inspect schema inheritance</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {hierarchy.map((root) => (
                <div key={root.id} className="space-y-1.5">
                  <button
                    onClick={() => setSelectedNode(root)}
                    className={cn(
                      "w-full text-left p-2.5 rounded-md flex items-center justify-between border transition-all text-sm",
                      selectedNode?.id === root.id
                        ? "bg-selected-bg border-primary font-semibold text-primary"
                        : "bg-sunken border-border/70 hover:bg-sunken/80 text-text-default"
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <Layers className="w-4 h-4 text-primary" />
                      <span>{root.label}</span>
                    </div>
                    <span className="font-mono text-xs text-text-muted">
                      {countCIsForClassNode(cis, root.className)} CIs
                    </span>
                  </button>

                  {/* Children */}
                  <div className="pl-4 space-y-1.5 border-l-2 border-border/60 ml-2">
                    {root.children?.map((child) => {
                      const ChildIcon = getNodeIcon(child.id);
                      const childCount = countCIsForClassNode(cis, child.className);
                      return (
                      <div key={child.id} className="space-y-1">
                        <button
                          type="button"
                          onClick={() => setSelectedNode(child)}
                          className={cn(
                            "w-full text-left p-2 rounded-md flex items-center justify-between border text-xs sm:text-sm transition-all",
                            selectedNode?.id === child.id
                              ? "bg-selected-bg border-primary font-semibold text-primary"
                              : "bg-surface border-border hover:bg-sunken text-text-default"
                          )}
                        >
                          <div className="flex items-center gap-2">
                            <ChildIcon className="w-3.5 h-3.5 text-text-secondary" />
                            <span>{child.label}</span>
                          </div>
                          <span className="font-mono text-xs text-text-muted">{childCount}</span>
                        </button>

                        {/* Grandchildren */}
                        {child.children && (
                          <div className="pl-3.5 space-y-1 border-l border-border/40 ml-2">
                            {child.children.map((grand) => {
                              const GrandIcon = getNodeIcon(grand.id);
                              const grandCount = countCIsForClassNode(cis, grand.className);
                              return (
                              <button
                                key={grand.id}
                                type="button"
                                onClick={() => setSelectedNode(grand)}
                                className={cn(
                                  "w-full text-left p-1.5 rounded-md flex items-center justify-between border text-xs sm:text-sm transition-all",
                                  selectedNode?.id === grand.id
                                    ? "bg-selected-bg border-primary font-semibold text-primary"
                                    : "bg-surface border-border/60 hover:bg-sunken text-text-default"
                                )}
                              >
                                <div className="flex items-center gap-1.5">
                                  <GrandIcon className="w-3.5 h-3.5 text-text-muted" />
                                  <span>{grand.label}</span>
                                </div>
                                <span className="font-mono text-xs text-text-muted">{grandCount}</span>
                              </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Schema Inspector */}
        <div className="lg:col-span-7 space-y-4">
          <Card className="bg-surface border-border">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <CardTitle className="text-base font-bold">
                    {selectedNode ? selectedNode.label : "Select a Class Node"}
                  </CardTitle>
                  <CardDescription className="text-sm">
                    {selectedNode ? selectedNode.path : "Class schema metadata and inherited columns"}
                  </CardDescription>
                </div>
                {selectedNode && (
                  <Lozenge appearance="subtle" variant="info" size="sm">
                    {selectedNode.className}
                  </Lozenge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {selectedNode ? (
                <>
                  <div className="p-3.5 rounded-lg bg-sunken border border-border/80">
                    <span className="text-xs font-bold uppercase tracking-wider text-text-muted block mb-1">
                      Inheritance Breadcrumbs
                    </span>
                    <span className="font-mono text-xs sm:text-sm text-primary">{selectedNode.path}</span>
                  </div>

                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-text-muted block mb-2">
                      Active Attributes ({selectedNode.attributes.length} Fields)
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                      {selectedNode.attributes.map((attr) => (
                        <div
                          key={attr}
                          className="p-2.5 rounded-md bg-sunken/60 border border-border/60 font-mono text-xs text-text-default flex items-center justify-between"
                        >
                          <span className="truncate">{attr}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 flex justify-end">
                    {!canViewCIs ? (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled
                        title={ciViewDenyReason || "You do not have permission to view Configuration Items"}
                      >
                        Browse {selectedNode.label} CIs ({countCIsForClassNode(cis, selectedNode.className)}) &rarr;
                      </Button>
                    ) : (
                      <Link href={`/cis?class=${encodeURIComponent(selectedNode.className)}`}>
                        <Button size="sm" variant="primary">
                          Browse {selectedNode.label} CIs ({countCIsForClassNode(cis, selectedNode.className)}) &rarr;
                        </Button>
                      </Link>
                    )}
                  </div>
                </>
              ) : (
                <div className="p-10 text-center text-text-muted text-sm space-y-4">
                  <p>Click on any class in the tree on the left to inspect its schema and attributes.</p>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled
                    title="Select a class in the tree to browse its CIs"
                  >
                    Browse CIs &rarr;
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
