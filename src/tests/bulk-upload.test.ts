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
import { getSeedLocationsForTenant } from "../lib/cmdb/locations";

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

console.log("================================================================================");
console.log(`Bulk CI Upload Test Results: ${passed} Passed, ${failed} Failed`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
