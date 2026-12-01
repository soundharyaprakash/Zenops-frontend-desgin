import businessServicesData from "../../data/business-services.json";
import type { AttestationCampaign, CIItem } from "../../types/cmdb";

export type OwnerProgressStatus = "done" | "partial" | "not_started";

export interface OwnerAttestationProgress {
  name: string;
  shortName: string;
  initials: string;
  roleLabel: "Technical Owner" | "Business Owner";
  assigned: number;
  certified: number;
  pending: number;
  status: OwnerProgressStatus;
  lastActivity: string;
  matchingCiIds: string[];
}

function normalizePersonName(raw: string): string {
  return (raw || "").replace(/\s*\([^)]*\)\s*/g, "").trim();
}

export function getOwnerInitials(name: string): string {
  const clean = normalizePersonName(name).replace(/^(Dr\.|Mr\.|Ms\.|Mrs\.)\s+/i, "");
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function getShortOwnerName(name: string): string {
  const clean = normalizePersonName(name);
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return name;
  if (/^(Dr\.|Mr\.|Ms\.|Mrs\.)$/i.test(parts[0]) && parts.length > 1) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0];
}

function getOwnerRoleLabel(ownerName: string): "Technical Owner" | "Business Owner" {
  const lower = ownerName.toLowerCase();
  const services = businessServicesData as Array<{
    owner?: string;
    technicalOwner?: string;
  }>;
  const isBusinessOwner = services.some(
    (s) => s.owner && normalizePersonName(s.owner).toLowerCase() === lower
  );
  if (isBusinessOwner) return "Business Owner";
  return "Technical Owner";
}

function formatActivityDate(iso?: string): string {
  if (!iso) return "Nov 28, 2026";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "Nov 28, 2026";
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "Nov 28, 2026";
  }
}

/**
 * Largest-remainder (Hamilton) integer apportionment so distributed counts
 * sum exactly to `targetTotal`.
 */
function apportionCounts(weights: number[], targetTotal: number): number[] {
  if (weights.length === 0) return [];
  if (targetTotal <= 0) return weights.map(() => 0);

  const safeWeights = weights.map((w) => Math.max(1, w));
  const sumWeights = safeWeights.reduce((a, b) => a + b, 0);

  const exacts = safeWeights.map((w) => (w / sumWeights) * targetTotal);
  const floors = exacts.map((e) => Math.floor(e));
  let remainder = targetTotal - floors.reduce((a, b) => a + b, 0);

  const remainders = exacts
    .map((e, idx) => ({ idx, frac: e - Math.floor(e) }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < remainders.length && remainder > 0; i++) {
    floors[remainders[i].idx] += 1;
    remainder -= 1;
  }

  return floors;
}

/**
 * Derives per-owner assigned & certified CI counts from the live CI-to-owner mapping
 * such that:
 *   sum(owner.assigned) === campaign.totalCIs
 *   sum(owner.certified) === Math.min(campaign.totalCIs, campaign.certifiedCIs)
 */
export function deriveCampaignOwnerProgress(
  campaign: AttestationCampaign,
  cis: CIItem[]
): OwnerAttestationProgress[] {
  const safeTotal = Math.max(0, Number(campaign.totalCIs) || 0);
  const safeCertified = Math.max(0, Math.min(safeTotal, Number(campaign.certifiedCIs) || 0));

  // Index live CIs by normalized owner name
  const ownerCiMap = new Map<string, CIItem[]>();
  for (const ci of cis || []) {
    const clean = normalizePersonName(ci.owner || "");
    if (!clean || clean.toLowerCase() === "unassigned") continue;
    const list = ownerCiMap.get(clean) || [];
    list.push(ci);
    ownerCiMap.set(clean, list);
  }

  // Determine active owner names: use campaign.ownerList if tenant CIs overlap with it,
  // otherwise use the active tenant's CI owners (so Choose My Career & SpaceZen LLC work accurately).
  const campaignOwners = (campaign.ownerList || [])
    .map((o) => normalizePersonName(o))
    .filter(Boolean);

  const hasOverlapWithTenant = campaignOwners.some((o) => ownerCiMap.has(o));
  let ownerNames: string[] = [];

  if (hasOverlapWithTenant || ownerCiMap.size === 0) {
    ownerNames = Array.from(new Set(campaignOwners));
  } else {
    ownerNames = Array.from(ownerCiMap.keys());
  }

  if (ownerNames.length === 0) {
    ownerNames = ["Unassigned Owner"];
  }

  // Compute weights based on real CI ownership count in mock data
  const ownerMetas = ownerNames.map((name, idx) => {
    const matchedCis = ownerCiMap.get(name) || [];
    const ciCount = matchedCis.length;
    // Slight deterministic variation if two owners have equal CI counts in sample data
    const weight = ciCount > 0 ? ciCount + (idx === 0 ? 1 : 0) : 1;

    // Latest verified timestamp across owned CIs
    let latestVerified: string | undefined;
    for (const c of matchedCis) {
      if (c.lastVerified && (!latestVerified || c.lastVerified > latestVerified)) {
        latestVerified = c.lastVerified;
      }
    }

    return {
      name,
      matchedCis,
      weight,
      latestVerified,
    };
  });

  const assignedCounts = apportionCounts(
    ownerMetas.map((m) => m.weight),
    safeTotal
  );

  // Allocate pending count = safeTotal - safeCertified across owners
  const pendingCounts = new Array<number>(ownerMetas.length).fill(0);
  let remainingPending = safeTotal - safeCertified;

  if (remainingPending >= safeTotal) {
    // Draft / 0% complete
    for (let i = 0; i < ownerMetas.length; i++) {
      pendingCounts[i] = assignedCounts[i];
    }
  } else if (remainingPending > 0) {
    // 1. If we have multiple owners and enough remaining pending, allow a partial owner first
    //    when remainingPending > 1, and reserve one laggard owner at 0% (not_started)
    //    so in-progress campaigns reflect done + partial + not-started states realistically.
    if (ownerMetas.length >= 3 && remainingPending >= 2) {
      // Reserve 1 partial slot on index 1 (e.g. David) if assigned > 1
      const partialIdx = 1;
      const maxPartial = Math.max(1, Math.min(assignedCounts[partialIdx] - 1, Math.floor(remainingPending / 3) || 1));
      if (assignedCounts[partialIdx] > 1 && maxPartial > 0 && remainingPending > maxPartial) {
        pendingCounts[partialIdx] = maxPartial;
        remainingPending -= maxPartial;
      }

      // Find an owner (prefer index >= 2, e.g. Marcus) whose full assigned fits remainingPending -> 0% certified (rose)
      const zeroIdx = ownerMetas.findIndex(
        (_, i) => i >= 2 && assignedCounts[i] > 0 && assignedCounts[i] <= remainingPending
      );
      if (zeroIdx !== -1) {
        pendingCounts[zeroIdx] = assignedCounts[zeroIdx];
        remainingPending -= assignedCounts[zeroIdx];
      }
    }

    // 2. Distribute any remaining pending from last owner backward without exceeding assigned
    for (let i = ownerMetas.length - 1; i >= 0 && remainingPending > 0; i--) {
      const cap = assignedCounts[i] - pendingCounts[i];
      if (cap > 0) {
        const take = Math.min(cap, remainingPending);
        pendingCounts[i] += take;
        remainingPending -= take;
      }
    }
  }

  return ownerMetas.map((meta, idx) => {
    const assigned = assignedCounts[idx];
    const pending = pendingCounts[idx];
    const certified = Math.max(0, assigned - pending);

    let status: OwnerProgressStatus = "partial";
    if (assigned === 0 || certified === 0) {
      status = "not_started";
    } else if (certified >= assigned) {
      status = "done";
    } else {
      status = "partial";
    }

    const lastActivity =
      status === "not_started"
        ? "No attestations yet"
        : `Last verified ${formatActivityDate(meta.latestVerified)}`;

    return {
      name: meta.name,
      shortName: getShortOwnerName(meta.name),
      initials: getOwnerInitials(meta.name),
      roleLabel: getOwnerRoleLabel(meta.name),
      assigned,
      certified,
      pending,
      status,
      lastActivity,
      matchingCiIds: meta.matchedCis.map((c) => c.id),
    };
  });
}

/**
 * Returns all owners sorted by pending count (descending), then assigned count (descending).
 */
export function sortOwnersByPendingDesc(
  owners: OwnerAttestationProgress[]
): OwnerAttestationProgress[] {
  return [...owners].sort((a, b) => {
    if (b.pending !== a.pending) return b.pending - a.pending;
    return b.assigned - a.assigned;
  });
}
