/**
 * Cloudflare Pages Function — NovaCloud BI Executive Semantic API (/api/v1/*)
 * Executes the exact same Fan-Out-Free, Semi-Additive, and Ratio-of-Sums accounting
 * rules on the PostgreSQL-reconciled 36-month BI snapshot at the Cloudflare Edge.
 */
import snapshotRaw from "../../data/bi-snapshot.json";

interface RevRow {
  dk: number;
  ym: string;
  q: string;
  reg: string;
  seg: string;
  plan: string;
  bm: number;
  nm: number;
  em: number;
  cm: number;
  chm: number;
  endm: number;
  tr: number;
  cogs: number;
  gp: number;
  sa: number;
  aa: number;
  ca: number;
  ara: number;
  arm: number;
}

interface TgtRow {
  dk: number;
  ym: string;
  q: string;
  reg: string;
  seg: string;
  plan: string;
  tr: number;
  tm: number;
  tgp: number;
  tcw: number;
  tnw: number;
}

interface ChurnRow {
  dk: number;
  reg: string;
  seg: string;
  plan: string;
  rsn: string;
  lm: number;
  ec: number;
  ac: number;
}

interface CohortRow {
  cdk: number;
  cm: string;
  off: number;
  reg: string;
  seg: string;
  plan: string;
  ia: number;
  ra: number;
  im: number;
  rm: number;
}

interface AccountSnap {
  ck: number;
  code: string;
  name: string;
  seg: string;
  ind: string;
  cm: string;
  ct: string;
  reg: string;
  ctry: string;
  plan: string;
  rep: string;
  team: string;
  mrr: number;
  gm: number;
  hs: number;
  st: "ACTIVE" | "AT_RISK" | "CHURNED";
  rr: string | null;
  mv: string;
}

interface HistoryRow {
  ck: number;
  dk: number;
  ym: string;
  reg: string;
  seg: string;
  plan: string;
  bm: number;
  nm: number;
  em: number;
  cm: number;
  chm: number;
  endm: number;
  sr: number;
  tr: number;
  cogs: number;
  gp: number;
  hs: number;
  st: "ACTIVE" | "AT_RISK" | "CHURNED";
  rr: string | null;
}

interface EventRow {
  id: number;
  ck: number;
  dk: number;
  ym: string;
  dt: string;
  tp: "FULL_CHURN" | "DOWNGRADE";
  lm: number;
  rsn: string;
  nt: string | null;
}

interface BiSnapshot {
  meta: {
    dataset_version: string;
    last_refreshed_at: string;
    min_year_month: string;
    max_year_month: string;
    reconciliation: {
      mrr_bridge_balanced: boolean;
      churn_events_reconciled: boolean;
    };
  };
  revCube: RevRow[];
  tgtCube: TgtRow[];
  churnCube: ChurnRow[];
  cohortCube: CohortRow[];
  accounts: AccountSnap[];
  history: HistoryRow[];
  events: EventRow[];
}

const SNAPSHOT = snapshotRaw as BiSnapshot;

const REGIONS = ["MENA", "Europe", "North America", "APAC"] as const;
const SEGMENTS = ["SMB", "Mid-Market", "Enterprise"] as const;
const PLANS = ["Starter", "Growth", "Enterprise"] as const;
const ACCOUNT_STATUSES = ["ACTIVE", "AT_RISK", "CHURNED"] as const;
const CHURN_REASONS = [
  "Pricing & Budget",
  "Missing Features",
  "Switched to Competitor",
  "Support & Onboarding",
  "Business Closure / Downsizing",
] as const;

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function pct(num: number, den: number): number {
  return den === 0 ? 0 : r2((num / den) * 100);
}

function ymToKey(ym: string): number {
  const [y, m] = ym.split("-");
  return Number(`${y}${m}`);
}

function shiftYm(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

function diffMonths(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm) + 1;
}

function parseList(raw: string | null): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).sort();
}

function parseFilters(url: URL) {
  const ymRe = /^\d{4}-(0[1-9]|1[0-2])$/;
  let from = url.searchParams.get("from") ?? "2025-12";
  let to = url.searchParams.get("to") ?? SNAPSHOT.meta.max_year_month;
  if (!ymRe.test(from)) from = "2025-12";
  if (!ymRe.test(to)) to = SNAPSHOT.meta.max_year_month;
  if (from > to) [from, to] = [to, from];

  const compare = (url.searchParams.get("compare") ?? "target") as
    | "target"
    | "prev_period"
    | "yoy";
  const granularity = (url.searchParams.get("granularity") ?? "month") as
    | "month"
    | "quarter";

  return {
    from,
    to,
    fromKey: ymToKey(from),
    toKey: ymToKey(to),
    compare,
    granularity,
    regions: parseList(url.searchParams.get("regions")),
    segments: parseList(url.searchParams.get("segments")),
    plans: parseList(url.searchParams.get("plans")),
  };
}

function resolveComparison(from: string, to: string, compare: string) {
  const minM = SNAPSHOT.meta.min_year_month;
  if (compare === "target") {
    return { comparison_available: true, comparison_range: null };
  }
  const shift = compare === "yoy" ? -12 : -diffMonths(from, to);
  const pf = shiftYm(from, shift);
  const pt = shiftYm(to, shift);
  if (pf < minM) {
    return { comparison_available: false, comparison_range: null };
  }
  return { comparison_available: true, comparison_range: { from: pf, to: pt } };
}

function matchesDims(
  row: { reg: string; seg: string; plan: string },
  f: { regions: string[]; segments: string[]; plans: string[] }
): boolean {
  if (f.regions.length > 0 && !f.regions.includes(row.reg)) return false;
  if (f.segments.length > 0 && !f.segments.includes(row.seg)) return false;
  if (f.plans.length > 0 && !f.plans.includes(row.plan)) return false;
  return true;
}

function evalStatus(
  actual: number,
  baseline: number | null,
  dir: "higher_is_better" | "lower_is_better",
  tol: number
): "positive" | "negative" | "neutral" {
  if (baseline === null) return "neutral";
  const diff = actual - baseline;
  if (Math.abs(diff) <= tol) return "neutral";
  return dir === "higher_is_better"
    ? diff > 0
      ? "positive"
      : "negative"
    : diff < 0
      ? "positive"
      : "negative";
}

function aggregatePeriod(
  fromKey: number,
  toKey: number,
  dims: { regions: string[]; segments: string[]; plans: string[] }
) {
  const revs = SNAPSHOT.revCube.filter(
    (r) => r.dk >= fromKey && r.dk <= toKey && matchesDims(r, dims)
  );
  const tgts = SNAPSHOT.tgtCube.filter(
    (t) => t.dk >= fromKey && t.dk <= toKey && matchesDims(t, dims)
  );

  const maxRevDk = revs.reduce((m, r) => Math.max(m, r.dk), 0);
  const maxTgtDk = tgts.reduce((m, t) => Math.max(m, t.dk), 0);

  let total_revenue = 0;
  let cogs_amount = 0;
  let gross_profit = 0;
  let beginning_mrr_sum = 0;
  let expansion_mrr = 0;
  let contraction_mrr = 0;
  let churned_mrr = 0;
  let starting_accounts_sum = 0;
  let churned_accounts = 0;
  let ending_mrr = 0;
  let active_accounts = 0;

  for (const r of revs) {
    total_revenue += r.tr;
    cogs_amount += r.cogs;
    gross_profit += r.gp;
    beginning_mrr_sum += r.bm;
    expansion_mrr += r.em;
    contraction_mrr += r.cm;
    churned_mrr += r.chm;
    starting_accounts_sum += r.sa;
    churned_accounts += r.ca;
    if (r.dk === maxRevDk) {
      ending_mrr += r.endm;
      active_accounts += r.aa;
    }
  }

  let target_revenue: number | null = tgts.length ? 0 : null;
  let target_gp = 0;
  let target_mrr_sum = 0;
  let target_mrr_last: number | null = tgts.length ? 0 : null;
  let target_churn_w = 0;
  let target_nrr_w = 0;

  for (const t of tgts) {
    target_revenue = (target_revenue ?? 0) + t.tr;
    target_gp += t.tgp;
    target_mrr_sum += t.tm;
    target_churn_w += t.tcw;
    target_nrr_w += t.tnw;
    if (t.dk === maxTgtDk) {
      target_mrr_last = (target_mrr_last ?? 0) + t.tm;
    }
  }

  return {
    total_revenue: r2(total_revenue),
    cogs_amount: r2(cogs_amount),
    gross_profit: r2(gross_profit),
    gross_margin_pct: pct(gross_profit, total_revenue),
    ending_mrr: r2(ending_mrr),
    active_accounts,
    churned_accounts,
    logo_churn_pct: pct(churned_accounts, starting_accounts_sum),
    gross_revenue_churn_pct: pct(churned_mrr + contraction_mrr, beginning_mrr_sum),
    nrr_pct:
      beginning_mrr_sum > 0
        ? pct(beginning_mrr_sum + expansion_mrr - contraction_mrr - churned_mrr, beginning_mrr_sum)
        : 100,
    target_revenue: target_revenue !== null ? r2(target_revenue) : null,
    target_mrr: target_mrr_last !== null ? r2(target_mrr_last) : null,
    target_gross_margin_pct:
      target_revenue && target_revenue > 0 ? pct(target_gp, target_revenue) : null,
    target_churn_rate_pct:
      target_mrr_sum > 0 ? r2(target_churn_w / target_mrr_sum) : null,
    target_nrr_pct: target_mrr_sum > 0 ? r2(target_nrr_w / target_mrr_sum) : null,
  };
}

function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}

function handleFiltersOptions() {
  const counts = new Map<string, { region: string; segment: string; plan: string; account_count: number }>();
  for (const a of SNAPSHOT.accounts) {
    const k = `${a.reg}|${a.seg}|${a.plan}`;
    const cur = counts.get(k);
    if (cur) cur.account_count += 1;
    else counts.set(k, { region: a.reg, segment: a.seg, plan: a.plan, account_count: 1 });
  }
  return jsonResponse({
    dataset_version: SNAPSHOT.meta.dataset_version,
    last_refreshed_at: SNAPSHOT.meta.last_refreshed_at,
    min_month: SNAPSHOT.meta.min_year_month,
    max_month: SNAPSHOT.meta.max_year_month,
    regions: [...REGIONS],
    segments: [...SEGMENTS],
    plans: [...PLANS],
    account_statuses: [...ACCOUNT_STATUSES],
    churn_reasons: [...CHURN_REASONS],
    cascading_matrix: Array.from(counts.values()),
  });
}

function handleKpis(url: URL) {
  const f = parseFilters(url);
  const comp = resolveComparison(f.from, f.to, f.compare);
  const cur = aggregatePeriod(f.fromKey, f.toKey, f);
  const prev =
    comp.comparison_available && comp.comparison_range
      ? aggregatePeriod(
          ymToKey(comp.comparison_range.from),
          ymToKey(comp.comparison_range.to),
          f
        )
      : null;

  // Monthly sparklines (last 12 months in slice)
  const byMonth = new Map<number, { ym: string; tr: number; endm: number; gp: number; sa: number; ca: number; bm: number; em: number; cm: number; chm: number }>();
  for (const r of SNAPSHOT.revCube) {
    if (r.dk < f.fromKey || r.dk > f.toKey || !matchesDims(r, f)) continue;
    const b = byMonth.get(r.dk) ?? { ym: r.ym, tr: 0, endm: 0, gp: 0, sa: 0, ca: 0, bm: 0, em: 0, cm: 0, chm: 0 };
    b.tr += r.tr;
    b.endm += r.endm;
    b.gp += r.gp;
    b.sa += r.sa;
    b.ca += r.ca;
    b.bm += r.bm;
    b.em += r.em;
    b.cm += r.cm;
    b.chm += r.chm;
    byMonth.set(r.dk, b);
  }
  const sparkRows = Array.from(byMonth.entries())
    .sort((a, b) => a[0] - b[0])
    .slice(-12)
    .map(([, v]) => v);

  const card = (
    key: string,
    value: number,
    unit: "currency" | "percent",
    direction: "higher_is_better" | "lower_is_better",
    targetVal: number | null,
    prevVal: number | null,
    secondary: { key: string; value: number; unit: "currency" | "count" | "percent" } | null,
    refThreshold: number | null,
    sparkline: Array<{ period: string; value: number }>
  ) => {
    const baseline =
      f.compare === "target" ? targetVal : comp.comparison_available ? prevVal : null;
    const avail =
      f.compare === "target"
        ? targetVal !== null
        : comp.comparison_available && prevVal !== null;
    const variance_abs = avail && baseline !== null ? r2(value - baseline) : null;
    const variance_pct =
      avail && baseline !== null && baseline !== 0
        ? unit === "percent"
          ? r2(value - baseline)
          : r2(((value - baseline) / Math.abs(baseline)) * 100)
        : null;
    return {
      key,
      value,
      unit,
      direction,
      target_value: targetVal,
      target_attainment_pct: targetVal && targetVal > 0 ? pct(value, targetVal) : null,
      comparison_value: baseline,
      comparison_available: avail,
      variance_abs,
      variance_pct,
      semantic_status: evalStatus(value, baseline, direction, unit === "percent" ? 0.05 : 1),
      secondary_metric: secondary,
      reference_threshold: refThreshold,
      sparkline,
    };
  };

  return jsonResponse({
    meta: {
      dataset_version: SNAPSHOT.meta.dataset_version,
      last_refreshed_at: SNAPSHOT.meta.last_refreshed_at,
      from: f.from,
      to: f.to,
      compare: f.compare,
      granularity: f.granularity,
      comparison_available: comp.comparison_available,
      comparison_range: comp.comparison_range,
      cache_hit: true,
    },
    cards: [
      card(
        "total_revenue",
        cur.total_revenue,
        "currency",
        "higher_is_better",
        cur.target_revenue,
        prev?.total_revenue ?? null,
        cur.target_revenue !== null ? { key: "target_revenue", value: cur.target_revenue, unit: "currency" } : null,
        cur.target_revenue,
        sparkRows.map((s) => ({ period: s.ym, value: r2(s.tr) }))
      ),
      card(
        "mrr",
        cur.ending_mrr,
        "currency",
        "higher_is_better",
        cur.target_mrr,
        prev?.ending_mrr ?? null,
        { key: "active_accounts", value: cur.active_accounts, unit: "count" },
        cur.target_mrr,
        sparkRows.map((s) => ({ period: s.ym, value: r2(s.endm) }))
      ),
      card(
        "gross_margin_pct",
        cur.gross_margin_pct,
        "percent",
        "higher_is_better",
        cur.target_gross_margin_pct,
        prev?.gross_margin_pct ?? null,
        { key: "gross_profit", value: cur.gross_profit, unit: "currency" },
        cur.target_gross_margin_pct,
        sparkRows.map((s) => ({ period: s.ym, value: pct(s.gp, s.tr) }))
      ),
      card(
        "logo_churn_pct",
        cur.logo_churn_pct,
        "percent",
        "lower_is_better",
        cur.target_churn_rate_pct,
        prev?.logo_churn_pct ?? null,
        { key: "churned_accounts", value: cur.churned_accounts, unit: "count" },
        cur.target_churn_rate_pct ?? 2.0,
        sparkRows.map((s) => ({ period: s.ym, value: pct(s.ca, s.sa) }))
      ),
      card(
        "nrr_pct",
        cur.nrr_pct,
        "percent",
        "higher_is_better",
        cur.target_nrr_pct ?? 100,
        prev?.nrr_pct ?? null,
        { key: "benchmark_nrr", value: 100, unit: "percent" },
        100,
        sparkRows.map((s) => ({
          period: s.ym,
          value: s.bm > 0 ? pct(s.bm + s.em - s.cm - s.chm, s.bm) : 100,
        }))
      ),
    ],
  });
}

function handleTrends(url: URL) {
  const f = parseFilters(url);
  const comp = resolveComparison(f.from, f.to, f.compare);

  const monthMap = new Map<
    number,
    {
      dk: number;
      ym: string;
      q: string;
      rev: number;
      cogs: number;
      gp: number;
      bm: number;
      nm: number;
      em: number;
      cm: number;
      chm: number;
      endm: number;
      sa: number;
      ca: number;
      tgtRev: number | null;
      tgtMrr: number | null;
      tgtGp: number | null;
    }
  >();

  for (const r of SNAPSHOT.revCube) {
    if (r.dk < f.fromKey || r.dk > f.toKey || !matchesDims(r, f)) continue;
    const m = monthMap.get(r.dk) ?? {
      dk: r.dk, ym: r.ym, q: r.q, rev: 0, cogs: 0, gp: 0,
      bm: 0, nm: 0, em: 0, cm: 0, chm: 0, endm: 0, sa: 0, ca: 0,
      tgtRev: null, tgtMrr: null, tgtGp: null,
    };
    m.rev += r.tr; m.cogs += r.cogs; m.gp += r.gp;
    m.bm += r.bm; m.nm += r.nm; m.em += r.em; m.cm += r.cm; m.chm += r.chm;
    m.endm += r.endm; m.sa += r.sa; m.ca += r.ca;
    monthMap.set(r.dk, m);
  }

  for (const t of SNAPSHOT.tgtCube) {
    if (t.dk < f.fromKey || t.dk > f.toKey || !matchesDims(t, f)) continue;
    const m = monthMap.get(t.dk) ?? {
      dk: t.dk, ym: t.ym, q: t.q, rev: 0, cogs: 0, gp: 0,
      bm: 0, nm: 0, em: 0, cm: 0, chm: 0, endm: 0, sa: 0, ca: 0,
      tgtRev: null, tgtMrr: null, tgtGp: null,
    };
    m.tgtRev = (m.tgtRev ?? 0) + t.tr;
    m.tgtMrr = (m.tgtMrr ?? 0) + t.tm;
    m.tgtGp = (m.tgtGp ?? 0) + t.tgp;
    monthMap.set(t.dk, m);
  }

  const ordered = Array.from(monthMap.values()).sort((a, b) => a.dk - b.dk);
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const wfBeg = first ? r2(first.bm) : 0;
  const wfNew = r2(ordered.reduce((s, x) => s + x.nm, 0));
  const wfExp = r2(ordered.reduce((s, x) => s + x.em, 0));
  const wfCon = r2(ordered.reduce((s, x) => s + x.cm, 0));
  const wfChu = r2(ordered.reduce((s, x) => s + x.chm, 0));
  const wfEnd = last ? r2(last.endm) : 0;

  // Roll up monthly -> quarterly cleanly
  const buckets = new Map<string, typeof ordered[number]>();
  for (const m of ordered) {
    const key = f.granularity === "quarter" ? m.q : m.ym;
    const b = buckets.get(key);
    if (!b) {
      buckets.set(key, { ...m });
    } else {
      b.rev += m.rev; b.cogs += m.cogs; b.gp += m.gp;
      b.bm += m.bm; b.em += m.em; b.cm += m.cm; b.chm += m.chm;
      b.sa += m.sa; b.ca += m.ca;
      b.endm = m.endm; // Semi-additive latest month in quarter
      if (m.tgtRev !== null) b.tgtRev = (b.tgtRev ?? 0) + m.tgtRev;
      if (m.tgtGp !== null) b.tgtGp = (b.tgtGp ?? 0) + m.tgtGp;
      if (m.tgtMrr !== null) b.tgtMrr = m.tgtMrr;
    }
  }

  const series = Array.from(buckets.entries()).map(([period, b]) => {
    const actualRev = r2(b.rev);
    const targetRev = b.tgtRev !== null ? r2(b.tgtRev) : null;
    return {
      period,
      actual_revenue: actualRev,
      target_revenue: targetRev,
      revenue_variance_abs: targetRev !== null ? r2(actualRev - targetRev) : null,
      revenue_variance_pct:
        targetRev && targetRev > 0 ? r2(((actualRev - targetRev) / targetRev) * 100) : null,
      cogs_amount: r2(b.cogs),
      gross_profit: r2(b.gp),
      gross_margin_pct: pct(b.gp, b.rev),
      target_gross_margin_pct:
        b.tgtRev && b.tgtGp !== null ? pct(b.tgtGp, b.tgtRev) : null,
      ending_mrr: r2(b.endm),
      target_mrr: b.tgtMrr !== null ? r2(b.tgtMrr) : null,
      logo_churn_pct: pct(b.ca, b.sa),
      gross_revenue_churn_pct: pct(b.chm + b.cm, b.bm),
      nrr_pct: b.bm > 0 ? pct(b.bm + b.em - b.cm - b.chm, b.bm) : 100,
    };
  });

  return jsonResponse({
    meta: {
      dataset_version: SNAPSHOT.meta.dataset_version,
      last_refreshed_at: SNAPSHOT.meta.last_refreshed_at,
      from: f.from,
      to: f.to,
      compare: f.compare,
      granularity: f.granularity,
      comparison_available: comp.comparison_available,
      comparison_range: comp.comparison_range,
      cache_hit: true,
    },
    series,
    mrr_waterfall: {
      beginning_mrr: wfBeg,
      new_mrr: wfNew,
      expansion_mrr: wfExp,
      contraction_mrr: wfCon,
      churned_mrr: wfChu,
      ending_mrr: wfEnd,
      net_new_mrr: r2(wfEnd - wfBeg),
      is_balanced: Math.abs(wfBeg + wfNew + wfExp - wfCon - wfChu - wfEnd) <= 0.01,
    },
  });
}

function handleBreakdown(url: URL) {
  const f = parseFilters(url);
  const comp = resolveComparison(f.from, f.to, f.compare);
  const groupBy = (url.searchParams.get("group_by") ?? "region") as "region" | "segment" | "plan";
  const includeSub = url.searchParams.get("include_plan_subdivision") === "true";

  const dimOf = (r: { reg: string; seg: string; plan: string }) =>
    groupBy === "region" ? r.reg : groupBy === "segment" ? r.seg : r.plan;

  const revs = SNAPSHOT.revCube.filter(
    (r) => r.dk >= f.fromKey && r.dk <= f.toKey && matchesDims(r, f)
  );
  const tgts = SNAPSHOT.tgtCube.filter(
    (t) => t.dk >= f.fromKey && t.dk <= f.toKey && matchesDims(t, f)
  );
  const maxDk = revs.reduce((m, r) => Math.max(m, r.dk), 0);

  const map = new Map<
    string,
    {
      rev: number;
      cogs: number;
      gp: number;
      sa: number;
      ca: number;
      endm: number;
      aa: number;
      ara: number;
      tgtRev: number | null;
      plans: Map<string, { rev: number; gp: number; endm: number }>;
    }
  >();

  for (const r of revs) {
    const k = dimOf(r);
    const b = map.get(k) ?? {
      rev: 0, cogs: 0, gp: 0, sa: 0, ca: 0, endm: 0, aa: 0, ara: 0,
      tgtRev: null, plans: new Map(),
    };
    b.rev += r.tr; b.cogs += r.cogs; b.gp += r.gp; b.sa += r.sa; b.ca += r.ca;
    if (r.dk === maxDk) {
      b.endm += r.endm; b.aa += r.aa; b.ara += r.ara;
    }
    if (includeSub && groupBy !== "plan") {
      const p = b.plans.get(r.plan) ?? { rev: 0, gp: 0, endm: 0 };
      p.rev += r.tr; p.gp += r.gp;
      if (r.dk === maxDk) p.endm += r.endm;
      b.plans.set(r.plan, p);
    }
    map.set(k, b);
  }

  for (const t of tgts) {
    const k = dimOf(t);
    const b = map.get(k) ?? {
      rev: 0, cogs: 0, gp: 0, sa: 0, ca: 0, endm: 0, aa: 0, ara: 0,
      tgtRev: null, plans: new Map(),
    };
    b.tgtRev = (b.tgtRev ?? 0) + t.tr;
    map.set(k, b);
  }

  const totalRev = Array.from(map.values()).reduce((s, b) => s + b.rev, 0);
  const totalTgt = Array.from(map.values()).some((b) => b.tgtRev !== null)
    ? r2(Array.from(map.values()).reduce((s, b) => s + (b.tgtRev ?? 0), 0))
    : null;
  const totalMrr = r2(Array.from(map.values()).reduce((s, b) => s + b.endm, 0));
  const totalGp = r2(Array.from(map.values()).reduce((s, b) => s + b.gp, 0));

  const items = Array.from(map.entries())
    .sort((a, b) => b[1].rev - a[1].rev)
    .map(([key, b]) => {
      const actualRev = r2(b.rev);
      const targetRev = b.tgtRev !== null ? r2(b.tgtRev) : null;
      return {
        key,
        label: key,
        actual_revenue: actualRev,
        target_revenue: targetRev,
        target_attainment_pct: targetRev && targetRev > 0 ? pct(actualRev, targetRev) : null,
        variance_abs: targetRev !== null ? r2(actualRev - targetRev) : null,
        variance_pct:
          targetRev && targetRev > 0 ? r2(((actualRev - targetRev) / targetRev) * 100) : null,
        ending_mrr: r2(b.endm),
        cogs_amount: r2(b.cogs),
        gross_profit: r2(b.gp),
        gross_margin_pct: pct(b.gp, b.rev),
        logo_churn_pct: pct(b.ca, b.sa),
        active_accounts: b.aa,
        at_risk_accounts: b.ara,
        share_of_total_pct: pct(actualRev, totalRev),
        children:
          includeSub && groupBy !== "plan"
            ? Array.from(b.plans.entries())
                .sort((a, c) => c[1].rev - a[1].rev)
                .map(([pk, pv]) => ({
                  key: pk,
                  label: pk,
                  actual_revenue: r2(pv.rev),
                  ending_mrr: r2(pv.endm),
                  gross_profit: r2(pv.gp),
                  gross_margin_pct: pct(pv.gp, pv.rev),
                  share_of_total_pct: pct(pv.rev, totalRev),
                }))
            : undefined,
      };
    });

  return jsonResponse({
    meta: {
      dataset_version: SNAPSHOT.meta.dataset_version,
      last_refreshed_at: SNAPSHOT.meta.last_refreshed_at,
      from: f.from,
      to: f.to,
      compare: f.compare,
      granularity: f.granularity,
      comparison_available: comp.comparison_available,
      comparison_range: comp.comparison_range,
      cache_hit: true,
    },
    dimension: groupBy,
    items,
    totals: {
      actual_revenue: r2(totalRev),
      target_revenue: totalTgt,
      ending_mrr: totalMrr,
      gross_profit: totalGp,
      gross_margin_pct: pct(totalGp, totalRev),
    },
  });
}

function handleChurnCohorts(url: URL) {
  const f = parseFilters(url);
  const comp = resolveComparison(f.from, f.to, f.compare);

  // Last 12 cohorts <= toKey
  const matchingCohorts = SNAPSHOT.cohortCube.filter(
    (c) => c.cdk <= f.toKey && matchesDims(c, f)
  );
  const recentKeys = Array.from(new Set(matchingCohorts.map((c) => c.cdk)))
    .sort((a, b) => b - a)
    .slice(0, 12)
    .sort((a, b) => a - b);
  const recentSet = new Set(recentKeys);

  const byCohort = new Map<
    string,
    {
      cm: string;
      offsets: Map<number, { ia: number; ra: number; im: number; rm: number }>;
    }
  >();

  for (const c of matchingCohorts) {
    if (!recentSet.has(c.cdk)) continue;
    const row = byCohort.get(c.cm) ?? { cm: c.cm, offsets: new Map() };
    const cell = row.offsets.get(c.off) ?? { ia: 0, ra: 0, im: 0, rm: 0 };
    cell.ia += c.ia; cell.ra += c.ra; cell.im += c.im; cell.rm += c.rm;
    row.offsets.set(c.off, cell);
    byCohort.set(c.cm, row);
  }

  const cohorts = Array.from(byCohort.values()).map((row) => {
    const m0 = row.offsets.get(0);
    const initAcc = m0?.ia ?? 0;
    const initMrr = r2(m0?.im ?? 0);
    const cells = Array.from(row.offsets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([off, c]) => ({
        month_offset: off,
        retained_accounts: c.ra,
        retention_pct: Math.min(100, pct(c.ra, initAcc || c.ia)),
        retained_mrr: r2(c.rm),
        mrr_retention_pct: pct(c.rm, initMrr || c.im),
      }));
    return {
      cohort_month: row.cm,
      initial_accounts: initAcc,
      initial_mrr: initMrr,
      cells,
    };
  });

  // Churn reasons
  const rsnMap = new Map<string, { lm: number; ec: number; ac: number }>();
  for (const e of SNAPSHOT.churnCube) {
    if (e.dk < f.fromKey || e.dk > f.toKey || !matchesDims(e, f)) continue;
    const cur = rsnMap.get(e.rsn) ?? { lm: 0, ec: 0, ac: 0 };
    cur.lm += e.lm; cur.ec += e.ec; cur.ac += e.ac;
    rsnMap.set(e.rsn, cur);
  }

  const totalLostMrr = r2(Array.from(rsnMap.values()).reduce((s, v) => s + v.lm, 0));
  const totalEvents = Array.from(rsnMap.values()).reduce((s, v) => s + v.ec, 0);
  const reasons = Array.from(rsnMap.entries())
    .sort((a, b) => b[1].lm - a[1].lm)
    .map(([reason, v]) => ({
      reason,
      lost_mrr: r2(v.lm),
      event_count: v.ec,
      affected_customers: v.ac,
      share_of_lost_mrr_pct: pct(v.lm, totalLostMrr),
    }));

  // At-risk from latest month in slice
  const revs = SNAPSHOT.revCube.filter(
    (r) => r.dk >= f.fromKey && r.dk <= f.toKey && matchesDims(r, f)
  );
  const maxDk = revs.reduce((m, r) => Math.max(m, r.dk), 0);
  let atRiskAcc = 0;
  let atRiskMrr = 0;
  for (const r of revs) {
    if (r.dk === maxDk) {
      atRiskAcc += r.ara;
      atRiskMrr += r.arm;
    }
  }

  return jsonResponse({
    meta: {
      dataset_version: SNAPSHOT.meta.dataset_version,
      last_refreshed_at: SNAPSHOT.meta.last_refreshed_at,
      from: f.from,
      to: f.to,
      compare: f.compare,
      granularity: f.granularity,
      comparison_available: comp.comparison_available,
      comparison_range: comp.comparison_range,
      cache_hit: true,
    },
    cohorts,
    reasons,
    summary: {
      total_lost_mrr: totalLostMrr,
      total_churn_events: totalEvents,
      at_risk_accounts: atRiskAcc,
      at_risk_mrr: r2(atRiskMrr),
    },
  });
}

function queryAccountsList(url: URL, overridePageSize?: number) {
  const f = parseFilters(url);
  const comp = resolveComparison(f.from, f.to, f.compare);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const pageSize = overridePageSize ?? Math.min(100, Math.max(5, Number(url.searchParams.get("page_size") ?? 25)));
  const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();
  const statusList = parseList(url.searchParams.get("status"));
  const churnReason = url.searchParams.get("churn_reason") ?? "";
  const movement = url.searchParams.get("movement_filter") ?? "all";
  const sortBy = url.searchParams.get("sort_by") ?? "mrr_amount";
  const sortDir = url.searchParams.get("sort_dir") === "asc" ? 1 : -1;

  const accountByKey = new Map(SNAPSHOT.accounts.map((a) => [a.ck, a]));
  const reasonCustomerSet = churnReason
    ? new Set(
        SNAPSHOT.events
          .filter((e) => e.dk >= f.fromKey && e.dk <= f.toKey && e.rsn === churnReason)
          .map((e) => e.ck)
      )
    : null;

  // Aggregate customer history within selected period
  const perCust = new Map<
    number,
    {
      rev: number;
      gp: number;
      exp: number;
      con: number;
      chu: number;
      latest: HistoryRow;
    }
  >();

  for (const h of SNAPSHOT.history) {
    if (h.dk < f.fromKey || h.dk > f.toKey) continue;
    const b = perCust.get(h.ck);
    if (!b) {
      perCust.set(h.ck, { rev: h.tr, gp: h.gp, exp: h.em, con: h.cm, chu: h.chm, latest: h });
    } else {
      b.rev += h.tr; b.gp += h.gp; b.exp += h.em; b.con += h.cm; b.chu += h.chm;
      if (h.dk >= b.latest.dk) b.latest = h;
    }
  }

  const baseRows = [];
  for (const [ck, agg] of perCust.entries()) {
    const meta = accountByKey.get(ck);
    if (!meta) continue;
    const latest = agg.latest;
    if (!matchesDims({ reg: latest.reg, seg: latest.seg, plan: latest.plan }, f)) continue;
    if (
      search &&
      !meta.name.toLowerCase().includes(search) &&
      !meta.code.toLowerCase().includes(search) &&
      !meta.rep.toLowerCase().includes(search)
    ) {
      continue;
    }
    if (reasonCustomerSet && !reasonCustomerSet.has(ck)) continue;

    const lastMove =
      latest.chm > 0
        ? "CHURNED"
        : latest.cm > 0
          ? "CONTRACTION"
          : latest.em > 0
            ? "EXPANSION"
            : latest.nm > 0
              ? "NEW"
              : "STABLE";

    baseRows.push({
      customer_key: ck,
      account_code: meta.code,
      account_name: meta.name,
      region: latest.reg,
      country: meta.ctry,
      segment: latest.seg,
      plan_name: latest.plan,
      contract_type: meta.ct,
      rep_name: meta.rep,
      cohort_month: meta.cm,
      mrr_amount: r2(latest.endm),
      total_revenue_in_period: r2(agg.rev),
      gross_margin_pct: pct(agg.gp, agg.rev),
      health_score: latest.hs,
      account_status: latest.st,
      risk_reason: latest.rr,
      last_movement_type: lastMove,
      _exp: agg.exp,
      _con: agg.con,
      _chu: agg.chu,
    });
  }

  const status_counts = { ACTIVE: 0, AT_RISK: 0, CHURNED: 0 };
  for (const r of baseRows) status_counts[r.account_status] += 1;

  const filtered = baseRows.filter((r) => {
    if (statusList.length > 0 && !statusList.includes(r.account_status)) return false;
    if (movement === "expansion" && r._exp <= 0) return false;
    if (movement === "contraction" && r._con <= 0) return false;
    if (movement === "churned" && r._chu <= 0) return false;
    return true;
  });

  filtered.sort((a, b) => {
    const av = (a as Record<string, unknown>)[sortBy];
    const bv = (b as Record<string, unknown>)[sortBy];
    if (typeof av === "number" && typeof bv === "number") {
      return (av - bv) * sortDir || a.customer_key - b.customer_key;
    }
    return String(av).localeCompare(String(bv)) * sortDir || a.customer_key - b.customer_key;
  });

  const total_rows = filtered.length;
  const total_pages = Math.max(1, Math.ceil(total_rows / pageSize));
  const slice = filtered.slice((page - 1) * pageSize, page * pageSize).map((r) => {
    const { _exp, _con, _chu, ...publicRow } = r;
    void _exp; void _con; void _chu;
    return publicRow;
  });

  return {
    meta: {
      dataset_version: SNAPSHOT.meta.dataset_version,
      last_refreshed_at: SNAPSHOT.meta.last_refreshed_at,
      from: f.from,
      to: f.to,
      compare: f.compare,
      granularity: f.granularity,
      comparison_available: comp.comparison_available,
      comparison_range: comp.comparison_range,
      cache_hit: true,
    },
    pagination: { page, page_size: pageSize, total_rows, total_pages },
    status_counts,
    rows: slice,
  };
}

function handleAccountDetail(customerKey: number) {
  const a = SNAPSHOT.accounts.find((x) => x.ck === customerKey);
  if (!a) return jsonResponse({ error: "ACCOUNT_NOT_FOUND" }, 404);

  const hist = SNAPSHOT.history.filter((h) => h.ck === customerKey);
  const lifetimeRev = r2(hist.reduce((s, h) => s + h.tr, 0));
  const events = SNAPSHOT.events.filter((e) => e.ck === customerKey);

  return jsonResponse({
    dataset_version: SNAPSHOT.meta.dataset_version,
    last_refreshed_at: SNAPSHOT.meta.last_refreshed_at,
    profile: {
      customer_key: a.ck,
      account_code: a.code,
      account_name: a.name,
      segment: a.seg,
      industry: a.ind,
      region: a.reg,
      country: a.ctry,
      plan_name: a.plan,
      contract_type: a.ct,
      cohort_month: a.cm,
      rep_name: a.rep,
      sales_team: a.team,
      current_mrr: a.mrr,
      lifetime_revenue: lifetimeRev,
      current_gross_margin_pct: a.gm,
      health_score: a.hs,
      account_status: a.st,
      risk_reason: a.rr,
    },
    monthly_history: hist.map((h) => ({
      year_month: h.ym,
      plan_name: h.plan,
      beginning_mrr: h.bm,
      new_mrr: h.nm,
      expansion_mrr: h.em,
      contraction_mrr: h.cm,
      churned_mrr: h.chm,
      ending_mrr: h.endm,
      services_revenue: h.sr,
      total_revenue: h.tr,
      cogs_amount: h.cogs,
      gross_profit: h.gp,
      gross_margin_pct: pct(h.gp, h.tr),
      health_score: h.hs,
      account_status: h.st,
    })),
    events: events.map((e) => ({
      churn_event_id: e.id,
      year_month: e.ym,
      event_date: e.dt,
      event_type: e.tp,
      lost_mrr: e.lm,
      churn_reason: e.rsn,
      notes: e.nt,
    })),
  });
}

function handleExport(url: URL): Response {
  const f = parseFilters(url);
  const data = queryAccountsList(url, 500);
  const headers = [
    "Account Code", "Account Name", "Region", "Country", "Segment",
    "Plan", "Contract Type", "Sales Rep", "Cohort Month",
    "MRR (USD)", "Period Revenue (USD)", "Gross Margin (%)",
    "Health Score", "Status", "Risk Reason",
  ];
  const lines = [
    headers.map(sanitizeCsvCell).join(","),
    ...data.rows.map((r) =>
      [
        r.account_code, r.account_name, r.region, r.country, r.segment,
        r.plan_name, r.contract_type, r.rep_name, r.cohort_month,
        r.mrr_amount, r.total_revenue_in_period, r.gross_margin_pct,
        r.health_score, r.account_status, r.risk_reason ?? "",
      ]
        .map(sanitizeCsvCell)
        .join(",")
    ),
  ];

  return new Response(`\uFEFF${lines.join("\r\n")}\r\n`, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="novacloud_accounts_${f.from}_to_${f.to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

export const onRequest = async (context: { request: Request }): Promise<Response> => {
  const url = new URL(context.request.url);
  const subPath = url.pathname.replace(/^\/api\/v1\/?/, "").replace(/\/+$/, "");

  if (subPath === "health") {
    return jsonResponse({
      status: "ok",
      runtime: "cloudflare-pages-functions",
      ...SNAPSHOT.meta,
    });
  }
  if (subPath === "filters/options") return handleFiltersOptions();
  if (subPath === "analytics/kpis") return handleKpis(url);
  if (subPath === "analytics/trends") return handleTrends(url);
  if (subPath === "analytics/breakdown") return handleBreakdown(url);
  if (subPath === "analytics/churn-cohorts") return handleChurnCohorts(url);
  if (subPath === "analytics/accounts") return jsonResponse(queryAccountsList(url));
  if (subPath === "analytics/export") return handleExport(url);

  const detailMatch = subPath.match(/^analytics\/accounts\/(\d+)$/);
  if (detailMatch) {
    return handleAccountDetail(Number(detailMatch[1]));
  }

  return jsonResponse({ error: "NOT_FOUND", path: subPath }, 404);
};
