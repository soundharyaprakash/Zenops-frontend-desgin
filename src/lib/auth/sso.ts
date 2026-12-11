/**
 * ZenOps Frontend Auth & Demo Session Configuration (`src/lib/auth/sso.ts`)
 *
 * Pure frontend mock application: demo authentication is always enabled.
 */

export const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;
export const DEMO_MODE_ENABLED = true;

export function isDemoAuthEnabled(): boolean {
  return true;
}
