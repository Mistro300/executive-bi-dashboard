"use client";

import React, { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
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
import { SolarIcon } from "@/components/icons/SolarIcon";
import { AccountDetailDrawer } from "./AccountDetailDrawer";
import { getAccountMonogram, getAvatarGradient } from "./AccountDetailPanel";

interface AccountsTableProps {
  initialStatus?: AccountStatus[];
  churnReasonFilter?: ChurnReason;
  movementFilter?: "all" | "expansion" | "contraction" | "churned";
  onClearExternalFilter?: () => void;
  pageSize?: number;
  title?: string;
  selectedCustomerKey?: number | null;
  onSelectAccount?: (customerKey: number) => void;
  onFirstAccountLoaded?: (customerKey: number) => void;
}

const columnHelper = createColumnHelper<AccountRow>();

export function AccountsTable({
  initialStatus = [],
  churnReasonFilter,
  movementFilter = "all",
  onClearExternalFilter,
  pageSize = 20,
  title,
  selectedCustomerKey,
  onSelectAccount,
  onFirstAccountLoaded,
}: AccountsTableProps) {
  const { filters } = useGlobalFilters();
  const { t, dir } = useThemeLocale();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState<AccountStatus[]>(initialStatus);
  const [sortBy, setSortBy] = useState<string>("mrr_amount");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [drawerCustomerKey, setDrawerCustomerKey] = useState<number | null>(null);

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

  // Notify Split Master-Detail parent of first loaded account
  const firstRowKey = query.data?.rows[0]?.customer_key;
  useEffect(() => {
    if (firstRowKey && onFirstAccountLoaded) {
      onFirstAccountLoaded(firstRowKey);
    }
  }, [firstRowKey, onFirstAccountLoaded]);

  const toggleSort = (field: string) => {
    if (sortBy === field) setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    else {
      setSortBy(field);
      setSortDir("desc");
    }
  };

  const renderSortIcon = (field: string) => {
    if (sortBy !== field) {
      return <SolarIcon name="sort-vertical" className="h-3.5 w-3.5 opacity-45" />;
    }
    return (
      <SolarIcon
        name={sortDir === "asc" ? "arrow-up" : "arrow-down"}
        className="h-3.5 w-3.5 text-semantic-actual"
      />
    );
  };

  const statusBadge = (status: AccountStatus) => {
    const cls =
      status === "ACTIVE"
        ? "border-semantic-positive/35 bg-semantic-positive-soft text-semantic-positive"
        : status === "AT_RISK"
          ? "border-semantic-target/35 bg-semantic-target-soft text-semantic-target"
          : "border-semantic-negative/35 bg-semantic-negative-soft text-semantic-negative";
    return (
      <span
        className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${cls}`}
      >
        {t.accounts[status]}
      </span>
    );
  };

  const isSplitCompact = Boolean(onSelectAccount);

  const columns = useMemo(() => {
    const baseCols = [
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
            <div className={`flex items-center gap-2 ${isSplitCompact ? "max-w-[155px]" : "min-w-[165px]"}`}>
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${getAvatarGradient(row.customer_key)} font-numeric text-[10px] font-extrabold text-white shadow-xs`}
              >
                {getAccountMonogram(row.account_name)}
              </div>
              <div className="min-w-0">
                <div className="truncate font-semibold text-ink-primary">
                  {row.account_name}
                </div>
                <div className="flex items-center gap-1 text-[10px] text-ink-secondary">
                  <span className="font-mono">{row.account_code}</span>
                  {!isSplitCompact && (
                    <>
                      <span>·</span>
                      <span className="truncate">{row.rep_name}</span>
                    </>
                  )}
                </div>
              </div>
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
          <div className="whitespace-nowrap">
            <div className="text-xs font-semibold text-ink-primary">{info.getValue()}</div>
            <div className="text-[10px] text-ink-secondary">{info.row.original.country}</div>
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
        cell: (info) => (
          <div className="whitespace-nowrap">
            <span className="inline-flex rounded-full border border-border bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-primary">
              {info.getValue()}
            </span>
            {isSplitCompact && (
              <div className="mt-0.5 text-[10px] text-ink-secondary">
                {info.row.original.plan_name}
              </div>
            )}
          </div>
        ),
      }),
    ];

    if (!isSplitCompact) {
      baseCols.push(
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
            <span className="text-xs font-semibold text-ink-secondary">
              {info.getValue()}
            </span>
          ),
        }) as (typeof baseCols)[number]
      );
    }

    baseCols.push(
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
          <span dir="ltr" className="font-numeric inline-block whitespace-nowrap text-xs font-bold text-ink-primary">
            {formatCurrency(info.getValue(), false)}
          </span>
        ),
      }) as (typeof baseCols)[number]
    );

    if (!isSplitCompact) {
      baseCols.push(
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
            <span dir="ltr" className="font-numeric inline-block text-xs font-semibold text-ink-secondary">
              {formatPercent(info.getValue(), 1)}
            </span>
          ),
        }) as (typeof baseCols)[number]
      );
    }

    baseCols.push(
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
          const barGrad =
            score >= 70
              ? "linear-gradient(90deg, #059669 0%, #34D399 100%)"
              : score >= 45
                ? "linear-gradient(90deg, #D97706 0%, #FBBF24 100%)"
                : "linear-gradient(90deg, #E11D48 0%, #FB7185 100%)";
          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <div className="h-1.5 w-10 overflow-hidden rounded-full bg-subtle">
                <div
                  style={{ width: `${score}%`, background: barGrad }}
                  className="h-full rounded-full"
                />
              </div>
              <span dir="ltr" className="font-numeric text-[11px] font-bold text-ink-primary">
                {score}%
              </span>
            </div>
          );
        },
      }) as (typeof baseCols)[number],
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
      }) as (typeof baseCols)[number]
    );

    return baseCols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, sortBy, sortDir, isSplitCompact]);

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

  const statusPills: Array<{
    key: AccountStatus | "ALL";
    label: string;
    count: number;
    dotColor?: string;
  }> = [
    { key: "ALL", label: t.accounts.allStatuses, count: totalStatusAll },
    {
      key: "ACTIVE",
      label: t.accounts.ACTIVE,
      count: statusCounts.ACTIVE,
      dotColor: "bg-semantic-positive",
    },
    {
      key: "AT_RISK",
      label: t.accounts.AT_RISK,
      count: statusCounts.AT_RISK,
      dotColor: "bg-semantic-target",
    },
    {
      key: "CHURNED",
      label: t.accounts.CHURNED,
      count: statusCounts.CHURNED,
      dotColor: "bg-semantic-negative",
    },
  ];

  const pagination = query.data?.pagination;

  const handleRowClick = (customerKey: number) => {
    if (onSelectAccount) {
      onSelectAccount(customerKey);
    } else {
      setDrawerCustomerKey(customerKey);
    }
  };

  return (
    <>
      <section className="nc-card relative overflow-hidden rounded-2xl">
        <SubtleUpdatingBar active={!query.isLoading && query.isFetching} />

        {/* Header & Pill Status Strip */}
        <div className="space-y-3 border-b border-border p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-bold text-ink-primary">
                {title ?? t.accounts.title}
              </h3>
              <p className="mt-0.5 text-xs text-ink-secondary">
                {t.accounts.subtitle}
              </p>
            </div>

            {/* Search Input (solid theme token background for crisp Dark & Light contrast) */}
            <div className="relative w-full sm:w-80">
              <SolarIcon
                name="magnifer"
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t.accounts.searchPlaceholder}
                className="h-9 w-full rounded-full border border-border bg-subtle pe-4 ps-9 text-xs text-ink-primary placeholder:text-ink-secondary focus:border-semantic-actual focus:outline-none"
              />
            </div>
          </div>

          {/* Glowing Status Filter Pills (matching Images 3, 4, 7, 8) */}
          <div className="flex flex-wrap items-center gap-2">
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
                  className={`inline-flex h-8 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition-all ${
                    isActive
                      ? "border-semantic-positive/60 bg-semantic-positive-soft text-ink-primary shadow-[0_0_14px_rgba(16,185,129,0.2)]"
                      : "border-border bg-subtle/40 text-ink-secondary hover:border-border-strong hover:text-ink-primary"
                  }`}
                >
                  {pill.dotColor && (
                    <span className={`h-2 w-2 rounded-full ${pill.dotColor}`} />
                  )}
                  <span>{pill.label}</span>
                  <span className="font-numeric rounded-full bg-surface/80 px-1.5 py-0.2 text-[11px] font-bold text-ink-primary">
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Cross-Filter Banner */}
        {(churnReasonFilter || movementFilter !== "all") && (
          <div className="flex items-center justify-between gap-2 border-b border-border bg-semantic-actual-soft px-5 py-2.5 text-xs">
            <div className="flex items-center gap-2 font-medium text-ink-primary">
              {churnReasonFilter && (
                <span>
                  {t.accounts.filteredByReason}: <strong>{churnReasonFilter}</strong>
                </span>
              )}
              {movementFilter !== "all" && (
                <span>
                  {t.accounts.filteredByMovement}:{" "}
                  <strong className="uppercase">{movementFilter}</strong>
                </span>
              )}
            </div>
            {onClearExternalFilter && (
              <button
                type="button"
                onClick={onClearExternalFilter}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-ink-primary hover:bg-surface"
              >
                <SolarIcon name="close-circle" className="h-3.5 w-3.5" />
                <span>{t.accounts.clearSubFilter}</span>
              </button>
            )}
          </div>
        )}

        {/* Table Body */}
        {query.isLoading ? (
          <div className="space-y-2.5 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-xl bg-subtle/50" />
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
                      className="border-b border-border bg-subtle text-ink-secondary"
                    >
                      {hg.headers.map((header) => (
                        <th
                          key={header.id}
                          className={`whitespace-nowrap ${isSplitCompact ? "px-2" : "px-4"} py-3 text-start text-[11px] font-bold tracking-wide`}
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
                <tbody className="divide-y divide-border/60">
                  {table.getRowModel().rows.map((row) => {
                    const isSelected =
                      selectedCustomerKey !== undefined &&
                      selectedCustomerKey === row.original.customer_key;
                    return (
                      <tr
                        key={row.id}
                        onClick={() => handleRowClick(row.original.customer_key)}
                        className={`cursor-pointer transition-all ${
                          isSelected
                            ? "bg-semantic-positive-soft outline outline-1 -outline-offset-1 outline-semantic-positive"
                            : "hover:bg-subtle"
                        }`}
                      >
                        {row.getVisibleCells().map((cell) => (
                          <td
                            key={cell.id}
                            className={`${isSplitCompact ? "px-2" : "px-4"} py-2.5 align-middle`}
                          >
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {pagination && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-xs text-ink-secondary">
                <div className="font-numeric">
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
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink-primary transition-colors hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <SolarIcon
                      name={dir === "rtl" ? "alt-arrow-right" : "alt-arrow-left"}
                      className="h-3.5 w-3.5"
                    />
                    <span>{t.accounts.prevPage}</span>
                  </button>
                  <span className="font-numeric px-2 text-xs font-bold text-ink-primary">
                    {pagination.page} / {pagination.total_pages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= pagination.total_pages}
                    onClick={() =>
                      setPage((p) => Math.min(pagination.total_pages, p + 1))
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink-primary transition-colors hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <span>{t.accounts.nextPage}</span>
                    <SolarIcon
                      name={dir === "rtl" ? "alt-arrow-left" : "alt-arrow-right"}
                      className="h-3.5 w-3.5"
                    />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <AccountDetailDrawer
        customerKey={drawerCustomerKey}
        onClose={() => setDrawerCustomerKey(null)}
      />
    </>
  );
}
