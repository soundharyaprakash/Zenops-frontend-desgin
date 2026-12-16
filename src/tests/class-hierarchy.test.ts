/**
 * ZenOps Class Hierarchy & Descendant Resolution Test Suite
 */

import {
  countCIsForClassNode,
  findClassNode,
  matchesResolvedClass,
  resolveClassAndDescendants,
} from "../lib/cmdb/classHierarchy";
import { INITIAL_CIS } from "../services/mock-data";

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
console.log("      ZenOps Class Hierarchy & Descendant Filtering Verification Suite");
console.log("================================================================================");

// 1. Leaf class (cmdb_ci_server, cmdb_ci_database)
const serverResolved = resolveClassAndDescendants("cmdb_ci_server");
const dbResolved = resolveClassAndDescendants("cmdb_ci_database");
const serverFiltered = serverResolved ? INITIAL_CIS.filter((c) => matchesResolvedClass(c, serverResolved)) : [];
const dbFiltered = dbResolved ? INITIAL_CIS.filter((c) => matchesResolvedClass(c, dbResolved)) : [];
assert(
  serverResolved !== null &&
    serverResolved.isParentWithSubclasses === false &&
    serverFiltered.every((c) => c.ciClass === "Server/VM") &&
    serverFiltered.length === countCIsForClassNode(INITIAL_CIS, "cmdb_ci_server") &&
    dbResolved !== null &&
    dbFiltered.every((c) => c.ciClass === "Database") &&
    dbFiltered.length === countCIsForClassNode(INITIAL_CIS, "cmdb_ci_database"),
  "1. Leaf classes (cmdb_ci_server, cmdb_ci_database) resolve only their own CIs and match tree counts",
  { servers: serverFiltered.length, databases: dbFiltered.length }
);

// 2. Parent class with children (cmdb_ci_hardware, cmdb_ci_appl)
const hwResolved = resolveClassAndDescendants("cmdb_ci_hardware");
const applResolved = resolveClassAndDescendants("cmdb_ci_appl");
const hwFiltered = hwResolved ? INITIAL_CIS.filter((c) => matchesResolvedClass(c, hwResolved)) : [];
const applFiltered = applResolved ? INITIAL_CIS.filter((c) => matchesResolvedClass(c, applResolved)) : [];
assert(
  hwResolved !== null &&
    hwResolved.isParentWithSubclasses === true &&
    hwResolved.ciClasses.includes("Server/VM") &&
    hwResolved.ciClasses.includes("Network Device") &&
    hwResolved.ciClasses.includes("Security Devices") &&
    hwFiltered.length === countCIsForClassNode(INITIAL_CIS, "cmdb_ci_hardware") &&
    applResolved !== null &&
    applResolved.isParentWithSubclasses === true &&
    applResolved.ciClasses.includes("Application") &&
    applResolved.ciClasses.includes("Database") &&
    applFiltered.length === countCIsForClassNode(INITIAL_CIS, "cmdb_ci_appl"),
  "2. Parent classes include all descendant classes (Hardware -> Server/Network/Security/Storage; Appl -> App/Database)",
  { hwCount: hwFiltered.length, applCount: applFiltered.length }
);

// 3. Root class (cmdb_ci) matches all CIs & child categories sum to root total
const rootResolved = resolveClassAndDescendants("cmdb_ci");
const rootCount = countCIsForClassNode(INITIAL_CIS, "cmdb_ci");
const sumChildren =
  countCIsForClassNode(INITIAL_CIS, "cmdb_ci_hardware") +
  countCIsForClassNode(INITIAL_CIS, "cmdb_ci_appl") +
  countCIsForClassNode(INITIAL_CIS, "cmdb_ci_cloud") +
  countCIsForClassNode(INITIAL_CIS, "cmdb_ci_service");
assert(
  rootResolved !== null &&
    rootResolved.isRoot === true &&
    rootCount === INITIAL_CIS.length &&
    sumChildren === rootCount,
  "3. Root class (cmdb_ci) matches all CIs and child counts sum exactly to root count",
  { rootCount, sumChildren }
);

// 4. Unknown class returns null and 0 count
const unknownNode = findClassNode("cmdb_ci_does_not_exist");
const unknownResolved = resolveClassAndDescendants("cmdb_ci_does_not_exist");
const unknownCount = countCIsForClassNode(INITIAL_CIS, "cmdb_ci_does_not_exist");
assert(
  unknownNode === null && unknownResolved === null && unknownCount === 0,
  "4. Unknown class resolves to null and 0 count without crashing",
  { unknownNode, unknownResolved, unknownCount }
);

// 5. Class with 0 CIs (Security Devices)
const secResolved = resolveClassAndDescendants("cmdb_ci_security_device");
const secCount = countCIsForClassNode(INITIAL_CIS, "cmdb_ci_security_device");
assert(
  secResolved !== null && secResolved.node.label === "Security Devices" && secCount === 0,
  "5. Class with 0 CIs (cmdb_ci_security_device) resolves cleanly with count 0",
  { secCount }
);

console.log("================================================================================");
console.log(`Class Hierarchy Test Results: ${passed} Passed, ${failed} Failed`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
