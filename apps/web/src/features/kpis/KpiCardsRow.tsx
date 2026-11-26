"use client";

import React from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, Info, Minus } from "lucide-react";
import type { KpiCardItem } from "@novacloud/shared-contracts";
import { useGlobalFilters } from "@/features/filters/filter-context";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import { biApi } from "@/services/api-client";
import {
  formatCount,
  formatCurrency,
  formatPercent,
  formatSignedDelta,
  formatSignedPct,
} from "@/lib/formatters";
import {
  ErrorStatePanel,
  KpiCardSkeleton,
  SubtleUpdatingBar,
} from "@/components/shell/WidgetStates";

function MiniSparkline({
  points,
  colorVar,
  referenceThreshold,
}: {
  points: Array<{ period: string; value: number }>;
  colorVar: string;
  referenceThreshold: number | null;
}) {
  if (points.length < 2) return null;
  const values = points.map((p) => p.value);
  const allVals =
    referenceThreshold !== null ? [...values, referenceThreshold] : values;
  const min = Math.min(...allVals);
  const max = Math.max(...allVals);
  const span = max - min || 1;
  const width = 96;
  const height = 30;
  const pad = 3;

  const coords = points
    .map((p, i) => {
      const x = pad + (i / (points.length - 1)) * (width - pad * 2);
      const y = height - pad - ((p.value - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const refY =
    referenceThreshold !== null
      ? height - pad - ((referenceThreshold - min) / span) * (height - pad * 2)
      : null;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      {refY !== null && (
        <line
          x1={pad}
          y1={refY}
          x2={width - pad}
          y2={refY}
          stroke="var(--nc-target)"
          strokeWidth="1"
          strokeDasharray="2.5 2.5"
          opacity="0.85"
        />
      )}
      <polyline
        fill="none"
        stroke={colorVar}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
}

function KpiCard({ card, isFetching }: { card: KpiCardItem; isFetching: boolean }) {
  const { t } = useThemeLocale();
  const { filters } = useGlobalFilters();

  const label = t.kpis[card.key];
  const primaryText =
    card.unit === "currency"
      ? formatCurrency(card.value, true)
      : formatPercent(card.value, 1);

  const badgeTone =
    card.semantic_status === "positive"
      ? "bg-semantic-positive-soft text-semantic-positive"
      : card.semantic_status === "negative"
        ? "bg-semantic-negative-soft text-semantic-negative"
        : "bg-semantic-neutral-soft text-semantic-neutral";

  const sparkColor =
    card.key === "logo_churn_pct"
      ? card.semantic_status === "positive"
        ? "var(--nc-positive)"
        : "var(--nc-negative)"
      : "var(--nc-actual)";

  const compareLabel =
    filters.compare === "target"
      ? t.kpis.vsTarget
      : filters.compare === "yoy"
        ? t.kpis.vsYoy
        : t.kpis.vsPrev;

  const deltaDisplay = !card.comparison_available
    ? t.kpis.noComparison
    : card.unit === "percent"
      ? formatSignedDelta(card.variance_abs, "percent")
      : formatSignedPct(card.variance_pct);

  const renderSecondary = () => {
    if (!card.secondary_metric) return null;
    const sm = card.secondary_metric;
    if (sm.key === "target_revenue") {
      return `${t.kpis.target}: ${formatCurrency(sm.value, true)}`;
    }
    if (sm.key === "active_accounts") {
      return `${formatCount(sm.value)} ${t.kpis.activeAccounts}`;
    }
    if (sm.key === "gross_profit") {
      return `${t.kpis.grossProfit}: ${formatCurrency(sm.value, true)}`;
    }
    if (sm.key === "churned_accounts") {
      return `${formatCount(sm.value)} ${t.kpis.churnedAccounts}`;
    }
    if (sm.key === "benchmark_nrr") {
      return `${t.kpis.benchmark}: ${formatPercent(sm.value, 0)}`;
    }
    return null;
  };

  const showRefLine =
    card.key === "logo_churn_pct" || card.key === "nrr_pct";

  return (
    <article className="nc-card relative flex min-h-[156px] flex-col justify-between rounded-lg border border-border bg-surface p-4 shadow-card transition-colors">
      <SubtleUpdatingBar active={isFetching} />

      {/* Top Row: KPI Title + Semantic Variance Badge */}
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-ink-secondary leading-snug">
          {label}
        </span>
        <span
          className={`tabular-nums inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeTone}`}
        >
          {card.comparison_available && card.variance_abs !== null ? (
            card.variance_abs > 0 ? (
              <ArrowUpRight className="h-3 w-3" />
            ) : card.variance_abs < 0 ? (
              <ArrowDownRight className="h-3 w-3" />
            ) : (
              <Minus className="h-3 w-3" />
            )
          ) : null}
          <span>{deltaDisplay}</span>
        </span>
      </div>

      {/* Primary KPI Figure */}
      <div className="my-2">
        <div
          data-financial="true"
          className="font-display text-2xl font-bold tracking-tight text-ink-primary tabular-nums"
        >
          {primaryText}
        </div>

        {/* Target Attainment Progress Bar on Total Revenue */}
        {card.key === "total_revenue" && card.target_attainment_pct !== null && (
          <div className="mt-2">
            <div className="mb-1 flex items-center justify-between text-[11px] text-ink-secondary">
              <span>{t.kpis.targetAttainment}</span>
              <span className="tabular-nums font-semibold text-ink-primary">
                {formatPercent(card.target_attainment_pct, 1)}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
              <div
                style={{
                  width: `${Math.min(100, Math.max(0, card.target_attainment_pct))}%`,
                }}
                className={`h-full rounded-full transition-all duration-300 ${
                  card.target_attainment_pct >= 100
                    ? "bg-semantic-positive"
                    : "bg-semantic-actual"
                }`}
              />
            </div>
          </div>
        )}
      </div>

      {/* Footer: Secondary Context + Sparkline */}
      <div className="flex items-end justify-between gap-2 pt-1">
        <div className="min-w-0 text-[11px] text-ink-secondary">
          <div className="truncate font-medium text-ink-primary/85 tabular-nums">
            {renderSecondary()}
          </div>
          <div className="truncate text-[10px] text-ink-secondary">
            {compareLabel}
          </div>
        </div>
        <MiniSparkline
          points={card.sparkline}
          colorVar={sparkColor}
          referenceThreshold={showRefLine ? card.reference_threshold : null}
        />
      </div>
    </article>
  );
}

export function KpiCardsRow() {
  const { filters } = useGlobalFilters();
  const { t } = useThemeLocale();

  const query = useQuery({
    queryKey: ["analytics-kpis", filters],
    queryFn: ({ signal }) => biApi.getKpis(filters, signal),
    placeholderData: keepPreviousData,
  });

  if (query.isLoading) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <KpiCardSkeleton key={i} />
        ))}
      </div>
    );
  }

  if (query.isError) {
    return (
      <ErrorStatePanel
        message={query.error instanceof Error ? query.error.message : undefined}
        onRetry={() => query.refetch()}
        height={156}
      />
    );
  }

  const cards = query.data?.cards ?? [];
  const compUnavailable = query.data && !query.data.meta.comparison_available;

  return (
    <div className="space-y-2">
      {compUnavailable && (
        <div className="flex items-center gap-2 rounded-md border border-semantic-target/30 bg-semantic-target-soft px-3 py-1.5 text-xs text-ink-primary">
          <Info className="h-3.5 w-3.5 shrink-0 text-semantic-target" />
          <span>{t.filters.comparisonUnavailable}</span>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((card) => (
          <KpiCard key={card.key} card={card} isFetching={query.isFetching} />
        ))}
      </div>
    </div>
  );
}
