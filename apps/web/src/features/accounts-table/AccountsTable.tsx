"use client";

import React, { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import type { AccountRow, AccountStatus, ChurnReason } from "@novacloud/shared-contracts";
import { biApi } from "@/services/api-client";
import { useGlobalFilters } from "@/features/filters/filter-context";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import { formatCurrency, formatPercent } from "@/lib/formatters";
import {
  EmptyStatePanel,
  ErrorStatePanel,
  SubtleUpdatingBar,
} from "@/components/shell/WidgetStates";
import { AccountDetailDrawer } from "./AccountDetailDrawer";

interface AccountsTableProps {
  initialStatus?: AccountStatus[];
  churnReasonFilter?: ChurnReason;
  movementFilter?: "all" | "expansion" | "contraction" | "churned";
  onClearExternalFilter?: () => void;
  pageSize?: number;
  title?: string;
}

const columnHelper = createColumnHelper<AccountRow>();

export function AccountsTable({
  initialStatus = [],
  churnReasonFilter,
  movementFilter = "all",
  onClearExternalFilter,
  pageSize = 20,
  title,
}: AccountsTableProps) {
  const { filters } = useGlobalFilters();
  const { t, dir } = useThemeLocale();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState<AccountStatus[]>(initialStatus);
  const [sortBy, setSortBy] = useState<string>("mrr_amount");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [activeCustomerKey, setActiveCustomerKey] = useState<number | null>(null);

  // Sync external filter updates
  useEffect(() => {
    setPage(1);
  }, [filters, debouncedSearch, selectedStatuses, churnReasonFilter, movementFilter]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = useQuery({
    queryKey: [
      "analytics-accounts",
      filters,
      page,
      pageSize,
      debouncedSearch,
      selectedStatuses,
      churnReasonFilter,
      movementFilter,
      sortBy,
      sortDir,
    ],
    queryFn: ({ signal }) =>
      biApi.getAccounts(
        filters,
        {
          page,
          pageSize,
          search: debouncedSearch,
          status: selectedStatuses,
          churnReason: churnReasonFilter,
          movementFilter,
          sortBy,
          sortDir,
        },
        signal
      ),
    placeholderData: keepPreviousData,
  });

  const toggleSort = (field: string) => {
    if (sortBy === field) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(field);
      setSortDir("desc");
    }
  };

  const renderSortIcon = (field: string) => {
    if (sortBy !== field) return <ArrowUpDown className="h-3 w-3 opacity-45" />;
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-semantic-actual" />
    ) : (
      <ArrowDown className="h-3 w-3 text-semantic-actual" />
    );
  };

  const statusBadge = (status: AccountStatus) => {
    const cls =
      status === "ACTIVE"
        ? "bg-semantic-positive-soft text-semantic-positive"
        : status === "AT_RISK"
          ? "bg-semantic-target-soft text-semantic-target"
          : "bg-semantic-negative-soft text-semantic-negative";
    return (
      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>
        {t.accounts[status]}
      </span>
    );
  };

  const columns = useMemo(
    () => [
      columnHelper.accessor("account_name", {
        header: () => (
          <button
            type="button"
            onClick={() => toggleSort("account_name")}
            className="flex items-center gap-1 font-semibold"
          >
            <span>{t.accounts.colAccount}</span>
            {renderSortIcon("account_name")}
          </button>
        ),
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="min-w-[170px]">
              <div className="font-medium text-ink-primary">{row.account_name}</div>
              <div className="flex items-center gap-1.5 text-[11px] text-ink-secondary">
                <span className="font-mono">{row.account_code}</span>
                <span>·</span>
                <span>{row.rep_name}</span>
              </div>
              {row.risk_reason && (
                <div className="mt-0.5 max-w-[240px] truncate text-[10px] text-semantic-target">
                  {row.risk_reason}
                </div>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor("region", {
        header: () => (
          <button
            type="button"
            onClick={() => toggleSort("region")}
            className="flex items-center gap-1 font-semibold"
          >
            <span>{t.accounts.colRegion}</span>
            {renderSortIcon("region")}
          </button>
        ),
        cell: (info) => (
          <div>
            <div className="text-xs font-medium text-ink-primary">{info.getValue()}</div>
            <div className="text-[11px] text-ink-secondary">{info.row.original.country}</div>
          </div>
        ),
      }),
      columnHelper.accessor("segment", {
        header: () => (
          <button
            type="button"
            onClick={() => toggleSort("segment")}
            className="flex items-center gap-1 font-semibold"
          >
            <span>{t.accounts.colSegment}</span>
            {renderSortIcon("segment")}
          </button>
        ),
        cell: (info) => <span className="text-xs text-ink-primary">{info.getValue()}</span>,
      }),
      columnHelper.accessor("plan_name", {
        header: () => (
          <button
            type="button"
            onClick={() => toggleSort("plan_name")}
            className="flex items-center gap-1 font-semibold"
          >
            <span>{t.accounts.colPlan}</span>
            {renderSortIcon("plan_name")}
          </button>
        ),
        cell: (info) => (
          <span className="rounded border border-border bg-subtle/60 px-2 py-0.5 text-[11px] font-medium text-ink-primary">
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor("mrr_amount", {
        header: () => (
          <button
            type="button"
            onClick={() => toggleSort("mrr_amount")}
            className="flex items-center gap-1 font-semibold"
          >
            <span>{t.accounts.colMrr}</span>
            {renderSortIcon("mrr_amount")}
          </button>
        ),
        cell: (info) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-ink-primary">
            {formatCurrency(info.getValue(), false)}
          </span>
        ),
      }),
      columnHelper.accessor("gross_margin_pct", {
        header: () => (
          <button
            type="button"
            onClick={() => toggleSort("gross_margin_pct")}
            className="flex items-center gap-1 font-semibold"
          >
            <span>{t.accounts.colMargin}</span>
            {renderSortIcon("gross_margin_pct")}
          </button>
        ),
        cell: (info) => (
          <span className="font-mono text-xs tabular-nums text-ink-primary">
            {formatPercent(info.getValue(), 1)}
          </span>
        ),
      }),
      columnHelper.accessor("health_score", {
        header: () => (
          <button
            type="button"
            onClick={() => toggleSort("health_score")}
            className="flex items-center gap-1 font-semibold"
          >
            <span>{t.accounts.colHealth}</span>
            {renderSortIcon("health_score")}
          </button>
        ),
        cell: (info) => {
          const score = info.getValue();
          const barColor =
            score >= 70
              ? "bg-semantic-positive"
              : score >= 45
                ? "bg-semantic-target"
                : "bg-semantic-negative";
          return (
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-14 overflow-hidden rounded-full bg-subtle">
                <div style={{ width: `${score}%` }} className={`h-full ${barColor}`} />
              </div>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-ink-primary">
                {score}
              </span>
            </div>
          );
        },
      }),
      columnHelper.accessor("account_status", {
        header: () => (
          <button
            type="button"
            onClick={() => toggleSort("account_status")}
            className="flex items-center gap-1 font-semibold"
          >
            <span>{t.accounts.colStatus}</span>
            {renderSortIcon("account_status")}
          </button>
        ),
        cell: (info) => statusBadge(info.getValue()),
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, sortBy, sortDir]
  );

  const table = useReactTable({
    data: query.data?.rows ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    pageCount: query.data?.pagination.total_pages ?? 1,
  });

  const statusCounts = query.data?.status_counts ?? {
    ACTIVE: 0,
    AT_RISK: 0,
    CHURNED: 0,
  };
  const totalStatusAll =
    statusCounts.ACTIVE + statusCounts.AT_RISK + statusCounts.CHURNED;

  const statusPills: Array<{ key: AccountStatus | "ALL"; label: string; count: number }> = [
    { key: "ALL", label: t.accounts.allStatuses, count: totalStatusAll },
    { key: "ACTIVE", label: t.accounts.ACTIVE, count: statusCounts.ACTIVE },
    { key: "AT_RISK", label: t.accounts.AT_RISK, count: statusCounts.AT_RISK },
    { key: "CHURNED", label: t.accounts.CHURNED, count: statusCounts.CHURNED },
  ];

  const pagination = query.data?.pagination;

  return (
    <>
      <section className="nc-card relative rounded-lg border border-border bg-surface shadow-card">
        <SubtleUpdatingBar active={!query.isLoading && query.isFetching} />

        {/* Table Header & Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-ink-primary">
              {title ?? t.accounts.title}
            </h3>
            <p className="mt-0.5 text-xs text-ink-secondary">{t.accounts.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="relative">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-secondary" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t.accounts.searchPlaceholder}
                className="h-8 w-80 max-w-full rounded-md border border-border bg-canvas/50 pe-3 ps-8 text-xs text-ink-primary placeholder:text-ink-secondary focus:border-semantic-actual focus:outline-none"
              />
            </div>

            {/* Status Filter Pills */}
            <div className="flex items-center gap-1 rounded-md border border-border bg-subtle/60 p-0.5">
              {statusPills.map((pill) => {
                const isActive =
                  pill.key === "ALL"
                    ? selectedStatuses.length === 0
                    : selectedStatuses.includes(pill.key);
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => {
                      if (pill.key === "ALL") setSelectedStatuses([]);
                      else setSelectedStatuses([pill.key]);
                    }}
                    className={`flex h-7 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors ${
                      isActive
                        ? "bg-surface text-ink-primary shadow-sm"
                        : "text-ink-secondary hover:text-ink-primary"
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span className="tabular-nums text-[10px] opacity-75">
                      {pill.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Optional Cross-Filter Banner from Churn Reason or Waterfall Movement */}
        {(churnReasonFilter || movementFilter !== "all") && (
          <div className="flex items-center justify-between gap-2 border-b border-border bg-semantic-actual-soft px-4 py-2 text-xs">
            <div className="flex items-center gap-2 font-medium text-ink-primary">
              {churnReasonFilter && (
                <span>
                  {t.accounts.filteredByReason}: <strong>{churnReasonFilter}</strong>
                </span>
              )}
              {movementFilter !== "all" && (
                <span>
                  {t.accounts.filteredByMovement}: <strong className="uppercase">{movementFilter}</strong>
                </span>
              )}
            </div>
            {onClearExternalFilter && (
              <button
                type="button"
                onClick={onClearExternalFilter}
                className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-ink-primary hover:bg-surface"
              >
                <X className="h-3 w-3" />
                <span>{t.accounts.clearSubFilter}</span>
              </button>
            )}
          </div>
        )}

        {/* Table Content */}
        {query.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-subtle/60" />
            ))}
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorStatePanel
              message={query.error instanceof Error ? query.error.message : undefined}
              onRetry={() => query.refetch()}
              height={220}
            />
          </div>
        ) : (query.data?.rows.length ?? 0) === 0 ? (
          <div className="p-4">
            <EmptyStatePanel height={220} />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  {table.getHeaderGroups().map((hg) => (
                    <tr
                      key={hg.id}
                      className="border-b border-border bg-subtle/40 text-ink-secondary"
                    >
                      {hg.headers.map((header) => (
                        <th
                          key={header.id}
                          className="whitespace-nowrap px-4 py-2.5 text-start text-[11px] font-semibold uppercase tracking-wide"
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-border/70">
                  {table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setActiveCustomerKey(row.original.customer_key)}
                      className="cursor-pointer transition-colors hover:bg-subtle/40"
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-4 py-3 align-middle">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            {pagination && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-ink-secondary">
                <div className="tabular-nums">
                  {t.accounts.showing}{" "}
                  <strong className="text-ink-primary">
                    {(pagination.page - 1) * pagination.page_size + 1}–
                    {Math.min(
                      pagination.page * pagination.page_size,
                      pagination.total_rows
                    )}
                  </strong>{" "}
                  {t.accounts.of}{" "}
                  <strong className="text-ink-primary">{pagination.total_rows}</strong>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-ink-primary transition-colors hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {dir === "rtl" ? (
                      <ChevronRight className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronLeft className="h-3.5 w-3.5" />
                    )}
                    <span>{t.accounts.prevPage}</span>
                  </button>
                  <span className="font-mono px-2 text-xs tabular-nums text-ink-primary">
                    {pagination.page} / {pagination.total_pages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= pagination.total_pages}
                    onClick={() => setPage((p) => Math.min(pagination.total_pages, p + 1))}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-ink-primary transition-colors hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <span>{t.accounts.nextPage}</span>
                    {dir === "rtl" ? (
                      <ChevronLeft className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <AccountDetailDrawer
        customerKey={activeCustomerKey}
        onClose={() => setActiveCustomerKey(null)}
      />
    </>
  );
}
