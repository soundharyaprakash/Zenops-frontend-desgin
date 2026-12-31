"use client";

import { useEffect, useState } from "react";
import {
  INCIDENT_STORE_KEY,
  readOpenIncidentsForCI,
  type OpenIncidentSummary,
} from "./incidentReader";

export interface UseOpenIncidentsResult {
  status: "idle" | "missing" | "ready";
  incidents: OpenIncidentSummary[];
}

const IDLE_STATE: UseOpenIncidentsResult = { status: "idle", incidents: [] };

/**
 * Client-only, hydration-safe hook to read open incidents for a CI from
 * localStorage "zenops-incident-store-v1" and refresh on cross-tab "storage" events.
 * Strictly read-only.
 */
export function useOpenIncidentsForCI(
  ciId: string,
  enabled: boolean
): UseOpenIncidentsResult {
  const [state, setState] = useState<UseOpenIncidentsResult>(IDLE_STATE);

  useEffect(() => {
    if (!enabled || !ciId) {
      setState(IDLE_STATE);
      return;
    }

    const sync = () => {
      const result = readOpenIncidentsForCI(ciId);
      setState(result);
    };

    sync();

    const handleStorage = (event: StorageEvent) => {
      if (event.key === INCIDENT_STORE_KEY || event.key === null) {
        sync();
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
    };
  }, [ciId, enabled]);

  return state;
}
