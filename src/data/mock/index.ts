/**
 * Central Mock Data Hub (`src/data/mock/index.ts`)
 *
 * Single source of truth for all seed/mock datasets across:
 * 1. Platform Admin Control Plane (`./platform-mock-data`)
 * 2. CMDB Customer Workspace (`@/services/mock-data` + `src/data/tenants/*.json`)
 *
 * Replace or wrap these getters with API calls when connecting a backend.
 */

export * from "./platform-mock-data";
export * from "@/services/mock-data";

import zendevSeed from "@/data/tenants/CMP_1001_ZENDEV.json";
import choosecySeed from "@/data/tenants/CMP_1009_CHOOSECY.json";
import spacezenSeed from "@/data/tenants/CMP_1015_SPACEZEN.json";

export const TENANT_JSON_SEEDS = {
  CMP_1001_ZENDEV: zendevSeed,
  CMP_1009_CHOOSECY: choosecySeed,
  CMP_1015_SPACEZEN: spacezenSeed,
} as const;
