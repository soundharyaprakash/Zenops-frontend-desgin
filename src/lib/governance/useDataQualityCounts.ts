"use client";

import { useMemo } from "react";
import { useCMDB } from "@/context/cmdb-context";
import { useLocationFilter } from "@/lib/location/location-context";
import {
  computeDataQualityCounts,
  DataQualityCounts,
  DEFAULT_BULK_CONFIDENCE_THRESHOLD,
} from "./dataQuality";

export interface UseDataQualityCountsOptions {
  viewScope?: "open" | "resolved";
  bulkThreshold?: number;
}

/**
 * Shared Data Quality counts hook backed directly by `useCMDB().dataQualityTasks`
 * and global location scope so KPI tiles, category chips, Open/Resolved toggle,
 * bulk apply counter, and the sidebar badge always compute identical numbers.
 */
export function useDataQualityCounts(
  options: UseDataQualityCountsOptions = {}
): DataQualityCounts {
  const { dataQualityTasks, cis } = useCMDB();
  const { filteredCIIdSet, isLocationFilterActive } = useLocationFilter();

  const viewScope = options.viewScope ?? "open";
  const bulkThreshold = options.bulkThreshold ?? DEFAULT_BULK_CONFIDENCE_THRESHOLD;

  return useMemo(
    () =>
      computeDataQualityCounts(dataQualityTasks, {
        viewScope,
        isLocationFilterActive,
        filteredCIIdSet,
        bulkThreshold,
        cis,
      }),
    [dataQualityTasks, viewScope, isLocationFilterActive, filteredCIIdSet, bulkThreshold, cis]
  );
}
