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
  getCrossFilterItemOpacity,
  getTargetLineSeriesStyle,
} from "@/lib/echarts-theme";
import { formatCurrency, formatPercent } from "@/lib/formatters";
import { KpiCardsRow } from "@/features/kpis/KpiCardsRow";
import { ChartCardShell } from "@/components/shell/WidgetStates";
import { EChartBox } from "@/components/charts/EChartBox";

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

  // Visual 1: Combo Chart — Actual Revenue vs. Target Over Time
  const revVsTargetOption = useMemo<EChartsOption>(() => {
    const series = trendsQuery.data?.series ?? [];
    return {
      ...createBaseChartOption(theme),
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
            <div style="font-family:var(--font-sans);min-width:185px;">
              <div style="font-weight:700;margin-bottom:6px;font-family:var(--font-mono);">${pt.period}</div>
              <div style="display:flex;justify-content:space-between;gap:14px;">
                <span>${t.charts.actualRevenue}</span>
                <strong style="font-family:var(--font-mono);">${formatCurrency(pt.actual_revenue, false)}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;gap:14px;margin-top:2px;">
                <span>${t.charts.targetRevenue}</span>
                <strong style="font-family:var(--font-mono);">${pt.target_revenue !== null ? formatCurrency(pt.target_revenue, false) : "—"}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;gap:14px;margin-top:4px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.25);">
                <span>${t.charts.variance}</span>
                <strong style="font-family:var(--font-mono);color:${(pt.revenue_variance_abs ?? 0) >= 0 ? palette.positive : palette.negative};">${varianceStr}</strong>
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
          itemStyle: {
            color: palette.actual,
            borderRadius: [3, 3, 0, 0],
          },
          barMaxWidth: 28,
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

  // Visual 2: Bullet / Horizontal Grouped Bar — Target Attainment by Region or Segment (Cross-Filter)
  const attainmentOption = useMemo<EChartsOption>(() => {
    const items = [...(breakdownQuery.data?.items ?? [])].reverse();
    const activeSlice = dimMode === "region" ? filters.regions : filters.segments;

    return {
      ...createBaseChartOption(theme),
      grid: { top: 30, right: 20, bottom: 20, left: 100, containLabel: false },
      legend: {
        top: 0,
        data: [t.charts.actualRevenue, t.charts.targetRevenue],
      },
      xAxis: {
        type: "value",
        axisLabel: { formatter: (v: number) => formatCurrency(v, true) },
      },
      yAxis: {
        type: "category",
        data: items.map((i) => i.label),
      },
      series: [
        {
          name: t.charts.targetRevenue,
          type: "bar",
          barGap: "-75%",
          barWidth: 22,
          z: 1,
          data: items.map((i) => ({
            value: i.target_revenue ?? 0,
            itemStyle: {
              color: palette.border,
              borderRadius: [0, 3, 3, 0],
              opacity: getCrossFilterItemOpacity(i.key, activeSlice),
            },
          })),
        },
        {
          name: t.charts.actualRevenue,
          type: "bar",
          barWidth: 12,
          z: 2,
          data: items.map((i) => ({
            value: i.actual_revenue,
            itemStyle: {
              color:
                (i.target_attainment_pct ?? 100) >= 100
                  ? palette.positive
                  : palette.actual,
              borderRadius: [0, 3, 3, 0],
              opacity: getCrossFilterItemOpacity(i.key, activeSlice),
            },
          })),
        },
      ],
    };
  }, [
    breakdownQuery.data?.items,
    dimMode,
    filters.regions,
    filters.segments,
    theme,
    palette,
    t.charts,
  ]);

  // Visual 3: Dual-Axis Line Chart — Gross Margin % vs. Revenue Churn %
  const marginVsChurnOption = useMemo<EChartsOption>(() => {
    const series = trendsQuery.data?.series ?? [];
    return {
      ...createBaseChartOption(theme),
      grid: { top: 44, right: 24, bottom: 28, left: 24, containLabel: true },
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
        data: series.map((s) => s.period),
      },
      yAxis: [
        {
          type: "value",
          name: t.charts.grossMargin,
          nameLocation: "end",
          nameGap: 12,
          nameTextStyle: { align: "left", padding: [0, 0, 0, -4] },
          min: 55,
          max: 90,
          axisLabel: { formatter: (v: number) => `${v}%` },
        },
        {
          type: "value",
          name: t.charts.revenueChurn,
          nameLocation: "end",
          nameGap: 12,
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
          smooth: true,
          yAxisIndex: 0,
          data: series.map((s) => s.gross_margin_pct),
          lineStyle: { color: palette.positive, width: 2.5 },
          itemStyle: { color: palette.positive },
        },
        {
          name: t.charts.revenueChurn,
          type: "line",
          smooth: true,
          yAxisIndex: 1,
          data: series.map((s) => s.gross_revenue_churn_pct),
          lineStyle: { color: palette.negative, width: 2, type: "solid" },
          itemStyle: { color: palette.negative },
        },
      ],
    };
  }, [trendsQuery.data?.series, theme, palette, t.charts]);

  return (
    <div className="space-y-5">
      {/* Row 1: 5 Executive KPI Cards */}
      <KpiCardsRow />

      {/* Row 2: Visual 1 (Actual vs Target) + Visual 2 (Attainment by Region/Segment) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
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
            height={320}
          >
            <EChartBox
              option={revVsTargetOption}
              height={320}
              onItemClick={(params) => {
                if (params.name && /^\d{4}-\d{2}$/.test(params.name)) {
                  setDateRange(params.name, params.name);
                }
              }}
            />
          </ChartCardShell>
        </div>

        <div className="lg:col-span-5">
          <ChartCardShell
            title={t.charts.attainmentByDimTitle}
            subtitle={t.charts.attainmentByDimSub}
            headerRight={
              <div className="flex rounded-md border border-border bg-subtle/70 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setDimMode("region")}
                  className={`rounded px-2 py-1 font-medium transition-colors ${
                    dimMode === "region"
                      ? "bg-surface text-ink-primary shadow-sm"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {t.charts.byRegion}
                </button>
                <button
                  type="button"
                  onClick={() => setDimMode("segment")}
                  className={`rounded px-2 py-1 font-medium transition-colors ${
                    dimMode === "segment"
                      ? "bg-surface text-ink-primary shadow-sm"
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
            isEmpty={(breakdownQuery.data?.items.length ?? 0) === 0}
            onRetry={() => breakdownQuery.refetch()}
            height={320}
          >
            <EChartBox
              option={attainmentOption}
              height={320}
              onItemClick={(params) => {
                if (!params.name) return;
                toggleDimensionValue(
                  dimMode === "region" ? "regions" : "segments",
                  params.name
                );
              }}
            />
          </ChartCardShell>
        </div>
      </div>

      {/* Row 3: Visual 3 (Dual-Axis Gross Margin vs Revenue Churn) */}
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
        height={290}
      >
        <EChartBox option={marginVsChurnOption} height={290} />
      </ChartCardShell>
    </div>
  );
}
