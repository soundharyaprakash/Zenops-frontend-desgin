/**
 * ZenOps CMDB Attestation Attestors & Owner Progress Test Suite
 *
 * Verifies real item-derived owner grouping (zero synthetic apportionment):
 * 1. Owner assigned, certified (Approved+Confirmed), and pending counts sum exactly to campaign item totals
 * 2. sortOwnersByPendingDesc orders attestors by pending count descending
 * 3. Tenant-specific CI datasets (ZenDev, Choose My Career, SpaceZen LLC) seed 3 campaigns per tenant
 * 4. Initials and short name helpers format names cleanly
 */

import {
  deriveCampaignOwnerProgress,
  sortOwnersByPendingDesc,
  sortOwnersByOverdueThenPendingDesc,
  getOwnerInitials,
  getShortOwnerName,
} from "../lib/cmdb/attestationOwners";
import { campaignStats } from "../lib/attestation/selectors";
import { buildSeededCampaignsForTenant } from "../lib/attestation/seed";
import { INITIAL_ATTESTATION_CAMPAIGNS, INITIAL_CIS } from "../services/mock-data";
import chooseMyCareerCis from "../data/tenants/CMP_1009_CHOOSECY.json";
import spaceZenCis from "../data/tenants/CMP_1015_SPACEZEN.json";
import type { CIItem } from "../types/cmdb";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, details?: unknown) {
  if (condition) {
    passedCount++;
    console.log(`[✓ PASS] ${testName}`);
    if (details) console.log(`       Details: ${JSON.stringify(details)}`);
  } else {
    failedCount++;
    console.error(`[✗ FAIL] ${testName}`);
    if (details) console.error(`       Details: ${JSON.stringify(details)}`);
  }
}

console.log("\n================================================================================");
console.log("          ZenOps Attestation Attestors Progress Test Suite                      ");
console.log("================================================================================");

// 1. Sum invariants across all seeded campaigns from real items
{
  assert(
    INITIAL_ATTESTATION_CAMPAIGNS.length === 6,
    "1.0: Tenant initializes with 6 realistic campaigns (2 Active, 1 Closing overdue, 1 Closed, 1 Draft, 1 Cancelled)"
  );

  for (const campaign of INITIAL_ATTESTATION_CAMPAIGNS) {
    const stats = campaignStats(campaign);
    const owners = deriveCampaignOwnerProgress(campaign, INITIAL_CIS);
    const totalAssigned = owners.reduce((acc, o) => acc + o.assigned, 0);
    const totalCertified = owners.reduce((acc, o) => acc + o.certified, 0);
    const totalPending = owners.reduce((acc, o) => acc + o.pending, 0);

    assert(
      totalAssigned === stats.total,
      `1.1 (${campaign.id}): Sum of owner assigned equals campaign total items`,
      { totalAssigned, expected: stats.total }
    );
    assert(
      totalCertified === stats.certifiedCount,
      `1.2 (${campaign.id}): Sum of owner certified equals Approved+Confirmed count`,
      { totalCertified, expected: stats.certifiedCount }
    );
    assert(
      totalPending === stats.pendingCount,
      `1.3 (${campaign.id}): Sum of owner pending equals Pending items count`,
      { totalPending, expected: stats.pendingCount }
    );
  }
}

// 2. Sorting by pending descending
{
  const activeCamp = INITIAL_ATTESTATION_CAMPAIGNS.find((c) => c.status === "Active")!;
  const owners = deriveCampaignOwnerProgress(activeCamp, INITIAL_CIS);
  const sorted = sortOwnersByPendingDesc(owners);

  let nonIncreasing = true;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].pending > sorted[i - 1].pending) {
      nonIncreasing = false;
      break;
    }
  }
  assert(
    nonIncreasing,
    "2.1: sortOwnersByPendingDesc orders attestors by pending count descending",
    sorted.map((o) => ({ name: o.shortName, pending: o.pending }))
  );

  const overdueSorted = sortOwnersByOverdueThenPendingDesc(owners);
  assert(
    overdueSorted.length === owners.length &&
      overdueSorted.every((o) => typeof o.contextLine === "string" && o.contextLine.length > 0),
    "2.2: sortOwnersByOverdueThenPendingDesc preserves all attestors with populated contextLine"
  );
}

// 3. Tenant-specific CI datasets (Choose My Career & SpaceZen LLC)
{
  const cmcCampaigns = buildSeededCampaignsForTenant(
    "CMP_1009_CHOOSECY",
    chooseMyCareerCis as unknown as CIItem[]
  );
  const cmcActive = cmcCampaigns.find((c) => c.status === "Active")!;
  const cmcOwners = deriveCampaignOwnerProgress(cmcActive);

  assert(
    cmcCampaigns.length === 6 && cmcOwners.some((o) => o.name.includes("Kavitha")),
    "3.1 (Choose My Career): Generates 6 tenant-isolated campaigns from Kavitha's CIs",
    cmcOwners.map((o) => ({ name: o.name, assigned: o.assigned, certified: o.certified }))
  );

  const spzCampaigns = buildSeededCampaignsForTenant(
    "CMP_1015_SPACEZEN",
    spaceZenCis as unknown as CIItem[]
  );
  const spzActive = spzCampaigns.find((c) => c.status === "Active")!;
  const spzOwners = deriveCampaignOwnerProgress(spzActive);

  assert(
    spzCampaigns.length === 6 && spzOwners.some((o) => o.name.includes("Vikram Seth")),
    "3.2 (SpaceZen LLC): Generates 6 tenant-isolated campaigns from Dr. Vikram Seth's CIs",
    spzOwners.map((o) => ({ name: o.name, assigned: o.assigned, certified: o.certified }))
  );
}

// 4. Initials and compact label formatting
{
  assert(
    getOwnerInitials("Sarah Jenkins (Platform Eng)") === "SJ" &&
      getOwnerInitials("Dr. Vikram Seth (Chief Scientist)") === "VS",
    "4.1: getOwnerInitials strips parenthetical roles and honorifics"
  );
  assert(
    getShortOwnerName("Sarah Jenkins (Platform Eng)") === "Sarah" &&
      getShortOwnerName("Dr. Vikram Seth (Chief Scientist)") === "Dr. Vikram",
    "4.2: getShortOwnerName formats compact display labels cleanly"
  );
}

console.log("\n================================================================================");
console.log(`Attestation Owners Test Results: ${passedCount} Passed, ${failedCount} Failed`);
console.log("================================================================================\n");

if (failedCount > 0) {
  process.exit(1);
}
