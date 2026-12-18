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
import { usePathname } from "next/navigation";
import { CIItem, CILocation } from "@/types/cmdb";
import { useCMDB } from "@/context/cmdb-context";
import { resolveTenantId } from "../attestation/selectors";
import { safeGetJson, safeRemoveItem, safeSetJson } from "../storage";
import {
  buildMasterLocationTree,
  getLocationFullPath,
  MasterLocationTree,
  matchesLocationFilter,
  validateLocationIdsForTenant,
} from "@/lib/cmdb/locations";

export interface LocationContextValue {
  selectedLocationIds: string[];
  setSelectedLocationIds: (ids: string[]) => void;
  toggleLocationId: (id: string) => void;
  clearLocationFilter: () => void;
  locationTree: MasterLocationTree;
  locationsById: Map<string, CILocation>;
  filteredCIsByLocation: CIItem[];
  filteredCIIdSet: Set<string>;
  isLocationFilterActive: boolean;
  selectedLocationLabels: Array<{ id: string; label: string; fullPath: string }>;
}

export const LocationContext = createContext<LocationContextValue | undefined>(undefined);

const LOCATION_STORAGE_PREFIX = "zenops_location_";
const LEGACY_LOCATION_STORAGE_PREFIX = "zenops:location:";

function migrateLegacyLocationStorageForTenant(
  tenantSlug: string,
  tenantId: string
): void {
  if (typeof window === "undefined") return;
  const newKey = `${LOCATION_STORAGE_PREFIX}${tenantSlug}`;
  const legacyCandidates = [
    `${LEGACY_LOCATION_STORAGE_PREFIX}${tenantId}`,
    `${LEGACY_LOCATION_STORAGE_PREFIX}${tenantSlug}`,
  ];

  for (const legacyKey of legacyCandidates) {
    const legacyVal = safeGetJson<string[] | null>(legacyKey, null, (p): p is string[] =>
      Array.isArray(p)
    );
    if (legacyVal && legacyVal.length > 0) {
      const existingNew = safeGetJson<string[] | null>(newKey, null);
      if (!existingNew) {
        safeSetJson(
          newKey,
          legacyVal.filter((x): x is string => typeof x === "string")
        );
      }
    }
    safeRemoveItem(legacyKey);
  }
}

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const { cis, locations, isLoaded, activeTenant } = useCMDB();
  const pathname = usePathname();
  const [selectedLocationIds, setSelectedLocationIdsState] = useState<string[]>([]);

  const [hydratedTenant, setHydratedTenant] = useState<string | null>(null);
  const hydratedTenantRef = useRef<string | null>(null);
  const lastPathnameRef = useRef<string | null>(pathname);
  const consumedInitialUrlRef = useRef(false);

  const tenantStorageSlug = useMemo(
    () => activeTenant.replace(/\s+/g, "_"),
    [activeTenant]
  );
  const resolvedTenantId = useMemo(
    () => resolveTenantId(activeTenant) || tenantStorageSlug,
    [activeTenant, tenantStorageSlug]
  );

  // Immediately clear location selection whenever active tenant changes
  useEffect(() => {
    hydratedTenantRef.current = null;
    setHydratedTenant(null);
    setSelectedLocationIdsState([]);
  }, [activeTenant]);

  // One-time cleanup/migration of any leftover legacy `zenops:location:*` keys on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    migrateLegacyLocationStorageForTenant("ZenDev_Software_Technologies", "CMP_1001_ZENDEV");
    migrateLegacyLocationStorageForTenant("Choose_My_Career", "CMP_1009_CHOOSECY");
    migrateLegacyLocationStorageForTenant("SpaceZen_LLC", "CMP_1015_SPACEZEN");
  }, []);

  // Sync inbound ?location= param on initial hydration, route navigation (e.g. /settings/locations -> /cis?location=...), and browser popstate
  useEffect(() => {
    if (!isLoaded || typeof window === "undefined") {
      hydratedTenantRef.current = null;
      return;
    }

    const readUrlLocations = () => {
      const params = new URLSearchParams(window.location.search);
      const locParam = params.get("location");
      if (locParam === null) return null;
      const requested = locParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      return validateLocationIdsForTenant(requested, cis, locations);
    };

    if (hydratedTenant !== activeTenant) {
      hydratedTenantRef.current = null;
      migrateLegacyLocationStorageForTenant(tenantStorageSlug, resolvedTenantId);
      const storageKey = `${LOCATION_STORAGE_PREFIX}${tenantStorageSlug}`;
      let nextIds: string[] = [];

      const parsed = safeGetJson<unknown[]>(storageKey, [], (p): p is unknown[] =>
        Array.isArray(p)
      );
      if (parsed.length > 0) {
        nextIds = validateLocationIdsForTenant(
          parsed.filter((x): x is string => typeof x === "string"),
          cis,
          locations
        );
      }

      if (!consumedInitialUrlRef.current) {
        consumedInitialUrlRef.current = true;
        const urlIds = readUrlLocations();
        if (urlIds !== null) {
          nextIds = urlIds;
        }
      }

      lastPathnameRef.current = pathname;
      setSelectedLocationIdsState(nextIds);
      setHydratedTenant(activeTenant);
      return;
    }

    hydratedTenantRef.current = activeTenant;

    if (lastPathnameRef.current !== pathname) {
      lastPathnameRef.current = pathname;
      const urlIds = readUrlLocations();
      if (urlIds !== null) {
        setSelectedLocationIdsState(urlIds);
      }
    }
  }, [activeTenant, hydratedTenant, tenantStorageSlug, resolvedTenantId, isLoaded, cis, locations, pathname]);

  useEffect(() => {
    if (typeof window === "undefined" || !isLoaded) return;
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const locParam = params.get("location");
      if (locParam !== null) {
        const requested = locParam
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        setSelectedLocationIdsState(
          validateLocationIdsForTenant(requested, cis, locations)
        );
      } else {
        setSelectedLocationIdsState([]);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [isLoaded, cis, locations]);

  // Persist per-tenant selection and sync ?location= URL query param cleanly
  useEffect(() => {
    if (
      !isLoaded ||
      hydratedTenant !== activeTenant ||
      hydratedTenantRef.current !== activeTenant ||
      typeof window === "undefined"
    ) {
      return;
    }

    const validIds = validateLocationIdsForTenant(selectedLocationIds, cis, locations);
    const storageKey = `${LOCATION_STORAGE_PREFIX}${tenantStorageSlug}`;
    if (validIds.length > 0) {
      safeSetJson(storageKey, validIds);
    } else {
      safeRemoveItem(storageKey);
    }

    const url = new URL(window.location.href);
    if (validIds.length > 0) {
      url.searchParams.set("location", validIds.join(","));
    } else {
      url.searchParams.delete("location");
    }
    window.history.replaceState({}, "", url.toString());
  }, [selectedLocationIds, activeTenant, hydratedTenant, isLoaded, tenantStorageSlug, cis, locations]);

  const setSelectedLocationIds = useCallback(
    (ids: string[]) => {
      setSelectedLocationIdsState(validateLocationIdsForTenant(ids, cis, locations));
    },
    [cis, locations]
  );

  const toggleLocationId = useCallback(
    (id: string) => {
      setSelectedLocationIdsState((prev) => {
        const next = prev.includes(id)
          ? prev.filter((item) => item !== id)
          : [...prev, id];
        return validateLocationIdsForTenant(next, cis, locations);
      });
    },
    [cis, locations]
  );

  const clearLocationFilter = useCallback(() => {
    setSelectedLocationIdsState([]);
  }, []);

  const locationTree = useMemo(
    () => buildMasterLocationTree(locations, cis),
    [locations, cis]
  );

  const validSelectedIds = useMemo(
    () => validateLocationIdsForTenant(selectedLocationIds, cis, locations),
    [selectedLocationIds, cis, locations]
  );

  const isLocationFilterActive = validSelectedIds.length > 0;

  const filteredCIsByLocation = useMemo(
    () =>
      isLocationFilterActive
        ? cis.filter((ci) =>
            matchesLocationFilter(
              ci,
              validSelectedIds,
              locationTree.byId,
              locationTree.descendantsById
            )
          )
        : cis,
    [cis, validSelectedIds, isLocationFilterActive, locationTree.byId, locationTree.descendantsById]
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
        const loc = locationTree.byId.get(id);
        return {
          id,
          label: loc?.name || id,
          fullPath: loc ? getLocationFullPath(loc, loc.name, locationTree.byId) : id,
        };
      }),
    [validSelectedIds, locationTree.byId]
  );

  const value = useMemo<LocationContextValue>(
    () => ({
      selectedLocationIds: validSelectedIds,
      setSelectedLocationIds,
      toggleLocationId,
      clearLocationFilter,
      locationTree,
      locationsById: locationTree.byId,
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
