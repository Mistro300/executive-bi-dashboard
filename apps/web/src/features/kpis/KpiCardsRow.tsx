"use client";

import React from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { KpiCardItem, KpiKey } from "@novacloud/shared-contracts";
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
import { SolarIcon, type SolarIconName } from "@/components/icons/SolarIcon";

const KPI_ICON_STYLES: Record<
  KpiKey,
  { icon: SolarIconName; bgClass: string; textClass: string; strokeColor: string }
> = {
  total_revenue: {
    icon: "wallet-money",
    bgClass: "bg-emerald-500/15 border border-emerald-500/25",
    textClass: "text-emerald-400 dark:text-emerald-400 text-emerald-600",
    strokeColor: "#10B981",
  },
  mrr: {
    icon: "database",
    bgClass: "bg-sky-500/15 border border-sky-500/25",
    textClass: "text-sky-500 dark:text-sky-400",
    strokeColor: "#38BDF8",
  },
  gross_margin_pct: {
    icon: "pie-chart-2",
    bgClass: "bg-amber-500/15 border border-amber-500/25",
    textClass: "text-amber-500 dark:text-amber-400",
    strokeColor: "#34D399",
  },
  logo_churn_pct: {
    icon: "user-cross-rounded",
    bgClass: "bg-rose-500/15 border border-rose-500/25",
    textClass: "text-rose-500 dark:text-rose-400",
    strokeColor: "#FB7185",
  },
  nrr_pct: {
    icon: "refresh-circle",
    bgClass: "bg-rose-500/15 border border-rose-500/25",
    textClass: "text-rose-500 dark:text-rose-400",
    strokeColor: "#FB7185",
  },
};

function GlowingAreaSparkline({
  id,
  points,
  color,
  referenceThreshold,
}: {
  id: string;
  points: Array<{ period: string; value: number }>;
  color: string;
  referenceThreshold: number | null;
}) {
  if (points.length < 2) return null;
  const values = points.map((p) => p.value);
  const allVals =
    referenceThreshold !== null ? [...values, referenceThreshold] : values;
  const min = Math.min(...allVals);
  const max = Math.max(...allVals);
  const span = max - min || 1;
  const width = 180;
  const height = 34;
  const padY = 4;

  const coords = points.map((p, i) => ({
    x: (i / (points.length - 1)) * width,
    y: height - padY - ((p.value - min) / span) * (height - padY * 2),
  }));

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${width},${height} L0,${height} Z`;

  const refY =
    referenceThreshold !== null
      ? height - padY - ((referenceThreshold - min) / span) * (height - padY * 2)
      : null;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-8 w-full overflow-visible"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.34" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      {refY !== null && (
        <line
          x1="0"
          y1={refY}
          x2={width}
          y2={refY}
          stroke="var(--nc-target)"
          strokeWidth="1"
          strokeDasharray="3 3"
          opacity="0.7"
        />
      )}
      <path d={areaPath} fill={`url(#spark-${id})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function KpiCard({ card, isFetching }: { card: KpiCardItem; isFetching: boolean }) {
  const { t } = useThemeLocale();
  const style = KPI_ICON_STYLES[card.key];
  const label = t.kpis[card.key];

  const primaryText =
    card.unit === "currency"
      ? formatCurrency(card.value, true)
      : formatPercent(card.value, 1);

  const badgeTone =
    card.semantic_status === "positive"
      ? "bg-semantic-positive-soft text-semantic-positive border border-semantic-positive/25"
      : card.semantic_status === "negative"
        ? "bg-semantic-negative-soft text-semantic-negative border border-semantic-negative/25"
        : "bg-semantic-neutral-soft text-semantic-neutral border border-border";

  const deltaDisplay = !card.comparison_available
    ? t.kpis.noComparison
    : card.unit === "percent"
      ? formatSignedDelta(card.variance_abs, "percent")
      : formatSignedPct(card.variance_pct);

  const sparkStroke =
    card.key === "nrr_pct"
      ? card.value >= 100
        ? "#34D399"
        : "#FB7185"
      : card.key === "logo_churn_pct"
        ? card.semantic_status === "positive"
          ? "#34D399"
          : "#FB7185"
        : style.strokeColor;

  const renderSecondaryText = () => {
    if (!card.secondary_metric) return null;
    const sm = card.secondary_metric;
    if (sm.key === "active_accounts") {
      return `${formatCount(sm.value)} ${t.kpis.activeAccounts}`;
    }
    if (sm.key === "churned_accounts") {
      return `${formatCount(sm.value)} ${t.kpis.churnedAccounts}`;
    }
    if (sm.key === "gross_profit") {
      return `${t.kpis.grossProfit}: ${formatCurrency(sm.value, true)}`;
    }
    return null;
  };

  const showSparkline =
    card.key === "gross_margin_pct" || card.key === "nrr_pct";

  return (
    <article className="nc-card relative flex min-h-[164px] flex-col justify-between rounded-2xl p-4 transition-all duration-200 hover:border-border-strong">
      <SubtleUpdatingBar active={isFetching} />

      {/* Top Row: Label + Primary Value on one side, Duotone Icon Badge on the opposite */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold leading-snug text-ink-secondary">
            {label}
          </div>
          <div
            dir="ltr"
            data-financial="true"
            className="font-numeric mt-2 text-start text-[26px] font-extrabold leading-none tracking-tight text-ink-primary"
          >
            {primaryText}
          </div>
        </div>

        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${style.bgClass}`}
        >
          <SolarIcon name={style.icon} className={`h-5 w-5 ${style.textClass}`} />
        </div>
      </div>

      {/* Middle Row: Variance Pill Badge */}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span
          className={`font-numeric inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeTone}`}
        >
          {card.comparison_available && card.variance_abs !== null ? (
            <SolarIcon
              name={card.variance_abs >= 0 ? "arrow-up" : "arrow-down"}
              className="h-3 w-3"
            />
          ) : null}
          <span dir="ltr">{deltaDisplay}</span>
        </span>

        {card.key === "total_revenue" && card.target_attainment_pct !== null && (
          <span dir="ltr" className="font-numeric text-xs font-bold text-ink-primary">
            {formatPercent(card.target_attainment_pct, 1)}
          </span>
        )}
      </div>

      {/* Bottom Row: Attainment Gradient Bar / Glowing Area Sparkline / Secondary Subtitle */}
      <div className="mt-3">
        {card.key === "total_revenue" && card.target_attainment_pct !== null ? (
          <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
            <div
              style={{
                width: `${Math.min(100, Math.max(4, card.target_attainment_pct))}%`,
                background:
                  "linear-gradient(90deg, #10B981 0%, #34D399 65%, #FBBF24 100%)",
              }}
              className="h-full rounded-full shadow-[0_0_10px_rgba(16,185,129,0.45)] transition-all duration-500"
            />
          </div>
        ) : showSparkline ? (
          <GlowingAreaSparkline
            id={card.key}
            points={card.sparkline}
            color={sparkStroke}
            referenceThreshold={card.key === "nrr_pct" ? 100 : null}
          />
        ) : (
          <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-[11px] font-medium text-ink-secondary">
            <span className="font-numeric whitespace-nowrap">
              {renderSecondaryText()}
            </span>
          </div>
        )}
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
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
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
        height={164}
      />
    );
  }

  const cards = query.data?.cards ?? [];
  const compUnavailable = query.data && !query.data.meta.comparison_available;

  return (
    <div className="space-y-2.5">
      {compUnavailable && (
        <div className="flex items-center gap-2 rounded-xl border border-semantic-target/35 bg-semantic-target-soft px-3.5 py-2 text-xs font-medium text-ink-primary">
          <SolarIcon
            name="info-circle"
            className="h-4 w-4 shrink-0 text-semantic-target"
          />
          <span>{t.filters.comparisonUnavailable}</span>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map((card) => (
          <KpiCard key={card.key} card={card} isFetching={query.isFetching} />
        ))}
      </div>
    </div>
  );
}
