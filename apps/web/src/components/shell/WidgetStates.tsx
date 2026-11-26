"use client";

import React from "react";
import { AlertTriangle, Inbox, RefreshCw, RotateCcw } from "lucide-react";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import { useGlobalFilters } from "@/features/filters/filter-context";

/**
 * Exact-height Skeleton matching KPI Cards (No Layout Shift).
 */
export function KpiCardSkeleton() {
  return (
    <div className="nc-card flex h-[156px] flex-col justify-between rounded-lg border border-border bg-surface p-4 shadow-card">
      <div className="flex items-center justify-between">
        <div className="h-3.5 w-28 animate-pulse rounded bg-subtle" />
        <div className="h-5 w-14 animate-pulse rounded-full bg-subtle" />
      </div>
      <div className="h-8 w-32 animate-pulse rounded bg-subtle" />
      <div className="flex items-center justify-between gap-3">
        <div className="h-3 w-24 animate-pulse rounded bg-subtle" />
        <div className="h-8 w-20 animate-pulse rounded bg-subtle" />
      </div>
    </div>
  );
}

/**
 * Exact-height Skeleton matching Chart Panels (No Layout Shift).
 */
export function ChartPanelSkeleton({ height = 320 }: { height?: number }) {
  return (
    <div
      style={{ height }}
      className="flex w-full flex-col justify-end gap-2 rounded-md bg-subtle/40 p-4"
    >
      <div className="flex h-full items-end gap-3">
        {[58, 72, 65, 84, 78, 90, 69, 82].map((pct, idx) => (
          <div
            key={idx}
            style={{ height: `${pct}%` }}
            className="flex-1 animate-pulse rounded-t bg-subtle"
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Subtle progress line during Keep-Previous-Data refetching.
 */
export function SubtleUpdatingBar({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div
      aria-label="Updating data"
      className="absolute inset-x-0 top-0 h-0.5 overflow-hidden rounded-t-lg bg-semantic-actual-soft"
    >
      <div className="h-full w-1/3 animate-pulse bg-semantic-actual" />
    </div>
  );
}

/**
 * Empty State with direct Reset Filters CTA.
 */
export function EmptyStatePanel({ height = 260 }: { height?: number }) {
  const { t } = useThemeLocale();
  const { resetAllFilters } = useGlobalFilters();

  return (
    <div
      style={{ minHeight: height }}
      className="flex flex-col items-center justify-center rounded-md border border-dashed border-border bg-subtle/30 p-6 text-center"
    >
      <Inbox className="mb-2 h-8 w-8 text-ink-secondary" />
      <p className="text-sm font-semibold text-ink-primary">{t.states.emptyTitle}</p>
      <p className="mt-1 max-w-xs text-xs text-ink-secondary">{t.states.emptyDesc}</p>
      <button
        type="button"
        onClick={resetAllFilters}
        className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-action px-3 py-1.5 text-xs font-medium text-action-foreground transition-opacity hover:opacity-90"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        <span>{t.filters.resetAll}</span>
      </button>
    </div>
  );
}

/**
 * Isolated Per-Widget Error State with Retry button.
 */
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
      className="flex flex-col items-center justify-center rounded-md border border-semantic-negative/30 bg-semantic-negative-soft p-6 text-center"
    >
      <AlertTriangle className="mb-2 h-7 w-7 text-semantic-negative" />
      <p className="text-sm font-semibold text-ink-primary">{t.states.errorTitle}</p>
      {message && (
        <p className="mt-1 max-w-sm text-xs text-ink-secondary">{message}</p>
      )}
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink-primary transition-colors hover:bg-subtle"
      >
        <RefreshCw className="h-3.5 w-3.5" />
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
  height = 320,
  children,
}: ChartCardShellProps) {
  return (
    <section className="nc-chart-panel relative flex flex-col rounded-lg border border-border bg-surface p-4 shadow-card">
      <SubtleUpdatingBar active={!isLoading && isFetching} />

      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-ink-primary">
            {title}
          </h3>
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
