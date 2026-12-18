import type { Tenant, TenantPlan, TenantStatus } from "@/lib/platform/types";

export function getTenantInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "ZO";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function getStatusBadgeProps(status: TenantStatus): {
  label: string;
  variant: "success" | "info" | "danger";
} {
  switch (status) {
    case "active":
      return { label: "Active", variant: "success" };
    case "trial":
      return { label: "Trial", variant: "info" };
    case "suspended":
      return { label: "Suspended", variant: "danger" };
  }
}

export function getPlanBadgeProps(plan: TenantPlan): {
  label: string;
  variant: "neutral" | "info" | "discovery";
} {
  switch (plan) {
    case "small":
      return { label: "Small Scale", variant: "neutral" };
    case "mid":
      return { label: "Mid-Level", variant: "info" };
    case "enterprise":
      return { label: "Enterprise", variant: "discovery" };
  }
}

export function getQuotaStats(ciUsed: number, ciLimit: number): {
  pct: number;
  variant: "brand" | "warning" | "danger";
  isNearLimit: boolean;
  isOverQuota: boolean;
} {
  const safeLimit = Math.max(1, ciLimit);
  const pct = Math.round((ciUsed / safeLimit) * 100);
  const isOverQuota = ciUsed > safeLimit;
  const isNearLimit = !isOverQuota && pct > 80;
  const variant = isOverQuota ? "danger" : isNearLimit ? "warning" : "brand";
  return { pct, variant, isNearLimit, isOverQuota };
}

export function formatWorkspaceMode(mode: Tenant["workspaceMode"]): string {
  switch (mode) {
    case "demo":
      return "Demo dataset";
    case "empty":
      return "Empty workspace";
    case "import_later":
      return "Import later";
  }
}
