"use client";

import React, { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, ShieldAlert, TrendingDown, Users } from "lucide-react";
import type { EChartsOption } from "echarts";
import type { ChurnReason } from "@novacloud/shared-contracts";
import { biApi } from "@/services/api-client";
import { useGlobalFilters } from "@/features/filters/filter-context";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import {
  NOVACLOUD_PALETTES,
  createBaseChartOption,
  getCrossFilterItemOpacity,
} from "@/lib/echarts-theme";
import { formatCount, formatCurrency, formatPercent } from "@/lib/formatters";
import { ChartCardShell } from "@/components/shell/WidgetStates";
import { EChartBox } from "@/components/charts/EChartBox";
import { AccountsTable } from "@/features/accounts-table/AccountsTable";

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

  // Visual 7: Cohort Retention Heatmap Matrix (M0..M12)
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
        splitArea: { show: true },
      },
      yAxis: {
        type: "category",
        data: yLabels,
        inverse: true,
        axisLabel: { fontSize: 10 },
        splitArea: { show: true },
      },
      visualMap: {
        show: false,
        min: 50,
        max: 100,
        inRange: {
          color:
            theme === "light"
              ? ["#FEE2E2", "#FEF3C7", "#BAE6FD", "#0369A1"]
              : ["#7F1D1D", "#78350F", "#075985", "#0284C7"],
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
            fontFamily: "JetBrains Mono, sans-serif",
            color: theme === "light" ? "#111318" : "#F8FAFC",
            formatter: (p: { value?: unknown }) => {
              const arr = p.value as number[];
              return `${Math.round(arr[2] ?? 0)}%`;
            },
          },
          itemStyle: {
            borderColor: palette.surface,
            borderWidth: 2,
            borderRadius: 3,
          },
        },
      ],
    };
  }, [query.data?.cohorts, theme, palette]);

  // Visual 8: Churn Reasons Horizontal Bar Chart (Sorted Descending)
  const reasonsOption = useMemo<EChartsOption>(() => {
    const reasons = [...(query.data?.reasons ?? [])].reverse();
    const activeList = selectedReason ? [selectedReason] : [];

    return {
      ...createBaseChartOption(theme),
      grid: { top: 14, right: 64, bottom: 22, left: 10, containLabel: true },
      xAxis: {
        type: "value",
        max: (val) => Math.ceil(val.max * 1.15),
        axisLabel: {
          formatter: (v: number) =>
            reasonMetric === "lost_mrr" ? formatCurrency(v, true) : formatCount(v),
        },
      },
      yAxis: {
        type: "category",
        data: reasons.map((r) => r.reason),
        axisLabel: {
          width: 135,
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
          barMaxWidth: 24,
          data: reasons.map((r) => ({
            value: reasonMetric === "lost_mrr" ? r.lost_mrr : r.affected_customers,
            itemStyle: {
              color: palette.negative,
              borderRadius: [0, 3, 3, 0],
              opacity: getCrossFilterItemOpacity(r.reason, activeList),
            },
          })),
          label: {
            show: true,
            position: "right",
            fontFamily: "JetBrains Mono, sans-serif",
            fontSize: 11,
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

  return (
    <div className="space-y-5">
      {/* Executive Churn & At-Risk Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-border bg-surface p-3.5 shadow-card">
          <div className="flex items-center justify-between text-xs text-ink-secondary">
            <span>{t.charts.totalLostMrr}</span>
            <TrendingDown className="h-4 w-4 text-semantic-negative" />
          </div>
          <div className="mt-1.5 font-display text-xl font-bold tabular-nums text-semantic-negative">
            {summary ? formatCurrency(summary.total_lost_mrr, true) : "—"}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-surface p-3.5 shadow-card">
          <div className="flex items-center justify-between text-xs text-ink-secondary">
            <span>{t.charts.totalChurnEvents}</span>
            <AlertTriangle className="h-4 w-4 text-semantic-negative" />
          </div>
          <div className="mt-1.5 font-display text-xl font-bold tabular-nums text-ink-primary">
            {summary ? formatCount(summary.total_churn_events) : "—"}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-surface p-3.5 shadow-card">
          <div className="flex items-center justify-between text-xs text-ink-secondary">
            <span>{t.charts.atRiskSummary}</span>
            <Users className="h-4 w-4 text-semantic-target" />
          </div>
          <div className="mt-1.5 font-display text-xl font-bold tabular-nums text-semantic-target">
            {summary ? formatCount(summary.at_risk_accounts) : "—"}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-surface p-3.5 shadow-card">
          <div className="flex items-center justify-between text-xs text-ink-secondary">
            <span>{t.charts.atRiskMrr}</span>
            <ShieldAlert className="h-4 w-4 text-semantic-target" />
          </div>
          <div className="mt-1.5 font-display text-xl font-bold tabular-nums text-ink-primary">
            {summary ? formatCurrency(summary.at_risk_mrr, true) : "—"}
          </div>
        </div>
      </div>

      {/* Visual 7 (Cohort Heatmap) + Visual 8 (Churn Reasons) */}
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
              <div className="flex rounded-md border border-border bg-subtle/70 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setReasonMetric("lost_mrr")}
                  className={`rounded px-2 py-1 font-medium ${
                    reasonMetric === "lost_mrr"
                      ? "bg-surface text-ink-primary shadow-sm"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {t.charts.lostMrr}
                </button>
                <button
                  type="button"
                  onClick={() => setReasonMetric("customers")}
                  className={`rounded px-2 py-1 font-medium ${
                    reasonMetric === "customers"
                      ? "bg-surface text-ink-primary shadow-sm"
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
                const reason = params.name as ChurnReason;
                setSelectedReason((prev) => (prev === reason ? undefined : reason));
              }}
            />
          </ChartCardShell>
        </div>
      </div>

      {/* Affected / At-Risk & Churned Accounts Table */}
      <AccountsTable
        initialStatus={["AT_RISK", "CHURNED"]}
        churnReasonFilter={selectedReason}
        onClearExternalFilter={() => setSelectedReason(undefined)}
        pageSize={10}
      />
    </div>
  );
}
