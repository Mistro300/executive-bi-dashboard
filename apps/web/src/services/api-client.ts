import type {
  AccountDetailResponse,
  AccountsResponse,
  BreakdownDimension,
  BreakdownResponse,
  ChurnCohortsResponse,
  ComparisonMode,
  ExportScope,
  FilterOptionsResponse,
  Granularity,
  KpisResponse,
  Plan,
  Region,
  Segment,
  TrendsResponse,
  AccountStatus,
  ChurnReason,
} from "@novacloud/shared-contracts";

function resolveApiBase(): string {
  if (process.env.NEXT_PUBLIC_API_BASE_URL) {
    return process.env.NEXT_PUBLIC_API_BASE_URL;
  }
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      return "http://localhost:4000/api/v1";
    }
    return "/api/v1";
  }
  return "/api/v1";
}

const API_BASE = resolveApiBase();

export interface GlobalFilterState {
  from: string;
  to: string;
  compare: ComparisonMode;
  granularity: Granularity;
  regions: Region[];
  segments: Segment[];
  plans: Plan[];
}

function appendGlobalParams(usp: URLSearchParams, f: GlobalFilterState) {
  usp.set("from", f.from);
  usp.set("to", f.to);
  usp.set("compare", f.compare);
  usp.set("granularity", f.granularity);
  if (f.regions.length > 0) usp.set("regions", [...f.regions].sort().join(","));
  if (f.segments.length > 0) usp.set("segments", [...f.segments].sort().join(","));
  if (f.plans.length > 0) usp.set("plans", [...f.plans].sort().join(","));
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`API ${res.status}: ${body || res.statusText}`);
  }
  return (await res.json()) as T;
}

export const biApi = {
  getFilterOptions(signal?: AbortSignal) {
    return fetchJson<FilterOptionsResponse>(`${API_BASE}/filters/options`, signal);
  },

  getKpis(filters: GlobalFilterState, signal?: AbortSignal) {
    const usp = new URLSearchParams();
    appendGlobalParams(usp, filters);
    return fetchJson<KpisResponse>(`${API_BASE}/analytics/kpis?${usp.toString()}`, signal);
  },

  getTrends(filters: GlobalFilterState, signal?: AbortSignal) {
    const usp = new URLSearchParams();
    appendGlobalParams(usp, filters);
    return fetchJson<TrendsResponse>(`${API_BASE}/analytics/trends?${usp.toString()}`, signal);
  },

  getBreakdown(
    filters: GlobalFilterState,
    groupBy: BreakdownDimension,
    includePlanSubdivision = false,
    signal?: AbortSignal
  ) {
    const usp = new URLSearchParams();
    appendGlobalParams(usp, filters);
    usp.set("group_by", groupBy);
    if (includePlanSubdivision) usp.set("include_plan_subdivision", "true");
    return fetchJson<BreakdownResponse>(
      `${API_BASE}/analytics/breakdown?${usp.toString()}`,
      signal
    );
  },

  getChurnCohorts(filters: GlobalFilterState, signal?: AbortSignal) {
    const usp = new URLSearchParams();
    appendGlobalParams(usp, filters);
    return fetchJson<ChurnCohortsResponse>(
      `${API_BASE}/analytics/churn-cohorts?${usp.toString()}`,
      signal
    );
  },

  getAccounts(
    filters: GlobalFilterState,
    opts: {
      page: number;
      pageSize: number;
      search: string;
      status: AccountStatus[];
      churnReason?: ChurnReason;
      movementFilter?: "all" | "expansion" | "contraction" | "churned";
      sortBy: string;
      sortDir: "asc" | "desc";
    },
    signal?: AbortSignal
  ) {
    const usp = new URLSearchParams();
    appendGlobalParams(usp, filters);
    usp.set("page", String(opts.page));
    usp.set("page_size", String(opts.pageSize));
    if (opts.search) usp.set("search", opts.search);
    if (opts.status.length > 0) usp.set("status", opts.status.join(","));
    if (opts.churnReason) usp.set("churn_reason", opts.churnReason);
    if (opts.movementFilter && opts.movementFilter !== "all") {
      usp.set("movement_filter", opts.movementFilter);
    }
    usp.set("sort_by", opts.sortBy);
    usp.set("sort_dir", opts.sortDir);
    return fetchJson<AccountsResponse>(
      `${API_BASE}/analytics/accounts?${usp.toString()}`,
      signal
    );
  },

  getAccountDetail(customerKey: number, signal?: AbortSignal) {
    return fetchJson<AccountDetailResponse>(
      `${API_BASE}/analytics/accounts/${customerKey}`,
      signal
    );
  },

  buildExportCsvUrl(filters: GlobalFilterState, scope: ExportScope = "accounts") {
    const usp = new URLSearchParams();
    appendGlobalParams(usp, filters);
    usp.set("scope", scope);
    return `${API_BASE}/analytics/export?${usp.toString()}`;
  },
};
