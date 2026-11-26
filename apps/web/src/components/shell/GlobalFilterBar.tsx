"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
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
import { SolarIcon } from "@/components/icons/SolarIcon";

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

interface PillMultiSelectProps {
  label: string;
  options: readonly string[];
  selected: readonly string[];
  countsByOption: Record<string, number>;
  allLabel: string;
  selectedLabel: string;
  onToggle: (val: string) => void;
}

function PillMultiSelect({
  label,
  options,
  selected,
  countsByOption,
  allLabel,
  selectedLabel,
  onToggle,
}: PillMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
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
        className={`flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs transition-all ${
          selected.length > 0
            ? "border-semantic-actual/60 bg-semantic-actual-soft font-semibold text-ink-primary shadow-[0_0_12px_rgba(56,189,248,0.16)]"
            : "border-border bg-surface text-ink-primary hover:border-border-strong hover:bg-surface-elevated"
        }`}
      >
        <span className="text-ink-secondary">{label}:</span>
        <span className="max-w-[100px] truncate font-semibold">{summary}</span>
        <SolarIcon name="alt-arrow-down" className="h-3.5 w-3.5 text-ink-secondary" />
      </button>

      {open && (
        <div className="absolute start-0 top-full z-50 mt-2 min-w-[220px] rounded-2xl border border-border bg-surface p-1.5 shadow-drawer backdrop-blur-md">
          {options.map((opt) => {
            const isChecked = selected.includes(opt);
            const count = countsByOption[opt] ?? 0;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => onToggle(opt)}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-start text-xs transition-colors hover:bg-subtle/80"
              >
                <span className="flex items-center gap-2">
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-md border transition-colors ${
                      isChecked
                        ? "border-semantic-positive bg-semantic-positive text-white"
                        : "border-border-strong bg-transparent"
                    }`}
                  >
                    {isChecked && (
                      <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none">
                        <path
                          d="M2.5 6.2L4.9 8.6L9.5 3.6"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </span>
                  <span className="font-medium text-ink-primary">{opt}</span>
                </span>
                <span className="font-numeric text-[11px] text-ink-secondary">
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
  const pathname = usePathname();
  const { theme, locale, t, toggleTheme, toggleLocale } = useThemeLocale();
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
  const [compareOpen, setCompareOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const dateRef = useRef<HTMLDivElement>(null);
  const compareRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  const { data: meta } = useQuery({
    queryKey: ["filters-options"],
    queryFn: ({ signal }) => biApi.getFilterOptions(signal),
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (dateRef.current && !dateRef.current.contains(e.target as Node)) setDateOpen(false);
      if (compareRef.current && !compareRef.current.contains(e.target as Node)) setCompareOpen(false);
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) setExportOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const cleanPath = pathname.replace(/\/+$/, "") || "/";
  const pageTitle =
    cleanPath === "/revenue"
      ? t.nav.revenue
      : cleanPath === "/churn"
        ? t.nav.churn
        : cleanPath === "/accounts"
          ? t.nav.accounts
          : t.nav.overview;

  const allMonths = useMemo(
    () => generateMonthRange(meta?.min_month ?? "2023-12", meta?.max_month ?? "2026-11"),
    [meta?.min_month, meta?.max_month]
  );

  const cascadingCounts = useMemo(() => {
    const matrix = meta?.cascading_matrix ?? [];
    const regionCounts: Record<string, number> = {};
    const segmentCounts: Record<string, number> = {};
    const planCounts: Record<string, number> = {};

    for (const row of matrix) {
      const matchSeg = filters.segments.length === 0 || filters.segments.includes(row.segment);
      const matchPlan = filters.plans.length === 0 || filters.plans.includes(row.plan);
      const matchReg = filters.regions.length === 0 || filters.regions.includes(row.region);

      if (matchSeg && matchPlan) regionCounts[row.region] = (regionCounts[row.region] ?? 0) + row.account_count;
      if (matchReg && matchPlan) segmentCounts[row.segment] = (segmentCounts[row.segment] ?? 0) + row.account_count;
      if (matchReg && matchSeg) planCounts[row.plan] = (planCounts[row.plan] ?? 0) + row.account_count;
    }
    return { regionCounts, segmentCounts, planCounts };
  }, [meta?.cascading_matrix, filters.regions, filters.segments, filters.plans]);

  const maxM = meta?.max_month ?? "2026-11";
  const presets = useMemo(() => {
    const [yr, mo] = maxM.split("-").map(Number);
    const qStartMo = Math.floor(((mo ?? 11) - 1) / 3) * 3 + 1;
    const thisQuarterFrom = `${yr}-${String(qStartMo).padStart(2, "0")}`;
    const ytdFrom = `${yr}-01`;
    const last12From = allMonths[Math.max(0, allMonths.length - 12)] ?? "2025-12";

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

  const activeCompareLabel =
    compareModes.find((m) => m.value === filters.compare)?.label ?? t.filters.compareTarget;

  const granularities: Array<{ value: Granularity; label: string }> = [
    { value: "month", label: t.filters.monthly },
    { value: "quarter", label: t.filters.quarterly },
  ];

  const renderPillFilters = () => (
    <div className="flex flex-wrap items-center gap-2">
      {/* Date Range Pill */}
      <div ref={dateRef} className="relative">
        <button
          type="button"
          onClick={() => setDateOpen((o) => !o)}
          className="flex h-9 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink-primary transition-colors hover:border-border-strong hover:bg-surface-elevated"
        >
          <SolarIcon name="calendar" className="h-4 w-4 text-semantic-actual" />
          <span className="font-mono-date">
            {filters.from} → {filters.to}
          </span>
          <SolarIcon name="alt-arrow-down" className="h-3.5 w-3.5 text-ink-secondary" />
        </button>

        {dateOpen && (
          <div className="absolute start-0 top-full z-50 mt-2 w-[300px] rounded-2xl border border-border bg-surface p-3.5 shadow-drawer">
            <div className="mb-2.5 grid grid-cols-2 gap-1.5">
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
                    className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition-all ${
                      active
                        ? "border-semantic-positive/50 bg-semantic-positive-soft text-semantic-positive"
                        : "border-border bg-subtle/50 text-ink-primary hover:bg-subtle"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            <div className="border-t border-border pt-2.5">
              <div className="mb-1.5 text-[11px] font-medium text-ink-secondary">
                {t.filters.custom} (YYYY-MM)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-[11px] text-ink-secondary">
                  <span>{t.filters.from}</span>
                  <select
                    value={filters.from}
                    onChange={(e) => setDateRange(e.target.value, filters.to)}
                    className="font-mono-date h-8 rounded-lg border border-border bg-subtle/60 px-2 text-xs text-ink-primary"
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
                    className="font-mono-date h-8 rounded-lg border border-border bg-subtle/60 px-2 text-xs text-ink-primary"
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

      {/* Comparison Mode Pill Dropdown */}
      <div ref={compareRef} className="relative">
        <button
          type="button"
          onClick={() => setCompareOpen((o) => !o)}
          className="flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink-primary transition-colors hover:border-border-strong hover:bg-surface-elevated"
        >
          <span>{activeCompareLabel}</span>
          <SolarIcon name="alt-arrow-down" className="h-3.5 w-3.5 text-ink-secondary" />
        </button>

        {compareOpen && (
          <div className="absolute start-0 top-full z-50 mt-2 w-44 rounded-2xl border border-border bg-surface p-1.5 shadow-drawer">
            {compareModes.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => {
                  updateFilters({ compare: m.value });
                  setCompareOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-start text-xs font-medium transition-colors ${
                  filters.compare === m.value
                    ? "bg-semantic-positive-soft font-semibold text-semantic-positive"
                    : "text-ink-primary hover:bg-subtle/80"
                }`}
              >
                <span>{m.label}</span>
                {filters.compare === m.value && (
                  <SolarIcon name="check-circle" className="h-4 w-4" />
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Granularity Toggle Pill */}
      <div
        role="group"
        aria-label={t.filters.granularity}
        className="flex h-9 items-center rounded-full border border-border bg-surface p-1"
      >
        {granularities.map((g) => {
          const active = filters.granularity === g.value;
          return (
            <button
              key={g.value}
              type="button"
              onClick={() => updateFilters({ granularity: g.value })}
              className={`h-7 rounded-full px-3 text-xs font-semibold transition-all ${
                active
                  ? "bg-subtle text-ink-primary shadow-xs"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              {g.label}
            </button>
          );
        })}
      </div>

      {/* Cascading Multi-Select Dimension Pills */}
      <PillMultiSelect
        label={t.filters.region}
        options={REGIONS}
        selected={filters.regions}
        countsByOption={cascadingCounts.regionCounts}
        allLabel={t.filters.all}
        selectedLabel={t.filters.selected}
        onToggle={(v) => toggleDimensionValue("regions", v)}
      />

      <PillMultiSelect
        label={t.filters.segment}
        options={SEGMENTS}
        selected={filters.segments}
        countsByOption={cascadingCounts.segmentCounts}
        allLabel={t.filters.all}
        selectedLabel={t.filters.selected}
        onToggle={(v) => toggleDimensionValue("segments", v)}
      />

      <PillMultiSelect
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
      {/* Print-only Executive Header */}
      <div
        data-role="print-filter-summary"
        className="hidden flex-wrap items-center justify-between gap-2 text-xs text-ink-primary"
      >
        <strong>
          {t.brand} — {pageTitle}
        </strong>
        <span className="font-mono-date">
          {filters.from} → {filters.to} | {filters.compare} | {filters.granularity}
        </span>
      </div>

      {/* Executive Workspace Header + Sticky Pill Filters */}
      <div data-role="filter-controls" className="mb-5 space-y-3">
        {/* Top Row: Large Page Title + Export Glowing Pill + Theme Toggle + Language Pill */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-ink-primary sm:text-[26px]">
            {pageTitle}
          </h1>

          <div className="flex items-center gap-2.5">
            {/* Glowing Emerald Export Button */}
            <div ref={exportRef} data-role="export-menu" className="relative">
              <button
                type="button"
                onClick={() => setExportOpen((o) => !o)}
                className="nc-export-btn flex h-9 items-center gap-2 rounded-xl px-4 text-xs font-bold transition-transform hover:scale-[1.02] active:scale-[0.99]"
              >
                <SolarIcon name="export" className="h-4 w-4" />
                <span>{t.filters.export}</span>
              </button>

              {exportOpen && (
                <div className="absolute end-0 top-full z-50 mt-2 w-56 rounded-2xl border border-border bg-surface p-1.5 shadow-drawer">
                  <a
                    href={biApi.buildExportCsvUrl(filters, "accounts")}
                    download
                    onClick={() => setExportOpen(false)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-ink-primary transition-colors hover:bg-subtle"
                  >
                    <SolarIcon
                      name="download-minimalistic"
                      className="h-4 w-4 text-semantic-positive"
                    />
                    <span>{t.filters.exportCsv}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      window.print();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-ink-primary transition-colors hover:bg-subtle"
                  >
                    <SolarIcon
                      name="printer"
                      className="h-4 w-4 text-semantic-actual"
                    />
                    <span>{t.filters.printReport}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Pill Theme Switch (Dark / Light) */}
            <button
              type="button"
              data-role="theme-toggle"
              onClick={toggleTheme}
              aria-label="Toggle Theme"
              className="flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 text-ink-primary transition-colors hover:border-border-strong"
            >
              <SolarIcon
                name={theme === "dark" ? "moon" : "sun-2"}
                className={`h-4 w-4 ${
                  theme === "dark" ? "text-sky-400" : "text-amber-500"
                }`}
              />
              <span
                className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                  theme === "dark" ? "bg-sky-500/35" : "bg-slate-200"
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform ${
                    theme === "dark" ? "translate-x-3.5 rtl:-translate-x-3.5" : "translate-x-0.5 rtl:-translate-x-0.5"
                  }`}
                />
              </span>
            </button>

            {/* Language Switch Pill (EN / AR) */}
            <button
              type="button"
              onClick={toggleLocale}
              aria-label="Switch Language"
              className="flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-ink-primary transition-colors hover:border-border-strong hover:bg-surface-elevated"
            >
              <SolarIcon name="global" className="h-4 w-4 text-ink-secondary" />
              <span className="font-numeric uppercase">
                {locale === "ar" ? "EN" : "AR"}
              </span>
            </button>
          </div>
        </div>

        {/* Second Row: Rounded Pill Filters (Desktop) / Filter Drawer Button (Tablet/Mobile) */}
        <div className="hidden lg:block">{renderPillFilters()}</div>

        <div className="flex items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex h-9 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink-primary"
          >
            <SolarIcon name="tuning-2" className="h-4 w-4 text-semantic-actual" />
            <span>{t.filters.openFilters}</span>
            {activeChips.length > 0 && (
              <span className="rounded-full bg-semantic-positive px-1.5 py-0.2 font-numeric text-[10px] font-bold text-white">
                {activeChips.length}
              </span>
            )}
          </button>
          <span className="font-mono-date text-xs text-ink-secondary">
            {filters.from} → {filters.to}
          </span>
        </div>

        {/* Active Filter & Cross-Filter Chips Strip */}
        {hasCustomFilters && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border/80 bg-surface/70 px-3.5 py-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-secondary">
              <SolarIcon name="filter" className="h-3.5 w-3.5 text-semantic-actual" />
              {t.filters.activeFilters}:
            </span>

            {activeChips.map((chip) => (
              <span
                key={chip.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-semantic-actual/40 bg-semantic-actual-soft px-3 py-0.5 text-[11px] font-semibold text-ink-primary"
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
                  className="text-ink-secondary transition-colors hover:text-semantic-negative"
                >
                  <SolarIcon name="close-circle" className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}

            <button
              type="button"
              onClick={resetAllFilters}
              className="ms-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold text-ink-secondary transition-colors hover:bg-subtle hover:text-ink-primary"
            >
              <SolarIcon name="restart" className="h-3.5 w-3.5" />
              <span>{t.filters.resetAll}</span>
            </button>
          </div>
        )}
      </div>

      {/* Tablet/Mobile Slide-Over Filter Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs lg:hidden"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-sm flex-col border-s border-border bg-surface p-5 shadow-drawer"
          >
            <div className="mb-4 flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-sm font-bold text-ink-primary">{t.filters.title}</h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="text-ink-secondary hover:text-ink-primary"
              >
                <SolarIcon name="close-circle" className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderPillFilters()}</div>
            <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-semibold text-ink-secondary hover:text-ink-primary"
              >
                {t.filters.resetAll}
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="nc-export-btn rounded-xl px-4 py-2 text-xs font-bold"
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
