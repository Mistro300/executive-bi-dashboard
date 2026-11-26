"use client";

import React, { createContext, useCallback, useContext, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  COMPARISON_MODES,
  GRANULARITIES,
  PLANS,
  REGIONS,
  SEGMENTS,
  type ComparisonMode,
  type Granularity,
  type Plan,
  type Region,
  type Segment,
} from "@novacloud/shared-contracts";
import type { GlobalFilterState } from "@/services/api-client";

export const DEFAULT_FILTERS: GlobalFilterState = {
  from: "2025-12",
  to: "2026-11",
  compare: "target",
  granularity: "month",
  regions: [],
  segments: [],
  plans: [],
};

function parseCsvEnum<T extends string>(
  raw: string | null,
  allowed: readonly T[]
): T[] {
  if (!raw) return [];
  const set = new Set<string>(allowed);
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((v) => v.trim())
        .filter((v): v is T => set.has(v))
    )
  ).sort() as T[];
}

export interface ActiveFilterChip {
  id: string;
  dimension: "region" | "segment" | "plan" | "date";
  value: string;
  label: string;
}

interface FilterContextValue {
  filters: GlobalFilterState;
  queryString: string;
  activeChips: ActiveFilterChip[];
  hasCustomFilters: boolean;
  updateFilters: (patch: Partial<GlobalFilterState>) => void;
  toggleDimensionValue: (
    dim: "regions" | "segments" | "plans",
    value: string
  ) => void;
  setDateRange: (from: string, to: string) => void;
  resetAllFilters: () => void;
  navigateWithFilters: (
    targetPath: string,
    extraParams?: Record<string, string | undefined>
  ) => void;
}

const FilterContext = createContext<FilterContextValue | null>(null);

export function GlobalFilterProvider({ children }: { children: React.ReactNode }) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const filters = useMemo<GlobalFilterState>(() => {
    const rawFrom = searchParams.get("from");
    const rawTo = searchParams.get("to");
    const ymRegex = /^\d{4}-(0[1-9]|1[0-2])$/;

    let from = rawFrom && ymRegex.test(rawFrom) ? rawFrom : DEFAULT_FILTERS.from;
    let to = rawTo && ymRegex.test(rawTo) ? rawTo : DEFAULT_FILTERS.to;
    if (from > to) {
      const tmp = from;
      from = to;
      to = tmp;
    }

    const rawCompare = searchParams.get("compare");
    const compare: ComparisonMode =
      rawCompare && (COMPARISON_MODES as readonly string[]).includes(rawCompare)
        ? (rawCompare as ComparisonMode)
        : DEFAULT_FILTERS.compare;

    const rawGran = searchParams.get("granularity");
    const granularity: Granularity =
      rawGran && (GRANULARITIES as readonly string[]).includes(rawGran)
        ? (rawGran as Granularity)
        : DEFAULT_FILTERS.granularity;

    return {
      from,
      to,
      compare,
      granularity,
      regions: parseCsvEnum<Region>(searchParams.get("regions"), REGIONS),
      segments: parseCsvEnum<Segment>(searchParams.get("segments"), SEGMENTS),
      plans: parseCsvEnum<Plan>(searchParams.get("plans"), PLANS),
    };
  }, [searchParams]);

  const buildUrlSearchParams = useCallback(
    (next: GlobalFilterState, preserveExtras = true): URLSearchParams => {
      const usp = preserveExtras
        ? new URLSearchParams(searchParams.toString())
        : new URLSearchParams();

      usp.set("from", next.from);
      usp.set("to", next.to);
      usp.set("compare", next.compare);
      usp.set("granularity", next.granularity);

      if (next.regions.length > 0) usp.set("regions", [...next.regions].sort().join(","));
      else usp.delete("regions");

      if (next.segments.length > 0) usp.set("segments", [...next.segments].sort().join(","));
      else usp.delete("segments");

      if (next.plans.length > 0) usp.set("plans", [...next.plans].sort().join(","));
      else usp.delete("plans");

      return usp;
    },
    [searchParams]
  );

  const updateFilters = useCallback(
    (patch: Partial<GlobalFilterState>) => {
      const next: GlobalFilterState = {
        ...filters,
        ...patch,
      };
      if (next.from > next.to) {
        next.to = next.from;
      }
      const usp = buildUrlSearchParams(next, true);
      router.replace(`${pathname}?${usp.toString()}`, { scroll: false });
    },
    [filters, buildUrlSearchParams, pathname, router]
  );

  const toggleDimensionValue = useCallback(
    (dim: "regions" | "segments" | "plans", value: string) => {
      const current = filters[dim] as string[];
      const nextArr = current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value].sort();
      updateFilters({ [dim]: nextArr } as Partial<GlobalFilterState>);
    },
    [filters, updateFilters]
  );

  const setDateRange = useCallback(
    (from: string, to: string) => {
      updateFilters({ from, to });
    },
    [updateFilters]
  );

  const resetAllFilters = useCallback(() => {
    const usp = buildUrlSearchParams(DEFAULT_FILTERS, false);
    router.replace(`${pathname}?${usp.toString()}`, { scroll: false });
  }, [buildUrlSearchParams, pathname, router]);

  const navigateWithFilters = useCallback(
    (targetPath: string, extraParams?: Record<string, string | undefined>) => {
      const usp = buildUrlSearchParams(filters, false);
      if (extraParams) {
        for (const [k, v] of Object.entries(extraParams)) {
          if (v) usp.set(k, v);
        }
      }
      router.push(`${targetPath}?${usp.toString()}`);
    },
    [buildUrlSearchParams, filters, router]
  );

  const activeChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = [];
    if (filters.from !== DEFAULT_FILTERS.from || filters.to !== DEFAULT_FILTERS.to) {
      chips.push({
        id: "date",
        dimension: "date",
        value: `${filters.from}..${filters.to}`,
        label: `${filters.from} → ${filters.to}`,
      });
    }
    for (const r of filters.regions) {
      chips.push({ id: `region:${r}`, dimension: "region", value: r, label: r });
    }
    for (const s of filters.segments) {
      chips.push({ id: `segment:${s}`, dimension: "segment", value: s, label: s });
    }
    for (const p of filters.plans) {
      chips.push({ id: `plan:${p}`, dimension: "plan", value: p, label: p });
    }
    return chips;
  }, [filters]);

  const queryString = useMemo(
    () => buildUrlSearchParams(filters, false).toString(),
    [buildUrlSearchParams, filters]
  );

  return (
    <FilterContext.Provider
      value={{
        filters,
        queryString,
        activeChips,
        hasCustomFilters:
          activeChips.length > 0 ||
          filters.compare !== DEFAULT_FILTERS.compare ||
          filters.granularity !== DEFAULT_FILTERS.granularity,
        updateFilters,
        toggleDimensionValue,
        setDateRange,
        resetAllFilters,
        navigateWithFilters,
      }}
    >
      {children}
    </FilterContext.Provider>
  );
}

export function useGlobalFilters() {
  const ctx = useContext(FilterContext);
  if (!ctx) throw new Error("useGlobalFilters must be used inside GlobalFilterProvider");
  return ctx;
}
