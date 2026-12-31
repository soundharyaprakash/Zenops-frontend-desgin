/**
 * Strictly read-only reader for Incident Management's persisted Zustand store.
 * Reads localStorage key "zenops-incident-store-v1" and never writes or deletes it.
 */

import { safeGetJson } from "@/lib/storage";

export const INCIDENT_STORE_KEY = "zenops-incident-store-v1";

const EXCLUDED_STATES = new Set(["resolved", "closed", "cancelled"]);

export interface OpenIncidentSummary {
  id: string;
  number: string;
  title: string;
  priority: number;
  state: string;
  openedAt?: string;
  updatedAt?: string;
}

export interface ReadOpenIncidentsResult {
  status: "missing" | "ready";
  incidents: OpenIncidentSummary[];
}

interface RawIncidentStoreEnvelope {
  state?: {
    incidents?: unknown;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseTimestamp(value?: string): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

export function readOpenIncidentsForCI(ciId: string): ReadOpenIncidentsResult {
  if (!ciId) {
    return { status: "ready", incidents: [] };
  }

  const parsed = safeGetJson<RawIncidentStoreEnvelope | null>(
    INCIDENT_STORE_KEY,
    null,
    (raw): raw is RawIncidentStoreEnvelope => isRecord(raw)
  );

  const rawIncidents = parsed?.state?.incidents;
  if (!Array.isArray(rawIncidents)) {
    return { status: "missing", incidents: [] };
  }

  const matched: OpenIncidentSummary[] = [];

  for (const item of rawIncidents) {
    if (!isRecord(item)) continue;

    // Strict CI ID match only (no legacy ci-* alias mapping)
    if (item.ciId !== ciId) continue;

    const state = typeof item.state === "string" && item.state.trim()
      ? item.state.trim()
      : "Open";

    if (EXCLUDED_STATES.has(state.toLowerCase())) continue;

    const rawId = typeof item.id === "string" ? item.id.trim() : "";
    const rawNumber = typeof item.number === "string" ? item.number.trim() : "";
    const id = rawId || rawNumber;
    const number = rawNumber || rawId;
    if (!id) continue;

    const title =
      (typeof item.shortDescription === "string" && item.shortDescription.trim()) ||
      (typeof item.title === "string" && item.title.trim()) ||
      "(Untitled incident)";

    const parsedPriority = Number(item.priority);
    const priority =
      Number.isFinite(parsedPriority) && parsedPriority >= 1 && parsedPriority <= 4
        ? parsedPriority
        : 4;

    const openedAt = typeof item.openedAt === "string" ? item.openedAt : undefined;
    const updatedAt = typeof item.updatedAt === "string" ? item.updatedAt : undefined;

    matched.push({
      id,
      number,
      title,
      priority,
      state,
      openedAt,
      updatedAt,
    });
  }

  matched.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const aTime = Math.max(parseTimestamp(a.updatedAt), parseTimestamp(a.openedAt));
    const bTime = Math.max(parseTimestamp(b.updatedAt), parseTimestamp(b.openedAt));
    return bTime - aTime;
  });

  return { status: "ready", incidents: matched };
}
