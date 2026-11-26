"use client";

import React, { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { EChartsOption } from "echarts";
import { biApi } from "@/services/api-client";
import { useGlobalFilters } from "@/features/filters/filter-context";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import {
  NOVACLOUD_PALETTES,
  createBaseChartOption,
  createLinearGradient,
  getCrossFilterItemOpacity,
  getTargetLineSeriesStyle,
} from "@/lib/echarts-theme";
import { formatCurrency, formatPercent } from "@/lib/formatters";
import { KpiCardsRow } from "@/features/kpis/KpiCardsRow";
import { ChartCardShell } from "@/components/shell/WidgetStates";
import { EChartBox } from "@/components/charts/EChartBox";

const BAR_GRADIENTS = [
  { start: "#34D399", end: "#059669" }, // Emerald
  { start: "#38BDF8", end: "#2563EB" }, // Sky Blue
  { start: "#FBBF24", end: "#D97706" }, // Warm Amber
  { start: "#FB7185", end: "#E11D48" }, // Coral Rose
] as const;

export default function ExecutiveOverviewPage() {
  const { filters, toggleDimensionValue, setDateRange } = useGlobalFilters();
  const { theme, t } = useThemeLocale();
  const palette = NOVACLOUD_PALETTES[theme];

  const [dimMode, setDimMode] = useState<"region" | "segment">("region");

  const trendsQuery = useQuery({
    queryKey: ["analytics-trends", filters],
    queryFn: ({ signal }) => biApi.getTrends(filters, signal),
    placeholderData: keepPreviousData,
  });

  const breakdownQuery = useQuery({
    queryKey: ["analytics-breakdown", filters, dimMode],
    queryFn: ({ signal }) => biApi.getBreakdown(filters, dimMode, false, signal),
    placeholderData: keepPreviousData,
  });

  // Visual 1 (Full Width Hero): Glowing Blue Pill Bars + Smooth Dashed Gold Target Curve
  const revVsTargetOption = useMemo<EChartsOption>(() => {
    const series = trendsQuery.data?.series ?? [];
    return {
      ...createBaseChartOption(theme),
      grid: { top: 34, right: 20, bottom: 26, left: 16, containLabel: true },
      legend: {
        top: 0,
        data: [t.charts.actualRevenue, t.charts.targetRevenue],
      },
      tooltip: {
        ...createBaseChartOption(theme).tooltip,
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [];
          const idx = list[0]?.dataIndex ?? 0;
          const pt = series[idx];
          if (!pt) return "";
          const varianceStr =
            pt.revenue_variance_abs !== null
              ? `${pt.revenue_variance_abs >= 0 ? "+" : ""}${formatCurrency(pt.revenue_variance_abs, true)} (${pt.revenue_variance_pct !== null ? `${pt.revenue_variance_pct >= 0 ? "+" : ""}${pt.revenue_variance_pct}%` : "—"})`
              : "—";
          return `
            <div style="font-family:var(--font-sans);min-width:195px;">
              <div style="font-weight:700;margin-bottom:6px;font-family:var(--font-mono);">${pt.period}</div>
              <div style="display:flex;justify-content:space-between;gap:14px;">
                <span>${t.charts.actualRevenue}</span>
                <strong style="font-family:var(--font-display);">${formatCurrency(pt.actual_revenue, false)}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;gap:14px;margin-top:3px;">
                <span>${t.charts.targetRevenue}</span>
                <strong style="font-family:var(--font-display);">${pt.target_revenue !== null ? formatCurrency(pt.target_revenue, false) : "—"}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;gap:14px;margin-top:5px;padding-top:5px;border-top:1px solid rgba(148,163,184,0.22);">
                <span>${t.charts.variance}</span>
                <strong style="font-family:var(--font-display);direction:ltr;color:${(pt.revenue_variance_abs ?? 0) >= 0 ? palette.positive : palette.negative};">${varianceStr}</strong>
              </div>
            </div>
          `;
        },
      },
      xAxis: {
        type: "category",
        data: series.map((s) => s.period),
      },
      yAxis: {
        type: "value",
        axisLabel: { formatter: (v: number) => formatCurrency(v, true) },
      },
      series: [
        {
          name: t.charts.actualRevenue,
          type: "bar",
          data: series.map((s) => s.actual_revenue),
          barMaxWidth: 34,
          itemStyle: {
            color: createLinearGradient(
              theme === "dark" ? "#38BDF8" : "#60A5FA",
              theme === "dark" ? "#1D4ED8" : "#2563EB",
              false
            ),
            borderRadius: [8, 8, 4, 4],
            shadowColor: theme === "dark" ? "rgba(56, 189, 248, 0.30)" : "rgba(37, 99, 235, 0.16)",
            shadowBlur: theme === "dark" ? 14 : 6,
            shadowOffsetY: 3,
          },
        },
        {
          name: t.charts.targetRevenue,
          type: "line",
          data: series.map((s) => s.target_revenue),
          ...getTargetLineSeriesStyle(theme),
        },
      ],
    };
  }, [trendsQuery.data?.series, theme, palette, t.charts]);

  // Visual 3: Dual-Axis Smooth Area Waves — Gross Margin % (Emerald) vs Revenue Churn % (Coral)
  const marginVsChurnOption = useMemo<EChartsOption>(() => {
    const series = trendsQuery.data?.series ?? [];
    return {
      ...createBaseChartOption(theme),
      grid: { top: 42, right: 20, bottom: 26, left: 20, containLabel: true },
      legend: {
        top: 0,
        data: [t.charts.grossMargin, t.charts.revenueChurn],
      },
      tooltip: {
        ...createBaseChartOption(theme).tooltip,
        axisPointer: {
          type: "cross",
          lineStyle: { color: palette.neutral, type: "dashed" },
        },
      },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: series.map((s) => s.period),
      },
      yAxis: [
        {
          type: "value",
          name: t.charts.grossMargin,
          nameGap: 10,
          nameTextStyle: { align: "left", padding: [0, 0, 0, -4] },
          min: 55,
          max: 90,
          axisLabel: { formatter: (v: number) => `${v}%` },
        },
        {
          type: "value",
          name: t.charts.revenueChurn,
          nameGap: 10,
          nameTextStyle: { align: "right", padding: [0, -4, 0, 0] },
          min: 0,
          axisLabel: { formatter: (v: number) => `${v}%` },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: t.charts.grossMargin,
          type: "line",
          smooth: 0.45,
          symbol: "none",
          yAxisIndex: 0,
          data: series.map((s) => s.gross_margin_pct),
          lineStyle: { color: palette.positive, width: 2.5 },
          itemStyle: { color: palette.positive },
          areaStyle: {
            color: createLinearGradient(
              theme === "dark" ? "rgba(52, 211, 153, 0.36)" : "rgba(16, 185, 129, 0.25)",
              "rgba(16, 185, 129, 0.0)",
              false
            ),
          },
        },
        {
          name: t.charts.revenueChurn,
          type: "line",
          smooth: 0.45,
          symbol: "none",
          yAxisIndex: 1,
          data: series.map((s) => s.gross_revenue_churn_pct),
          lineStyle: { color: palette.negative, width: 2.5 },
          itemStyle: { color: palette.negative },
          areaStyle: {
            color: createLinearGradient(
              theme === "dark" ? "rgba(251, 113, 133, 0.34)" : "rgba(225, 29, 72, 0.22)",
              "rgba(225, 29, 72, 0.0)",
              false
            ),
          },
        },
      ],
    };
  }, [trendsQuery.data?.series, theme, palette, t.charts]);

  const breakdownItems = breakdownQuery.data?.items ?? [];
  const maxBreakdownVal = Math.max(
    1,
    ...breakdownItems.map((i) => Math.max(i.actual_revenue, i.target_revenue ?? 0))
  );
  const activeSlice = dimMode === "region" ? filters.regions : filters.segments;

  return (
    <div className="space-y-4">
      {/* Row 1: 5 Executive KPI Cards */}
      <KpiCardsRow />

      {/* Row 2 (Full Width): Visual 1 — Actual Revenue vs. Target */}
      <ChartCardShell
        title={t.charts.revVsTargetTitle}
        subtitle={t.charts.revVsTargetSub}
        isLoading={trendsQuery.isLoading}
        isFetching={trendsQuery.isFetching}
        isError={trendsQuery.isError}
        errorMessage={
          trendsQuery.error instanceof Error ? trendsQuery.error.message : undefined
        }
        isEmpty={(trendsQuery.data?.series.length ?? 0) === 0}
        onRetry={() => trendsQuery.refetch()}
        height={300}
      >
        <EChartBox
          option={revVsTargetOption}
          height={300}
          onItemClick={(params) => {
            if (params.name && /^\d{4}-\d{2}$/.test(params.name)) {
              setDateRange(params.name, params.name);
            }
          }}
        />
      </ChartCardShell>

      {/* Row 3 (2-Column Split): Visual 2 (Colored Attainment Progress Bars) + Visual 3 (Dual-Axis Area Waves) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <ChartCardShell
            title={t.charts.attainmentByDimTitle}
            subtitle={t.charts.attainmentByDimSub}
            headerRight={
              <div className="flex rounded-full border border-border bg-subtle/60 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setDimMode("region")}
                  className={`rounded-full px-2.5 py-1 font-semibold transition-all ${
                    dimMode === "region"
                      ? "bg-surface text-ink-primary shadow-xs"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {t.charts.byRegion}
                </button>
                <button
                  type="button"
                  onClick={() => setDimMode("segment")}
                  className={`rounded-full px-2.5 py-1 font-semibold transition-all ${
                    dimMode === "segment"
                      ? "bg-surface text-ink-primary shadow-xs"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {t.charts.bySegment}
                </button>
              </div>
            }
            isLoading={breakdownQuery.isLoading}
            isFetching={breakdownQuery.isFetching}
            isError={breakdownQuery.isError}
            errorMessage={
              breakdownQuery.error instanceof Error
                ? breakdownQuery.error.message
                : undefined
            }
            isEmpty={breakdownItems.length === 0}
            onRetry={() => breakdownQuery.refetch()}
            height={280}
          >
            <div className="flex h-[280px] flex-col justify-center gap-5 px-1">
              {breakdownItems.map((item, idx) => {
                const grad = BAR_GRADIENTS[idx % BAR_GRADIENTS.length]!;
                const widthPct = Math.max(6, (item.actual_revenue / maxBreakdownVal) * 100);
                const targetMarkPct = item.target_revenue
                  ? Math.min(100, (item.target_revenue / maxBreakdownVal) * 100)
                  : null;
                const opacity = getCrossFilterItemOpacity(item.key, activeSlice);
                const attainment = item.target_attainment_pct;

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      toggleDimensionValue(
                        dimMode === "region" ? "regions" : "segments",
                        item.key
                      )
                    }
                    style={{ opacity }}
                    className="group w-full text-start transition-all duration-200 hover:opacity-100"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-ink-primary group-hover:text-semantic-actual">
                        {item.label}
                      </span>
                      <div className="flex items-center gap-2.5 font-numeric">
                        <span className="font-bold text-ink-primary">
                          {formatCurrency(item.actual_revenue, true)}
                        </span>
                        {attainment !== null && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              attainment >= 100
                                ? "bg-semantic-positive-soft text-semantic-positive"
                                : "bg-semantic-target-soft text-semantic-target"
                            }`}
                          >
                            {formatPercent(attainment, 1)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="relative h-2.5 w-full overflow-visible rounded-full bg-subtle/80">
                      <div
                        style={{
                          width: `${widthPct}%`,
                          background: `linear-gradient(90deg, ${grad.end} 0%, ${grad.start} 100%)`,
                          boxShadow:
                            theme === "dark" ? `0 0 12px ${grad.start}55` : "none",
                        }}
                        className="h-full rounded-full transition-all duration-500"
                      />
                      {targetMarkPct !== null && (
                        <span
                          title={`${t.charts.targetRevenue}: ${formatCurrency(item.target_revenue ?? 0, true)}`}
                          style={{ insetInlineStart: `${targetMarkPct}%` }}
                          className="absolute -top-1 h-4.5 w-0.5 rounded-full bg-semantic-target"
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </ChartCardShell>
        </div>

        <div className="lg:col-span-6">
          <ChartCardShell
            title={t.charts.marginVsChurnTitle}
            subtitle={t.charts.marginVsChurnSub}
            isLoading={trendsQuery.isLoading}
            isFetching={trendsQuery.isFetching}
            isError={trendsQuery.isError}
            errorMessage={
              trendsQuery.error instanceof Error ? trendsQuery.error.message : undefined
            }
            isEmpty={(trendsQuery.data?.series.length ?? 0) === 0}
            onRetry={() => trendsQuery.refetch()}
            height={280}
          >
            <EChartBox option={marginVsChurnOption} height={280} />
          </ChartCardShell>
        </div>
      </div>
    </div>
  );
}
