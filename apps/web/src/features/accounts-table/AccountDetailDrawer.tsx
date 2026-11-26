"use client";

import React, { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { EChartsOption } from "echarts";
import { biApi } from "@/services/api-client";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import { formatCurrency, formatPercent } from "@/lib/formatters";
import {
  NOVACLOUD_PALETTES,
  createBaseChartOption,
  createLinearGradient,
} from "@/lib/echarts-theme";
import { EChartBox } from "@/components/charts/EChartBox";
import { ChartPanelSkeleton, ErrorStatePanel } from "@/components/shell/WidgetStates";
import { SolarIcon } from "@/components/icons/SolarIcon";
import { getAccountMonogram, getAvatarGradient } from "./AccountDetailPanel";

interface AccountDetailDrawerProps {
  customerKey: number | null;
  onClose: () => void;
}

export function AccountDetailDrawer({
  customerKey,
  onClose,
}: AccountDetailDrawerProps) {
  const { theme, t } = useThemeLocale();
  const palette = NOVACLOUD_PALETTES[theme];

  useEffect(() => {
    if (customerKey === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [customerKey, onClose]);

  const query = useQuery({
    queryKey: ["account-detail", customerKey],
    queryFn: ({ signal }) => biApi.getAccountDetail(customerKey!, signal),
    enabled: customerKey !== null,
  });

  const historyOption = useMemo<EChartsOption>(() => {
    const hist = query.data?.monthly_history ?? [];
    return {
      ...createBaseChartOption(theme),
      grid: { top: 30, right: 44, bottom: 26, left: 52 },
      legend: {
        top: 0,
        data: [t.accounts.colMrr, t.accounts.colMargin],
      },
      xAxis: {
        type: "category",
        data: hist.map((h) => h.year_month),
      },
      yAxis: [
        {
          type: "value",
          axisLabel: { formatter: (v: number) => formatCurrency(v, true) },
        },
        {
          type: "value",
          min: 0,
          max: 100,
          axisLabel: { formatter: (v: number) => `${v}%` },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: t.accounts.colMrr,
          type: "bar",
          data: hist.map((h) => h.ending_mrr),
          itemStyle: {
            color: createLinearGradient("#38BDF8", "#2563EB"),
            borderRadius: [5, 5, 0, 0],
          },
          barMaxWidth: 20,
        },
        {
          name: t.accounts.colMargin,
          type: "line",
          yAxisIndex: 1,
          smooth: 0.4,
          data: hist.map((h) => h.gross_margin_pct),
          lineStyle: { color: palette.positive, width: 2.5 },
          itemStyle: { color: palette.positive },
        },
      ],
    };
  }, [query.data?.monthly_history, theme, palette, t.accounts]);

  if (customerKey === null) return null;

  const profile = query.data?.profile;

  const statusBadgeClass = (status: string) => {
    if (status === "ACTIVE")
      return "bg-semantic-positive-soft text-semantic-positive border border-semantic-positive/30";
    if (status === "AT_RISK")
      return "bg-semantic-target-soft text-semantic-target border border-semantic-target/30";
    return "bg-semantic-negative-soft text-semantic-negative border border-semantic-negative/30";
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={t.accounts.drawerTitle}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-[560px] flex-col border-s border-border bg-surface shadow-drawer"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            {profile && (
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${getAvatarGradient(profile.customer_key)} font-numeric text-sm font-extrabold text-white`}
              >
                {getAccountMonogram(profile.account_name)}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-ink-secondary">
                  {profile?.account_code ?? `#${customerKey}`}
                </span>
                {profile && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadgeClass(profile.account_status)}`}
                  >
                    {t.accounts[profile.account_status]}
                  </span>
                )}
              </div>
              <h2 className="mt-0.5 truncate font-display text-lg font-bold text-ink-primary">
                {profile?.account_name ?? t.accounts.drawerTitle}
              </h2>
              {profile && (
                <p className="text-xs text-ink-secondary">
                  {profile.region} · {profile.country} · {profile.segment} ·{" "}
                  {profile.plan_name}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.filters.close}
            className="rounded-lg p-1.5 text-ink-secondary transition-colors hover:bg-subtle hover:text-ink-primary"
          >
            <SolarIcon name="close-circle" className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {query.isLoading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-20 animate-pulse rounded-xl bg-subtle" />
                ))}
              </div>
              <ChartPanelSkeleton height={220} />
            </div>
          ) : query.isError ? (
            <ErrorStatePanel
              message={query.error instanceof Error ? query.error.message : undefined}
              onRetry={() => query.refetch()}
              height={220}
            />
          ) : profile ? (
            <>
              {profile.risk_reason && (
                <div className="flex items-start gap-2.5 rounded-xl border border-semantic-target/35 bg-semantic-target-soft p-3 text-xs">
                  <SolarIcon
                    name="shield-warning"
                    className="mt-0.5 h-4 w-4 shrink-0 text-semantic-target"
                  />
                  <div>
                    <div className="font-bold text-ink-primary">
                      {t.accounts.riskReason}
                    </div>
                    <div className="mt-0.5 text-ink-secondary">
                      {profile.risk_reason}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-border bg-subtle/40 p-3">
                  <div className="text-[11px] text-ink-secondary">
                    {t.accounts.currentMrr}
                  </div>
                  <div className="font-numeric mt-1 text-lg font-extrabold text-ink-primary">
                    {formatCurrency(profile.current_mrr, false)}
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-subtle/40 p-3">
                  <div className="text-[11px] text-ink-secondary">
                    {t.accounts.lifetimeRevenue}
                  </div>
                  <div className="font-numeric mt-1 text-lg font-extrabold text-ink-primary">
                    {formatCurrency(profile.lifetime_revenue, true)}
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-subtle/40 p-3">
                  <div className="text-[11px] text-ink-secondary">
                    {t.accounts.healthScore}
                  </div>
                  <div className="font-numeric mt-1 flex items-baseline gap-1 text-lg font-extrabold text-ink-primary">
                    <span>{profile.health_score}</span>
                    <span className="text-xs font-normal text-ink-secondary">/100</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-subtle/30 p-3.5 text-xs">
                <div className="flex items-center gap-2">
                  <SolarIcon name="users-group-rounded" className="h-4 w-4 text-ink-secondary" />
                  <span className="text-ink-secondary">{t.accounts.rep}:</span>
                  <span className="font-semibold text-ink-primary">{profile.rep_name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <SolarIcon name="calendar" className="h-4 w-4 text-ink-secondary" />
                  <span className="text-ink-secondary">{t.accounts.cohort}:</span>
                  <span className="font-mono-date font-semibold text-ink-primary">
                    {profile.cohort_month}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <SolarIcon name="buildings-2" className="h-4 w-4 text-ink-secondary" />
                  <span className="text-ink-secondary">{t.accounts.industry}:</span>
                  <span className="font-semibold text-ink-primary">{profile.industry}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-ink-secondary">{t.accounts.contract}:</span>
                  <span className="font-numeric font-semibold text-ink-primary">
                    {profile.contract_type} ({formatPercent(profile.current_gross_margin_pct, 1)})
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-subtle/25 p-3.5">
                <h3 className="mb-2 text-xs font-bold text-ink-primary">
                  {t.accounts.mrrHistory}
                </h3>
                <EChartBox option={historyOption} height={220} />
              </div>

              <div>
                <h3 className="mb-2 text-xs font-bold text-ink-primary">
                  {t.accounts.churnEventsLog}
                </h3>
                {(query.data?.events.length ?? 0) === 0 ? (
                  <p className="rounded-xl border border-dashed border-border bg-subtle/30 p-3.5 text-xs text-ink-secondary">
                    {t.accounts.noEvents}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {query.data?.events.map((ev) => (
                      <div
                        key={ev.churn_event_id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-semantic-negative/30 bg-semantic-negative-soft p-3 text-xs"
                      >
                        <div className="flex items-start gap-2">
                          <SolarIcon
                            name="danger-triangle"
                            className="mt-0.5 h-4 w-4 shrink-0 text-semantic-negative"
                          />
                          <div>
                            <div className="font-bold text-ink-primary">
                              {ev.event_type === "FULL_CHURN" ? "Full Churn" : "Downgrade"} —{" "}
                              {ev.churn_reason}
                            </div>
                            {ev.notes && (
                              <div
                                dir="ltr"
                                className="mt-0.5 text-start text-[11px] text-ink-secondary"
                              >
                                {ev.notes}
                              </div>
                            )}
                            <div className="font-mono-date mt-1 text-[10px] text-ink-secondary">
                              {ev.event_date}
                            </div>
                          </div>
                        </div>
                        <div
                          dir="ltr"
                          className="font-numeric shrink-0 text-xs font-extrabold text-semantic-negative"
                        >
                          -{formatCurrency(ev.lost_mrr, false)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
