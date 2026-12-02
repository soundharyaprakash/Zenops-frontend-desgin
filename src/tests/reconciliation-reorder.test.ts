/**
 * ZenOps CMDB Reconciliation Rules Sortable Chip Reorder Test Suite
 *
 * Verifies:
 * 1. Reorder logic (reorderChipItems) and automatic 1..N rank renumbering
 * 2. Keyboard offset move (moveChipByOffset left/right + boundary clamping)
 * 3. Read-only RBAC mode blocks moves and omits drag handles / remove controls in rendered HTML
 * 4. Editable mode renders GripVertical handles, rank badges, status dots, arrow connectors ("key"), and priority hint ("source")
 * 5. Dirty detection (isRuleOrderDirty) and audit formatting (formatRuleOrderSummary)
 */

import React from "react";
import ReactDOMServer from "react-dom/server";
import {
  SortableChipItem,
  reorderChipItems,
  moveChipByOffset,
  getRankedChipItems,
  isRuleOrderDirty,
  formatRuleOrderSummary,
} from "../lib/cmdb/reconciliationReorder";
import { SortableChipList } from "../components/cmdb/SortableChipList";
import { buildRuleImpactGraphModel } from "../lib/cmdb/ruleImpactGraph";
import {
  INITIAL_CIS,
  INITIAL_DISCOVERY_SOURCES,
  INITIAL_RECONCILIATION_RULES,
  INITIAL_RELATIONSHIPS,
} from "../services/mock-data";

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
console.log("          ZenOps Reconciliation Sortable Chip Reorder Test Suite                ");
console.log("================================================================================");

const sampleKeys: SortableChipItem[] = [
  { id: "cloudResourceId", label: "cloudResourceId" },
  { id: "serialNumber", label: "serialNumber" },
  { id: "macAddress", label: "macAddress" },
  { id: "fqdn", label: "fqdn" },
];

const sampleSources: SortableChipItem[] = [
  { id: "AWS Discovery Connector", label: "AWS Discovery Connector", meta: { status: "Healthy" } },
  { id: "CrowdStrike Falcon Sensor", label: "CrowdStrike Falcon Sensor", meta: { status: "Failed" } },
  { id: "ServiceNow Bridge", label: "ServiceNow Bridge", meta: { status: "Healthy" } },
];

// 1. Reorder + Rank renumbering
{
  const reordered = reorderChipItems(sampleKeys, "fqdn", "cloudResourceId");
  const ranked = getRankedChipItems(reordered);

  assert(
    ranked[0].id === "fqdn" &&
      ranked[0].rank === 1 &&
      ranked[1].id === "cloudResourceId" &&
      ranked[1].rank === 2 &&
      ranked[3].id === "macAddress" &&
      ranked[3].rank === 4,
    "1.1: reorderChipItems moves chip and getRankedChipItems renumbers ranks 1..N",
    ranked.map((r) => `${r.rank}:${r.id}`)
  );

  const unchanged = reorderChipItems(sampleKeys, "fqdn", "fqdn");
  assert(
    unchanged === sampleKeys,
    "1.2: dropping chip on its original slot leaves list reference unchanged"
  );
}

// 2. Keyboard move (arrow left/right)
{
  const movedRight = moveChipByOffset(sampleKeys, 0, 1, false);
  assert(
    movedRight.map((i) => i.id).join(",") === "serialNumber,cloudResourceId,macAddress,fqdn",
    "2.1: Keyboard move right (+1) swaps position 1 -> position 2"
  );

  const movedLeft = moveChipByOffset(movedRight, 2, -1, false);
  assert(
    movedLeft.map((i) => i.id).join(",") === "serialNumber,macAddress,cloudResourceId,fqdn",
    "2.2: Keyboard move left (-1) shifts position 3 -> position 2"
  );

  const outOfBounds = moveChipByOffset(sampleKeys, 0, -1, false);
  assert(
    outOfBounds.map((i) => i.id).join(",") === sampleKeys.map((i) => i.id).join(","),
    "2.3: Keyboard move past index 0 clamps cleanly without mutating order"
  );
}

// 3. Read-only RBAC mode
{
  const blocked = moveChipByOffset(sampleKeys, 0, 1, true);
  assert(
    blocked === sampleKeys,
    "3.1: moveChipByOffset with disabled=true refuses reorder"
  );

  const readOnlyHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(SortableChipList, {
      items: sampleKeys,
      onReorder: () => {},
      disabled: true,
      variant: "key",
      showRank: true,
      onRemove: () => {},
      canRemove: true,
    })
  );

  assert(
    !readOnlyHtml.includes("cursor-grab") &&
      !readOnlyHtml.includes("Remove cloudResourceId") &&
      readOnlyHtml.includes("cursor-default") &&
      readOnlyHtml.includes("cloudResourceId"),
    "3.2: Read-only SortableChipList renders chips with cursor-default and zero drag/remove controls"
  );
}

// 4. Editable mode rendering (key arrows vs source priority hint & status dot)
{
  const keyHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(SortableChipList, {
      items: sampleKeys,
      onReorder: () => {},
      disabled: false,
      variant: "key",
      showRank: true,
      onRemove: () => {},
      canRemove: true,
    })
  );

  assert(
    keyHtml.includes("cursor-grab") &&
      keyHtml.includes("Remove cloudResourceId") &&
      keyHtml.includes("→"),
    "4.1: Editable key SortableChipList renders drag cursor, remove action, and → connectors"
  );

  const sourceHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(SortableChipList, {
      items: sampleSources,
      onReorder: () => {},
      disabled: false,
      variant: "source",
      showRank: true,
    })
  );

  assert(
    sourceHtml.includes("Highest Priority") &&
      sourceHtml.includes("bg-emerald-500") &&
      sourceHtml.includes("bg-rose-500"),
    "4.2: Source SortableChipList renders priority hint and Healthy/Failed status dots"
  );
}

// 5. Dirty detection & Audit trail summary
{
  const saved = {
    identifierAttributes: ["cloudResourceId", "serialNumber"],
    sourcePriority: ["AWS Discovery Connector", "ServiceNow Bridge"],
  };
  assert(
    !isRuleOrderDirty(saved, {
      identifierAttributes: ["cloudResourceId", "serialNumber"],
      sourcePriority: ["AWS Discovery Connector", "ServiceNow Bridge"],
    }),
    "5.1: Matching draft and saved rule arrays are not marked dirty"
  );
  assert(
    isRuleOrderDirty(saved, {
      identifierAttributes: ["serialNumber", "cloudResourceId"],
      sourcePriority: ["AWS Discovery Connector", "ServiceNow Bridge"],
    }),
    "5.2: Reordered draft keys mark rule as having unsaved changes"
  );
  assert(
    formatRuleOrderSummary(["serialNumber", "cloudResourceId"], "key") ===
      "1. serialNumber -> 2. cloudResourceId",
    "5.3: formatRuleOrderSummary formats key hierarchy for immutable audit history"
  );
}

// 6. Rule Impact Graph model builder
{
  const rec01 = INITIAL_RECONCILIATION_RULES.find((r) => r.id === "REC-01")!;
  const rec03 = INITIAL_RECONCILIATION_RULES.find((r) => r.id === "REC-03")!;

  const g1 = buildRuleImpactGraphModel({
    rule: rec01,
    cis: INITIAL_CIS,
    relationships: INITIAL_RELATIONSHIPS,
    discoverySources: INITIAL_DISCOVERY_SOURCES,
    reviewQueue: [],
  });

  assert(
    g1.sources.length === rec01.sourcePriority.length &&
      g1.sources.every((s, idx) => s.rank === idx + 1 && s.name === rec01.sourcePriority[idx]) &&
      g1.hub.identificationKeys.join(",") === rec01.identifierAttributes.join(",") &&
      g1.targetClassNode !== null &&
      g1.targetClassNode.matchedCount === 10 &&
      g1.targetClassNode.wouldUpdateCount === 15 &&
      !g1.hasZeroMatches &&
      g1.impactedServices.length > 0,
    "6.1: RuleImpactGraph maps source precedence ranks 1..N, key chips, matched CI counts, and impacted business services",
    {
      sources: g1.sources.map((s) => `${s.rank}:${s.name}:${s.edgeStyle}`),
      matched: g1.targetClassNode?.matchedCount,
      services: g1.impactedServices.map((s) => s.name),
    }
  );

  // REC-03 includes "Manual Provisioning" -> edgeStyle must be "manual" (solid)
  const g3 = buildRuleImpactGraphModel({
    rule: rec03,
    cis: INITIAL_CIS,
    relationships: INITIAL_RELATIONSHIPS,
    discoverySources: INITIAL_DISCOVERY_SOURCES,
    reviewQueue: [
      {
        ciId: "CI-1002",
        ciClass: "Database",
        status: "Pending",
        sourceA: { name: "AWS Discovery Connector" },
        sourceB: { name: "ServiceNow Bridge" },
      },
    ],
  });
  const manualSrc = g3.sources.find((s) => s.name === "Manual Provisioning");
  const awsConflictSrc = g3.sources.find((s) => s.name === "AWS Discovery Connector");
  const azureCleanSrc = g3.sources.find((s) => s.name === "Azure Resource Graph");

  assert(
    manualSrc?.edgeStyle === "manual" &&
      awsConflictSrc?.edgeStyle === "review" &&
      azureCleanSrc?.edgeStyle === "discovered",
    "6.2: Source edge styles map Manual->solid, Pending-conflict->review(dotted), Clean connector->discovered",
    {
      manual: manualSrc?.edgeStyle,
      conflict: awsConflictSrc?.edgeStyle,
      clean: azureCleanSrc?.edgeStyle,
    }
  );

  // Reordering draft precedence & keys reflects immediately in the graph model
  const draftRule = {
    ...rec01,
    identifierAttributes: ["fqdn", "cloudResourceId"],
    sourcePriority: ["ServiceNow Bridge", "AWS Discovery Connector"],
  };
  const gDraft = buildRuleImpactGraphModel({
    rule: draftRule,
    cis: INITIAL_CIS,
    relationships: INITIAL_RELATIONSHIPS,
    discoverySources: INITIAL_DISCOVERY_SOURCES,
  });
  assert(
    gDraft.sources[0].name === "ServiceNow Bridge" &&
      gDraft.sources[0].rank === 1 &&
      gDraft.sources[1].name === "AWS Discovery Connector" &&
      gDraft.sources[1].rank === 2 &&
      gDraft.hub.identificationKeys.join(",") === "fqdn,cloudResourceId",
    "6.3: Unsaved draft reorder updates source ranks and hub identification keys immediately"
  );

  // Zero-match rule omits fake downstream nodes cleanly
  const zeroRule = {
    ...rec01,
    id: "REC-ZERO",
    ciClass: "Storage" as const,
    identifierAttributes: ["uuid"],
  };
  const gZero = buildRuleImpactGraphModel({
    rule: zeroRule,
    cis: INITIAL_CIS,
    relationships: INITIAL_RELATIONSHIPS,
    discoverySources: INITIAL_DISCOVERY_SOURCES,
  });
  assert(
    gZero.hasZeroMatches === true &&
      gZero.targetClassNode === null &&
      gZero.impactedServices.length === 0,
    "6.4: Rule with 0 CI matches omits fake downstream nodes and flags empty-match state"
  );
}

console.log("\n================================================================================");
console.log(`Reconciliation Reorder Test Results: ${passedCount} Passed, ${failedCount} Failed`);
console.log("================================================================================\n");

if (failedCount > 0) {
  process.exit(1);
}
