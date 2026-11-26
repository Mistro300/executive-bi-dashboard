-- ============================================================================
-- Migration 002: NovaCloud BI Star Schema — Fact Tables & Accounting Guards
-- IMPORTANT ARCHITECTURAL RULE:
--   NEVER directly JOIN fact_revenue_monthly with fact_targets (different grain -> Fan-Out).
--   Always pre-aggregate each fact table in separate CTEs to the target dimension,
--   then combine via FULL OUTER JOIN in the semantic layer.
-- ============================================================================

-- 1. Monthly Revenue & Subscription Movements Fact
-- Grain: 1 row per (date_key, customer_key, product_key)
CREATE TABLE IF NOT EXISTS fact_revenue_monthly (
  revenue_fact_id          BIGSERIAL PRIMARY KEY,
  date_key                 INTEGER NOT NULL REFERENCES dim_date(date_key),
  customer_key             INTEGER NOT NULL REFERENCES dim_customer(customer_key),
  product_key              INTEGER NOT NULL REFERENCES dim_product(product_key),
  geo_key                  INTEGER NOT NULL REFERENCES dim_geography(geo_key),
  rep_key                  INTEGER NOT NULL REFERENCES dim_sales_rep(rep_key),

  -- MRR Bridge Components (NUMERIC(14,2) for exact financial arithmetic)
  beginning_mrr            NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (beginning_mrr >= 0),
  new_mrr                  NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (new_mrr >= 0),
  expansion_mrr            NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (expansion_mrr >= 0),
  contraction_mrr          NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (contraction_mrr >= 0),
  churned_mrr              NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (churned_mrr >= 0),
  mrr_amount               NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (mrr_amount >= 0), -- Ending MRR (Semi-Additive)

  -- Additive Revenue & Direct Cost Measures
  services_revenue         NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (services_revenue >= 0),
  total_revenue            NUMERIC(14, 2) GENERATED ALWAYS AS (mrr_amount + services_revenue) STORED,
  cogs_amount              NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (cogs_amount >= 0),
  gross_profit             NUMERIC(14, 2) GENERATED ALWAYS AS ((mrr_amount + services_revenue) - cogs_amount) STORED,

  -- Account Lifecycle & Health Snapshot Flags
  is_starting_active_flag  SMALLINT NOT NULL DEFAULT 0 CHECK (is_starting_active_flag IN (0, 1)),
  is_active_flag           SMALLINT NOT NULL DEFAULT 0 CHECK (is_active_flag IN (0, 1)),
  is_churned_flag          SMALLINT NOT NULL DEFAULT 0 CHECK (is_churned_flag IN (0, 1)),
  health_score             SMALLINT NOT NULL CHECK (health_score BETWEEN 0 AND 100),
  account_status           VARCHAR(16) NOT NULL CHECK (account_status IN ('ACTIVE', 'AT_RISK', 'CHURNED')),
  risk_reason              VARCHAR(160),

  CONSTRAINT uq_fact_revenue_monthly_grain UNIQUE (date_key, customer_key, product_key),
  -- Enforce MRR Bridge Accounting Identity structurally at the database level
  CONSTRAINT chk_fact_revenue_mrr_bridge CHECK (
    mrr_amount = beginning_mrr + new_mrr + expansion_mrr - contraction_mrr - churned_mrr
  )
);

-- 2. Monthly Financial & Operational Targets Fact
-- Grain: 1 row per (date_key, geo_key, segment, product_key)
CREATE TABLE IF NOT EXISTS fact_targets (
  target_fact_id           BIGSERIAL PRIMARY KEY,
  date_key                 INTEGER NOT NULL REFERENCES dim_date(date_key),
  geo_key                  INTEGER NOT NULL REFERENCES dim_geography(geo_key),
  segment                  VARCHAR(32) NOT NULL CHECK (segment IN ('SMB', 'Mid-Market', 'Enterprise')),
  product_key              INTEGER NOT NULL REFERENCES dim_product(product_key),

  target_revenue           NUMERIC(14, 2) NOT NULL CHECK (target_revenue >= 0),
  target_mrr               NUMERIC(14, 2) NOT NULL CHECK (target_mrr >= 0),
  target_cogs              NUMERIC(14, 2) NOT NULL CHECK (target_cogs >= 0),
  target_gross_profit      NUMERIC(14, 2) GENERATED ALWAYS AS (target_revenue - target_cogs) STORED,
  target_gross_margin_pct  NUMERIC(6, 2) NOT NULL CHECK (target_gross_margin_pct BETWEEN 0 AND 100),
  target_churn_rate_pct    NUMERIC(6, 2) NOT NULL CHECK (target_churn_rate_pct BETWEEN 0 AND 100),
  target_nrr_pct           NUMERIC(6, 2) NOT NULL DEFAULT 105.00 CHECK (target_nrr_pct >= 0),

  CONSTRAINT uq_fact_targets_grain UNIQUE (date_key, geo_key, segment, product_key)
);

-- 3. Churn & Downgrade Events Fact
-- Grain: 1 row per churn or downgrade event
-- Carries FULL dimension keys (date, customer, product, geo, rep) so ALL global filters slice cleanly.
CREATE TABLE IF NOT EXISTS fact_churn_events (
  churn_event_id           BIGSERIAL PRIMARY KEY,
  date_key                 INTEGER NOT NULL REFERENCES dim_date(date_key),
  customer_key             INTEGER NOT NULL REFERENCES dim_customer(customer_key),
  product_key              INTEGER NOT NULL REFERENCES dim_product(product_key),
  geo_key                  INTEGER NOT NULL REFERENCES dim_geography(geo_key),
  rep_key                  INTEGER NOT NULL REFERENCES dim_sales_rep(rep_key),

  event_date               DATE NOT NULL,
  event_type               VARCHAR(16) NOT NULL CHECK (event_type IN ('FULL_CHURN', 'DOWNGRADE')),
  lost_mrr                 NUMERIC(14, 2) NOT NULL CHECK (lost_mrr > 0),
  churn_reason             VARCHAR(64) NOT NULL CHECK (
    churn_reason IN (
      'Pricing & Budget',
      'Missing Features',
      'Switched to Competitor',
      'Support & Onboarding',
      'Business Closure / Downsizing'
    )
  ),
  notes                    TEXT
);
