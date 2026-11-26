"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Calendar,
  Check,
  ChevronDown,
  Download,
  Filter,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  PLANS,
  REGIONS,
  SEGMENTS,
  type ComparisonMode,
  type Granularity,
} from "@novacloud/shared-contracts";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import { DEFAULT_FILTERS, useGlobalFilters } from "@/features/filters/filter-context";
import { biApi } from "@/services/api-client";

function generateMonthRange(minMonth: string, maxMonth: string): string[] {
  const result: string[] = [];
  const [sy, sm] = minMonth.split("-").map(Number);
  const [ey, em] = maxMonth.split("-").map(Number);
  if (!sy || !sm || !ey || !em) return result;
  let y = sy;
  let m = sm;
  while (y < ey || (y === ey && m <= em)) {
    result.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return result;
}

interface MultiSelectDropdownProps {
  label: string;
  options: readonly string[];
  selected: readonly string[];
  countsByOption: Record<string, number>;
  allLabel: string;
  selectedLabel: string;
  onToggle: (val: string) => void;
}

function MultiSelectDropdown({
  label,
  options,
  selected,
  countsByOption,
  allLabel,
  selectedLabel,
  onToggle,
}: MultiSelectDropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const summary =
    selected.length === 0
      ? allLabel
      : selected.length === 1
        ? selected[0]
        : `${selected.length} ${selectedLabel}`;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors ${
          selected.length > 0
            ? "border-semantic-actual bg-semantic-actual-soft font-medium text-ink-primary"
            : "border-border bg-surface text-ink-primary hover:bg-subtle"
        }`}
      >
        <span className="text-ink-secondary">{label}:</span>
        <span className="max-w-[100px] truncate font-medium">{summary}</span>
        <ChevronDown className="h-3.5 w-3.5 text-ink-secondary" />
      </button>

      {open && (
        <div className="absolute start-0 top-full z-50 mt-1.5 min-w-[210px] rounded-lg border border-border bg-surface p-1.5 shadow-drawer">
          {options.map((opt) => {
            const isChecked = selected.includes(opt);
            const count = countsByOption[opt] ?? 0;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => onToggle(opt)}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-start text-xs transition-colors hover:bg-subtle"
              >
                <span className="flex items-center gap-2">
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded border ${
                      isChecked
                        ? "border-action bg-action text-action-foreground"
                        : "border-border bg-surface"
                    }`}
                  >
                    {isChecked && <Check className="h-3 w-3" />}
                  </span>
                  <span className="font-medium text-ink-primary">{opt}</span>
                </span>
                <span className="tabular-nums text-[11px] text-ink-secondary">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function GlobalFilterBar() {
  const { t } = useThemeLocale();
  const {
    filters,
    activeChips,
    hasCustomFilters,
    updateFilters,
    toggleDimensionValue,
    setDateRange,
    resetAllFilters,
  } = useGlobalFilters();

  const [exportOpen, setExportOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const dateRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  const { data: meta } = useQuery({
    queryKey: ["filters-options"],
    queryFn: ({ signal }) => biApi.getFilterOptions(signal),
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (dateRef.current && !dateRef.current.contains(e.target as Node)) {
        setDateOpen(false);
      }
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const allMonths = useMemo(
    () =>
      generateMonthRange(meta?.min_month ?? "2023-12", meta?.max_month ?? "2026-11"),
    [meta?.min_month, meta?.max_month]
  );

  // Cascading live account counts per dimension option
  const cascadingCounts = useMemo(() => {
    const matrix = meta?.cascading_matrix ?? [];
    const regionCounts: Record<string, number> = {};
    const segmentCounts: Record<string, number> = {};
    const planCounts: Record<string, number> = {};

    for (const row of matrix) {
      const matchSeg =
        filters.segments.length === 0 || filters.segments.includes(row.segment);
      const matchPlan =
        filters.plans.length === 0 || filters.plans.includes(row.plan);
      const matchReg =
        filters.regions.length === 0 || filters.regions.includes(row.region);

      if (matchSeg && matchPlan) {
        regionCounts[row.region] = (regionCounts[row.region] ?? 0) + row.account_count;
      }
      if (matchReg && matchPlan) {
        segmentCounts[row.segment] = (segmentCounts[row.segment] ?? 0) + row.account_count;
      }
      if (matchReg && matchSeg) {
        planCounts[row.plan] = (planCounts[row.plan] ?? 0) + row.account_count;
      }
    }
    return { regionCounts, segmentCounts, planCounts };
  }, [meta?.cascading_matrix, filters.regions, filters.segments, filters.plans]);

  const maxM = meta?.max_month ?? "2026-11";
  const presets = useMemo(() => {
    const [yr, mo] = maxM.split("-").map(Number);
    const qStartMo = Math.floor(((mo ?? 11) - 1) / 3) * 3 + 1;
    const thisQuarterFrom = `${yr}-${String(qStartMo).padStart(2, "0")}`;
    const ytdFrom = `${yr}-01`;
    const last12Idx = Math.max(0, allMonths.length - 12);
    const last12From = allMonths[last12Idx] ?? "2025-12";

    return [
      { id: "this_month", label: t.filters.thisMonth, from: maxM, to: maxM },
      { id: "this_quarter", label: t.filters.thisQuarter, from: thisQuarterFrom, to: maxM },
      { id: "ytd", label: t.filters.ytd, from: ytdFrom, to: maxM },
      { id: "last_12m", label: t.filters.last12m, from: last12From, to: maxM },
    ];
  }, [maxM, allMonths, t.filters]);

  const compareModes: Array<{ value: ComparisonMode; label: string }> = [
    { value: "target", label: t.filters.compareTarget },
    { value: "prev_period", label: t.filters.comparePrev },
    { value: "yoy", label: t.filters.compareYoy },
  ];

  const granularities: Array<{ value: Granularity; label: string }> = [
    { value: "month", label: t.filters.monthly },
    { value: "quarter", label: t.filters.quarterly },
  ];

  const renderControls = () => (
    <div className="flex flex-wrap items-center gap-2">
      {/* Date Range Picker with Executive Presets */}
      <div ref={dateRef} className="relative">
        <button
          type="button"
          onClick={() => setDateOpen((o) => !o)}
          className="flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-ink-primary transition-colors hover:bg-subtle"
        >
          <Calendar className="h-3.5 w-3.5 text-ink-secondary" />
          <span className="font-mono-date">
            {filters.from} → {filters.to}
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-ink-secondary" />
        </button>

        {dateOpen && (
          <div className="absolute start-0 top-full z-50 mt-1.5 w-[290px] rounded-lg border border-border bg-surface p-3 shadow-drawer">
            <div className="mb-2 grid grid-cols-2 gap-1.5">
              {presets.map((p) => {
                const active = filters.from === p.from && filters.to === p.to;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setDateRange(p.from, p.to);
                      setDateOpen(false);
                    }}
                    className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "border-action bg-action text-action-foreground"
                        : "border-border bg-subtle/50 text-ink-primary hover:bg-subtle"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-2 border-t border-border pt-2">
              <div className="mb-1.5 text-[11px] font-medium text-ink-secondary">
                {t.filters.custom} (YYYY-MM)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-[11px] text-ink-secondary">
                  <span>{t.filters.from}</span>
                  <select
                    value={filters.from}
                    onChange={(e) => setDateRange(e.target.value, filters.to)}
                    className="font-mono-date h-8 rounded-md border border-border bg-surface px-2 text-xs text-ink-primary"
                  >
                    {allMonths.map((ym) => (
                      <option key={ym} value={ym}>
                        {ym}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-ink-secondary">
                  <span>{t.filters.to}</span>
                  <select
                    value={filters.to}
                    onChange={(e) => setDateRange(filters.from, e.target.value)}
                    className="font-mono-date h-8 rounded-md border border-border bg-surface px-2 text-xs text-ink-primary"
                  >
                    {allMonths
                      .filter((ym) => ym >= filters.from)
                      .map((ym) => (
                        <option key={ym} value={ym}>
                          {ym}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Comparison Mode Segmented Control */}
      <div
        role="group"
        aria-label={t.filters.compare}
        className="flex h-8 items-center rounded-md border border-border bg-subtle/70 p-0.5"
      >
        {compareModes.map((m) => {
          const active = filters.compare === m.value;
          return (
            <button
              key={m.value}
              type="button"
              onClick={() => updateFilters({ compare: m.value })}
              className={`h-7 rounded px-2.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-surface text-ink-primary shadow-sm"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Granularity Toggle */}
      <div
        role="group"
        aria-label={t.filters.granularity}
        className="flex h-8 items-center rounded-md border border-border bg-subtle/70 p-0.5"
      >
        {granularities.map((g) => {
          const active = filters.granularity === g.value;
          return (
            <button
              key={g.value}
              type="button"
              onClick={() => updateFilters({ granularity: g.value })}
              className={`h-7 rounded px-2.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-surface text-ink-primary shadow-sm"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              {g.label}
            </button>
          );
        })}
      </div>

      {/* Cascading Multi-Select Dimension Filters */}
      <MultiSelectDropdown
        label={t.filters.region}
        options={REGIONS}
        selected={filters.regions}
        countsByOption={cascadingCounts.regionCounts}
        allLabel={t.filters.all}
        selectedLabel={t.filters.selected}
        onToggle={(v) => toggleDimensionValue("regions", v)}
      />

      <MultiSelectDropdown
        label={t.filters.segment}
        options={SEGMENTS}
        selected={filters.segments}
        countsByOption={cascadingCounts.segmentCounts}
        allLabel={t.filters.all}
        selectedLabel={t.filters.selected}
        onToggle={(v) => toggleDimensionValue("segments", v)}
      />

      <MultiSelectDropdown
        label={t.filters.plan}
        options={PLANS}
        selected={filters.plans}
        countsByOption={cascadingCounts.planCounts}
        allLabel={t.filters.all}
        selectedLabel={t.filters.selected}
        onToggle={(v) => toggleDimensionValue("plans", v)}
      />
    </div>
  );

  return (
    <>
      {/* Print-only executive filter context banner */}
      <div
        data-role="print-filter-summary"
        className="hidden flex-wrap items-center justify-between gap-2 text-xs text-ink-primary"
      >
        <strong>{t.brand} — Executive Report</strong>
        <span className="font-mono-date">
          {filters.from} → {filters.to} | Compare: {filters.compare} | Granularity:{" "}
          {filters.granularity}
          {filters.regions.length ? ` | Regions: ${filters.regions.join(",")}` : ""}
          {filters.segments.length ? ` | Segments: ${filters.segments.join(",")}` : ""}
          {filters.plans.length ? ` | Plans: ${filters.plans.join(",")}` : ""}
        </span>
      </div>

      {/* Sticky Global Filter Bar */}
      <div
        data-role="filter-controls"
        className="sticky top-header z-30 border-b border-border bg-canvas/95 backdrop-blur supports-[backdrop-filter]:bg-canvas/85"
      >
        <div className="mx-auto max-w-[1440px] px-4 py-2.5 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            {/* Desktop Controls (>= lg) */}
            <div className="hidden lg:block">{renderControls()}</div>

            {/* Tablet/Mobile Filter Drawer Trigger (< lg) */}
            <div className="flex items-center gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-ink-primary"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>{t.filters.openFilters}</span>
                {activeChips.length > 0 && (
                  <span className="rounded-full bg-action px-1.5 text-[10px] text-action-foreground">
                    {activeChips.length}
                  </span>
                )}
              </button>
              <span className="font-mono-date text-xs text-ink-secondary">
                {filters.from} → {filters.to}
              </span>
            </div>

            {/* Export Action Menu */}
            <div ref={exportRef} data-role="export-menu" className="relative shrink-0">
              <button
                type="button"
                onClick={() => setExportOpen((o) => !o)}
                className="flex h-8 items-center gap-1.5 rounded-md bg-action px-3 text-xs font-medium text-action-foreground transition-opacity hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t.filters.export}</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {exportOpen && (
                <div className="absolute end-0 top-full z-50 mt-1.5 w-52 rounded-lg border border-border bg-surface p-1.5 shadow-drawer">
                  <a
                    href={biApi.buildExportCsvUrl(filters, "accounts")}
                    download
                    onClick={() => setExportOpen(false)}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium text-ink-primary transition-colors hover:bg-subtle"
                  >
                    <Download className="h-3.5 w-3.5 text-ink-secondary" />
                    <span>{t.filters.exportCsv}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      window.print();
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium text-ink-primary transition-colors hover:bg-subtle"
                  >
                    <Printer className="h-3.5 w-3.5 text-ink-secondary" />
                    <span>{t.filters.printReport}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Active Filter & Cross-Filter Chips Row */}
          {hasCustomFilters && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2">
              <span className="flex items-center gap-1 text-[11px] font-medium text-ink-secondary">
                <Filter className="h-3 w-3" />
                {t.filters.activeFilters}:
              </span>

              {activeChips.map((chip) => (
                <span
                  key={chip.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-semantic-actual/30 bg-semantic-actual-soft px-2.5 py-0.5 text-[11px] font-medium text-ink-primary"
                >
                  <span className={chip.dimension === "date" ? "font-mono-date" : ""}>
                    {chip.label}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${chip.label}`}
                    onClick={() => {
                      if (chip.dimension === "date") {
                        setDateRange(DEFAULT_FILTERS.from, DEFAULT_FILTERS.to);
                      } else if (chip.dimension === "region") {
                        toggleDimensionValue("regions", chip.value);
                      } else if (chip.dimension === "segment") {
                        toggleDimensionValue("segments", chip.value);
                      } else if (chip.dimension === "plan") {
                        toggleDimensionValue("plans", chip.value);
                      }
                    }}
                    className="rounded-full p-0.5 text-ink-secondary hover:bg-surface hover:text-ink-primary"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}

              <button
                type="button"
                onClick={resetAllFilters}
                className="ms-auto inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink-primary"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t.filters.resetAll}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tablet/Mobile Slide-Over Filter Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 lg:hidden">
          <div className="flex h-full w-full max-w-sm flex-col bg-surface p-5 shadow-drawer">
            <div className="mb-4 flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-sm font-semibold text-ink-primary">
                {t.filters.title}
              </h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-md p-1 text-ink-secondary hover:bg-subtle hover:text-ink-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderControls()}</div>
            <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-medium text-ink-secondary hover:text-ink-primary"
              >
                {t.filters.resetAll}
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-md bg-action px-4 py-1.5 text-xs font-medium text-action-foreground"
              >
                {t.filters.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
