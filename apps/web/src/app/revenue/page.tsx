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
} from "@/lib/echarts-theme";
import { formatCurrency, formatPercent } from "@/lib/formatters";
import { ChartCardShell } from "@/components/shell/WidgetStates";
import { EChartBox } from "@/components/charts/EChartBox";
import { SolarIcon } from "@/components/icons/SolarIcon";

export default function RevenueMarginPage() {
  const { filters, navigateWithFilters } = useGlobalFilters();
  const { theme, t } = useThemeLocale();
  const palette = NOVACLOUD_PALETTES[theme];

  const [cogsAxisMode, setCogsAxisMode] = useState<"time" | "plan">("time");
  const [mixMode, setMixMode] = useState<"treemap" | "stacked">("treemap");
  const [drillSegment, setDrillSegment] = useState<string | null>(null);

  const trendsQuery = useQuery({
    queryKey: ["analytics-trends", filters],
    queryFn: ({ signal }) => biApi.getTrends(filters, signal),
    placeholderData: keepPreviousData,
  });

  const planBreakdownQuery = useQuery({
    queryKey: ["analytics-breakdown", filters, "plan"],
    queryFn: ({ signal }) => biApi.getBreakdown(filters, "plan", false, signal),
    placeholderData: keepPreviousData,
  });

  const segmentMixQuery = useQuery({
    queryKey: ["analytics-breakdown", filters, "segment", true],
    queryFn: ({ signal }) => biApi.getBreakdown(filters, "segment", true, signal),
    placeholderData: keepPreviousData,
  });

  // Visual 4: Floating Rounded Gradient MRR Waterfall Bridge
  const waterfallOption = useMemo<EChartsOption>(() => {
    const wf = trendsQuery.data?.mrr_waterfall;
    if (!wf) return {};

    const labels = [
      t.charts.wfBeginning,
      t.charts.wfNew,
      t.charts.wfExpansion,
      t.charts.wfContraction,
      t.charts.wfChurned,
      t.charts.wfEnding,
    ];

    const step1 = wf.beginning_mrr;
    const step2 = step1 + wf.new_mrr;
    const step3 = step2 + wf.expansion_mrr;
    const step4 = step3 - wf.contraction_mrr;

    const bases = [0, step1, step2, step4, wf.ending_mrr, 0];
    const barData = [
      {
        value: wf.beginning_mrr,
        itemStyle: { color: createLinearGradient("#4F46E5", "#2563EB"), borderRadius: [8, 8, 4, 4] },
      },
      {
        value: wf.new_mrr,
        itemStyle: { color: createLinearGradient("#34D399", "#059669"), borderRadius: 8 },
      },
      {
        value: wf.expansion_mrr,
        itemStyle: { color: createLinearGradient("#22D3EE", "#0D9488"), borderRadius: 8 },
      },
      {
        value: wf.contraction_mrr,
        itemStyle: { color: createLinearGradient("#FBBF24", "#D97706"), borderRadius: 8 },
      },
      {
        value: wf.churned_mrr,
        itemStyle: { color: createLinearGradient("#FB7185", "#E11D48"), borderRadius: 8 },
      },
      {
        value: wf.ending_mrr,
        itemStyle: { color: createLinearGradient("#38BDF8", "#2563EB"), borderRadius: [8, 8, 4, 4] },
      },
    ];

    return {
      ...createBaseChartOption(theme),
      grid: { top: 42, right: 24, bottom: 28, left: 24, containLabel: true },
      tooltip: {
        ...createBaseChartOption(theme).tooltip,
        trigger: "axis",
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [];
          const bar = list[1];
          if (!bar) return "";
          const idx = bar.dataIndex as number;
          const sign = idx === 3 || idx === 4 ? "-" : idx === 1 || idx === 2 ? "+" : "";
          return `<div><strong>${labels[idx]}</strong><br/><span style="font-family:var(--font-display);direction:ltr;display:inline-block;">${sign}${formatCurrency(Number(bar.value), false)}</span></div>`;
        },
      },
      xAxis: { type: "category", data: labels },
      yAxis: {
        type: "value",
        axisLabel: { formatter: (v: number) => formatCurrency(v, true) },
      },
      series: [
        {
          name: "Base",
          type: "bar",
          stack: "mrr",
          silent: true,
          barWidth: "48%",
          barMaxWidth: 84,
          itemStyle: { color: "transparent" },
          data: bases,
        },
        {
          name: "MRR",
          type: "bar",
          stack: "mrr",
          barWidth: "48%",
          barMaxWidth: 84,
          label: {
            show: true,
            position: "top",
            color: palette.textPrimary,
            fontFamily: "Plus Jakarta Sans, sans-serif",
            fontWeight: 700,
            fontSize: 12,
            formatter: (p: { dataIndex: number; value: unknown }) => {
              const v = Number(p.value);
              const sign =
                p.dataIndex === 3 || p.dataIndex === 4
                  ? "-"
                  : p.dataIndex === 1 || p.dataIndex === 2
                    ? "+"
                    : "";
              return `${sign}${formatCurrency(v, true)}`;
            },
          },
          data: barData,
        },
      ],
    };
  }, [trendsQuery.data?.mrr_waterfall, theme, palette, t.charts]);

  // Visual 5: Rounded Stacked Gradient Bars (Profit + COGS) + Area-Filled Margin % Curve
  const cogsProfitOption = useMemo<EChartsOption>(() => {
    const isTime = cogsAxisMode === "time";
    const rows = isTime
      ? (trendsQuery.data?.series ?? []).map((s) => ({
          label: s.period,
          cogs: s.cogs_amount,
          profit: s.gross_profit,
          margin: s.gross_margin_pct,
        }))
      : (planBreakdownQuery.data?.items ?? []).map((p) => ({
          label: p.label,
          cogs: p.cogs_amount,
          profit: p.gross_profit,
          margin: p.gross_margin_pct,
        }));

    return {
      ...createBaseChartOption(theme),
      grid: { top: 40, right: 20, bottom: 26, left: 20, containLabel: true },
      legend: {
        top: 0,
        data: [t.kpis.grossProfit, t.charts.cogs, t.charts.grossMargin],
      },
      xAxis: { type: "category", data: rows.map((r) => r.label) },
      yAxis: [
        {
          type: "value",
          axisLabel: { formatter: (v: number) => formatCurrency(v, true) },
        },
        {
          type: "value",
          min: 50,
          max: 95,
          axisLabel: { formatter: (v: number) => `${v}%` },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: t.charts.cogs,
          type: "bar",
          stack: "rev",
          data: rows.map((r) => r.cogs),
          barMaxWidth: 30,
          itemStyle: {
            color: createLinearGradient("#FBBF24", "#D97706"),
            borderRadius: [0, 0, 5, 5],
          },
        },
        {
          name: t.kpis.grossProfit,
          type: "bar",
          stack: "rev",
          data: rows.map((r) => r.profit),
          barMaxWidth: 30,
          itemStyle: {
            color: createLinearGradient("#38BDF8", "#2563EB"),
            borderRadius: [6, 6, 0, 0],
          },
        },
        {
          name: t.charts.grossMargin,
          type: "line",
          yAxisIndex: 1,
          smooth: 0.4,
          symbol: "circle",
          symbolSize: 6,
          data: rows.map((r) => r.margin),
          lineStyle: { color: palette.positive, width: 2.5 },
          itemStyle: { color: palette.positive },
          areaStyle: {
            color: createLinearGradient(
              theme === "dark" ? "rgba(52, 211, 153, 0.24)" : "rgba(16, 185, 129, 0.16)",
              "rgba(16, 185, 129, 0.0)"
            ),
          },
          label: {
            show: true,
            position: "top",
            distance: 6,
            fontFamily: "Plus Jakarta Sans, sans-serif",
            fontSize: 10,
            fontWeight: 700,
            color: palette.textPrimary,
            formatter: (p: { dataIndex: number; value: unknown }) => {
              // Avoid label collision on dense 12-month series by showing every 2nd label
              if (rows.length > 6 && p.dataIndex % 2 !== 0) return "";
              return `${Number(p.value).toFixed(1)}%`;
            },
          },
        },
      ],
    };
  }, [
    cogsAxisMode,
    trendsQuery.data?.series,
    planBreakdownQuery.data?.items,
    theme,
    palette,
    t.charts,
    t.kpis.grossProfit,
  ]);

  // Visual 6: Glossy Gradient Rounded Treemap / 100% Stacked Bar
  const revenueMixOption = useMemo<EChartsOption>(() => {
    const items = segmentMixQuery.data?.items ?? [];
    const activeParent = drillSegment
      ? items.find((i) => i.key === drillSegment)
      : null;

    const treemapGradients = [
      createLinearGradient("#4F46E5", "#1D4ED8"), // Enterprise Royal Indigo-Blue
      createLinearGradient("#10B981", "#047857"), // Mid-Market Emerald-Teal
      createLinearGradient("#F59E0B", "#B45309"), // SMB Warm Gold-Amber
    ];

    if (mixMode === "treemap") {
      const nodes = activeParent
        ? (activeParent.children ?? []).map((c, idx) => ({
            name: c.label,
            value: c.actual_revenue,
            share: c.share_of_total_pct,
            margin: c.gross_margin_pct,
            itemStyle: {
              color: treemapGradients[idx % treemapGradients.length],
              borderRadius: 12,
            },
          }))
        : items.map((seg, idx) => ({
            name: seg.label,
            value: seg.actual_revenue,
            share: seg.share_of_total_pct,
            margin: seg.gross_margin_pct,
            itemStyle: {
              color: treemapGradients[idx % treemapGradients.length],
              borderRadius: 12,
            },
          }));

      return {
        tooltip: {
          backgroundColor: palette.tooltipBg,
          borderColor: palette.border,
          textStyle: { color: palette.tooltipText, fontSize: 12 },
          formatter: (p: unknown) => {
            const d = (
              p as { data?: { name: string; value: number; share: number; margin: number } }
            ).data;
            if (!d) return "";
            return `<strong>${d.name}</strong><br/>Revenue: <span style="font-family:var(--font-display);">${formatCurrency(d.value, false)}</span> (${formatPercent(d.share, 1)})<br/>Gross Margin: ${formatPercent(d.margin, 1)}`;
          },
        },
        series: [
          {
            type: "treemap",
            roam: false,
            nodeClick: false,
            breadcrumb: { show: false },
            width: "100%",
            height: "100%",
            label: {
              show: true,
              overflow: "none",
              formatter: (p: { name: string; value: unknown; data?: unknown }) => {
                const share =
                  p.data && typeof p.data === "object" && "share" in p.data
                    ? Number((p.data as { share?: number }).share ?? 100)
                    : 100;
                const valText = formatCurrency(Number(p.value), true);
                if (share < 10) {
                  return `{title|${p.name}}  {valSm|${valText}}`;
                }
                return `{title|${p.name}}\n{val|${valText}}`;
              },
              rich: {
                title: {
                  fontFamily: "Plus Jakarta Sans, IBM Plex Sans Arabic, sans-serif",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "rgba(255,255,255,0.92)",
                  lineHeight: 16,
                },
                val: {
                  fontFamily: "Plus Jakarta Sans, sans-serif",
                  fontSize: 16,
                  fontWeight: 800,
                  color: "#FFFFFF",
                  lineHeight: 22,
                },
                valSm: {
                  fontFamily: "Plus Jakarta Sans, sans-serif",
                  fontSize: 13,
                  fontWeight: 800,
                  color: "#FFFFFF",
                  lineHeight: 16,
                },
              },
            },
            itemStyle: {
              borderColor: palette.surface,
              borderWidth: 4,
              gapWidth: 4,
              borderRadius: 12,
            },
            data: nodes,
          },
        ],
      };
    }

    const planNames = ["Starter", "Growth", "Enterprise"];
    const stackedColors = [
      createLinearGradient("#FBBF24", "#D97706", true),
      createLinearGradient("#34D399", "#059669", true),
      createLinearGradient("#38BDF8", "#2563EB", true),
    ];

    return {
      ...createBaseChartOption(theme),
      legend: { top: 0, data: planNames },
      xAxis: {
        type: "value",
        max: 100,
        axisLabel: { formatter: (v: number) => `${v}%` },
      },
      yAxis: {
        type: "category",
        data: items.map((i) => i.label),
      },
      series: planNames.map((planName, idx) => ({
        name: planName,
        type: "bar",
        stack: "mix",
        barMaxWidth: 30,
        itemStyle: { color: stackedColors[idx], borderRadius: 4 },
        data: items.map((seg) => {
          const child = seg.children?.find((c) => c.key === planName);
          return seg.actual_revenue > 0 && child
            ? Math.round((child.actual_revenue / seg.actual_revenue) * 1000) / 10
            : 0;
        }),
      })),
    };
  }, [segmentMixQuery.data?.items, drillSegment, mixMode, theme, palette]);

  const isBalanced = trendsQuery.data?.mrr_waterfall.is_balanced;

  return (
    <div className="space-y-4">
      {/* Visual 4: MRR Waterfall Bridge */}
      <ChartCardShell
        title={t.charts.waterfallTitle}
        subtitle={t.charts.waterfallSub}
        headerRight={
          isBalanced ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-semantic-positive/35 bg-semantic-positive-soft px-3 py-1 text-xs font-bold text-semantic-positive shadow-[0_0_12px_rgba(16,185,129,0.18)]">
              <SolarIcon name="check-circle" className="h-4 w-4" />
              <span>{t.charts.balancedBadge}</span>
            </span>
          ) : null
        }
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
          option={waterfallOption}
          height={320}
          onItemClick={(params) => {
            if (params.dataIndex === 2) {
              navigateWithFilters("/accounts", { movement: "expansion" });
            } else if (params.dataIndex === 3) {
              navigateWithFilters("/accounts", { movement: "contraction" });
            } else if (params.dataIndex === 4) {
              navigateWithFilters("/accounts", { movement: "churned" });
            }
          }}
        />
      </ChartCardShell>

      {/* Row 2: Visual 5 (COGS & Profit + Margin Area) + Visual 6 (Gradient Treemap) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <ChartCardShell
            title={t.charts.cogsVsProfitTitle}
            subtitle={t.charts.cogsVsProfitSub}
            headerRight={
              <div className="flex rounded-full border border-border bg-subtle/60 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setCogsAxisMode("time")}
                  className={`rounded-full px-2.5 py-1 font-semibold ${
                    cogsAxisMode === "time"
                      ? "bg-surface text-ink-primary shadow-xs"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {t.charts.byTime}
                </button>
                <button
                  type="button"
                  onClick={() => setCogsAxisMode("plan")}
                  className={`rounded-full px-2.5 py-1 font-semibold ${
                    cogsAxisMode === "plan"
                      ? "bg-surface text-ink-primary shadow-xs"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {t.charts.byPlan}
                </button>
              </div>
            }
            isLoading={
              cogsAxisMode === "time"
                ? trendsQuery.isLoading
                : planBreakdownQuery.isLoading
            }
            isFetching={
              cogsAxisMode === "time"
                ? trendsQuery.isFetching
                : planBreakdownQuery.isFetching
            }
            isError={
              cogsAxisMode === "time"
                ? trendsQuery.isError
                : planBreakdownQuery.isError
            }
            onRetry={() =>
              cogsAxisMode === "time"
                ? trendsQuery.refetch()
                : planBreakdownQuery.refetch()
            }
            isEmpty={
              cogsAxisMode === "time"
                ? (trendsQuery.data?.series.length ?? 0) === 0
                : (planBreakdownQuery.data?.items.length ?? 0) === 0
            }
            height={320}
          >
            <EChartBox option={cogsProfitOption} height={320} />
          </ChartCardShell>
        </div>

        <div className="lg:col-span-5">
          <ChartCardShell
            title={
              drillSegment
                ? `${t.charts.revenueMixTitle} — ${drillSegment}`
                : t.charts.revenueMixTitle
            }
            subtitle={t.charts.revenueMixSub}
            headerRight={
              <div className="flex items-center gap-1.5">
                {drillSegment && mixMode === "treemap" && (
                  <button
                    type="button"
                    onClick={() => setDrillSegment(null)}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-subtle px-2.5 py-1 text-[11px] font-semibold text-ink-primary hover:bg-surface"
                  >
                    <SolarIcon name="alt-arrow-right" className="h-3.5 w-3.5" />
                    <span>{t.charts.backToSegments}</span>
                  </button>
                )}
                <div className="flex rounded-full border border-border bg-subtle/60 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setMixMode("treemap")}
                    className={`rounded-full px-2.5 py-1 font-semibold ${
                      mixMode === "treemap"
                        ? "bg-surface text-ink-primary shadow-xs"
                        : "text-ink-secondary hover:text-ink-primary"
                    }`}
                  >
                    {t.charts.treemapMode}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrillSegment(null);
                      setMixMode("stacked");
                    }}
                    className={`rounded-full px-2.5 py-1 font-semibold ${
                      mixMode === "stacked"
                        ? "bg-surface text-ink-primary shadow-xs"
                        : "text-ink-secondary hover:text-ink-primary"
                    }`}
                  >
                    {t.charts.stackedMode}
                  </button>
                </div>
              </div>
            }
            isLoading={segmentMixQuery.isLoading}
            isFetching={segmentMixQuery.isFetching}
            isError={segmentMixQuery.isError}
            onRetry={() => segmentMixQuery.refetch()}
            isEmpty={(segmentMixQuery.data?.items.length ?? 0) === 0}
            height={320}
          >
            <EChartBox
              option={revenueMixOption}
              height={320}
              onItemClick={(params) => {
                if (mixMode === "treemap" && !drillSegment && params.name) {
                  setDrillSegment(params.name);
                }
              }}
            />
          </ChartCardShell>
        </div>
      </div>
    </div>
  );
}
