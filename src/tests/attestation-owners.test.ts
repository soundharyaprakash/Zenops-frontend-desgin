/**
 * ZenOps CMDB Attestation Participating Owners Test Suite
 *
 * Verifies:
 * 1. Owner assigned & certified counts sum exactly to campaign totalCIs & certifiedCIs
 *    across all initial campaigns (ATT-2026-Q4, ATT-2026-PCI, ATT-2026-Q3, ATT-2027-SOC2)
 * 2. Active Q4 campaign includes done, partial, and not_started owner statuses
 * 3. sortOwnersByPendingDesc orders owners by pending count descending
 * 4. Tenant-specific CI datasets (Choose My Career & SpaceZen LLC) derive tenant owners accurately
 * 5. Initials and short name helpers format names cleanly
 */

import {
  deriveCampaignOwnerProgress,
  sortOwnersByPendingDesc,
  getOwnerInitials,
  getShortOwnerName,
} from "../lib/cmdb/attestationOwners";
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
console.log("          ZenOps Attestation Participating Owners Test Suite                    ");
console.log("================================================================================");

// 1. Sum invariant across all initial campaigns with ZenDev CIs
{
  for (const campaign of INITIAL_ATTESTATION_CAMPAIGNS) {
    const owners = deriveCampaignOwnerProgress(campaign, INITIAL_CIS);
    const totalAssigned = owners.reduce((acc, o) => acc + o.assigned, 0);
    const totalCertified = owners.reduce((acc, o) => acc + o.certified, 0);
    const expectedCertified = Math.min(campaign.totalCIs, campaign.certifiedCIs);

    assert(
      owners.length > 0,
      `1.1 (${campaign.id}): Derives at least one participating owner`,
      { ownerCount: owners.length }
    );
    assert(
      totalAssigned === campaign.totalCIs,
      `1.2 (${campaign.id}): Sum of owner assigned counts equals campaign.totalCIs`,
      { totalAssigned, expected: campaign.totalCIs }
    );
    assert(
      totalCertified === expectedCertified,
      `1.3 (${campaign.id}): Sum of owner certified counts equals campaign.certifiedCIs`,
      { totalCertified, expected: expectedCertified }
    );
    assert(
      owners.every((o) => o.certified >= 0 && o.certified <= o.assigned && o.pending === o.assigned - o.certified),
      `1.4 (${campaign.id}): Every owner has valid bounds (0 <= certified <= assigned, pending = assigned - certified)`
    );
  }
}

// 2. Q4 campaign includes done, partial, and not_started owners
{
  const q4 = INITIAL_ATTESTATION_CAMPAIGNS.find((c) => c.id === "ATT-2026-Q4")!;
  const owners = deriveCampaignOwnerProgress(q4, INITIAL_CIS);
  const statuses = new Set(owners.map((o) => o.status));

  assert(
    owners.length === 6,
    "2.1 (ATT-2026-Q4): Preserves all 6 participating owners (4 shown + +2 more)",
    { count: owners.length }
  );
  assert(
    statuses.has("done") && statuses.has("partial") && statuses.has("not_started"),
    "2.2 (ATT-2026-Q4): Includes done (green), partial (amber), and not_started (rose) states",
    owners.map((o) => ({ name: o.shortName, progress: `${o.certified}/${o.assigned}`, status: o.status }))
  );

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
    "2.3 (ATT-2026-Q4): sortOwnersByPendingDesc orders owners by pending count descending",
    sorted.map((o) => ({ name: o.shortName, pending: o.pending }))
  );
}

// 3. Tenant-specific CI sets (Choose My Career & SpaceZen LLC)
{
  const q4 = INITIAL_ATTESTATION_CAMPAIGNS.find((c) => c.id === "ATT-2026-Q4")!;

  const cmcOwners = deriveCampaignOwnerProgress(q4, chooseMyCareerCis as unknown as CIItem[]);
  const cmcAssigned = cmcOwners.reduce((acc, o) => acc + o.assigned, 0);
  const cmcCertified = cmcOwners.reduce((acc, o) => acc + o.certified, 0);

  assert(
    cmcOwners.some((o) => o.name.includes("Kavitha")),
    "3.1 (Choose My Career): Uses tenant CI owners when campaign ownerList does not overlap tenant CIs",
    cmcOwners.map((o) => o.name)
  );
  assert(
    cmcAssigned === q4.totalCIs && cmcCertified === q4.certifiedCIs,
    "3.2 (Choose My Career): Totals match campaign certified/total CIs",
    { cmcCertified, cmcAssigned }
  );

  const spzOwners = deriveCampaignOwnerProgress(q4, spaceZenCis as unknown as CIItem[]);
  const spzAssigned = spzOwners.reduce((acc, o) => acc + o.assigned, 0);
  const spzCertified = spzOwners.reduce((acc, o) => acc + o.certified, 0);

  assert(
    spzOwners.some((o) => o.name.includes("Vikram Seth")),
    "3.3 (SpaceZen LLC): Uses tenant CI owners (Dr. Vikram Seth) accurately",
    spzOwners.map((o) => ({ name: o.name, shortName: o.shortName, initials: o.initials }))
  );
  assert(
    spzAssigned === q4.totalCIs && spzCertified === q4.certifiedCIs,
    "3.4 (SpaceZen LLC): Totals match campaign certified/total CIs",
    { spzCertified, spzAssigned }
  );
}

// 4. Helper formatting checks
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
