import type { CIItem } from "../../types/cmdb";

export type CopilotPageKey =
  | "dashboard"
  | "ci-list"
  | "ci-create"
  | "ci-360"
  | "ci-edit"
  | "services"
  | "relationships"
  | "discovery-sources"
  | "staging"
  | "reconciliation-rules"
  | "ire-console"
  | "data-quality"
  | "attestation-campaigns"
  | "approvals"
  | "audit-history"
  | "getting-started"
  | "profile"
  | "settings-classes"
  | "settings-general"
  | "settings-locations"
  | "settings-trust-score"
  | "roles"
  | "security"
  | "plan-addons"
  | "auth"
  | "default";

export interface CopilotPageEntity {
  kind: "ci";
  id: string;
  name: string;
  owner?: string;
  criticality?: string;
  status?: string;
}

export interface ResolvedPageContext {
  pageKey: CopilotPageKey;
  pageLabel: string;
  entity?: CopilotPageEntity;
}

export interface PageContextDataSource {
  cis?: CIItem[];
  getCIById?: (id: string) => CIItem | undefined;
}

function findCI(id: string, data?: PageContextDataSource): CIItem | undefined {
  if (!id || !data) return undefined;
  const fromGetter = data.getCIById?.(id);
  if (fromGetter) return fromGetter;
  const lower = id.toLowerCase();
  return data.cis?.find((c) => c.id.toLowerCase() === lower);
}

/**
 * Resolve every ZenOps Next.js App Router route to a canonical Copilot pageKey,
 * friendly pageLabel, and active entity metadata (for /cis/[id] and /cis/[id]/edit).
 */
export function resolvePageContext(
  rawPathname: string,
  data?: PageContextDataSource
): ResolvedPageContext {
  const pathname = (rawPathname || "/").split("?")[0].replace(/\/+$/, "") || "/";

  if (pathname === "/" || pathname === "/dashboard") {
    return { pageKey: "dashboard", pageLabel: "Dashboard" };
  }

  if (pathname === "/cis") {
    return { pageKey: "ci-list", pageLabel: "Configuration Items" };
  }

  if (pathname === "/cis/new") {
    return { pageKey: "ci-create", pageLabel: "New Configuration Item" };
  }

  const ciEditMatch = pathname.match(/^\/cis\/([^/]+)\/edit$/);
  if (ciEditMatch) {
    const ciId = decodeURIComponent(ciEditMatch[1]);
    const ci = findCI(ciId, data);
    return {
      pageKey: "ci-edit",
      pageLabel: "Edit CI",
      entity: {
        kind: "ci",
        id: ci?.id || ciId,
        name: ci?.name || ciId,
        owner: ci?.owner,
        criticality: ci?.businessCriticality,
        status: ci?.operationalStatus,
      },
    };
  }

  const ciDetailMatch = pathname.match(/^\/cis\/([^/]+)$/);
  if (ciDetailMatch) {
    const ciId = decodeURIComponent(ciDetailMatch[1]);
    const ci = findCI(ciId, data);
    return {
      pageKey: "ci-360",
      pageLabel: "CI 360",
      entity: {
        kind: "ci",
        id: ci?.id || ciId,
        name: ci?.name || ciId,
        owner: ci?.owner,
        criticality: ci?.businessCriticality,
        status: ci?.operationalStatus,
      },
    };
  }

  if (pathname.startsWith("/services")) {
    return { pageKey: "services", pageLabel: "Business Services" };
  }
  if (pathname.startsWith("/relationships")) {
    return { pageKey: "relationships", pageLabel: "Relationships & Topology" };
  }
  if (pathname.startsWith("/discovery-sources")) {
    return { pageKey: "discovery-sources", pageLabel: "Discovery Sources" };
  }
  if (pathname.startsWith("/staging")) {
    return { pageKey: "staging", pageLabel: "Raw Discovery Staging" };
  }
  if (pathname.startsWith("/reconciliation-rules")) {
    return { pageKey: "reconciliation-rules", pageLabel: "Reconciliation Rules" };
  }
  if (pathname.startsWith("/ire-console")) {
    return { pageKey: "ire-console", pageLabel: "IRE Test Console" };
  }
  if (pathname.startsWith("/data-quality")) {
    return { pageKey: "data-quality", pageLabel: "Data Quality" };
  }
  if (pathname.startsWith("/attestation-campaigns")) {
    return { pageKey: "attestation-campaigns", pageLabel: "Attestation Campaigns" };
  }
  if (pathname.startsWith("/approvals")) {
    return { pageKey: "approvals", pageLabel: "Pending Approvals" };
  }
  if (pathname.startsWith("/audit-history")) {
    return { pageKey: "audit-history", pageLabel: "Audit History" };
  }
  if (pathname.startsWith("/getting-started")) {
    return { pageKey: "getting-started", pageLabel: "Getting Started" };
  }
  if (pathname.startsWith("/profile")) {
    return { pageKey: "profile", pageLabel: "User Profile" };
  }
  if (pathname.startsWith("/settings/classes")) {
    return { pageKey: "settings-classes", pageLabel: "Class Hierarchy" };
  }
  if (pathname.startsWith("/settings/general")) {
    return { pageKey: "settings-general", pageLabel: "General Settings" };
  }
  if (pathname.startsWith("/settings/locations")) {
    return { pageKey: "settings-locations", pageLabel: "Master Locations" };
  }
  if (pathname.startsWith("/settings/trust-score")) {
    return { pageKey: "settings-trust-score", pageLabel: "Trust Score Weights" };
  }
  if (
    pathname === "/settings/roles" ||
    pathname.startsWith("/settings/security/roles") ||
    pathname.startsWith("/settings/security/matrix")
  ) {
    return {
      pageKey: "roles",
      pageLabel: pathname.includes("/matrix") ? "RBAC Permissions Matrix" : "Roles & RBAC",
    };
  }
  if (pathname.startsWith("/settings/security")) {
    return { pageKey: "security", pageLabel: "Security & Access" };
  }
  if (pathname.startsWith("/plan-addons")) {
    return { pageKey: "plan-addons", pageLabel: "Plan & Add-ons" };
  }
  if (
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/accept-invite" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    pathname === "/verify-otp" ||
    pathname === "/logout"
  ) {
    return { pageKey: "auth", pageLabel: "Authentication" };
  }

  return { pageKey: "default", pageLabel: "CMDB" };
}
