"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CIItem } from "@/types/cmdb";
import { useCMDB } from "@/context/cmdb-context";
import { resolveTenantId } from "@/lib/attestation/selectors";
import {
  buildLocationHierarchyForCIs,
  matchesLocationFilter,
  TenantLocationTree,
  validateLocationIdsForTenant,
} from "@/lib/cmdb/locations";

export interface LocationContextValue {
  selectedLocationIds: string[];
  setSelectedLocationIds: (ids: string[]) => void;
  toggleLocationId: (id: string) => void;
  clearLocationFilter: () => void;
  locationTree: TenantLocationTree;
  filteredCIsByLocation: CIItem[];
  filteredCIIdSet: Set<string>;
  isLocationFilterActive: boolean;
  selectedLocationLabels: Array<{ id: string; label: string; fullPath: string }>;
}

const LocationContext = createContext<LocationContextValue | undefined>(undefined);

const LOCATION_STORAGE_PREFIX = "zenops:location:";

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const { cis, isLoaded, activeTenant } = useCMDB();
  const [selectedLocationIds, setSelectedLocationIdsState] = useState<string[]>([]);

  const hydratedTenantRef = useRef<string | null>(null);
  const consumedInitialUrlRef = useRef(false);

  const tenantStorageId = useMemo(
    () => resolveTenantId(activeTenant) || activeTenant.replace(/\s+/g, "_"),
    [activeTenant]
  );

  // Immediately clear location selection whenever active tenant changes
  useEffect(() => {
    hydratedTenantRef.current = null;
    setSelectedLocationIdsState([]);
  }, [activeTenant]);

  // Hydrate persisted per-tenant selection or URL ?location= param (strictly validated against tenant CIs)
  useEffect(() => {
    if (!isLoaded || hydratedTenantRef.current === activeTenant) return;
    if (typeof window === "undefined") return;

    const storageKey = `${LOCATION_STORAGE_PREFIX}${tenantStorageId}`;
    let nextIds: string[] = [];

    try {
      const storedRaw = localStorage.getItem(storageKey);
      if (storedRaw) {
        const parsed = JSON.parse(storedRaw);
        if (Array.isArray(parsed)) {
          nextIds = validateLocationIdsForTenant(
            parsed.filter((x): x is string => typeof x === "string"),
            cis
          );
        }
      }
    } catch {
      nextIds = [];
    }

    if (!consumedInitialUrlRef.current) {
      consumedInitialUrlRef.current = true;
      const params = new URLSearchParams(window.location.search);
      const locParam = params.get("location");
      if (locParam !== null) {
        const requested = locParam
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        nextIds = validateLocationIdsForTenant(requested, cis);
      }
    }

    hydratedTenantRef.current = activeTenant;
    setSelectedLocationIdsState(nextIds);
  }, [activeTenant, tenantStorageId, isLoaded, cis]);

  // Persist per-tenant selection and sync ?location= URL query param cleanly
  useEffect(() => {
    if (hydratedTenantRef.current !== activeTenant || typeof window === "undefined") {
      return;
    }

    const validIds = validateLocationIdsForTenant(selectedLocationIds, cis);
    const storageKey = `${LOCATION_STORAGE_PREFIX}${tenantStorageId}`;
    try {
      if (validIds.length > 0) {
        localStorage.setItem(storageKey, JSON.stringify(validIds));
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch {
      // ignore storage quota errors
    }

    const url = new URL(window.location.href);
    if (validIds.length > 0) {
      url.searchParams.set("location", validIds.join(","));
    } else {
      url.searchParams.delete("location");
    }
    window.history.replaceState({}, "", url.toString());
  }, [selectedLocationIds, activeTenant, tenantStorageId, cis]);

  const setSelectedLocationIds = useCallback(
    (ids: string[]) => {
      setSelectedLocationIdsState(validateLocationIdsForTenant(ids, cis));
    },
    [cis]
  );

  const toggleLocationId = useCallback(
    (id: string) => {
      setSelectedLocationIdsState((prev) => {
        const next = prev.includes(id)
          ? prev.filter((item) => item !== id)
          : [...prev, id];
        return validateLocationIdsForTenant(next, cis);
      });
    },
    [cis]
  );

  const clearLocationFilter = useCallback(() => {
    setSelectedLocationIdsState([]);
  }, []);

  const locationTree = useMemo(
    () => buildLocationHierarchyForCIs(cis, cis),
    [cis]
  );

  const validSelectedIds = useMemo(
    () => validateLocationIdsForTenant(selectedLocationIds, cis),
    [selectedLocationIds, cis]
  );

  const isLocationFilterActive = validSelectedIds.length > 0;

  const filteredCIsByLocation = useMemo(
    () =>
      isLocationFilterActive
        ? cis.filter((ci) => matchesLocationFilter(ci, validSelectedIds))
        : cis,
    [cis, validSelectedIds, isLocationFilterActive]
  );

  const filteredCIIdSet = useMemo(
    () => new Set(filteredCIsByLocation.map((ci) => ci.id)),
    [filteredCIsByLocation]
  );

  const selectedLocationLabels = useMemo(
    () =>
      validSelectedIds.map((id) => {
        if (id === "unassigned") {
          return { id, label: "Unassigned", fullPath: "Unassigned" };
        }
        const leaf = locationTree.leavesById.get(id);
        return {
          id,
          label: leaf?.name || id,
          fullPath: leaf?.fullPath || id,
        };
      }),
    [validSelectedIds, locationTree.leavesById]
  );

  const value = useMemo<LocationContextValue>(
    () => ({
      selectedLocationIds: validSelectedIds,
      setSelectedLocationIds,
      toggleLocationId,
      clearLocationFilter,
      locationTree,
      filteredCIsByLocation,
      filteredCIIdSet,
      isLocationFilterActive,
      selectedLocationLabels,
    }),
    [
      validSelectedIds,
      setSelectedLocationIds,
      toggleLocationId,
      clearLocationFilter,
      locationTree,
      filteredCIsByLocation,
      filteredCIIdSet,
      isLocationFilterActive,
      selectedLocationLabels,
    ]
  );

  return (
    <LocationContext.Provider value={value}>
      {children}
    </LocationContext.Provider>
  );
}

export function useLocationFilter(): LocationContextValue {
  const ctx = useContext(LocationContext);
  if (!ctx) {
    throw new Error("useLocationFilter must be used within a LocationProvider");
  }
  return ctx;
}
