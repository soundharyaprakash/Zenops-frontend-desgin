import type { AttestationCampaign, CIItem } from "../../types/cmdb";
import {
  ownerProgress,
  getOwnerInitials,
  getShortOwnerName,
  sortOwnersByOverdueThenPendingDesc,
  type OwnerAttestationProgress,
  type OwnerProgressStatus,
} from "../attestation/selectors";

export type { OwnerAttestationProgress, OwnerProgressStatus };
export { getOwnerInitials, getShortOwnerName, sortOwnersByOverdueThenPendingDesc };

/**
 * Derives per-owner progress strictly from real AttestationItems on the campaign
 * grouped by `assignedOwner`. No synthetic apportionment.
 */
export function deriveCampaignOwnerProgress(
  campaign: AttestationCampaign,
  _cis?: CIItem[],
  now: Date = new Date()
): OwnerAttestationProgress[] {
  return ownerProgress(campaign, now);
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
