/**
 * ZenOps Universal CI Bulk Upload Parser Test Suite
 *
 * Verifies support across all common & custom file types:
 * 1. Comma CSV & European semicolon CSV
 * 2. Real Excel (.xlsx) workbook binary buffer
 * 3. Tab-separated (.tsv) & Markdown pipe table (.md)
 * 4. JSON (array & wrapped object with nested keys) & NDJSON
 * 5. YAML (.yaml/.yml) list
 * 6. XML (<cis><ci>...</ci></cis>) & HTML <table>
 * 7. INI / Key-Value blocks & custom extension (.conf / .list) plain hostname list
 * 8. Unparseable binary blob fails gracefully with an informative error
 */

import * as XLSX from "xlsx";
import { parseBulkCIContent } from "../lib/cmdb/bulkFileParser";
import { executeBulkReconcileImport } from "../lib/cmdb/bulkReconcile";
import { getSeedLocationsForTenant } from "../lib/cmdb/locations";
import { INITIAL_DISCOVERY_SOURCES, INITIAL_RECONCILIATION_RULES } from "../services/mock-data";

const locations = getSeedLocationsForTenant("ZenDev Software Technologies");

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, details?: unknown) {
  if (cond) {
    passed++;
    console.log(`[✓ PASS] ${name}`);
    if (details) console.log(`       Details: ${JSON.stringify(details)}`);
  } else {
    failed++;
    console.error(`[✗ FAIL] ${name}`);
    if (details) console.error(`       Details: ${JSON.stringify(details)}`);
  }
}

console.log("================================================================================");
console.log("           ZenOps Universal Multi-Format Bulk CI Upload Test Suite");
console.log("================================================================================");

// 1. Comma CSV + Semicolon CSV
const commaCsv = `name,ciClass,environment,owner,location\nedge-gw-01,Network Device,Production,Sarah Jenkins,Mumbai DC1`;
const semiCsv = `name;ciClass;environment;owner\nledger-db-02;Database;Staging;Priya Sharma`;
const resComma = parseBulkCIContent({ fileName: "export.csv", buffer: Buffer.from(commaCsv) }, locations);
const resSemi = parseBulkCIContent({ fileName: "eu-excel.csv", buffer: Buffer.from(semiCsv) }, locations);
assert(
  resComma.rows.length === 1 &&
    resComma.rows[0].valid &&
    resComma.rows[0].data.ciClass === "Network Device" &&
    resComma.rows[0].data.location === "Mumbai DC1" &&
    resSemi.rows.length === 1 &&
    resSemi.rows[0].data.ciClass === "Database" &&
    resSemi.rows[0].data.environment === "Staging",
  "1. Parses comma CSV & European semicolon CSV with location lookup",
  { comma: resComma.rows[0]?.data.name, semi: resSemi.rows[0]?.data.name }
);

// 2. Binary Excel (.xlsx)
const wb = XLSX.utils.book_new();
const ws = XLSX.utils.json_to_sheet([
  { name: "excel-api-01", ciClass: "Application", environment: "Production", criticality: "Tier 1", ip: "10.1.2.3" },
  { name: "excel-cache-01", ciClass: "Database", environment: "QA", owner: "David Chen" },
]);
XLSX.utils.book_append_sheet(wb, ws, "CMDB_Export");
const xlsxUint8 = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
const resXlsx = parseBulkCIContent({ fileName: "cmdb-assets.xlsx", buffer: xlsxUint8 }, locations);
assert(
  resXlsx.rows.length === 2 &&
    resXlsx.rows[0].data.name === "excel-api-01" &&
    resXlsx.rows[0].data.ipAddress === "10.1.2.3" &&
    resXlsx.rows[1].data.environment === "QA / Test",
  "2. Parses binary Excel (.xlsx) workbook buffer cleanly",
  { format: resXlsx.format, count: resXlsx.rows.length }
);

// 3. TSV & Markdown table
const tsv = `hostname\ttype\tenv\nip\nworker-01\tContainer/Pod\tProduction\t10.2.3.4`;
const tsvClean = `hostname\ttype\tenv\tip\nworker-01\tContainer/Pod\tProduction\t10.2.3.4`;
const mdTable = `| name | ciClass | environment |\n| --- | --- | --- |\n| docs-app | SaaS Subscription | Production |`;
const resTsv = parseBulkCIContent({ fileName: "nodes.tsv", buffer: Buffer.from(tsvClean) }, locations);
const resMd = parseBulkCIContent({ fileName: "inventory.md", buffer: Buffer.from(mdTable) }, locations);
void tsv;
assert(
  resTsv.rows.length === 1 &&
    resTsv.rows[0].data.ciClass === "Container/Pod" &&
    resTsv.rows[0].data.ipAddress === "10.2.3.4" &&
    resMd.rows.length === 1 &&
    resMd.rows[0].data.ciClass === "SaaS Subscription",
  "3. Parses TSV and Markdown pipe-delimited tables",
  { tsv: resTsv.rows[0]?.data.name, md: resMd.rows[0]?.data.name }
);

// 4. JSON (wrapped & nested) + NDJSON
const jsonPayload = JSON.stringify({
  cis: [
    {
      name: "pay-core-01",
      ciClass: "Business Service",
      environment: "Production",
      identificationKeys: { ipAddress: "10.8.8.8" },
    },
  ],
});
const ndjsonPayload = `{"name":"nd-node-1","ciClass":"Server/VM"}\n{"name":"nd-node-2","ciClass":"Cloud Resource"}`;
const resJson = parseBulkCIContent({ fileName: "assets.json", buffer: Buffer.from(jsonPayload) }, locations);
const resNdjson = parseBulkCIContent({ fileName: "stream.ndjson", buffer: Buffer.from(ndjsonPayload) }, locations);
assert(
  resJson.rows.length === 1 &&
    resJson.rows[0].data.ciClass === "Business Service" &&
    resJson.rows[0].data.ipAddress === "10.8.8.8" &&
    resNdjson.rows.length === 2 &&
    resNdjson.rows[1].data.ciClass === "Cloud Resource",
  "4. Parses nested JSON exports and newline-delimited JSON (.ndjson)",
  { jsonIp: resJson.rows[0]?.data.ipAddress, ndCount: resNdjson.rows.length }
);

// 5. YAML list
const yamlText = `---\n- name: k8s-ingress-01\n  ciClass: Container/Pod\n  environment: Production\n  owner: Elena Rostova\n- name: billing-postgres\n  ciClass: Database\n  environment: Staging\n`;
const resYaml = parseBulkCIContent({ fileName: "services.yaml", buffer: Buffer.from(yamlText) }, locations);
assert(
  resYaml.rows.length === 2 &&
    resYaml.rows[0].data.name === "k8s-ingress-01" &&
    resYaml.rows[1].data.ciClass === "Database",
  "5. Parses YAML (.yaml/.yml) CI lists",
  resYaml.rows.map((r) => r.data.name)
);

// 6. XML & HTML tables
const xmlText = `<cis><ci id="srv-xml-01"><ciClass>Server/VM</ciClass><environment>DR</environment><ip>10.5.5.5</ip></ci></cis>`;
const htmlText = `<table><thead><tr><th>name</th><th>class</th></tr></thead><tbody><tr><td>html-ci-1</td><td>Storage</td></tr></tbody></table>`;
const resXml = parseBulkCIContent({ fileName: "cmdb.xml", buffer: Buffer.from(xmlText) }, locations);
const resHtml = parseBulkCIContent({ fileName: "report.html", buffer: Buffer.from(htmlText) }, locations);
assert(
  resXml.rows.length === 1 &&
    resXml.rows[0].data.name === "srv-xml-01" &&
    resXml.rows[0].data.environment === "DR / Disaster Recovery" &&
    resHtml.rows.length === 1 &&
    resHtml.rows[0].data.ciClass === "Storage",
  "6. Parses XML element/attribute records and HTML <table> exports",
  { xml: resXml.rows[0]?.data.name, html: resHtml.rows[0]?.data.ciClass }
);

// 7. INI key-value & arbitrary unknown-extension plain hostname list
const iniText = `[web-frontend-01]\nciClass = Application\nenv = Production\n\n[web-frontend-02]\nciClass = Server/VM\n`;
const plainCustom = `cache-eu-01\ncache-eu-02\n`;
const resIni = parseBulkCIContent({ fileName: "nodes.conf", buffer: Buffer.from(iniText) }, locations);
const resPlain = parseBulkCIContent({ fileName: "hosts.customext", buffer: Buffer.from(plainCustom) }, locations);
assert(
  resIni.rows.length === 2 &&
    resIni.rows[0].data.ciClass === "Application" &&
    resPlain.rows.length === 2 &&
    resPlain.rows[0].valid &&
    resPlain.rows[0].warnings.some((w) => w.includes("No header row detected")),
  "7. Parses INI/conf blocks and arbitrary custom-extension hostname lists",
  { iniCount: resIni.rows.length, plainCount: resPlain.rows.length }
);

// 8. Binary blob fails gracefully with readable error
const binaryBlob = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const resBin = parseBulkCIContent({ fileName: "image.png", buffer: binaryBlob }, locations);
assert(
  resBin.rows.length === 0 && Boolean(resBin.error && resBin.error.includes("binary")),
  "8. Rejects unparseable binary image cleanly with friendly message",
  { error: resBin.error }
);

// 9. 10-row CSV with 7 unique CIs + 3 duplicate rows (fqdn/serial) reconciles intra-batch
const dupCsv = [
  "name,ciClass,environment,owner,ipAddress,fqdn,serialNumber",
  "TEST-DQ-SRV-01,Server/VM,Production,Sarah Jenkins,10.10.1.1,srv-01.zenops.internal,SN-SRV-001",
  "TEST-DQ-SRV-02,Server/VM,Production,Sarah Jenkins,10.10.1.2,srv-02.zenops.internal,SN-SRV-002",
  "TEST-DQ-DB-01,Database,Production,Priya Sharma,10.10.1.3,db-01.zenops.internal,SN-DB-001",
  "TEST-DQ-SRV-04,Server/VM,Staging,David Chen,10.10.1.4,srv-04.zenops.internal,SN-SRV-004",
  "TEST-DQ-SRV-05,Server/VM,Staging,David Chen,10.10.1.5,srv-05.zenops.internal,SN-SRV-005",
  "TEST-DQ-SRV-06,Server/VM,QA,Elena Rostova,10.10.1.6,srv-06.zenops.internal,SN-SRV-006",
  "TEST-DQ-SRV-07,Server/VM,Development,Elena Rostova,10.10.1.7,srv-07.zenops.internal,SN-SRV-007",
  "TEST-DQ-SRV-01-DUP1,Server/VM,Production,Sarah Jenkins,10.10.1.1,srv-01.zenops.internal,SN-SRV-001",
  "TEST-DQ-SRV-01-DUP2,Server/VM,Production,Sarah Jenkins,10.10.1.1,srv-01.zenops.internal,SN-SRV-001",
  "TEST-DQ-DB-01-DUP,Database,Production,Priya Sharma,10.10.1.3,db-01.zenops.internal,SN-DB-001",
].join("\n");

const parsedDup = parseBulkCIContent({ fileName: "ten-rows.csv", buffer: Buffer.from(dupCsv) }, locations);
const payloadFromCsv = parsedDup.rows.map((r) => ({
  name: r.data.name,
  ciClass: r.data.ciClass,
  description: r.data.description,
  lifecycleStatus: r.data.lifecycleStatus,
  operationalStatus: r.data.operationalStatus,
  environment: r.data.environment,
  businessCriticality: r.data.businessCriticality,
  owner: r.data.owner,
  supportGroup: r.data.supportGroup,
  locationId: r.data.locationId ?? null,
  dataClassification: "Internal" as const,
  complianceFlags: ["SOC2"],
  serialNumber: r.data.serialNumber,
  ip_address: r.data.ipAddress,
  fqdn: r.data.fqdn,
  identificationKeys: {
    ipAddress: r.data.ipAddress,
    fqdn: r.data.fqdn,
    serialNumber: r.data.serialNumber,
  },
  discoverySource: "CSV Bulk Import",
  firstDiscovered: "2026-12-12T10:00:00Z",
  lastDiscovered: "2026-12-12T10:00:00Z",
  lastVerified: "2026-12-12T10:00:00Z",
  sourceRanking: 4,
  trustScore: 85,
  scoreComponents: { completeness: 90, freshness: 100, accuracy: 90, reconciliation: 85 },
  scoreReasons: [],
  qualityFlags: [],
  attributes: { ipAddress: r.data.ipAddress },
}));

const bulkRes = executeBulkReconcileImport({
  newCIsList: payloadFromCsv,
  existingCis: [],
  reconciliationRules: INITIAL_RECONCILIATION_RULES,
  discoverySources: INITIAL_DISCOVERY_SOURCES,
  locations,
  activeTenant: "ZenDev Software Technologies",
  actor: "Enterprise Admin (CSV Bulk Upload)",
  nowIso: "2026-12-12T10:00:00Z",
});

const dupTasks = bulkRes.newDQTasks.filter((t) => t.issueType === "Duplicate Suspect");
assert(
  parsedDup.rows.length === 10 &&
    parsedDup.rows[0].data.fqdn === "srv-01.zenops.internal" &&
    parsedDup.rows[0].data.serialNumber === "SN-SRV-001" &&
    bulkRes.summary.rowsRead === 10 &&
    bulkRes.summary.created === 8 &&
    bulkRes.summary.mergedUpdated === 2 &&
    bulkRes.summary.duplicateSuspect === 1 &&
    dupTasks.length === 1 &&
    bulkRes.auditEntries.every((a) => a.changedBy === "Enterprise Admin (CSV Bulk Upload)" && a.beforeValue !== undefined && a.afterValue !== undefined),
  "9. 10-row CSV (7 unique + 3 duplicates): Server/VM Auto Merge merges 2 dups (7->5+2=8 created), Database Require Approval flags 1 Duplicate Suspect",
  { summary: bulkRes.summary, dupTasks: dupTasks.length }
);

// 10. Blank Support Group defaults to "Unassigned", lowers Trust Score, and creates 1 Unassigned Support Group DQ task
const sgCsv = [
  "name,ciClass,environment,owner,supportGroup,ipAddress",
  "live-blank-sg-01,Server/VM,Production,Sarah Jenkins,,10.20.1.1",
  "live-with-sg-02,Server/VM,Production,Sarah Jenkins,Database Administration (DBA),10.20.1.2",
].join("\n");
const parsedSg = parseBulkCIContent({ fileName: "sg-check.csv", buffer: Buffer.from(sgCsv) }, locations);
const sgPayload = parsedSg.rows.map((r) => ({
  name: r.data.name,
  ciClass: r.data.ciClass,
  description: r.data.description,
  lifecycleStatus: r.data.lifecycleStatus,
  operationalStatus: r.data.operationalStatus,
  environment: r.data.environment,
  businessCriticality: r.data.businessCriticality,
  owner: r.data.owner,
  supportGroup: r.data.supportGroup,
  locationId: r.data.locationId ?? null,
  dataClassification: "Internal" as const,
  complianceFlags: ["SOC2"],
  ip_address: r.data.ipAddress,
  identificationKeys: { ipAddress: r.data.ipAddress },
  discoverySource: "CSV Bulk Import",
  firstDiscovered: "2026-12-12T10:00:00Z",
  lastDiscovered: "2026-12-12T10:00:00Z",
  lastVerified: "2026-12-12T10:00:00Z",
  sourceRanking: 4,
  trustScore: 85,
  scoreComponents: { completeness: 90, freshness: 100, accuracy: 90, reconciliation: 85 },
  scoreReasons: [],
  qualityFlags: [],
  attributes: { ipAddress: r.data.ipAddress },
}));
const sgRes = executeBulkReconcileImport({
  newCIsList: sgPayload,
  existingCis: [],
  reconciliationRules: INITIAL_RECONCILIATION_RULES,
  discoverySources: INITIAL_DISCOVERY_SOURCES,
  locations,
  activeTenant: "ZenDev Software Technologies",
  actor: "Enterprise Admin (CSV Bulk Upload)",
  nowIso: "2026-12-12T10:00:00Z",
});
const blankSgCi = sgRes.createdItems.find((c) => c.name === "live-blank-sg-01");
const withSgCi = sgRes.createdItems.find((c) => c.name === "live-with-sg-02");
const blankSgTasks = sgRes.newDQTasks.filter(
  (t) => t.ciId === blankSgCi?.id && t.issueType === "Unassigned Support Group"
);
const withSgTasks = sgRes.newDQTasks.filter(
  (t) => t.ciId === withSgCi?.id && t.issueType === "Unassigned Support Group"
);
assert(
  blankSgCi?.supportGroup === "Unassigned" &&
    (blankSgCi?.trustScore ?? 100) < 85 &&
    blankSgTasks.length === 1 &&
    withSgCi?.supportGroup === "Database Administration (DBA)" &&
    withSgCi?.trustScore === 85 &&
    withSgTasks.length === 0,
  "10. Blank Support Group defaults to 'Unassigned' with Trust Score penalty + 1 DQ task; provided Support Group stays unchanged",
  {
    blankSg: { sg: blankSgCi?.supportGroup, score: blankSgCi?.trustScore, tasks: blankSgTasks.length },
    withSg: { sg: withSgCi?.supportGroup, score: withSgCi?.trustScore, tasks: withSgTasks.length },
  }
);

console.log("================================================================================");
console.log(`Bulk CI Upload Test Results: ${passed} Passed, ${failed} Failed`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
