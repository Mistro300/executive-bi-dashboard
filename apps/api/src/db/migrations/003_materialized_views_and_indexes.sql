-- ============================================================================
-- Migration 003: Composite Indexes, Pre-Aggregated Materialized Views,
--                and Accounting Reconciliation View
-- ============================================================================

-- ----------------------------------------------------------------------------
-- A. Composite B-Tree Indexes on Base Dimension & Fact Tables
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_dim_date_year_quarter
  ON dim_date (fiscal_year, quarter_label, date_key);

CREATE INDEX IF NOT EXISTS idx_dim_customer_segment_status_health
  ON dim_customer (segment, account_status, health_score DESC);

CREATE INDEX IF NOT EXISTS idx_dim_customer_cohort_geo
  ON dim_customer (cohort_date_key, geo_key, current_plan_key);

CREATE INDEX IF NOT EXISTS idx_fact_rev_date_geo_prod
  ON fact_revenue_monthly (date_key, geo_key, product_key);

CREATE INDEX IF NOT EXISTS idx_fact_rev_customer_date
  ON fact_revenue_monthly (customer_key, date_key DESC);

CREATE INDEX IF NOT EXISTS idx_fact_rev_status_date
  ON fact_revenue_monthly (account_status, date_key);

CREATE INDEX IF NOT EXISTS idx_fact_targets_date_geo_seg_prod
  ON fact_targets (date_key, geo_key, segment, product_key);

CREATE INDEX IF NOT EXISTS idx_fact_churn_date_geo_prod_rep
  ON fact_churn_events (date_key, geo_key, product_key, rep_key);

CREATE INDEX IF NOT EXISTS idx_fact_churn_customer_date
  ON fact_churn_events (customer_key, date_key DESC);

CREATE INDEX IF NOT EXISTS idx_fact_churn_reason_date
  ON fact_churn_events (churn_reason, date_key);

-- ----------------------------------------------------------------------------
-- B. Materialized View 1: Monthly Revenue Cube (Strictly separate from Targets)
--    Grain: (date_key, geo_key, segment, product_key)
-- ----------------------------------------------------------------------------
DROP MATERIALIZED VIEW IF EXISTS mv_monthly_revenue_cube;
CREATE MATERIALIZED VIEW mv_monthly_revenue_cube AS
SELECT
  f.date_key,
  d.year_month,
  d.quarter_label,
  d.fiscal_year,
  f.geo_key,
  g.region,
  c.segment,
  f.product_key,
  p.plan_name,
  SUM(f.beginning_mrr)::NUMERIC(14, 2)               AS beginning_mrr,
  SUM(f.new_mrr)::NUMERIC(14, 2)                     AS new_mrr,
  SUM(f.expansion_mrr)::NUMERIC(14, 2)               AS expansion_mrr,
  SUM(f.contraction_mrr)::NUMERIC(14, 2)             AS contraction_mrr,
  SUM(f.churned_mrr)::NUMERIC(14, 2)                 AS churned_mrr,
  SUM(f.mrr_amount)::NUMERIC(14, 2)                  AS ending_mrr,
  SUM(f.services_revenue)::NUMERIC(14, 2)            AS services_revenue,
  SUM(f.total_revenue)::NUMERIC(14, 2)               AS total_revenue,
  SUM(f.cogs_amount)::NUMERIC(14, 2)                 AS cogs_amount,
  SUM(f.gross_profit)::NUMERIC(14, 2)                AS gross_profit,
  SUM(f.is_starting_active_flag)::INTEGER            AS starting_active_accounts,
  SUM(f.is_active_flag)::INTEGER                     AS active_accounts,
  SUM(f.is_churned_flag)::INTEGER                    AS churned_accounts,
  SUM(CASE WHEN f.account_status = 'AT_RISK' THEN 1 ELSE 0 END)::INTEGER AS at_risk_accounts,
  SUM(CASE WHEN f.account_status = 'AT_RISK' THEN f.mrr_amount ELSE 0 END)::NUMERIC(14, 2) AS at_risk_mrr
FROM fact_revenue_monthly f
JOIN dim_date d      ON d.date_key = f.date_key
JOIN dim_geography g ON g.geo_key = f.geo_key
JOIN dim_customer c  ON c.customer_key = f.customer_key
JOIN dim_product p   ON p.product_key = f.product_key
GROUP BY
  f.date_key, d.year_month, d.quarter_label, d.fiscal_year,
  f.geo_key, g.region, c.segment, f.product_key, p.plan_name;

CREATE UNIQUE INDEX uq_mv_monthly_revenue_cube
  ON mv_monthly_revenue_cube (date_key, geo_key, segment, product_key);

CREATE INDEX idx_mv_monthly_revenue_cube_slice
  ON mv_monthly_revenue_cube (date_key, region, segment, plan_name);

-- ----------------------------------------------------------------------------
-- C. Materialized View 2: Monthly Targets Cube
--    Grain: (date_key, geo_key, segment, product_key)
--    Designed for Fan-Out-Free CTE + FULL OUTER JOIN with mv_monthly_revenue_cube.
--    Stores MRR-weighted numerators so target churn & NRR are always Ratio-of-Sums.
-- ----------------------------------------------------------------------------
DROP MATERIALIZED VIEW IF EXISTS mv_monthly_targets_cube;
CREATE MATERIALIZED VIEW mv_monthly_targets_cube AS
SELECT
  t.date_key,
  d.year_month,
  d.quarter_label,
  d.fiscal_year,
  t.geo_key,
  g.region,
  t.segment,
  t.product_key,
  p.plan_name,
  SUM(t.target_revenue)::NUMERIC(14, 2)                              AS target_revenue,
  SUM(t.target_mrr)::NUMERIC(14, 2)                                  AS target_mrr,
  SUM(t.target_cogs)::NUMERIC(14, 2)                                 AS target_cogs,
  SUM(t.target_gross_profit)::NUMERIC(14, 2)                         AS target_gross_profit,
  SUM(t.target_mrr * t.target_churn_rate_pct)::NUMERIC(18, 4)        AS target_churn_weighted_num,
  SUM(t.target_mrr * t.target_nrr_pct)::NUMERIC(18, 4)               AS target_nrr_weighted_num
FROM fact_targets t
JOIN dim_date d      ON d.date_key = t.date_key
JOIN dim_geography g ON g.geo_key = t.geo_key
JOIN dim_product p   ON p.product_key = t.product_key
GROUP BY
  t.date_key, d.year_month, d.quarter_label, d.fiscal_year,
  t.geo_key, g.region, t.segment, t.product_key, p.plan_name;

CREATE UNIQUE INDEX uq_mv_monthly_targets_cube
  ON mv_monthly_targets_cube (date_key, geo_key, segment, product_key);

CREATE INDEX idx_mv_monthly_targets_cube_slice
  ON mv_monthly_targets_cube (date_key, region, segment, plan_name);

-- ----------------------------------------------------------------------------
-- D. Materialized View 3: Churn Reasons Cube
--    Grain: (date_key, geo_key, segment, product_key, event_type, churn_reason)
-- ----------------------------------------------------------------------------
DROP MATERIALIZED VIEW IF EXISTS mv_churn_reasons_cube;
CREATE MATERIALIZED VIEW mv_churn_reasons_cube AS
SELECT
  e.date_key,
  d.year_month,
  e.geo_key,
  g.region,
  c.segment,
  e.product_key,
  p.plan_name,
  e.event_type,
  e.churn_reason,
  SUM(e.lost_mrr)::NUMERIC(14, 2)                    AS lost_mrr,
  COUNT(*)::INTEGER                                  AS event_count,
  COUNT(DISTINCT e.customer_key)::INTEGER            AS affected_customers
FROM fact_churn_events e
JOIN dim_date d      ON d.date_key = e.date_key
JOIN dim_geography g ON g.geo_key = e.geo_key
JOIN dim_customer c  ON c.customer_key = e.customer_key
JOIN dim_product p   ON p.product_key = e.product_key
GROUP BY
  e.date_key, d.year_month, e.geo_key, g.region,
  c.segment, e.product_key, p.plan_name, e.event_type, e.churn_reason;

CREATE UNIQUE INDEX uq_mv_churn_reasons_cube
  ON mv_churn_reasons_cube (date_key, geo_key, segment, product_key, event_type, churn_reason);

CREATE INDEX idx_mv_churn_reasons_cube_slice
  ON mv_churn_reasons_cube (date_key, region, segment, plan_name, churn_reason);

-- ----------------------------------------------------------------------------
-- E. Materialized View 4: Cohort Retention Cube (M0..M12, Ratio-of-Sums ready)
--    Grain: (cohort_date_key, month_offset, geo_key, segment, product_key)
--    Uses dim_customer's stable cohort geo/segment/plan so plan upgrades never
--    cause artificial logo retention drops or >100% logo retention distortion.
-- ----------------------------------------------------------------------------
DROP MATERIALIZED VIEW IF EXISTS mv_cohort_retention_cube;
CREATE MATERIALIZED VIEW mv_cohort_retention_cube AS
WITH customer_monthly AS (
  SELECT
    f.customer_key,
    c.cohort_date_key,
    c.cohort_month,
    ((d.year_num - cd.year_num) * 12 + (d.month_num - cd.month_num))::INTEGER AS month_offset,
    c.geo_key,
    g.region,
    c.segment,
    c.current_plan_key                               AS product_key,
    p.plan_name,
    MAX(f.is_active_flag)::INTEGER                   AS is_active,
    SUM(f.mrr_amount)::NUMERIC(14, 2)                AS mrr_amount
  FROM fact_revenue_monthly f
  JOIN dim_customer c  ON c.customer_key = f.customer_key
  JOIN dim_date d      ON d.date_key = f.date_key
  JOIN dim_date cd     ON cd.date_key = c.cohort_date_key
  JOIN dim_geography g ON g.geo_key = c.geo_key
  JOIN dim_product p   ON p.product_key = c.current_plan_key
  WHERE ((d.year_num - cd.year_num) * 12 + (d.month_num - cd.month_num)) BETWEEN 0 AND 12
  GROUP BY
    f.customer_key, c.cohort_date_key, c.cohort_month,
    d.year_num, cd.year_num, d.month_num, cd.month_num,
    c.geo_key, g.region, c.segment, c.current_plan_key, p.plan_name
),
cohort_m0 AS (
  SELECT
    cohort_date_key,
    geo_key,
    segment,
    product_key,
    SUM(is_active)::INTEGER                          AS cohort_initial_accounts,
    SUM(mrr_amount)::NUMERIC(14, 2)                  AS cohort_initial_mrr
  FROM customer_monthly
  WHERE month_offset = 0
  GROUP BY cohort_date_key, geo_key, segment, product_key
)
SELECT
  cm.cohort_date_key,
  cm.cohort_month,
  cm.month_offset,
  cm.geo_key,
  cm.region,
  cm.segment,
  cm.product_key,
  cm.plan_name,
  COALESCE(m0.cohort_initial_accounts, 0)::INTEGER   AS cohort_initial_accounts,
  SUM(cm.is_active)::INTEGER                         AS retained_accounts,
  COALESCE(m0.cohort_initial_mrr, 0)::NUMERIC(14, 2) AS cohort_initial_mrr,
  SUM(cm.mrr_amount)::NUMERIC(14, 2)                 AS retained_mrr
FROM customer_monthly cm
LEFT JOIN cohort_m0 m0
  ON m0.cohort_date_key = cm.cohort_date_key
 AND m0.geo_key = cm.geo_key
 AND m0.segment = cm.segment
 AND m0.product_key = cm.product_key
GROUP BY
  cm.cohort_date_key, cm.cohort_month, cm.month_offset,
  cm.geo_key, cm.region, cm.segment, cm.product_key, cm.plan_name,
  m0.cohort_initial_accounts, m0.cohort_initial_mrr;

CREATE UNIQUE INDEX uq_mv_cohort_retention_cube
  ON mv_cohort_retention_cube (cohort_date_key, month_offset, geo_key, segment, product_key);

CREATE INDEX idx_mv_cohort_retention_cube_slice
  ON mv_cohort_retention_cube (cohort_date_key, region, segment, plan_name);

-- ----------------------------------------------------------------------------
-- F. Materialized View 5: Current Account Snapshot (Fast Accounts Explorer)
-- ----------------------------------------------------------------------------
DROP MATERIALIZED VIEW IF EXISTS mv_account_current_snapshot;
CREATE MATERIALIZED VIEW mv_account_current_snapshot AS
WITH latest_per_customer AS (
  SELECT DISTINCT ON (f.customer_key)
    f.customer_key,
    f.date_key,
    f.product_key,
    f.geo_key,
    f.rep_key,
    f.mrr_amount,
    f.new_mrr,
    f.expansion_mrr,
    f.contraction_mrr,
    f.churned_mrr,
    f.total_revenue,
    f.gross_profit,
    f.health_score,
    f.account_status,
    f.risk_reason
  FROM fact_revenue_monthly f
  ORDER BY f.customer_key, f.date_key DESC
)
SELECT
  c.customer_key,
  c.account_code,
  c.account_name,
  c.segment,
  c.industry,
  c.cohort_date_key,
  c.cohort_month,
  c.contract_type,
  g.geo_key,
  g.region,
  g.country,
  p.product_key,
  p.plan_name,
  r.rep_key,
  r.rep_name,
  r.sales_team,
  l.date_key                                         AS latest_date_key,
  l.mrr_amount,
  CASE
    WHEN l.total_revenue = 0 THEN 0::NUMERIC(6, 2)
    ELSE ROUND((l.gross_profit / l.total_revenue) * 100, 2)
  END                                                AS gross_margin_pct,
  l.health_score,
  l.account_status,
  l.risk_reason,
  CASE
    WHEN l.churned_mrr > 0     THEN 'CHURNED'
    WHEN l.contraction_mrr > 0 THEN 'CONTRACTION'
    WHEN l.expansion_mrr > 0   THEN 'EXPANSION'
    WHEN l.new_mrr > 0         THEN 'NEW'
    ELSE 'STABLE'
  END                                                AS last_movement_type
FROM dim_customer c
JOIN latest_per_customer l ON l.customer_key = c.customer_key
JOIN dim_geography g       ON g.geo_key = l.geo_key
JOIN dim_product p         ON p.product_key = l.product_key
JOIN dim_sales_rep r       ON r.rep_key = l.rep_key;

CREATE UNIQUE INDEX uq_mv_account_current_snapshot
  ON mv_account_current_snapshot (customer_key);

CREATE INDEX idx_mv_account_current_snapshot_filters
  ON mv_account_current_snapshot (region, segment, plan_name, account_status, mrr_amount DESC);

-- ----------------------------------------------------------------------------
-- G. Accounting Reconciliation View (Enforces Phase 3 & Phase 8 QA Guarantees)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_accounting_reconciliation AS
WITH rev_totals AS (
  SELECT
    COALESCE(SUM(beginning_mrr), 0)::NUMERIC(14, 2)   AS sum_beginning_mrr,
    COALESCE(SUM(new_mrr), 0)::NUMERIC(14, 2)         AS sum_new_mrr,
    COALESCE(SUM(expansion_mrr), 0)::NUMERIC(14, 2)   AS sum_expansion_mrr,
    COALESCE(SUM(contraction_mrr), 0)::NUMERIC(14, 2) AS sum_contraction_mrr,
    COALESCE(SUM(churned_mrr), 0)::NUMERIC(14, 2)     AS sum_churned_mrr,
    COALESCE(SUM(mrr_amount), 0)::NUMERIC(14, 2)      AS sum_ending_mrr
  FROM fact_revenue_monthly
),
churn_totals AS (
  SELECT
    COALESCE(SUM(lost_mrr), 0)::NUMERIC(14, 2)        AS sum_event_lost_mrr
  FROM fact_churn_events
)
SELECT
  r.sum_beginning_mrr,
  r.sum_new_mrr,
  r.sum_expansion_mrr,
  r.sum_contraction_mrr,
  r.sum_churned_mrr,
  r.sum_ending_mrr,
  (r.sum_beginning_mrr + r.sum_new_mrr + r.sum_expansion_mrr - r.sum_contraction_mrr - r.sum_churned_mrr)
    AS computed_ending_mrr,
  (
    (r.sum_beginning_mrr + r.sum_new_mrr + r.sum_expansion_mrr - r.sum_contraction_mrr - r.sum_churned_mrr)
    = r.sum_ending_mrr
  )                                                   AS mrr_bridge_balanced,
  (r.sum_churned_mrr + r.sum_contraction_mrr)         AS fact_lost_mrr_total,
  c.sum_event_lost_mrr                                AS event_lost_mrr_total,
  ((r.sum_churned_mrr + r.sum_contraction_mrr) = c.sum_event_lost_mrr)
                                                      AS churn_events_reconciled
FROM rev_totals r
CROSS JOIN churn_totals c;

-- ----------------------------------------------------------------------------
-- H. Materialized View Refresh Helper Procedure
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION refresh_bi_materialized_views(p_concurrent BOOLEAN DEFAULT FALSE)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
  IF p_concurrent THEN
    REFRESH MATERIALIZED VIEW CONCURRENTLY mv_monthly_revenue_cube;
    REFRESH MATERIALIZED VIEW CONCURRENTLY mv_monthly_targets_cube;
    REFRESH MATERIALIZED VIEW CONCURRENTLY mv_churn_reasons_cube;
    REFRESH MATERIALIZED VIEW CONCURRENTLY mv_cohort_retention_cube;
    REFRESH MATERIALIZED VIEW CONCURRENTLY mv_account_current_snapshot;
  ELSE
    REFRESH MATERIALIZED VIEW mv_monthly_revenue_cube;
    REFRESH MATERIALIZED VIEW mv_monthly_targets_cube;
    REFRESH MATERIALIZED VIEW mv_churn_reasons_cube;
    REFRESH MATERIALIZED VIEW mv_cohort_retention_cube;
    REFRESH MATERIALIZED VIEW mv_account_current_snapshot;
  END IF;
END;
$$;
