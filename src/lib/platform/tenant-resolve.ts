import type { Tenant } from "./types";

const CANONICAL_IDS = [
  "CMP_1001_ZENDEV",
  "CMP_1009_CHOOSECY",
  "CMP_1015_SPACEZEN",
] as const;

const CANONICAL_NAMES: Record<string, string> = {
  CMP_1001_ZENDEV: "ZenDev Software Technologies",
  CMP_1009_CHOOSECY: "Choose My Career",
  CMP_1015_SPACEZEN: "SpaceZen LLC",
};

export const LEGACY_TNT_TO_CANONICAL_ID: Record<string, string> = {
  "TNT-1001": "CMP_1001_ZENDEV",
  "TNT-1002": "CMP_1001_ZENDEV",
  "TNT-1003": "CMP_1009_CHOOSECY",
  "TNT-1004": "CMP_1015_SPACEZEN",
  "TNT-1005": "CMP_1009_CHOOSECY",
  "TNT-1006": "CMP_1001_ZENDEV",
  "TNT-1007": "CMP_1009_CHOOSECY",
  "TNT-1008": "CMP_1015_SPACEZEN",
  "TNT-1009": "CMP_1001_ZENDEV",
  "TNT-1010": "CMP_1009_CHOOSECY",
  "TNT-1011": "CMP_1015_SPACEZEN",
};

export function mapLegacyTenantId(rawId: string | undefined): string {
  if (!rawId) return "";
  if (LEGACY_TNT_TO_CANONICAL_ID[rawId]) {
    return LEGACY_TNT_TO_CANONICAL_ID[rawId];
  }
  const match = rawId.match(/^TNT-(\d+)$/i);
  if (match) {
    const num = Number(match[1]);
    return CANONICAL_IDS[Math.abs(num - 1) % CANONICAL_IDS.length];
  }
  return rawId;
}

export function getCanonicalTenantName(tenantId: string): string | undefined {
  return CANONICAL_NAMES[tenantId];
}

export function resolveTenantDisplay(
  rawTenantId: string | undefined,
  tenants: Tenant[],
  fallbackName?: string
): { id: string; name: string; exists: boolean } {
  const mappedId = mapLegacyTenantId(rawTenantId);
  if (!mappedId) {
    return { id: "", name: fallbackName || "Unknown organization", exists: false };
  }
  const found = tenants.find((t) => t.id === mappedId);
  if (found) {
    return { id: found.id, name: found.name, exists: true };
  }
  const canonicalFallback = CANONICAL_NAMES[mappedId];
  return {
    id: mappedId,
    name: canonicalFallback || fallbackName || "Unknown organization",
    exists: false,
  };
}
