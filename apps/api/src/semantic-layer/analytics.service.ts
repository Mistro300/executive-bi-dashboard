import { sql, type Kysely } from "kysely";
import {
  ACCOUNT_STATUSES,
  CHURN_REASONS,
  PLANS,
  REGIONS,
  SEGMENTS,
  sanitizeCsvCell,
  verifyMrrBridgeBalance,
  yearMonthToDateKey,
  type AccountDetailResponse,
  type AccountsQuery,
  type AccountsResponse,
  type BreakdownQuery,
  type BreakdownResponse,
  type ChurnCohortsResponse,
  type ExportQuery,
  type FilterOptionsResponse,
  type GlobalFilterQuery,
  type KpiCardItem,
  type KpisResponse,
  type Plan,
  type Region,
  type Segment,
  type TrendsResponse,
  type YearMonth,
} from "@novacloud/shared-contracts";
import type { Database } from "../db/types.js";
import {
  evaluateSemanticStatus,
  getDatasetMeta,
  resolveComparisonWindow,
  round2,
  safeRatioPct,
  toNum,
} from "./helpers.js";

interface SliceFilters {
  fromKey: number;
  toKey: number;
  regions: Region[];
  segments: Segment[];
  plans: Plan[];
}

interface PeriodAggregates {
  total_revenue: number;
  cogs_amount: number;
  gross_profit: number;
  gross_margin_pct: number;
  ending_mrr: number; // Semi-additive (last month only)
  active_accounts: number; // Semi-additive (last month only)
  beginning_mrr_sum: number;
  new_mrr: number;
  expansion_mrr: number;
  contraction_mrr: number;
  churned_mrr: number;
  starting_active_accounts_sum: number;
  churned_accounts: number;
  logo_churn_pct: number; // Ratio of Sums
  gross_revenue_churn_pct: number; // Ratio of Sums
  nrr_pct: number; // Ratio of Sums
  // Separate CTE Target Aggregates (Fan-Out free)
  target_revenue: number | null;
  target_mrr: number | null; // Semi-additive (last month only)
  target_gross_margin_pct: number | null; // Ratio of Sums
  target_churn_rate_pct: number | null; // MRR-weighted Ratio of Sums
  target_nrr_pct: number | null; // MRR-weighted Ratio of Sums
}

export class BiSemanticService {
  constructor(private readonly db: Kysely<Database>) {}

  private toSliceFilters(q: Pick<GlobalFilterQuery, "from" | "to" | "regions" | "segments" | "plans">): SliceFilters {
    return {
      fromKey: yearMonthToDateKey(q.from),
      toKey: yearMonthToDateKey(q.to),
      regions: q.regions,
      segments: q.segments,
      plans: q.plans,
    };
  }

  private buildSliceWhereSql(alias: string, slice: SliceFilters) {
    const clauses = [
      sql`${sql.ref(`${alias}.date_key`)} >= ${slice.fromKey}`,
      sql`${sql.ref(`${alias}.date_key`)} <= ${slice.toKey}`,
    ];
    if (slice.regions.length > 0) {
      clauses.push(sql`${sql.ref(`${alias}.region`)} IN (${sql.join(slice.regions)})`);
    }
    if (slice.segments.length > 0) {
      clauses.push(sql`${sql.ref(`${alias}.segment`)} IN (${sql.join(slice.segments)})`);
    }
    if (slice.plans.length > 0) {
      clauses.push(sql`${sql.ref(`${alias}.plan_name`)} IN (${sql.join(slice.plans)})`);
    }
    return sql.join(clauses, sql` AND `);
  }

  /**
   * Fan-Out-Free Period Summary:
   * - Aggregates mv_monthly_revenue_cube and mv_monthly_targets_cube in SEPARATE CTEs.
   * - Computes Semi-Additive metrics (ending_mrr, active_accounts, target_mrr) strictly at MAX(date_key).
   * - Computes all percentages strictly as Ratio of Sums.
   */
  private async aggregatePeriod(slice: SliceFilters): Promise<PeriodAggregates> {
    const revWhere = this.buildSliceWhereSql("r", slice);
    const tgtWhere = this.buildSliceWhereSql("t", slice);

    const res = await sql<{
      total_revenue: string;
      cogs_amount: string;
      gross_profit: string;
      beginning_mrr_sum: string;
      new_mrr: string;
      expansion_mrr: string;
      contraction_mrr: string;
      churned_mrr: string;
      starting_active_accounts_sum: number;
      churned_accounts: number;
      ending_mrr: string;
      active_accounts: number;
      target_revenue: string | null;
      target_gross_profit: string | null;
      target_mrr_sum: string | null;
      target_churn_weighted_num: string | null;
      target_nrr_weighted_num: string | null;
      target_mrr_last: string | null;
    }>`
      WITH rev_period AS (
        SELECT
          COALESCE(SUM(r.total_revenue), 0)            AS total_revenue,
          COALESCE(SUM(r.cogs_amount), 0)              AS cogs_amount,
          COALESCE(SUM(r.gross_profit), 0)             AS gross_profit,
          COALESCE(SUM(r.beginning_mrr), 0)            AS beginning_mrr_sum,
          COALESCE(SUM(r.new_mrr), 0)                  AS new_mrr,
          COALESCE(SUM(r.expansion_mrr), 0)            AS expansion_mrr,
          COALESCE(SUM(r.contraction_mrr), 0)          AS contraction_mrr,
          COALESCE(SUM(r.churned_mrr), 0)              AS churned_mrr,
          COALESCE(SUM(r.starting_active_accounts), 0) AS starting_active_accounts_sum,
          COALESCE(SUM(r.churned_accounts), 0)         AS churned_accounts,
          MAX(r.date_key)                              AS max_date_key
        FROM mv_monthly_revenue_cube r
        WHERE ${revWhere}
      ),
      rev_last_month AS (
        SELECT
          COALESCE(SUM(r.ending_mrr), 0)               AS ending_mrr,
          COALESCE(SUM(r.active_accounts), 0)          AS active_accounts
        FROM mv_monthly_revenue_cube r
        JOIN rev_period rp ON r.date_key = rp.max_date_key
        WHERE ${revWhere}
      ),
      tgt_period AS (
        SELECT
          SUM(t.target_revenue)                        AS target_revenue,
          SUM(t.target_gross_profit)                   AS target_gross_profit,
          SUM(t.target_mrr)                            AS target_mrr_sum,
          SUM(t.target_churn_weighted_num)             AS target_churn_weighted_num,
          SUM(t.target_nrr_weighted_num)               AS target_nrr_weighted_num,
          MAX(t.date_key)                              AS max_date_key
        FROM mv_monthly_targets_cube t
        WHERE ${tgtWhere}
      ),
      tgt_last_month AS (
        SELECT
          SUM(t.target_mrr)                            AS target_mrr_last
        FROM mv_monthly_targets_cube t
        JOIN tgt_period tp ON t.date_key = tp.max_date_key
        WHERE ${tgtWhere}
      )
      SELECT
        rp.total_revenue,
        rp.cogs_amount,
        rp.gross_profit,
        rp.beginning_mrr_sum,
        rp.new_mrr,
        rp.expansion_mrr,
        rp.contraction_mrr,
        rp.churned_mrr,
        rp.starting_active_accounts_sum,
        rp.churned_accounts,
        rl.ending_mrr,
        rl.active_accounts,
        tp.target_revenue,
        tp.target_gross_profit,
        tp.target_mrr_sum,
        tp.target_churn_weighted_num,
        tp.target_nrr_weighted_num,
        tl.target_mrr_last
      FROM rev_period rp
      CROSS JOIN rev_last_month rl
      CROSS JOIN tgt_period tp
      CROSS JOIN tgt_last_month tl
    `.execute(this.db);

    const row = res.rows[0]!;
    const totalRevenue = round2(toNum(row.total_revenue));
    const cogsAmount = round2(toNum(row.cogs_amount));
    const grossProfit = round2(toNum(row.gross_profit));
    const beginningMrrSum = round2(toNum(row.beginning_mrr_sum));
    const expansionMrr = round2(toNum(row.expansion_mrr));
    const contractionMrr = round2(toNum(row.contraction_mrr));
    const churnedMrr = round2(toNum(row.churned_mrr));
    const startingAccountsSum = toNum(row.starting_active_accounts_sum);
    const churnedAccounts = toNum(row.churned_accounts);

    const targetRev = row.target_revenue !== null ? round2(toNum(row.target_revenue)) : null;
    const targetGp = row.target_gross_profit !== null ? round2(toNum(row.target_gross_profit)) : null;
    const targetMrrSum = row.target_mrr_sum !== null ? toNum(row.target_mrr_sum) : 0;
    const targetMrrLast = row.target_mrr_last !== null ? round2(toNum(row.target_mrr_last)) : null;

    return {
      total_revenue: totalRevenue,
      cogs_amount: cogsAmount,
      gross_profit: grossProfit,
      gross_margin_pct: safeRatioPct(grossProfit, totalRevenue),
      ending_mrr: round2(toNum(row.ending_mrr)),
      active_accounts: toNum(row.active_accounts),
      beginning_mrr_sum: beginningMrrSum,
      new_mrr: round2(toNum(row.new_mrr)),
      expansion_mrr: expansionMrr,
      contraction_mrr: contractionMrr,
      churned_mrr: churnedMrr,
      starting_active_accounts_sum: startingAccountsSum,
      churned_accounts: churnedAccounts,
      logo_churn_pct: safeRatioPct(churnedAccounts, startingAccountsSum),
      gross_revenue_churn_pct: safeRatioPct(churnedMrr + contractionMrr, beginningMrrSum),
      nrr_pct:
        beginningMrrSum > 0
          ? safeRatioPct(beginningMrrSum + expansionMrr - contractionMrr - churnedMrr, beginningMrrSum)
          : 100,
      target_revenue: targetRev,
      target_mrr: targetMrrLast,
      target_gross_margin_pct:
        targetRev !== null && targetGp !== null && targetRev > 0
          ? safeRatioPct(targetGp, targetRev)
          : null,
      target_churn_rate_pct:
        targetMrrSum > 0 && row.target_churn_weighted_num !== null
          ? round2(toNum(row.target_churn_weighted_num) / targetMrrSum)
          : null,
      target_nrr_pct:
        targetMrrSum > 0 && row.target_nrr_weighted_num !== null
          ? round2(toNum(row.target_nrr_weighted_num) / targetMrrSum)
          : null,
    };
  }

  /* ------------------------------------------------------------------------ */
  /* 1. GET /api/v1/filters/options                                           */
  /* ------------------------------------------------------------------------ */
  async getFilterOptions(): Promise<FilterOptionsResponse> {
    const meta = await getDatasetMeta(this.db);
    const matrixRes = await sql<{
      region: Region;
      segment: Segment;
      plan: Plan;
      account_count: number;
    }>`
      SELECT
        region,
        segment,
        plan_name AS plan,
        COUNT(*)::INTEGER AS account_count
      FROM mv_account_current_snapshot
      GROUP BY region, segment, plan_name
      ORDER BY region, segment, plan_name
    `.execute(this.db);

    return {
      dataset_version: meta.dataset_version,
      last_refreshed_at: meta.last_refreshed_at,
      min_month: meta.min_year_month,
      max_month: meta.max_year_month,
      regions: [...REGIONS],
      segments: [...SEGMENTS],
      plans: [...PLANS],
      account_statuses: [...ACCOUNT_STATUSES],
      churn_reasons: [...CHURN_REASONS],
      cascading_matrix: matrixRes.rows,
    };
  }

  /* ------------------------------------------------------------------------ */
  /* 2. GET /api/v1/analytics/kpis                                            */
  /* ------------------------------------------------------------------------ */
  async getExecutiveKpis(query: GlobalFilterQuery): Promise<KpisResponse> {
    const meta = await getDatasetMeta(this.db);
    const comp = resolveComparisonWindow(
      query.from,
      query.to,
      query.compare,
      meta.min_year_month
    );

    const currentSlice = this.toSliceFilters(query);
    const current = await this.aggregatePeriod(currentSlice);

    let comparisonAgg: PeriodAggregates | null = null;
    if (comp.comparison_available && comp.comparison_range) {
      comparisonAgg = await this.aggregatePeriod({
        ...currentSlice,
        fromKey: yearMonthToDateKey(comp.comparison_range.from),
        toKey: yearMonthToDateKey(comp.comparison_range.to),
      });
    }

    // Fetch monthly sparklines for the selected window (capped to last 12 months for MRR/Churn clarity)
    const revWhere = this.buildSliceWhereSql("r", currentSlice);
    const sparkRes = await sql<{
      year_month: string;
      total_revenue: string;
      ending_mrr: string;
      gross_profit: string;
      starting_active_accounts: number;
      churned_accounts: number;
      beginning_mrr: string;
      expansion_mrr: string;
      contraction_mrr: string;
      churned_mrr: string;
    }>`
      SELECT
        r.year_month,
        SUM(r.total_revenue)            AS total_revenue,
        SUM(r.ending_mrr)               AS ending_mrr,
        SUM(r.gross_profit)             AS gross_profit,
        SUM(r.starting_active_accounts) AS starting_active_accounts,
        SUM(r.churned_accounts)         AS churned_accounts,
        SUM(r.beginning_mrr)            AS beginning_mrr,
        SUM(r.expansion_mrr)            AS expansion_mrr,
        SUM(r.contraction_mrr)          AS contraction_mrr,
        SUM(r.churned_mrr)              AS churned_mrr
      FROM mv_monthly_revenue_cube r
      WHERE ${revWhere}
      GROUP BY r.date_key, r.year_month
      ORDER BY r.date_key ASC
    `.execute(this.db);

    const sparkRows = sparkRes.rows.slice(-12);

    const buildCard = (opts: {
      key: KpiCardItem["key"];
      value: number;
      unit: "currency" | "percent";
      direction: "higher_is_better" | "lower_is_better";
      targetValue: number | null;
      prevPeriodValue: number | null;
      secondaryMetric: KpiCardItem["secondary_metric"];
      referenceThreshold: number | null;
      sparkline: Array<{ period: string; value: number }>;
    }): KpiCardItem => {
      const targetAttainment =
        opts.targetValue !== null && opts.targetValue > 0
          ? safeRatioPct(opts.value, opts.targetValue)
          : null;

      const baseline =
        query.compare === "target"
          ? opts.targetValue
          : comp.comparison_available
            ? opts.prevPeriodValue
            : null;

      const cardComparisonAvailable =
        query.compare === "target"
          ? opts.targetValue !== null
          : comp.comparison_available && opts.prevPeriodValue !== null;

      const varianceAbs =
        cardComparisonAvailable && baseline !== null
          ? round2(opts.value - baseline)
          : null;

      const variancePct =
        cardComparisonAvailable && baseline !== null && baseline !== 0
          ? opts.unit === "percent"
            ? round2(opts.value - baseline) // percentage-point delta for % KPIs
            : round2(((opts.value - baseline) / Math.abs(baseline)) * 100)
          : null;

      return {
        key: opts.key,
        value: opts.value,
        unit: opts.unit,
        direction: opts.direction,
        target_value: opts.targetValue,
        target_attainment_pct: targetAttainment,
        comparison_value: baseline,
        comparison_available: cardComparisonAvailable,
        variance_abs: varianceAbs,
        variance_pct: variancePct,
        semantic_status: evaluateSemanticStatus(
          opts.value,
          baseline,
          opts.direction,
          opts.unit === "percent" ? 0.05 : 1
        ),
        secondary_metric: opts.secondaryMetric,
        reference_threshold: opts.referenceThreshold,
        sparkline: opts.sparkline,
      };
    };

    const cards: KpiCardItem[] = [
      buildCard({
        key: "total_revenue",
        value: current.total_revenue,
        unit: "currency",
        direction: "higher_is_better",
        targetValue: current.target_revenue,
        prevPeriodValue: comparisonAgg?.total_revenue ?? null,
        secondaryMetric:
          current.target_revenue !== null
            ? { key: "target_revenue", value: current.target_revenue, unit: "currency" }
            : null,
        referenceThreshold: current.target_revenue,
        sparkline: sparkRows.map((r) => ({
          period: r.year_month,
          value: round2(toNum(r.total_revenue)),
        })),
      }),
      buildCard({
        key: "mrr",
        value: current.ending_mrr,
        unit: "currency",
        direction: "higher_is_better",
        targetValue: current.target_mrr,
        prevPeriodValue: comparisonAgg?.ending_mrr ?? null,
        secondaryMetric: {
          key: "active_accounts",
          value: current.active_accounts,
          unit: "count",
        },
        referenceThreshold: current.target_mrr,
        sparkline: sparkRows.map((r) => ({
          period: r.year_month,
          value: round2(toNum(r.ending_mrr)),
        })),
      }),
      buildCard({
        key: "gross_margin_pct",
        value: current.gross_margin_pct,
        unit: "percent",
        direction: "higher_is_better",
        targetValue: current.target_gross_margin_pct,
        prevPeriodValue: comparisonAgg?.gross_margin_pct ?? null,
        secondaryMetric: {
          key: "gross_profit",
          value: current.gross_profit,
          unit: "currency",
        },
        referenceThreshold: current.target_gross_margin_pct,
        sparkline: sparkRows.map((r) => ({
          period: r.year_month,
          value: safeRatioPct(toNum(r.gross_profit), toNum(r.total_revenue)),
        })),
      }),
      buildCard({
        key: "logo_churn_pct",
        value: current.logo_churn_pct,
        unit: "percent",
        direction: "lower_is_better",
        targetValue: current.target_churn_rate_pct,
        prevPeriodValue: comparisonAgg?.logo_churn_pct ?? null,
        secondaryMetric: {
          key: "churned_accounts",
          value: current.churned_accounts,
          unit: "count",
        },
        referenceThreshold: current.target_churn_rate_pct ?? 2.0,
        sparkline: sparkRows.map((r) => ({
          period: r.year_month,
          value: safeRatioPct(toNum(r.churned_accounts), toNum(r.starting_active_accounts)),
        })),
      }),
      buildCard({
        key: "nrr_pct",
        value: current.nrr_pct,
        unit: "percent",
        direction: "higher_is_better",
        targetValue: current.target_nrr_pct ?? 100,
        prevPeriodValue: comparisonAgg?.nrr_pct ?? null,
        secondaryMetric: {
          key: "benchmark_nrr",
          value: 100,
          unit: "percent",
        },
        referenceThreshold: 100,
        sparkline: sparkRows.map((r) => {
          const beg = toNum(r.beginning_mrr);
          return {
            period: r.year_month,
            value:
              beg > 0
                ? safeRatioPct(
                    beg + toNum(r.expansion_mrr) - toNum(r.contraction_mrr) - toNum(r.churned_mrr),
                    beg
                  )
                : 100,
          };
        }),
      }),
    ];

    return {
      meta: {
        dataset_version: meta.dataset_version,
        last_refreshed_at: meta.last_refreshed_at,
        from: query.from,
        to: query.to,
        compare: query.compare,
        granularity: query.granularity,
        comparison_available: comp.comparison_available,
        comparison_range: comp.comparison_range,
      },
      cards,
    };
  }

  /* ------------------------------------------------------------------------ */
  /* 3. GET /api/v1/analytics/trends (Series + Exact Balanced MRR Waterfall)  */
  /* ------------------------------------------------------------------------ */
  async getTrendsAndWaterfall(query: GlobalFilterQuery): Promise<TrendsResponse> {
    const meta = await getDatasetMeta(this.db);
    const comp = resolveComparisonWindow(
      query.from,
      query.to,
      query.compare,
      meta.min_year_month
    );
    const slice = this.toSliceFilters(query);
    const revWhere = this.buildSliceWhereSql("r", slice);
    const tgtWhere = this.buildSliceWhereSql("t", slice);

    // Pre-aggregate actuals & targets per month in separate CTEs, then FULL OUTER JOIN
    const monthlyRes = await sql<{
      date_key: number;
      year_month: string;
      quarter_label: string;
      actual_revenue: string;
      cogs_amount: string;
      gross_profit: string;
      beginning_mrr: string;
      new_mrr: string;
      expansion_mrr: string;
      contraction_mrr: string;
      churned_mrr: string;
      ending_mrr: string;
      starting_active_accounts: number;
      churned_accounts: number;
      target_revenue: string | null;
      target_mrr: string | null;
      target_gross_profit: string | null;
    }>`
      WITH rev_m AS (
        SELECT
          r.date_key,
          r.year_month,
          r.quarter_label,
          SUM(r.total_revenue)            AS actual_revenue,
          SUM(r.cogs_amount)              AS cogs_amount,
          SUM(r.gross_profit)             AS gross_profit,
          SUM(r.beginning_mrr)            AS beginning_mrr,
          SUM(r.new_mrr)                  AS new_mrr,
          SUM(r.expansion_mrr)            AS expansion_mrr,
          SUM(r.contraction_mrr)          AS contraction_mrr,
          SUM(r.churned_mrr)              AS churned_mrr,
          SUM(r.ending_mrr)               AS ending_mrr,
          SUM(r.starting_active_accounts) AS starting_active_accounts,
          SUM(r.churned_accounts)         AS churned_accounts
        FROM mv_monthly_revenue_cube r
        WHERE ${revWhere}
        GROUP BY r.date_key, r.year_month, r.quarter_label
      ),
      tgt_m AS (
        SELECT
          t.date_key,
          t.year_month,
          t.quarter_label,
          SUM(t.target_revenue)           AS target_revenue,
          SUM(t.target_mrr)               AS target_mrr,
          SUM(t.target_gross_profit)      AS target_gross_profit
        FROM mv_monthly_targets_cube t
        WHERE ${tgtWhere}
        GROUP BY t.date_key, t.year_month, t.quarter_label
      )
      SELECT
        COALESCE(rev_m.date_key, tgt_m.date_key)             AS date_key,
        COALESCE(rev_m.year_month, tgt_m.year_month)         AS year_month,
        COALESCE(rev_m.quarter_label, tgt_m.quarter_label)   AS quarter_label,
        COALESCE(rev_m.actual_revenue, 0)                    AS actual_revenue,
        COALESCE(rev_m.cogs_amount, 0)                       AS cogs_amount,
        COALESCE(rev_m.gross_profit, 0)                      AS gross_profit,
        COALESCE(rev_m.beginning_mrr, 0)                     AS beginning_mrr,
        COALESCE(rev_m.new_mrr, 0)                           AS new_mrr,
        COALESCE(rev_m.expansion_mrr, 0)                     AS expansion_mrr,
        COALESCE(rev_m.contraction_mrr, 0)                   AS contraction_mrr,
        COALESCE(rev_m.churned_mrr, 0)                       AS churned_mrr,
        COALESCE(rev_m.ending_mrr, 0)                        AS ending_mrr,
        COALESCE(rev_m.starting_active_accounts, 0)          AS starting_active_accounts,
        COALESCE(rev_m.churned_accounts, 0)                  AS churned_accounts,
        tgt_m.target_revenue,
        tgt_m.target_mrr,
        tgt_m.target_gross_profit
      FROM rev_m
      FULL OUTER JOIN tgt_m ON rev_m.date_key = tgt_m.date_key
      ORDER BY date_key ASC
    `.execute(this.db);

    const rows = monthlyRes.rows;

    // Exact multi-month MRR Waterfall (First Month Beginning + Period Sums == Last Month Ending)
    const firstMonth = rows[0];
    const lastMonth = rows[rows.length - 1];
    const wfBeginning = firstMonth ? round2(toNum(firstMonth.beginning_mrr)) : 0;
    const wfNew = round2(rows.reduce((s, r) => s + toNum(r.new_mrr), 0));
    const wfExpansion = round2(rows.reduce((s, r) => s + toNum(r.expansion_mrr), 0));
    const wfContraction = round2(rows.reduce((s, r) => s + toNum(r.contraction_mrr), 0));
    const wfChurned = round2(rows.reduce((s, r) => s + toNum(r.churned_mrr), 0));
    const wfEnding = lastMonth ? round2(toNum(lastMonth.ending_mrr)) : 0;

    const mrr_waterfall = {
      beginning_mrr: wfBeginning,
      new_mrr: wfNew,
      expansion_mrr: wfExpansion,
      contraction_mrr: wfContraction,
      churned_mrr: wfChurned,
      ending_mrr: wfEnding,
      net_new_mrr: round2(wfEnding - wfBeginning),
      is_balanced: verifyMrrBridgeBalance({
        beginning_mrr: wfBeginning,
        new_mrr: wfNew,
        expansion_mrr: wfExpansion,
        contraction_mrr: wfContraction,
        churned_mrr: wfChurned,
        ending_mrr: wfEnding,
      }),
    };

    // Roll up to quarter if granularity === 'quarter' (preserving Semi-Additive MRR & Ratio-of-Sums!)
    const buckets = new Map<
      string,
      {
        actual_revenue: number;
        target_revenue: number | null;
        cogs_amount: number;
        gross_profit: number;
        target_gross_profit: number | null;
        ending_mrr: number;
        target_mrr: number | null;
        beginning_mrr_sum: number;
        expansion_mrr: number;
        contraction_mrr: number;
        churned_mrr: number;
        starting_accounts: number;
        churned_accounts: number;
      }
    >();

    for (const r of rows) {
      const periodKey = query.granularity === "quarter" ? r.quarter_label : r.year_month;
      const existing = buckets.get(periodKey);
      const rev = toNum(r.actual_revenue);
      const cogs = toNum(r.cogs_amount);
      const gp = toNum(r.gross_profit);
      const tgtRev = r.target_revenue !== null ? toNum(r.target_revenue) : null;
      const tgtGp = r.target_gross_profit !== null ? toNum(r.target_gross_profit) : null;
      const tgtMrr = r.target_mrr !== null ? toNum(r.target_mrr) : null;

      if (!existing) {
        buckets.set(periodKey, {
          actual_revenue: rev,
          target_revenue: tgtRev,
          cogs_amount: cogs,
          gross_profit: gp,
          target_gross_profit: tgtGp,
          ending_mrr: toNum(r.ending_mrr),
          target_mrr: tgtMrr,
          beginning_mrr_sum: toNum(r.beginning_mrr),
          expansion_mrr: toNum(r.expansion_mrr),
          contraction_mrr: toNum(r.contraction_mrr),
          churned_mrr: toNum(r.churned_mrr),
          starting_accounts: toNum(r.starting_active_accounts),
          churned_accounts: toNum(r.churned_accounts),
        });
      } else {
        existing.actual_revenue += rev;
        existing.target_revenue =
          existing.target_revenue !== null || tgtRev !== null
            ? (existing.target_revenue ?? 0) + (tgtRev ?? 0)
            : null;
        existing.cogs_amount += cogs;
        existing.gross_profit += gp;
        existing.target_gross_profit =
          existing.target_gross_profit !== null || tgtGp !== null
            ? (existing.target_gross_profit ?? 0) + (tgtGp ?? 0)
            : null;
        // Semi-additive: rows are ordered ASC, so latest month in quarter wins!
        existing.ending_mrr = toNum(r.ending_mrr);
        existing.target_mrr = tgtMrr ?? existing.target_mrr;
        existing.beginning_mrr_sum += toNum(r.beginning_mrr);
        existing.expansion_mrr += toNum(r.expansion_mrr);
        existing.contraction_mrr += toNum(r.contraction_mrr);
        existing.churned_mrr += toNum(r.churned_mrr);
        existing.starting_accounts += toNum(r.starting_active_accounts);
        existing.churned_accounts += toNum(r.churned_accounts);
      }
    }

    const series = Array.from(buckets.entries()).map(([period, b]) => {
      const actualRev = round2(b.actual_revenue);
      const targetRev = b.target_revenue !== null ? round2(b.target_revenue) : null;
      const varianceAbs = targetRev !== null ? round2(actualRev - targetRev) : null;
      const variancePct =
        targetRev !== null && targetRev > 0
          ? round2(((actualRev - targetRev) / targetRev) * 100)
          : null;

      return {
        period,
        actual_revenue: actualRev,
        target_revenue: targetRev,
        revenue_variance_abs: varianceAbs,
        revenue_variance_pct: variancePct,
        cogs_amount: round2(b.cogs_amount),
        gross_profit: round2(b.gross_profit),
        gross_margin_pct: safeRatioPct(b.gross_profit, b.actual_revenue),
        target_gross_margin_pct:
          b.target_revenue && b.target_gross_profit !== null
            ? safeRatioPct(b.target_gross_profit, b.target_revenue)
            : null,
        ending_mrr: round2(b.ending_mrr),
        target_mrr: b.target_mrr !== null ? round2(b.target_mrr) : null,
        logo_churn_pct: safeRatioPct(b.churned_accounts, b.starting_accounts),
        gross_revenue_churn_pct: safeRatioPct(
          b.churned_mrr + b.contraction_mrr,
          b.beginning_mrr_sum
        ),
        nrr_pct:
          b.beginning_mrr_sum > 0
            ? safeRatioPct(
                b.beginning_mrr_sum + b.expansion_mrr - b.contraction_mrr - b.churned_mrr,
                b.beginning_mrr_sum
              )
            : 100,
      };
    });

    return {
      meta: {
        dataset_version: meta.dataset_version,
        last_refreshed_at: meta.last_refreshed_at,
        from: query.from,
        to: query.to,
        compare: query.compare,
        granularity: query.granularity,
        comparison_available: comp.comparison_available,
        comparison_range: comp.comparison_range,
      },
      series,
      mrr_waterfall,
    };
  }

  /* ------------------------------------------------------------------------ */
  /* 4. GET /api/v1/analytics/breakdown (Region / Segment / Plan + Drilldown) */
  /* ------------------------------------------------------------------------ */
  async getBreakdown(query: BreakdownQuery): Promise<BreakdownResponse> {
    const meta = await getDatasetMeta(this.db);
    const comp = resolveComparisonWindow(
      query.from,
      query.to,
      query.compare,
      meta.min_year_month
    );
    const slice = this.toSliceFilters(query);
    const revWhere = this.buildSliceWhereSql("r", slice);
    const tgtWhere = this.buildSliceWhereSql("t", slice);

    const dimCol =
      query.group_by === "region"
        ? "region"
        : query.group_by === "segment"
          ? "segment"
          : "plan_name";

    const revDim = sql.ref(`r.${dimCol}`);
    const tgtDim = sql.ref(`t.${dimCol}`);

    const res = await sql<{
      dim_key: string;
      actual_revenue: string;
      cogs_amount: string;
      gross_profit: string;
      starting_active_accounts: number;
      churned_accounts: number;
      ending_mrr: string;
      active_accounts: number;
      at_risk_accounts: number;
      target_revenue: string | null;
    }>`
      WITH max_d AS (
        SELECT MAX(r.date_key) AS max_date_key
        FROM mv_monthly_revenue_cube r
        WHERE ${revWhere}
      ),
      rev_agg AS (
        SELECT
          ${revDim}                                 AS dim_key,
          SUM(r.total_revenue)                      AS actual_revenue,
          SUM(r.cogs_amount)                        AS cogs_amount,
          SUM(r.gross_profit)                       AS gross_profit,
          SUM(r.starting_active_accounts)           AS starting_active_accounts,
          SUM(r.churned_accounts)                   AS churned_accounts
        FROM mv_monthly_revenue_cube r
        WHERE ${revWhere}
        GROUP BY ${revDim}
      ),
      rev_last AS (
        SELECT
          ${revDim}                                 AS dim_key,
          SUM(r.ending_mrr)                         AS ending_mrr,
          SUM(r.active_accounts)                    AS active_accounts,
          SUM(r.at_risk_accounts)                   AS at_risk_accounts
        FROM mv_monthly_revenue_cube r
        JOIN max_d ON r.date_key = max_d.max_date_key
        WHERE ${revWhere}
        GROUP BY ${revDim}
      ),
      tgt_agg AS (
        SELECT
          ${tgtDim}                                 AS dim_key,
          SUM(t.target_revenue)                     AS target_revenue
        FROM mv_monthly_targets_cube t
        WHERE ${tgtWhere}
        GROUP BY ${tgtDim}
      )
      SELECT
        COALESCE(ra.dim_key, ta.dim_key)            AS dim_key,
        COALESCE(ra.actual_revenue, 0)              AS actual_revenue,
        COALESCE(ra.cogs_amount, 0)                 AS cogs_amount,
        COALESCE(ra.gross_profit, 0)                AS gross_profit,
        COALESCE(ra.starting_active_accounts, 0)    AS starting_active_accounts,
        COALESCE(ra.churned_accounts, 0)            AS churned_accounts,
        COALESCE(rl.ending_mrr, 0)                  AS ending_mrr,
        COALESCE(rl.active_accounts, 0)             AS active_accounts,
        COALESCE(rl.at_risk_accounts, 0)            AS at_risk_accounts,
        ta.target_revenue
      FROM rev_agg ra
      LEFT JOIN rev_last rl ON rl.dim_key = ra.dim_key
      FULL OUTER JOIN tgt_agg ta ON ta.dim_key = ra.dim_key
      ORDER BY actual_revenue DESC
    `.execute(this.db);

    const totalActualRev = res.rows.reduce((s, r) => s + toNum(r.actual_revenue), 0);
    const totalTargetRev = res.rows.some((r) => r.target_revenue !== null)
      ? round2(res.rows.reduce((s, r) => s + toNum(r.target_revenue), 0))
      : null;
    const totalEndingMrr = round2(res.rows.reduce((s, r) => s + toNum(r.ending_mrr), 0));
    const totalGrossProfit = round2(res.rows.reduce((s, r) => s + toNum(r.gross_profit), 0));

    // Optional plan-level children for Revenue Mix Treemap / Drill-down
    const childrenByParent = new Map<
      string,
      Array<{
        key: string;
        label: string;
        actual_revenue: number;
        ending_mrr: number;
        gross_profit: number;
        gross_margin_pct: number;
        share_of_total_pct: number;
      }>
    >();

    if (query.include_plan_subdivision && query.group_by !== "plan") {
      const childRes = await sql<{
        parent_key: string;
        plan_name: string;
        actual_revenue: string;
        gross_profit: string;
        ending_mrr: string;
      }>`
        WITH max_d AS (
          SELECT MAX(r.date_key) AS max_date_key
          FROM mv_monthly_revenue_cube r
          WHERE ${revWhere}
        ),
        p_agg AS (
          SELECT
            ${revDim}          AS parent_key,
            r.plan_name,
            SUM(r.total_revenue) AS actual_revenue,
            SUM(r.gross_profit)  AS gross_profit
          FROM mv_monthly_revenue_cube r
          WHERE ${revWhere}
          GROUP BY ${revDim}, r.plan_name
        ),
        p_last AS (
          SELECT
            ${revDim}          AS parent_key,
            r.plan_name,
            SUM(r.ending_mrr)  AS ending_mrr
          FROM mv_monthly_revenue_cube r
          JOIN max_d ON r.date_key = max_d.max_date_key
          WHERE ${revWhere}
          GROUP BY ${revDim}, r.plan_name
        )
        SELECT
          a.parent_key,
          a.plan_name,
          a.actual_revenue,
          a.gross_profit,
          COALESCE(l.ending_mrr, 0) AS ending_mrr
        FROM p_agg a
        LEFT JOIN p_last l ON l.parent_key = a.parent_key AND l.plan_name = a.plan_name
        ORDER BY a.parent_key, a.actual_revenue DESC
      `.execute(this.db);

      for (const c of childRes.rows) {
        const list = childrenByParent.get(c.parent_key) ?? [];
        const rev = round2(toNum(c.actual_revenue));
        const gp = round2(toNum(c.gross_profit));
        list.push({
          key: c.plan_name,
          label: c.plan_name,
          actual_revenue: rev,
          ending_mrr: round2(toNum(c.ending_mrr)),
          gross_profit: gp,
          gross_margin_pct: safeRatioPct(gp, rev),
          share_of_total_pct: safeRatioPct(rev, totalActualRev),
        });
        childrenByParent.set(c.parent_key, list);
      }
    }

    const items = res.rows.map((r) => {
      const actualRev = round2(toNum(r.actual_revenue));
      const targetRev = r.target_revenue !== null ? round2(toNum(r.target_revenue)) : null;
      const gp = round2(toNum(r.gross_profit));
      return {
        key: r.dim_key,
        label: r.dim_key,
        actual_revenue: actualRev,
        target_revenue: targetRev,
        target_attainment_pct:
          targetRev !== null && targetRev > 0 ? safeRatioPct(actualRev, targetRev) : null,
        variance_abs: targetRev !== null ? round2(actualRev - targetRev) : null,
        variance_pct:
          targetRev !== null && targetRev > 0
            ? round2(((actualRev - targetRev) / targetRev) * 100)
            : null,
        ending_mrr: round2(toNum(r.ending_mrr)),
        cogs_amount: round2(toNum(r.cogs_amount)),
        gross_profit: gp,
        gross_margin_pct: safeRatioPct(gp, actualRev),
        logo_churn_pct: safeRatioPct(toNum(r.churned_accounts), toNum(r.starting_active_accounts)),
        active_accounts: toNum(r.active_accounts),
        at_risk_accounts: toNum(r.at_risk_accounts),
        share_of_total_pct: safeRatioPct(actualRev, totalActualRev),
        children: childrenByParent.get(r.dim_key),
      };
    });

    return {
      meta: {
        dataset_version: meta.dataset_version,
        last_refreshed_at: meta.last_refreshed_at,
        from: query.from,
        to: query.to,
        compare: query.compare,
        granularity: query.granularity,
        comparison_available: comp.comparison_available,
        comparison_range: comp.comparison_range,
      },
      dimension: query.group_by,
      items,
      totals: {
        actual_revenue: round2(totalActualRev),
        target_revenue: totalTargetRev,
        ending_mrr: totalEndingMrr,
        gross_profit: totalGrossProfit,
        gross_margin_pct: safeRatioPct(totalGrossProfit, totalActualRev),
      },
    };
  }

  /* ------------------------------------------------------------------------ */
  /* 5. GET /api/v1/analytics/churn-cohorts (Heatmap M0..M12 + Churn Reasons) */
  /* ------------------------------------------------------------------------ */
  async getChurnAndCohorts(query: GlobalFilterQuery): Promise<ChurnCohortsResponse> {
    const meta = await getDatasetMeta(this.db);
    const comp = resolveComparisonWindow(
      query.from,
      query.to,
      query.compare,
      meta.min_year_month
    );
    const slice = this.toSliceFilters(query);

    // 1. Cohort retention matrix (last 12 cohorts up to query.to, Ratio of Sums)
    const cohortClauses = [sql`c.cohort_date_key <= ${slice.toKey}`];
    if (slice.regions.length > 0) {
      cohortClauses.push(sql`c.region IN (${sql.join(slice.regions)})`);
    }
    if (slice.segments.length > 0) {
      cohortClauses.push(sql`c.segment IN (${sql.join(slice.segments)})`);
    }
    if (slice.plans.length > 0) {
      cohortClauses.push(sql`c.plan_name IN (${sql.join(slice.plans)})`);
    }
    const cohortWhere = sql.join(cohortClauses, sql` AND `);

    const cohortRes = await sql<{
      cohort_date_key: number;
      cohort_month: YearMonth;
      month_offset: number;
      initial_accounts: number;
      retained_accounts: number;
      initial_mrr: string;
      retained_mrr: string;
    }>`
      WITH recent_cohorts AS (
        SELECT DISTINCT cohort_date_key
        FROM mv_cohort_retention_cube c
        WHERE ${cohortWhere}
        ORDER BY cohort_date_key DESC
        LIMIT 12
      )
      SELECT
        c.cohort_date_key,
        c.cohort_month,
        c.month_offset,
        SUM(c.cohort_initial_accounts)::INTEGER AS initial_accounts,
        SUM(c.retained_accounts)::INTEGER       AS retained_accounts,
        SUM(c.cohort_initial_mrr)               AS initial_mrr,
        SUM(c.retained_mrr)                     AS retained_mrr
      FROM mv_cohort_retention_cube c
      JOIN recent_cohorts rc ON rc.cohort_date_key = c.cohort_date_key
      WHERE ${cohortWhere}
      GROUP BY c.cohort_date_key, c.cohort_month, c.month_offset
      ORDER BY c.cohort_date_key ASC, c.month_offset ASC
    `.execute(this.db);

    const cohortMap = new Map<
      YearMonth,
      {
        cohort_month: YearMonth;
        initial_accounts: number;
        initial_mrr: number;
        cells: Array<{
          month_offset: number;
          retained_accounts: number;
          retention_pct: number;
          retained_mrr: number;
          mrr_retention_pct: number;
        }>;
      }
    >();

    for (const row of cohortRes.rows) {
      const initAcc = toNum(row.initial_accounts);
      const initMrr = round2(toNum(row.initial_mrr));
      const retAcc = toNum(row.retained_accounts);
      const retMrr = round2(toNum(row.retained_mrr));

      let bucket = cohortMap.get(row.cohort_month);
      if (!bucket) {
        bucket = {
          cohort_month: row.cohort_month,
          initial_accounts: initAcc,
          initial_mrr: initMrr,
          cells: [],
        };
        cohortMap.set(row.cohort_month, bucket);
      }
      if (row.month_offset === 0) {
        bucket.initial_accounts = initAcc;
        bucket.initial_mrr = initMrr;
      }
      const denomAcc = bucket.initial_accounts || initAcc;
      const denomMrr = bucket.initial_mrr || initMrr;
      bucket.cells.push({
        month_offset: row.month_offset,
        retained_accounts: retAcc,
        retention_pct: Math.min(100, safeRatioPct(retAcc, denomAcc)),
        retained_mrr: retMrr,
        mrr_retention_pct: safeRatioPct(retMrr, denomMrr),
      });
    }

    // 2. Churn Reasons ranked descending by Lost MRR (slicing full-key fact_churn_events via cube)
    const churnWhere = this.buildSliceWhereSql("e", slice);
    const reasonRes = await sql<{
      reason: (typeof CHURN_REASONS)[number];
      lost_mrr: string;
      event_count: number;
      affected_customers: number;
    }>`
      SELECT
        e.churn_reason                     AS reason,
        SUM(e.lost_mrr)                    AS lost_mrr,
        SUM(e.event_count)::INTEGER        AS event_count,
        SUM(e.affected_customers)::INTEGER AS affected_customers
      FROM mv_churn_reasons_cube e
      WHERE ${churnWhere}
      GROUP BY e.churn_reason
      ORDER BY SUM(e.lost_mrr) DESC
    `.execute(this.db);

    const totalLostMrr = round2(reasonRes.rows.reduce((s, r) => s + toNum(r.lost_mrr), 0));
    const totalEvents = reasonRes.rows.reduce((s, r) => s + toNum(r.event_count), 0);

    // 3. At-Risk summary from last month in selected slice
    const revWhere = this.buildSliceWhereSql("r", slice);
    const riskRes = await sql<{ at_risk_accounts: number; at_risk_mrr: string }>`
      WITH max_d AS (
        SELECT MAX(r.date_key) AS max_date_key
        FROM mv_monthly_revenue_cube r
        WHERE ${revWhere}
      )
      SELECT
        COALESCE(SUM(r.at_risk_accounts), 0)::INTEGER AS at_risk_accounts,
        COALESCE(SUM(r.at_risk_mrr), 0)               AS at_risk_mrr
      FROM mv_monthly_revenue_cube r
      JOIN max_d ON r.date_key = max_d.max_date_key
      WHERE ${revWhere}
    `.execute(this.db);

    const riskRow = riskRes.rows[0];

    return {
      meta: {
        dataset_version: meta.dataset_version,
        last_refreshed_at: meta.last_refreshed_at,
        from: query.from,
        to: query.to,
        compare: query.compare,
        granularity: query.granularity,
        comparison_available: comp.comparison_available,
        comparison_range: comp.comparison_range,
      },
      cohorts: Array.from(cohortMap.values()),
      reasons: reasonRes.rows.map((r) => {
        const lost = round2(toNum(r.lost_mrr));
        return {
          reason: r.reason,
          lost_mrr: lost,
          event_count: toNum(r.event_count),
          affected_customers: toNum(r.affected_customers),
          share_of_lost_mrr_pct: safeRatioPct(lost, totalLostMrr),
        };
      }),
      summary: {
        total_lost_mrr: totalLostMrr,
        total_churn_events: totalEvents,
        at_risk_accounts: toNum(riskRow?.at_risk_accounts),
        at_risk_mrr: round2(toNum(riskRow?.at_risk_mrr)),
      },
    };
  }

  /* ------------------------------------------------------------------------ */
  /* 6. GET /api/v1/analytics/accounts (Server-Side Paginated Explorer)       */
  /* ------------------------------------------------------------------------ */
  async getAccountsExplorer(query: AccountsQuery): Promise<AccountsResponse> {
    const meta = await getDatasetMeta(this.db);
    const comp = resolveComparisonWindow(
      query.from,
      query.to,
      query.compare,
      meta.min_year_month
    );
    const fromKey = yearMonthToDateKey(query.from);
    const toKey = yearMonthToDateKey(query.to);

    const dimClauses = [sql`1 = 1`];
    if (query.regions.length > 0) {
      dimClauses.push(sql`g.region IN (${sql.join(query.regions)})`);
    }
    if (query.segments.length > 0) {
      dimClauses.push(sql`c.segment IN (${sql.join(query.segments)})`);
    }
    if (query.plans.length > 0) {
      dimClauses.push(sql`p.plan_name IN (${sql.join(query.plans)})`);
    }
    if (query.search) {
      const pattern = `%${query.search}%`;
      dimClauses.push(
        sql`(c.account_name ILIKE ${pattern} OR c.account_code ILIKE ${pattern} OR rep.rep_name ILIKE ${pattern})`
      );
    }
    if (query.churn_reason) {
      dimClauses.push(sql`
        EXISTS (
          SELECT 1 FROM fact_churn_events ce
          WHERE ce.customer_key = c.customer_key
            AND ce.date_key BETWEEN ${fromKey} AND ${toKey}
            AND ce.churn_reason = ${query.churn_reason}
        )
      `);
    }

    const baseWhere = sql.join(dimClauses, sql` AND `);

    const postClauses = [sql`1 = 1`];
    if (query.status.length > 0) {
      postClauses.push(sql`acc.account_status IN (${sql.join(query.status)})`);
    }
    if (query.movement_filter === "expansion") {
      postClauses.push(sql`acc.period_expansion_mrr > 0`);
    } else if (query.movement_filter === "contraction") {
      postClauses.push(sql`acc.period_contraction_mrr > 0`);
    } else if (query.movement_filter === "churned") {
      postClauses.push(sql`acc.period_churned_mrr > 0`);
    }
    const postWhere = sql.join(postClauses, sql` AND `);

    const sortColumnMap: Record<AccountsQuery["sort_by"], string> = {
      account_name: "acc.account_name",
      region: "acc.region",
      segment: "acc.segment",
      plan_name: "acc.plan_name",
      mrr_amount: "acc.mrr_amount",
      gross_margin_pct: "acc.gross_margin_pct",
      health_score: "acc.health_score",
      account_status: "acc.account_status",
    };
    const sortCol = sql.raw(sortColumnMap[query.sort_by]);
    const sortDir = query.sort_dir === "asc" ? sql.raw("ASC") : sql.raw("DESC");
    const offset = (query.page - 1) * query.page_size;

    const baseCte = sql`
      WITH period_facts AS (
        SELECT
          f.customer_key,
          SUM(f.total_revenue)::NUMERIC(14,2)    AS total_revenue_in_period,
          SUM(f.gross_profit)::NUMERIC(14,2)     AS gross_profit_in_period,
          SUM(f.expansion_mrr)::NUMERIC(14,2)    AS period_expansion_mrr,
          SUM(f.contraction_mrr)::NUMERIC(14,2)  AS period_contraction_mrr,
          SUM(f.churned_mrr)::NUMERIC(14,2)      AS period_churned_mrr
        FROM fact_revenue_monthly f
        WHERE f.date_key BETWEEN ${fromKey} AND ${toKey}
        GROUP BY f.customer_key
      ),
      latest_in_period AS (
        SELECT DISTINCT ON (f.customer_key)
          f.customer_key,
          f.product_key,
          f.geo_key,
          f.rep_key,
          f.mrr_amount,
          f.new_mrr,
          f.expansion_mrr,
          f.contraction_mrr,
          f.churned_mrr,
          f.health_score,
          f.account_status,
          f.risk_reason
        FROM fact_revenue_monthly f
        WHERE f.date_key BETWEEN ${fromKey} AND ${toKey}
        ORDER BY f.customer_key, f.date_key DESC
      ),
      acc AS (
        SELECT
          c.customer_key,
          c.account_code,
          c.account_name,
          g.region,
          g.country,
          c.segment,
          p.plan_name,
          c.contract_type,
          rep.rep_name,
          c.cohort_month,
          l.mrr_amount,
          pf.total_revenue_in_period,
          CASE
            WHEN pf.total_revenue_in_period = 0 THEN 0::NUMERIC(6,2)
            ELSE ROUND((pf.gross_profit_in_period / pf.total_revenue_in_period) * 100, 2)
          END AS gross_margin_pct,
          l.health_score,
          l.account_status,
          l.risk_reason,
          pf.period_expansion_mrr,
          pf.period_contraction_mrr,
          pf.period_churned_mrr,
          CASE
            WHEN l.churned_mrr > 0     THEN 'CHURNED'
            WHEN l.contraction_mrr > 0 THEN 'CONTRACTION'
            WHEN l.expansion_mrr > 0   THEN 'EXPANSION'
            WHEN l.new_mrr > 0         THEN 'NEW'
            ELSE 'STABLE'
          END AS last_movement_type
        FROM dim_customer c
        JOIN period_facts pf     ON pf.customer_key = c.customer_key
        JOIN latest_in_period l  ON l.customer_key = c.customer_key
        JOIN dim_geography g     ON g.geo_key = l.geo_key
        JOIN dim_product p       ON p.product_key = l.product_key
        JOIN dim_sales_rep rep   ON rep.rep_key = l.rep_key
        WHERE ${baseWhere}
      )
    `;

    // Status counts across the base slice (before status chip filter) for pill badges
    const statusRes = await sql<{ account_status: "ACTIVE" | "AT_RISK" | "CHURNED"; cnt: number }>`
      ${baseCte}
      SELECT account_status, COUNT(*)::INTEGER AS cnt
      FROM acc
      GROUP BY account_status
    `.execute(this.db);

    const statusCounts = { ACTIVE: 0, AT_RISK: 0, CHURNED: 0 };
    for (const s of statusRes.rows) {
      statusCounts[s.account_status] = toNum(s.cnt);
    }

    // Filtered count & paginated rows
    const countRes = await sql<{ total_rows: number }>`
      ${baseCte}
      SELECT COUNT(*)::INTEGER AS total_rows
      FROM acc
      WHERE ${postWhere}
    `.execute(this.db);
    const totalRows = toNum(countRes.rows[0]?.total_rows);

    const rowsRes = await sql<{
      customer_key: number;
      account_code: string;
      account_name: string;
      region: Region;
      country: string;
      segment: Segment;
      plan_name: Plan;
      contract_type: "Monthly" | "Annual";
      rep_name: string;
      cohort_month: YearMonth;
      mrr_amount: string;
      total_revenue_in_period: string;
      gross_margin_pct: string;
      health_score: number;
      account_status: "ACTIVE" | "AT_RISK" | "CHURNED";
      risk_reason: string | null;
      last_movement_type: "NEW" | "EXPANSION" | "CONTRACTION" | "CHURNED" | "STABLE";
    }>`
      ${baseCte}
      SELECT
        customer_key, account_code, account_name, region, country, segment,
        plan_name, contract_type, rep_name, cohort_month, mrr_amount,
        total_revenue_in_period, gross_margin_pct, health_score,
        account_status, risk_reason, last_movement_type
      FROM acc
      WHERE ${postWhere}
      ORDER BY ${sortCol} ${sortDir}, acc.customer_key ASC
      LIMIT ${query.page_size} OFFSET ${offset}
    `.execute(this.db);

    return {
      meta: {
        dataset_version: meta.dataset_version,
        last_refreshed_at: meta.last_refreshed_at,
        from: query.from,
        to: query.to,
        compare: query.compare,
        granularity: query.granularity,
        comparison_available: comp.comparison_available,
        comparison_range: comp.comparison_range,
      },
      pagination: {
        page: query.page,
        page_size: query.page_size,
        total_rows: totalRows,
        total_pages: Math.max(1, Math.ceil(totalRows / query.page_size)),
      },
      status_counts: statusCounts,
      rows: rowsRes.rows.map((r) => ({
        ...r,
        mrr_amount: round2(toNum(r.mrr_amount)),
        total_revenue_in_period: round2(toNum(r.total_revenue_in_period)),
        gross_margin_pct: round2(toNum(r.gross_margin_pct)),
      })),
    };
  }

  /* ------------------------------------------------------------------------ */
  /* 7. GET /api/v1/analytics/accounts/:customerKey (560px Detail Drawer)     */
  /* ------------------------------------------------------------------------ */
  async getAccountDetail(customerKey: number): Promise<AccountDetailResponse | null> {
    const meta = await getDatasetMeta(this.db);

    const profileRes = await sql<{
      customer_key: number;
      account_code: string;
      account_name: string;
      segment: Segment;
      industry: string;
      region: Region;
      country: string;
      plan_name: Plan;
      contract_type: "Monthly" | "Annual";
      cohort_month: YearMonth;
      rep_name: string;
      sales_team: string;
      current_mrr: string;
      current_gross_margin_pct: string;
      health_score: number;
      account_status: "ACTIVE" | "AT_RISK" | "CHURNED";
      risk_reason: string | null;
      lifetime_revenue: string;
    }>`
      SELECT
        s.customer_key,
        s.account_code,
        s.account_name,
        s.segment,
        s.industry,
        s.region,
        s.country,
        s.plan_name,
        s.contract_type,
        s.cohort_month,
        s.rep_name,
        s.sales_team,
        s.mrr_amount                 AS current_mrr,
        s.gross_margin_pct           AS current_gross_margin_pct,
        s.health_score,
        s.account_status,
        s.risk_reason,
        COALESCE((
          SELECT SUM(f.total_revenue)
          FROM fact_revenue_monthly f
          WHERE f.customer_key = s.customer_key
        ), 0)                        AS lifetime_revenue
      FROM mv_account_current_snapshot s
      WHERE s.customer_key = ${customerKey}
    `.execute(this.db);

    const profile = profileRes.rows[0];
    if (!profile) return null;

    const historyRes = await sql<{
      year_month: YearMonth;
      plan_name: Plan;
      beginning_mrr: string;
      new_mrr: string;
      expansion_mrr: string;
      contraction_mrr: string;
      churned_mrr: string;
      ending_mrr: string;
      services_revenue: string;
      total_revenue: string;
      cogs_amount: string;
      gross_profit: string;
      health_score: number;
      account_status: "ACTIVE" | "AT_RISK" | "CHURNED";
    }>`
      SELECT
        d.year_month,
        p.plan_name,
        f.beginning_mrr,
        f.new_mrr,
        f.expansion_mrr,
        f.contraction_mrr,
        f.churned_mrr,
        f.mrr_amount AS ending_mrr,
        f.services_revenue,
        f.total_revenue,
        f.cogs_amount,
        f.gross_profit,
        f.health_score,
        f.account_status
      FROM fact_revenue_monthly f
      JOIN dim_date d    ON d.date_key = f.date_key
      JOIN dim_product p ON p.product_key = f.product_key
      WHERE f.customer_key = ${customerKey}
      ORDER BY f.date_key ASC
    `.execute(this.db);

    const eventsRes = await sql<{
      churn_event_id: number;
      year_month: YearMonth;
      event_date: Date | string;
      event_type: "FULL_CHURN" | "DOWNGRADE";
      lost_mrr: string;
      churn_reason: (typeof CHURN_REASONS)[number];
      notes: string | null;
    }>`
      SELECT
        e.churn_event_id,
        d.year_month,
        e.event_date,
        e.event_type,
        e.lost_mrr,
        e.churn_reason,
        e.notes
      FROM fact_churn_events e
      JOIN dim_date d ON d.date_key = e.date_key
      WHERE e.customer_key = ${customerKey}
      ORDER BY e.event_date DESC
    `.execute(this.db);

    return {
      dataset_version: meta.dataset_version,
      last_refreshed_at: meta.last_refreshed_at,
      profile: {
        ...profile,
        current_mrr: round2(toNum(profile.current_mrr)),
        lifetime_revenue: round2(toNum(profile.lifetime_revenue)),
        current_gross_margin_pct: round2(toNum(profile.current_gross_margin_pct)),
      },
      monthly_history: historyRes.rows.map((h) => {
        const rev = round2(toNum(h.total_revenue));
        const gp = round2(toNum(h.gross_profit));
        return {
          year_month: h.year_month,
          plan_name: h.plan_name,
          beginning_mrr: round2(toNum(h.beginning_mrr)),
          new_mrr: round2(toNum(h.new_mrr)),
          expansion_mrr: round2(toNum(h.expansion_mrr)),
          contraction_mrr: round2(toNum(h.contraction_mrr)),
          churned_mrr: round2(toNum(h.churned_mrr)),
          ending_mrr: round2(toNum(h.ending_mrr)),
          services_revenue: round2(toNum(h.services_revenue)),
          total_revenue: rev,
          cogs_amount: round2(toNum(h.cogs_amount)),
          gross_profit: gp,
          gross_margin_pct: safeRatioPct(gp, rev),
          health_score: h.health_score,
          account_status: h.account_status,
        };
      }),
      events: eventsRes.rows.map((e) => ({
        churn_event_id: e.churn_event_id,
        year_month: e.year_month,
        event_date:
          e.event_date instanceof Date
            ? e.event_date.toISOString().slice(0, 10)
            : String(e.event_date).slice(0, 10),
        event_type: e.event_type,
        lost_mrr: round2(toNum(e.lost_mrr)),
        churn_reason: e.churn_reason,
        notes: e.notes,
      })),
    };
  }

  /* ------------------------------------------------------------------------ */
  /* 8. GET /api/v1/analytics/export (CSV with Formula Injection Protection)  */
  /* ------------------------------------------------------------------------ */
  async generateCsvExport(query: ExportQuery): Promise<{ filename: string; csv: string }> {
    const toCsv = (headers: string[], rows: unknown[][]): string => {
      const lines = [
        headers.map(sanitizeCsvCell).join(","),
        ...rows.map((row) => row.map(sanitizeCsvCell).join(",")),
      ];
      // UTF-8 BOM ensures Excel opens Arabic/Unicode cleanly
      return `\uFEFF${lines.join("\r\n")}\r\n`;
    };

    const stamp = `${query.from}_to_${query.to}`;

    if (query.scope === "trends") {
      const data = await this.getTrendsAndWaterfall(query);
      return {
        filename: `novacloud_trends_${stamp}.csv`,
        csv: toCsv(
          [
            "Period",
            "Actual Revenue (USD)",
            "Target Revenue (USD)",
            "Variance (USD)",
            "COGS (USD)",
            "Gross Profit (USD)",
            "Gross Margin (%)",
            "Ending MRR (USD)",
            "Logo Churn (%)",
            "Gross Revenue Churn (%)",
            "NRR (%)",
          ],
          data.series.map((s) => [
            s.period,
            s.actual_revenue,
            s.target_revenue ?? "",
            s.revenue_variance_abs ?? "",
            s.cogs_amount,
            s.gross_profit,
            s.gross_margin_pct,
            s.ending_mrr,
            s.logo_churn_pct,
            s.gross_revenue_churn_pct,
            s.nrr_pct,
          ])
        ),
      };
    }

    if (query.scope === "kpis_summary") {
      const data = await this.getExecutiveKpis(query);
      return {
        filename: `novacloud_kpis_${stamp}.csv`,
        csv: toCsv(
          [
            "KPI Key",
            "Value",
            "Unit",
            "Target Value",
            "Target Attainment (%)",
            "Comparison Value",
            "Variance Abs",
            "Variance Pct",
            "Status",
          ],
          data.cards.map((c) => [
            c.key,
            c.value,
            c.unit,
            c.target_value ?? "",
            c.target_attainment_pct ?? "",
            c.comparison_value ?? "",
            c.variance_abs ?? "",
            c.variance_pct ?? "",
            c.semantic_status,
          ])
        ),
      };
    }

    // Default: accounts export matching active global filters
    const accounts = await this.getAccountsExplorer({
      ...query,
      page: 1,
      page_size: 100,
      movement_filter: "all",
      sort_by: "mrr_amount",
      sort_dir: "desc",
    });

    return {
      filename: `novacloud_accounts_${stamp}.csv`,
      csv: toCsv(
        [
          "Account Code",
          "Account Name",
          "Region",
          "Country",
          "Segment",
          "Plan",
          "Contract Type",
          "Sales Rep",
          "Cohort Month",
          "MRR (USD)",
          "Period Revenue (USD)",
          "Gross Margin (%)",
          "Health Score",
          "Status",
          "Risk Reason",
        ],
        accounts.rows.map((r) => [
          r.account_code,
          r.account_name,
          r.region,
          r.country,
          r.segment,
          r.plan_name,
          r.contract_type,
          r.rep_name,
          r.cohort_month,
          r.mrr_amount,
          r.total_revenue_in_period,
          r.gross_margin_pct,
          r.health_score,
          r.account_status,
          r.risk_reason ?? "",
        ])
      ),
    };
  }
}
