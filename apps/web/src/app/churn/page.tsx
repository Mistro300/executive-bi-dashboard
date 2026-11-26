"use client";

import React, { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { EChartsOption } from "echarts";
import type { ChurnReason } from "@novacloud/shared-contracts";
import { biApi } from "@/services/api-client";
import { useGlobalFilters } from "@/features/filters/filter-context";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import {
  NOVACLOUD_PALETTES,
  createBaseChartOption,
  createLinearGradient,
  getCrossFilterItemOpacity,
} from "@/lib/echarts-theme";
import { formatCount, formatCurrency, formatPercent } from "@/lib/formatters";
import { ChartCardShell } from "@/components/shell/WidgetStates";
import { EChartBox } from "@/components/charts/EChartBox";
import { AccountsTable } from "@/features/accounts-table/AccountsTable";
import { SolarIcon, type SolarIconName } from "@/components/icons/SolarIcon";

export default function ChurnRetentionPage() {
  const { filters } = useGlobalFilters();
  const { theme, t } = useThemeLocale();
  const palette = NOVACLOUD_PALETTES[theme];

  const [reasonMetric, setReasonMetric] = useState<"lost_mrr" | "customers">(
    "lost_mrr"
  );
  const [selectedReason, setSelectedReason] = useState<ChurnReason | undefined>(
    undefined
  );

  const query = useQuery({
    queryKey: ["analytics-churn-cohorts", filters],
    queryFn: ({ signal }) => biApi.getChurnCohorts(filters, signal),
    placeholderData: keepPreviousData,
  });

  // Visual 7: Rounded Emerald-to-Amber Cohort Retention Heatmap Matrix (M0..M12)
  const cohortOption = useMemo<EChartsOption>(() => {
    const cohorts = query.data?.cohorts ?? [];
    const xOffsets = Array.from({ length: 13 }, (_, i) => `M${i}`);
    const yLabels = cohorts.map(
      (c) => `${c.cohort_month} (${c.initial_accounts})`
    );

    const heatmapData: Array<[number, number, number, number, number]> = [];
    cohorts.forEach((row, yIdx) => {
      for (const cell of row.cells) {
        heatmapData.push([
          cell.month_offset,
          yIdx,
          cell.retention_pct,
          cell.retained_accounts,
          cell.mrr_retention_pct,
        ]);
      }
    });

    return {
      tooltip: {
        position: "top",
        backgroundColor: palette.tooltipBg,
        borderColor: palette.border,
        textStyle: { color: palette.tooltipText, fontSize: 12 },
        formatter: (p: unknown) => {
          const val = (p as { value?: [number, number, number, number, number] }).value;
          if (!val) return "";
          const cohort = cohorts[val[1]];
          return `
            <div style="font-family:var(--font-sans);">
              <strong style="font-family:var(--font-mono);">${cohort?.cohort_month} · M${val[0]}</strong><br/>
              Logo Retention: <strong>${formatPercent(val[2], 1)}</strong> (${val[3]}/${cohort?.initial_accounts})<br/>
              MRR Retention: <strong>${formatPercent(val[4], 1)}</strong>
            </div>
          `;
        },
      },
      grid: { top: 10, right: 12, bottom: 24, left: 8, containLabel: true },
      xAxis: {
        type: "category",
        data: xOffsets,
        axisLabel: { interval: 0, fontSize: 10 },
        splitArea: { show: false },
      },
      yAxis: {
        type: "category",
        data: yLabels,
        inverse: true,
        axisLabel: { fontSize: 10 },
        splitArea: { show: false },
      },
      visualMap: {
        show: false,
        min: 55,
        max: 100,
        inRange: {
          color:
            theme === "dark"
              ? ["#D97706", "#84CC16", "#22C55E", "#10B981", "#059669"]
              : ["#FDE68A", "#A7F3D0", "#6EE7B7", "#34D399", "#10B981"],
        },
      },
      series: [
        {
          name: "Retention",
          type: "heatmap",
          data: heatmapData,
          label: {
            show: true,
            fontSize: 10,
            fontWeight: 700,
            fontFamily: "Plus Jakarta Sans, sans-serif",
            color: theme === "dark" ? "#041312" : "#064E3B",
            formatter: (p: { value?: unknown }) => {
              const arr = p.value as number[];
              return `${Math.round(arr[2] ?? 0)}%`;
            },
          },
          itemStyle: {
            borderColor: palette.surface,
            borderWidth: 3,
            borderRadius: 6,
          },
        },
      ],
    };
  }, [query.data?.cohorts, theme, palette]);

  // Visual 8: Coral-to-Amber Gradient Rounded Pill Bars for Churn Reasons
  const reasonsOption = useMemo<EChartsOption>(() => {
    const reasons = [...(query.data?.reasons ?? [])].reverse();
    const activeList = selectedReason ? [selectedReason] : [];
    const cleanReasonLabel = (r: string) =>
      r === "Business Closure / Downsizing" ? "Business Closure" : r;

    return {
      ...createBaseChartOption(theme),
      grid: { top: 14, right: 64, bottom: 24, left: 8, containLabel: true },
      xAxis: {
        type: "value",
        splitNumber: 3,
        max: (val) => Math.ceil(val.max * 1.18),
        axisLabel: {
          hideOverlap: true,
          formatter: (v: number) => {
            if (reasonMetric !== "lost_mrr") return formatCount(v);
            if (v === 0) return "$0";
            if (v >= 1000) return `$${Math.round(v / 1000)}K`;
            return `$${v}`;
          },
        },
      },
      yAxis: {
        type: "category",
        data: reasons.map((r) => cleanReasonLabel(r.reason)),
        axisLabel: {
          width: 126,
          overflow: "break",
          lineHeight: 14,
          fontSize: 11,
        },
      },
      series: [
        {
          name:
            reasonMetric === "lost_mrr"
              ? t.charts.lostMrr
              : t.charts.affectedCustomers,
          type: "bar",
          barMaxWidth: 18,
          data: reasons.map((r) => ({
            value: reasonMetric === "lost_mrr" ? r.lost_mrr : r.affected_customers,
            itemStyle: {
              color: createLinearGradient("#F43F5E", "#FBBF24", true),
              borderRadius: 99,
              opacity: getCrossFilterItemOpacity(r.reason, activeList),
            },
          })),
          label: {
            show: true,
            position: "right",
            fontFamily: "Plus Jakarta Sans, sans-serif",
            fontWeight: 700,
            fontSize: 12,
            color: palette.textPrimary,
            formatter: (p: { value: unknown }) =>
              reasonMetric === "lost_mrr"
                ? formatCurrency(Number(p.value), true)
                : formatCount(Number(p.value)),
          },
        },
      ],
    };
  }, [query.data?.reasons, reasonMetric, selectedReason, theme, palette, t.charts]);

  const summary = query.data?.summary;

  const summaryCards: Array<{
    label: string;
    value: string;
    icon: SolarIconName;
    accentColor: string;
    iconBg: string;
    iconText: string;
  }> = [
    {
      label: t.charts.totalLostMrr,
      value: summary ? formatCurrency(summary.total_lost_mrr, true) : "—",
      icon: "graph-down",
      accentColor: "bg-rose-500",
      iconBg: "bg-rose-500/15 border border-rose-500/25",
      iconText: "text-rose-400",
    },
    {
      label: t.charts.totalChurnEvents,
      value: summary ? formatCount(summary.total_churn_events) : "—",
      icon: "pie-chart-2",
      accentColor: "bg-amber-400",
      iconBg: "bg-amber-500/15 border border-amber-500/25",
      iconText: "text-amber-400",
    },
    {
      label: t.charts.atRiskSummary,
      value: summary ? formatCount(summary.at_risk_accounts) : "—",
      icon: "danger-triangle",
      accentColor: "bg-amber-400",
      iconBg: "bg-amber-500/15 border border-amber-500/25",
      iconText: "text-amber-400",
    },
    {
      label: t.charts.atRiskMrr,
      value: summary ? formatCurrency(summary.at_risk_mrr, true) : "—",
      icon: "shield-warning",
      accentColor: "bg-rose-500",
      iconBg: "bg-rose-500/15 border border-rose-500/25",
      iconText: "text-rose-400",
    },
  ];

  return (
    <div className="space-y-4">
      {/* Row 1: 4 Executive Churn & Risk Cards with Vertical Colored Accent Edge */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => (
          <div
            key={card.label}
            className="nc-card relative overflow-hidden rounded-2xl p-4"
          >
            <span
              aria-hidden="true"
              className={`absolute inset-y-3 start-0 w-1 rounded-e-full ${card.accentColor}`}
            />
            <div className="flex items-start justify-between gap-2 ps-2">
              <div>
                <div className="text-xs font-semibold text-ink-secondary">
                  {card.label}
                </div>
                <div className="font-numeric mt-2 text-2xl font-extrabold text-ink-primary">
                  {card.value}
                </div>
              </div>
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${card.iconBg}`}
              >
                <SolarIcon name={card.icon} className={`h-5 w-5 ${card.iconText}`} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Row 2: Visual 7 (Cohort Heatmap) + Visual 8 (Coral-Amber Churn Reasons) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <ChartCardShell
            title={t.charts.cohortTitle}
            subtitle={t.charts.cohortSub}
            isLoading={query.isLoading}
            isFetching={query.isFetching}
            isError={query.isError}
            onRetry={() => query.refetch()}
            isEmpty={(query.data?.cohorts.length ?? 0) === 0}
            height={360}
          >
            <EChartBox option={cohortOption} height={360} />
          </ChartCardShell>
        </div>

        <div className="lg:col-span-5">
          <ChartCardShell
            title={t.charts.churnReasonsTitle}
            subtitle={t.charts.churnReasonsSub}
            headerRight={
              <div className="flex rounded-full border border-border bg-subtle/60 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setReasonMetric("lost_mrr")}
                  className={`rounded-full px-2.5 py-1 font-semibold ${
                    reasonMetric === "lost_mrr"
                      ? "bg-surface text-ink-primary shadow-xs"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {t.charts.lostMrr}
                </button>
                <button
                  type="button"
                  onClick={() => setReasonMetric("customers")}
                  className={`rounded-full px-2.5 py-1 font-semibold ${
                    reasonMetric === "customers"
                      ? "bg-surface text-ink-primary shadow-xs"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {t.charts.affectedCustomers}
                </button>
              </div>
            }
            isLoading={query.isLoading}
            isFetching={query.isFetching}
            isError={query.isError}
            onRetry={() => query.refetch()}
            isEmpty={(query.data?.reasons.length ?? 0) === 0}
            height={360}
          >
            <EChartBox
              option={reasonsOption}
              height={360}
              onItemClick={(params) => {
                if (!params.name) return;
                const reason = (
                  params.name === "Business Closure"
                    ? "Business Closure / Downsizing"
                    : params.name
                ) as ChurnReason;
                setSelectedReason((prev) => (prev === reason ? undefined : reason));
              }}
            />
          </ChartCardShell>
        </div>
      </div>

      {/* Row 3: Affected / At-Risk & Churned Accounts Table */}
      <AccountsTable
        initialStatus={["AT_RISK", "CHURNED"]}
        churnReasonFilter={selectedReason}
        onClearExternalFilter={() => setSelectedReason(undefined)}
        pageSize={10}
      />
    </div>
  );
}
