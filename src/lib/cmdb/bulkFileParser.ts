import * as XLSX from "xlsx";
import { resolveMasterLocationFromInput } from "./locations";
import {
  BusinessCriticality,
  CIClass,
  CILocation,
  Environment,
  LifecycleStatus,
  OperationalStatus,
} from "../../types/cmdb";
import {
  BUSINESS_CRITICALITIES,
  CI_CLASSES,
  ENVIRONMENTS,
  LIFECYCLE_STATUSES,
  OPERATIONAL_STATUSES,
} from "../constants";

export interface ParsedCIRow {
  id: string;
  selected: boolean;
  valid: boolean;
  errors: string[];
  warnings: string[];
  data: {
    name: string;
    ciClass: CIClass;
    environment: Environment;
    businessCriticality: BusinessCriticality;
    operationalStatus: OperationalStatus;
    lifecycleStatus: LifecycleStatus;
    owner: string;
    supportGroup: string;
    ipAddress?: string;
    fqdn?: string;
    serialNumber?: string;
    macAddress?: string;
    cloudResourceId?: string;
    location?: string;
    locationId?: string | null;
    locationPath?: string;
    exactPosition?: string;
    description: string;
  };
}

export interface BulkParseResult {
  format: string;
  rows: ParsedCIRow[];
  error?: string;
}

export function matchCIClass(raw: string): CIClass {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return "Server/VM";
  const found = CI_CLASSES.find((c) => c.toLowerCase() === cleaned);
  if (found) return found;
  if (cleaned.includes("business service")) return "Business Service";
  if (cleaned.includes("service offering")) return "Service Offering";
  if (cleaned.includes("container") || cleaned.includes("pod") || cleaned.includes("k8s") || cleaned.includes("docker")) {
    return "Container/Pod";
  }
  if (cleaned.includes("db") || cleaned.includes("database") || cleaned.includes("sql") || cleaned.includes("postgres") || cleaned.includes("redis")) {
    return "Database";
  }
  if (cleaned.includes("app") || cleaned.includes("microservice") || cleaned.includes("api") || cleaned.includes("service")) {
    return "Application";
  }
  if (cleaned.includes("security") || cleaned.includes("waf") || cleaned.includes("ids") || cleaned.includes("ips") || cleaned.includes("siem")) {
    return "Security Devices";
  }
  if (cleaned.includes("net") || cleaned.includes("router") || cleaned.includes("switch") || cleaned.includes("firewall") || cleaned.includes("lb")) {
    return "Network Device";
  }
  if (cleaned.includes("storage") || cleaned.includes("san") || cleaned.includes("nas") || cleaned.includes("volume")) {
    return "Storage";
  }
  if (cleaned.includes("cloud") || cleaned.includes("s3") || cleaned.includes("bucket") || cleaned.includes("lambda") || cleaned.includes("vpc")) {
    return "Cloud Resource";
  }
  if (cleaned.includes("saas")) return "SaaS Subscription";
  if (cleaned.includes("server") || cleaned.includes("vm") || cleaned.includes("ec2") || cleaned.includes("host")) {
    return "Server/VM";
  }
  return "Server/VM";
}

export function matchEnvironment(raw: string): Environment {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return "Production";
  const found = ENVIRONMENTS.find((e) => e.toLowerCase() === cleaned);
  if (found) return found;
  if (cleaned.includes("prod")) return "Production";
  if (cleaned.includes("stag")) return "Staging";
  if (cleaned.includes("qa") || cleaned.includes("test")) return "QA / Test";
  if (cleaned.includes("dev")) return "Development";
  if (cleaned.includes("dr") || cleaned.includes("disaster")) return "DR / Disaster Recovery";
  return "Production";
}

export function matchCriticality(raw: string): BusinessCriticality {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return "Tier 2 - Business Critical";
  const found = BUSINESS_CRITICALITIES.find((b) => b.toLowerCase() === cleaned);
  if (found) return found;
  if (cleaned.includes("1") || cleaned.includes("mission") || cleaned === "critical") return "Tier 1 - Mission Critical";
  if (cleaned.includes("2") || cleaned.includes("business critical") || cleaned === "high") return "Tier 2 - Business Critical";
  if (cleaned.includes("3") || cleaned.includes("operational") || cleaned === "medium") return "Tier 3 - Business Operational";
  if (cleaned.includes("4") || cleaned.includes("non") || cleaned === "low") return "Tier 4 - Non-Critical";
  return "Tier 2 - Business Critical";
}

export function matchOperationalStatus(raw: string): OperationalStatus {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return "Operational";
  const found = OPERATIONAL_STATUSES.find((s) => s.toLowerCase() === cleaned);
  if (found) return found;
  if (cleaned.includes("degrad")) return "Degraded";
  if (cleaned.includes("maint")) return "Maintenance";
  if (cleaned.includes("offline") || cleaned.includes("down")) return "Offline";
  if (cleaned.includes("non")) return "Non-operational";
  return "Operational";
}

export function matchLifecycleStatus(raw: string): LifecycleStatus {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return "In Use";
  const found = LIFECYCLE_STATUSES.find((s) => s.toLowerCase() === cleaned);
  if (found) return found;
  if (cleaned.includes("retire") || cleaned.includes("decomm")) return "Retired";
  if (cleaned.includes("dispos")) return "Disposed";
  if (cleaned.includes("test")) return "In Test";
  if (cleaned.includes("stock")) return "In Stock";
  if (cleaned.includes("order")) return "Ordered";
  if (cleaned.includes("pipe")) return "Pipeline";
  return "In Use";
}

function normalizeHeaderKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function flattenObject(obj: Record<string, unknown>, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (v === null || v === undefined) continue;
    if (typeof v === "object" && !Array.isArray(v)) {
      Object.assign(out, flattenObject(v as Record<string, unknown>, fullKey));
      // Also preserve leaf key if not set
      for (const [subK, subV] of Object.entries(v as Record<string, unknown>)) {
        if (subV !== null && subV !== undefined && typeof subV !== "object" && out[subK] === undefined) {
          out[subK] = String(subV);
        }
      }
    } else if (Array.isArray(v)) {
      out[fullKey] = v.map((x) => String(x)).join(", ");
    } else {
      out[fullKey] = String(v);
    }
  }
  return out;
}

function pickField(normMap: Map<string, string>, exactAliases: string[], partialAliases: string[] = []): string {
  for (const alias of exactAliases) {
    const val = normMap.get(alias);
    if (val !== undefined && val.trim() !== "") return val;
  }
  for (const [k, v] of normMap.entries()) {
    if (v.trim() === "") continue;
    if (partialAliases.some((p) => k.includes(p))) return v;
  }
  return "";
}

function recordsToParsedRows(
  rawRecords: Record<string, unknown>[],
  locations: CILocation[],
  formatLabel: string,
  defaultWarning?: string
): ParsedCIRow[] {
  const stamp = Date.now().toString().slice(-4);
  const rows: ParsedCIRow[] = [];

  rawRecords.forEach((rec, idx) => {
    const flat = flattenObject(rec);
    const normMap = new Map<string, string>();
    for (const [k, v] of Object.entries(flat)) {
      const nk = normalizeHeaderKey(k);
      if (nk && (!normMap.has(nk) || !normMap.get(nk))) {
        normMap.set(nk, v);
      }
    }

    const rawName = pickField(
      normMap,
      ["name", "ciname", "hostname", "host", "servername", "server", "assetname", "asset", "service", "title", "label", "fqdn", "id"],
      ["ciname", "hostname", "name"]
    );
    const rawClass = pickField(
      normMap,
      ["ciclass", "class", "type", "category", "kind", "resourcetype"],
      ["class", "type"]
    );
    const rawEnv = pickField(normMap, ["environment", "env", "stage"], ["env"]);
    const rawCrit = pickField(normMap, ["businesscriticality", "criticality", "tier", "priority", "severity", "impact"], ["crit", "tier"]);
    const rawOpStatus = pickField(normMap, ["operationalstatus", "opstatus", "status", "health"], ["operationalstatus", "opstatus", "status"]);
    const rawLifeStatus = pickField(normMap, ["lifecyclestatus", "lifecycle", "state", "phase"], ["lifecycle"]);
    const rawOwner = pickField(normMap, ["owner", "assignedowner", "ownername", "assignedto", "lead", "steward"], ["owner", "assigned"]);
    const rawSupport = pickField(normMap, ["supportgroup", "support", "group", "team", "assignmentgroup", "department"], ["support", "group", "team"]);
    const rawIp = pickField(normMap, ["ipaddress", "ip", "ipv4", "privateip", "publicip", "address", "identificationkeysipaddress"], ["ipaddress", "ip"]);
    const rawFqdn = pickField(normMap, ["fqdn", "hostname", "dnsname", "fullyqualifieddomainname"], ["fqdn", "hostname"]);
    const rawSerial = pickField(normMap, ["serialnumber", "serial", "sn", "serialno"], ["serial"]);
    const rawMac = pickField(normMap, ["macaddress", "mac", "macaddr"], ["mac"]);
    const rawCloudId = pickField(normMap, ["cloudresourceid", "resourceid", "arn", "instanceid"], ["cloudresourceid", "resourceid"]);
    const rawLoc = pickField(normMap, ["location", "loc", "region", "datacenter", "site", "zone", "office", "locationpath"], ["loc", "region", "datacenter"]);
    const rawDesc = pickField(normMap, ["description", "desc", "summary", "notes", "comment"], ["desc", "summary", "notes"]);

    // Skip completely empty rows
    const hasAnyValue = Object.values(flat).some((v) => v.trim() !== "");
    if (!hasAnyValue) return;

    const errors: string[] = [];
    const warnings: string[] = [];
    if (defaultWarning) warnings.push(defaultWarning);

    if (!rawName.trim()) {
      errors.push("CI Name is required");
    }

    const owner = rawOwner.trim() || "Unassigned";
    const supportGroup = rawSupport.trim() || "Unassigned";
    if (owner === "Unassigned") {
      warnings.push("Missing owner (reduces CMDB trust score)");
    }
    if (supportGroup === "Unassigned") {
      warnings.push("Missing support group (reduces CMDB trust score)");
    }

    const rawLocTrimmed = rawLoc.trim();
    const locResolution = resolveMasterLocationFromInput(rawLocTrimmed, locations);
    const resolvedLoc = locResolution.location;
    if (rawLocTrimmed && rawLocTrimmed.toLowerCase() !== "unassigned" && !resolvedLoc) {
      warnings.push(`Location "${rawLocTrimmed}" did not match master catalog; mapped to Unassigned`);
    } else if (resolvedLoc && (resolvedLoc.status || "Active") === "Inactive") {
      warnings.push(`Location "${resolvedLoc.name}" is Inactive; mapped to Unassigned`);
    }

    const activeResolvedLoc =
      resolvedLoc && (resolvedLoc.status || "Active") === "Active" ? resolvedLoc : null;
    const ciClass = matchCIClass(rawClass);

    rows.push({
      id: `ROW-${idx + 1}-${stamp}`,
      selected: errors.length === 0,
      valid: errors.length === 0,
      errors,
      warnings,
      data: {
        name: rawName.trim() || `Unnamed-CI-${idx + 1}`,
        ciClass,
        environment: matchEnvironment(rawEnv),
        businessCriticality: matchCriticality(rawCrit),
        operationalStatus: matchOperationalStatus(rawOpStatus),
        lifecycleStatus: matchLifecycleStatus(rawLifeStatus),
        owner,
        supportGroup,
        ipAddress: rawIp.trim() || undefined,
        fqdn: rawFqdn.trim() || undefined,
        serialNumber: rawSerial.trim() || undefined,
        macAddress: rawMac.trim() || undefined,
        cloudResourceId: rawCloudId.trim() || undefined,
        location: activeResolvedLoc ? activeResolvedLoc.name : "Unassigned",
        locationId: activeResolvedLoc ? activeResolvedLoc.id : null,
        locationPath: activeResolvedLoc ? activeResolvedLoc.path || activeResolvedLoc.name : "Unassigned",
        exactPosition: locResolution.exactPosition,
        description: rawDesc.trim() || `Configuration Item imported via ${formatLabel} (${ciClass})`,
      },
    });
  });

  return rows;
}

function detectDelimiter(headerLine: string): string {
  const candidates = ["\t", ";", "|", ","];
  let bestDelim = ",";
  let bestCount = 0;

  for (const delim of candidates) {
    let inQuotes = false;
    let count = 0;
    for (let i = 0; i < headerLine.length; i++) {
      const ch = headerLine[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === delim && !inQuotes) count++;
    }
    if (count > bestCount) {
      bestCount = count;
      bestDelim = delim;
    }
  }
  return bestDelim;
}

function splitDelimitedLine(line: string, delim: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  // Trim outer pipes for Markdown tables like `| a | b |`
  if (delim === "|") {
    if (result[0] === "") result.shift();
    if (result[result.length - 1] === "") result.pop();
  }
  return result;
}

function parseDelimitedText(text: string, locations: CILocation[], formatLabel: string): BulkParseResult {
  const cleaned = text.replace(/^\uFEFF/, "");
  const rawLines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^\|?[\s:-]+(?:\|[\s:-]+)+\|?$/.test(l));

  if (rawLines.length === 0) {
    return { format: formatLabel, rows: [], error: "The uploaded file is empty." };
  }

  const delim = detectDelimiter(rawLines[0]);
  const firstCells = splitDelimitedLine(rawLines[0], delim);
  const firstNorm = firstCells.map((h) => normalizeHeaderKey(h));
  const looksLikeHeader = firstNorm.some((h) =>
    ["name", "ciname", "hostname", "host", "asset", "server", "ciclass", "class", "env", "environment", "owner", "ip", "ipaddress", "location"].some(
      (k) => h === k || h.includes(k)
    )
  );

  // Key-Value INI/Conf blocks (e.g., `[ci-01]` or `name: web-01` or `name = web-01`)
  if (
    !looksLikeHeader &&
    rawLines.length >= 1 &&
    (/^[a-zA-Z0-9_.-]+\s*[:=]\s*.+$/.test(rawLines[0]) || /^\[[^\]]+\]$/.test(rawLines[0]))
  ) {
    const blocks = cleaned.split(/\r?\n\s*\r?\n+/).filter((b) => b.trim());
    const kvRecords: Record<string, unknown>[] = [];
    for (const block of blocks) {
      let rec: Record<string, unknown> = {};
      for (const line of block.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith(";")) continue;
        const secMatch = trimmed.match(/^\[(.+)\]$/);
        if (secMatch) {
          if (Object.keys(rec).length > 0) {
            kvRecords.push(rec);
            rec = {};
          }
          rec.name = secMatch[1].trim();
          continue;
        }
        const m = trimmed.match(/^([^:=]+?)\s*[:=]\s*(.+)$/);
        if (m) {
          rec[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, "");
        }
      }
      if (Object.keys(rec).length > 0) kvRecords.push(rec);
    }
    if (kvRecords.length > 0) {
      return {
        format: "Key-Value",
        rows: recordsToParsedRows(kvRecords, locations, "Key-Value File"),
      };
    }
  }

  // Plain single-column list fallback (one CI name/hostname per line without header)
  if (!looksLikeHeader && firstCells.length === 1) {
    const plainRecords = rawLines.map((line) => ({ name: line.replace(/^[-*•]\s+/, "").trim() }));
    return {
      format: "Plain List",
      rows: recordsToParsedRows(
        plainRecords,
        locations,
        "Plain Text List",
        "No header row detected; imported each line as CI Name with default attributes"
      ),
    };
  }

  if (rawLines.length < 2) {
    return {
      format: formatLabel,
      rows: [],
      error: "File must contain a header row and at least 1 data row.",
    };
  }

  const headers = firstCells;
  const records: Record<string, unknown>[] = [];
  for (let i = 1; i < rawLines.length; i++) {
    const cells = splitDelimitedLine(rawLines[i], delim);
    if (cells.every((c) => !c)) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      obj[h || `col_${idx}`] = cells[idx] ?? "";
    });
    records.push(obj);
  }

  return {
    format: formatLabel,
    rows: recordsToParsedRows(records, locations, formatLabel),
  };
}

function parseJsonOrNdjson(text: string, locations: CILocation[]): BulkParseResult {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  let items: unknown[] | null = null;
  let formatLabel = "JSON";

  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      items = parsed;
    } else if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      const preferredKeys = ["cis", "items", "records", "data", "assets", "rows", "nodes", "resources", "inventory", "services"];
      for (const k of preferredKeys) {
        if (Array.isArray(obj[k])) {
          items = obj[k] as unknown[];
          break;
        }
      }
      if (!items) {
        const firstArr = Object.values(obj).find((v) => Array.isArray(v));
        if (Array.isArray(firstArr)) items = firstArr;
        else items = [obj];
      }
    }
  } catch {
    // Try NDJSON / JSONL (one JSON object per line)
    const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parsedLines: unknown[] = [];
    for (const line of lines) {
      try {
        const obj = JSON.parse(line);
        if (obj && typeof obj === "object") parsedLines.push(obj);
      } catch {
        return { format: "JSON", rows: [], error: "Invalid JSON syntax." };
      }
    }
    if (parsedLines.length > 0) {
      items = parsedLines;
      formatLabel = "NDJSON";
    }
  }

  if (!items || items.length === 0) {
    return { format: formatLabel, rows: [], error: "JSON file contains no CI records." };
  }

  const recordList = items.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object" && !Array.isArray(x)));
  return {
    format: formatLabel,
    rows: recordsToParsedRows(recordList, locations, formatLabel),
  };
}

function parseYamlList(text: string, locations: CILocation[]): BulkParseResult {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const records: Record<string, unknown>[] = [];
  let current: Record<string, unknown> | null = null;
  let currentIndent = -1;

  for (const rawLine of lines) {
    const withoutComment = rawLine.replace(/\s+#.*$/, "");
    const trimmed = withoutComment.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed === "---" || trimmed === "...") continue;

    const listMatch = withoutComment.match(/^(\s*)-\s*(.*)$/);
    if (listMatch) {
      if (current && Object.keys(current).length > 0) records.push(current);
      current = {};
      currentIndent = listMatch[1].length;
      const rest = listMatch[2].trim();
      if (rest) {
        const kv = rest.match(/^([^:]+):\s*(.*)$/);
        if (kv) {
          current[kv[1].trim()] = kv[2].trim().replace(/^["']|["']$/g, "");
        } else {
          current.name = rest.replace(/^["']|["']$/g, "");
        }
      }
      continue;
    }

    const kvMatch = withoutComment.match(/^(\s*)([^:]+):\s*(.*)$/);
    if (kvMatch) {
      const indent = kvMatch[1].length;
      const key = kvMatch[2].trim();
      const val = kvMatch[3].trim().replace(/^["']|["']$/g, "");
      if (!current) {
        if (val !== "") {
          current = { [key]: val };
          currentIndent = indent;
        }
        continue;
      }
      if (indent >= currentIndent) {
        if (val !== "") current[key] = val;
      }
    }
  }

  if (current && Object.keys(current).length > 0) records.push(current);

  if (records.length === 0) {
    return { format: "YAML", rows: [], error: "No CI objects found in YAML file." };
  }

  return {
    format: "YAML",
    rows: recordsToParsedRows(records, locations, "YAML"),
  };
}

function parseXmlOrHtml(text: string, locations: CILocation[]): BulkParseResult {
  // HTML Table extraction
  if (/<table[\s>]/i.test(text) && /<tr[\s>]/i.test(text)) {
    const trMatches = text.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
    if (trMatches.length >= 2) {
      const stripTags = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      const parseRowCells = (rowHtml: string) =>
        (rowHtml.match(/<t[hd]\b[^>]*>[\s\S]*?<\/t[hd]>/gi) || []).map(stripTags);
      const headers = parseRowCells(trMatches[0] ?? "");
      const records: Record<string, unknown>[] = [];
      for (let i = 1; i < trMatches.length; i++) {
        const cells = parseRowCells(trMatches[i] ?? "");
        if (cells.length === 0 || cells.every((c) => !c)) continue;
        const obj: Record<string, unknown> = {};
        headers.forEach((h, idx) => {
          obj[h || `col_${idx}`] = cells[idx] ?? "";
        });
        records.push(obj);
      }
      if (records.length > 0) {
        return {
          format: "HTML Table",
          rows: recordsToParsedRows(records, locations, "HTML Table"),
        };
      }
    }
  }

  // XML item/ci/record extraction
  const recordTags = ["ci", "item", "record", "row", "asset", "configurationitem", "node", "server", "resource"];
  const records: Record<string, unknown>[] = [];

  for (const tag of recordTags) {
    const blockRegex = new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)<\\/${tag}>`, "gi");
    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(text)) !== null) {
      const rec: Record<string, unknown> = {};
      const attrStr = match[1] || "";
      const bodyStr = match[2] || "";
      const attrRe = /([a-zA-Z0-9_:-]+)\s*=\s*["']([^"']*)["']/g;
      let am: RegExpExecArray | null;
      while ((am = attrRe.exec(attrStr)) !== null) {
        rec[am[1]] = am[2];
      }
      const childRe = /<([a-zA-Z0-9_:-]+)(?:\s[^>]*)?>([^<]*)<\/\1>/g;
      let cm: RegExpExecArray | null;
      while ((cm = childRe.exec(bodyStr)) !== null) {
        rec[cm[1]] = cm[2].trim();
      }
      if (Object.keys(rec).length > 0) records.push(rec);
    }
    if (records.length > 0) break;
  }

  if (records.length === 0) {
    return { format: "XML", rows: [], error: "No CI records found inside XML/HTML file." };
  }

  return {
    format: "XML",
    rows: recordsToParsedRows(records, locations, "XML"),
  };
}

function isLikelyBinaryNonSpreadsheet(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.length, 4096);
  if (sampleLen === 0) return false;
  let nullCount = 0;
  let ctrlCount = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i];
    if (b === 0) nullCount++;
    else if (b < 9 || (b > 13 && b < 32)) ctrlCount++;
  }
  return nullCount > 2 || ctrlCount / sampleLen > 0.15;
}

/**
 * Universal buffer parser supporting Excel (.xlsx/.xls/.ods), CSV/TSV/PSV/Semicolon,
 * JSON/NDJSON, YAML, XML/HTML tables, INI/Key-Value, and plain text CI lists.
 */
export function parseBulkCIContent(
  input: { fileName: string; buffer: ArrayBuffer | Uint8Array | string },
  locations: CILocation[]
): BulkParseResult {
  const ext = (input.fileName.split(".").pop() || "").toLowerCase();

  // String input path (e.g. paste box or text call)
  if (typeof input.buffer === "string") {
    const trimmed = input.buffer.trim();
    if (!trimmed) return { format: "Text", rows: [], error: "Input text is empty." };
    if (trimmed.startsWith("{") || trimmed.startsWith("[") || ext === "json" || ext === "jsonl" || ext === "ndjson") {
      const jsonRes = parseJsonOrNdjson(trimmed, locations);
      if (jsonRes.rows.length > 0 || ext === "json" || ext === "jsonl" || ext === "ndjson") {
        return jsonRes;
      }
    }
    if (trimmed.startsWith("<") || ext === "xml" || ext === "html" || ext === "htm") {
      return parseXmlOrHtml(trimmed, locations);
    }
    if (ext === "yaml" || ext === "yml" || /^---\s*\r?\n/m.test(trimmed) || /^\s*-\s+[a-zA-Z0-9_]+:/m.test(trimmed)) {
      return parseYamlList(trimmed, locations);
    }
    return parseDelimitedText(
      trimmed,
      locations,
      ext === "tsv" || ext === "tab" ? "TSV" : ext === "md" ? "Markdown Table" : "CSV"
    );
  }

  const bytes = input.buffer instanceof Uint8Array ? input.buffer : new Uint8Array(input.buffer);
  if (bytes.length === 0) {
    return { format: ext ? ext.toUpperCase() : "File", rows: [], error: "The uploaded file is empty." };
  }

  // Detect Excel/ZIP/OLE binary spreadsheet signatures or spreadsheet extensions
  const isZipSig = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  const isOleSig = bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  const spreadsheetExts = new Set(["xlsx", "xlsm", "xlsb", "xls", "ods", "fods", "numbers", "dif", "slk", "dbf"]);

  if (spreadsheetExts.has(ext) || isZipSig || isOleSig) {
    try {
      const wb = XLSX.read(bytes, { type: "array" });
      for (const sheetName of wb.SheetNames) {
        const sheet = wb.Sheets[sheetName];
        const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
        if (jsonRows.length > 0) {
          return {
            format: (ext || "XLSX").toUpperCase(),
            rows: recordsToParsedRows(jsonRows, locations, `${(ext || "Excel").toUpperCase()} (${sheetName})`),
          };
        }
      }
      return {
        format: (ext || "Spreadsheet").toUpperCase(),
        rows: [],
        error: `No tabular CI rows found inside "${input.fileName}".`,
      };
    } catch (err: any) {
      // Fall through only if non-spreadsheet text fallback might make sense
      if (spreadsheetExts.has(ext)) {
        return {
          format: ext.toUpperCase(),
          rows: [],
          error: err?.message || `Failed to read spreadsheet "${input.fileName}".`,
        };
      }
    }
  }

  // Reject unparseable binary blobs (images, executables, audio, etc.) gracefully
  if (isLikelyBinaryNonSpreadsheet(bytes)) {
    return {
      format: ext ? ext.toUpperCase() : "Binary",
      rows: [],
      error: `File "${input.fileName}" appears to be binary (${ext || "unknown"}) without readable spreadsheet or text tables.`,
    };
  }

  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  return parseBulkCIContent({ fileName: input.fileName, buffer: text }, locations);
}
