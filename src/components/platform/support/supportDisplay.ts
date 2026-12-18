import type {
  SupportDurationOption,
  SupportRequestStatus,
  SupportRequestType,
  SupportScope,
  SupportSessionStatus,
} from "@/lib/platform/support-types";

export function getScopeBadgeProps(scope: SupportScope): {
  label: string;
  variant: "info" | "warning" | "danger";
} {
  switch (scope) {
    case "read_only":
      return { label: "Read-only", variant: "info" };
    case "limited_write":
      return { label: "Limited write", variant: "warning" };
    case "full":
      return { label: "Full access", variant: "danger" };
  }
}

export function getRequestTypeBadgeProps(type: SupportRequestType): {
  label: string;
  variant: "neutral" | "discovery";
} {
  return type === "role_escalation"
    ? { label: "Role escalation", variant: "discovery" }
    : { label: "Support access", variant: "neutral" };
}

export function getRequestStatusBadgeProps(status: SupportRequestStatus): {
  label: string;
  variant: "warning" | "success" | "danger" | "neutral";
} {
  switch (status) {
    case "pending":
      return { label: "Pending", variant: "warning" };
    case "approved":
      return { label: "Approved", variant: "success" };
    case "denied":
      return { label: "Denied", variant: "danger" };
    case "expired":
      return { label: "Expired", variant: "neutral" };
  }
}

export function getSessionStatusBadgeProps(status: SupportSessionStatus): {
  label: string;
  variant: "success" | "neutral" | "warning";
} {
  switch (status) {
    case "active":
      return { label: "Active", variant: "success" };
    case "ended":
      return { label: "Ended", variant: "neutral" };
    case "expired":
      return { label: "Expired", variant: "warning" };
  }
}

export function formatDurationOption(d: SupportDurationOption): string {
  switch (d) {
    case "10s":
      return "10 sec (Dev test)";
    case "15m":
      return "15 minutes";
    case "1h":
      return "1 hour";
    case "4h":
      return "4 hours";
    case "8h":
      return "8 hours";
  }
}

export function formatCountdownMs(msRemaining: number): string {
  const clamped = Math.max(0, Math.floor(msRemaining / 1000));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}
