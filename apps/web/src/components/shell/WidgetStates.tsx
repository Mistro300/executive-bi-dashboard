"use client";

import React from "react";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import { useGlobalFilters } from "@/features/filters/filter-context";
import { SolarIcon } from "@/components/icons/SolarIcon";

export function KpiCardSkeleton() {
  return (
    <div className="nc-card flex h-[158px] flex-col justify-between rounded-2xl p-4">
      <div className="flex items-start justify-between">
        <div className="space-y-2">
          <div className="h-3.5 w-24 animate-pulse rounded-md bg-subtle" />
          <div className="h-8 w-28 animate-pulse rounded-md bg-subtle" />
        </div>
        <div className="h-10 w-10 animate-pulse rounded-xl bg-subtle" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="h-5 w-16 animate-pulse rounded-full bg-subtle" />
        <div className="h-7 w-24 animate-pulse rounded-md bg-subtle" />
      </div>
    </div>
  );
}

export function ChartPanelSkeleton({ height = 310 }: { height?: number }) {
  return (
    <div
      style={{ height }}
      className="flex w-full flex-col justify-end gap-2 rounded-xl bg-subtle/35 p-4"
    >
      <div className="flex h-full items-end gap-3">
        {[58, 72, 65, 84, 78, 90, 69, 82].map((pct, idx) => (
          <div
            key={idx}
            style={{ height: `${pct}%` }}
            className="flex-1 animate-pulse rounded-t-lg bg-subtle/80"
          />
        ))}
      </div>
    </div>
  );
}

export function SubtleUpdatingBar({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div
      aria-label="Updating data"
      className="absolute inset-x-0 top-0 h-0.5 overflow-hidden rounded-t-2xl bg-semantic-actual-soft"
    >
      <div className="h-full w-1/3 animate-pulse bg-semantic-actual" />
    </div>
  );
}

export function EmptyStatePanel({ height = 260 }: { height?: number }) {
  const { t } = useThemeLocale();
  const { resetAllFilters } = useGlobalFilters();

  return (
    <div
      style={{ minHeight: height }}
      className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-subtle/25 p-6 text-center"
    >
      <SolarIcon name="inbox" className="mb-2.5 h-10 w-10 text-ink-secondary" />
      <p className="text-sm font-bold text-ink-primary">{t.states.emptyTitle}</p>
      <p className="mt-1 max-w-xs text-xs text-ink-secondary">{t.states.emptyDesc}</p>
      <button
        type="button"
        onClick={resetAllFilters}
        className="nc-export-btn mt-3.5 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
      >
        <SolarIcon name="restart" className="h-4 w-4" />
        <span>{t.filters.resetAll}</span>
      </button>
    </div>
  );
}

export function ErrorStatePanel({
  message,
  onRetry,
  height = 260,
}: {
  message?: string;
  onRetry: () => void;
  height?: number;
}) {
  const { t } = useThemeLocale();
  return (
    <div
      style={{ minHeight: height }}
      className="flex flex-col items-center justify-center rounded-xl border border-semantic-negative/30 bg-semantic-negative-soft p-6 text-center"
    >
      <SolarIcon name="danger-triangle" className="mb-2 h-9 w-9 text-semantic-negative" />
      <p className="text-sm font-bold text-ink-primary">{t.states.errorTitle}</p>
      {message && <p className="mt-1 max-w-sm text-xs text-ink-secondary">{message}</p>}
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-ink-primary transition-colors hover:bg-subtle"
      >
        <SolarIcon name="restart" className="h-4 w-4" />
        <span>{t.states.retry}</span>
      </button>
    </div>
  );
}

interface ChartCardShellProps {
  title: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  errorMessage?: string;
  isEmpty?: boolean;
  onRetry: () => void;
  height?: number;
  children: React.ReactNode;
}

export function ChartCardShell({
  title,
  subtitle,
  headerRight,
  isLoading,
  isFetching,
  isError,
  errorMessage,
  isEmpty = false,
  onRetry,
  height = 310,
  children,
}: ChartCardShellProps) {
  return (
    <section className="nc-chart-panel relative flex flex-col rounded-2xl p-5">
      <SubtleUpdatingBar active={!isLoading && isFetching} />

      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-bold text-ink-primary">{title}</h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-ink-secondary">{subtitle}</p>
          )}
        </div>
        {headerRight && <div className="flex items-center gap-2">{headerRight}</div>}
      </div>

      {isLoading ? (
        <ChartPanelSkeleton height={height} />
      ) : isError ? (
        <ErrorStatePanel message={errorMessage} onRetry={onRetry} height={height} />
      ) : isEmpty ? (
        <EmptyStatePanel height={height} />
      ) : (
        children
      )}
    </section>
  );
}
