"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Breadcrumbs, BreadcrumbItem } from "@/components/ui/Breadcrumbs";
import { TimezoneClockPopover } from "@/components/layout/TimezoneClockPopover";
import { findClassNode } from "@/lib/cmdb/classHierarchy";

/**
 * Resolves the breadcrumb trail for CMDB workspace routes.
 */
export function getBreadcrumbsForPath(pathname: string): BreadcrumbItem[] {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0 || segments[0] === "dashboard") {
    return [{ label: "CMDB", href: "/dashboard" }, { label: "Health Dashboard" }];
  }

  const crumbs: BreadcrumbItem[] = [{ label: "CMDB", href: "/dashboard" }];

  if (segments[0] === "cis") {
    crumbs.push({ label: "Configuration Items", href: "/cis" });
    if (segments[1] === "new") {
      crumbs.push({ label: "New CI" });
    } else if (segments[1] && segments[2] === "edit") {
      crumbs.push({ label: segments[1], href: `/cis/${segments[1]}` });
      crumbs.push({ label: "Edit" });
    } else if (segments[1]) {
      crumbs.push({ label: segments[1] });
    }
  } else if (segments[0] === "services") {
    crumbs.push({ label: "Business Services", href: "/services" });
  } else if (segments[0] === "relationships") {
    crumbs.push({ label: "CI Relationships & Topology", href: "/relationships" });
  } else if (segments[0] === "discovery-sources") {
    crumbs.push({ label: "Discovery Sources", href: "/discovery-sources" });
  } else if (segments[0] === "staging") {
    crumbs.push({ label: "Raw Discovery Staging", href: "/staging" });
  } else if (segments[0] === "reconciliation-rules") {
    crumbs.push({ label: "Reconciliation Rules", href: "/reconciliation-rules" });
  } else if (segments[0] === "ire-console") {
    crumbs.push({ label: "IRE Simulator Console", href: "/ire-console" });
  } else if (segments[0] === "data-quality") {
    crumbs.push({ label: "Data Quality Tasks", href: "/data-quality" });
  } else if (segments[0] === "attestation-campaigns") {
    crumbs.push({ label: "Attestation Campaigns", href: "/attestation-campaigns" });
  } else if (segments[0] === "approvals") {
    crumbs.push({ label: "Pending Approvals", href: "/approvals" });
  } else if (segments[0] === "audit-history") {
    crumbs.push({ label: "CI Audit History", href: "/audit-history" });
  } else if (segments[0] === "getting-started") {
    crumbs.push({ label: "Getting Started Checklist", href: "/getting-started" });
  } else if (segments[0] === "settings") {
    crumbs.push({ label: "Settings" });
    if (segments[1] === "classes") crumbs.push({ label: "Class Hierarchy" });
    else if (segments[1] === "general") crumbs.push({ label: "General" });
    else if (segments[1] === "locations") crumbs.push({ label: "Locations" });
    else if (segments[1] === "trust-score") crumbs.push({ label: "Trust Score Weights" });
    else if (segments[1] === "roles") crumbs.push({ label: "Roles & RBAC", href: "/settings/security/roles" });
    else if (segments[1] === "security") {
      crumbs.push({ label: "Security & Access", href: "/settings/security/roles" });
      if (segments[2] === "roles") crumbs.push({ label: "Roles & RBAC" });
      else if (segments[2] === "matrix") crumbs.push({ label: "RBAC Matrix" });
      else if (segments[2]) crumbs.push({ label: segments[2] });
    }
  }

  return crumbs;
}

/**
 * Full-width sticky breadcrumb sub-bar rendered directly beneath the main CMDB Header.
 */
export function BreadcrumbBar() {
  const pathname = usePathname() || "";
  const items = getBreadcrumbsForPath(pathname);

  if (pathname === "/cis" && typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const cls = params.get("class") || params.get("ciClass");
    const node = findClassNode(cls);
    if (node) {
      items[items.length - 1] = { label: "Configuration Items", href: "/cis" };
      items.push({ label: node.label });
    }
  }

  return (
    <div className="sticky top-14 z-20 shrink-0 w-full h-10 bg-app/95 backdrop-blur-sm border-b border-border px-3.5 sm:px-5 lg:px-6 flex items-center">
      <div className="max-w-7xl 2xl:max-w-[1600px] mx-auto w-full min-w-0 flex items-center justify-between gap-3">
        <div className="min-w-0 overflow-hidden">
          <Breadcrumbs items={items} />
        </div>
        <TimezoneClockPopover />
      </div>
    </div>
  );
}
