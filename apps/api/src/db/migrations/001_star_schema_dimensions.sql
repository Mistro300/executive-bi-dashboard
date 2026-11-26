-- ============================================================================
-- Migration 001: NovaCloud BI Star Schema — Dimension Tables & Dataset Metadata
-- Grain standard: Monthly (date_key = YYYYMM integer, year_month = 'YYYY-MM')
-- ============================================================================

CREATE TABLE IF NOT EXISTS bi_dataset_meta (
  id                SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  dataset_version   VARCHAR(64) NOT NULL,
  last_refreshed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  min_year_month    CHAR(7) NOT NULL,
  max_year_month    CHAR(7) NOT NULL
);

CREATE TABLE IF NOT EXISTS dim_date (
  date_key      INTEGER PRIMARY KEY,                 -- YYYYMM (e.g., 202501)
  year_month    CHAR(7) NOT NULL UNIQUE,             -- 'YYYY-MM'
  full_date     DATE NOT NULL UNIQUE,                -- First day of month
  year_num      SMALLINT NOT NULL,
  month_num     SMALLINT NOT NULL CHECK (month_num BETWEEN 1 AND 12),
  month_name    VARCHAR(16) NOT NULL,
  quarter_num   SMALLINT NOT NULL CHECK (quarter_num BETWEEN 1 AND 4),
  quarter_label CHAR(7) NOT NULL,                    -- e.g., '2025-Q1'
  fiscal_year   SMALLINT NOT NULL,
  is_ytd        BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS dim_geography (
  geo_key       SERIAL PRIMARY KEY,
  region        VARCHAR(32) NOT NULL CHECK (region IN ('MENA', 'Europe', 'North America', 'APAC')),
  country       VARCHAR(64) NOT NULL,
  currency_code CHAR(3) NOT NULL DEFAULT 'USD',
  CONSTRAINT uq_dim_geography_region_country UNIQUE (region, country)
);

CREATE TABLE IF NOT EXISTS dim_product (
  product_key   SERIAL PRIMARY KEY,
  plan_name     VARCHAR(32) NOT NULL UNIQUE CHECK (plan_name IN ('Starter', 'Growth', 'Enterprise')),
  product_line  VARCHAR(64) NOT NULL,
  pricing_tier  SMALLINT NOT NULL CHECK (pricing_tier BETWEEN 1 AND 3),
  base_mrr_usd  NUMERIC(12, 2) NOT NULL CHECK (base_mrr_usd > 0)
);

CREATE TABLE IF NOT EXISTS dim_sales_rep (
  rep_key       SERIAL PRIMARY KEY,
  rep_name      VARCHAR(96) NOT NULL,
  sales_team    VARCHAR(64) NOT NULL,
  manager_name  VARCHAR(96) NOT NULL,
  region        VARCHAR(32) NOT NULL CHECK (region IN ('MENA', 'Europe', 'North America', 'APAC'))
);

CREATE TABLE IF NOT EXISTS dim_customer (
  customer_key     SERIAL PRIMARY KEY,
  account_code     VARCHAR(24) NOT NULL UNIQUE,
  account_name     VARCHAR(128) NOT NULL,
  segment          VARCHAR(32) NOT NULL CHECK (segment IN ('SMB', 'Mid-Market', 'Enterprise')),
  industry         VARCHAR(64) NOT NULL,
  cohort_date_key  INTEGER NOT NULL REFERENCES dim_date(date_key),
  cohort_month     CHAR(7) NOT NULL,
  contract_type    VARCHAR(16) NOT NULL CHECK (contract_type IN ('Monthly', 'Annual')),
  geo_key          INTEGER NOT NULL REFERENCES dim_geography(geo_key),
  rep_key          INTEGER NOT NULL REFERENCES dim_sales_rep(rep_key),
  current_plan_key INTEGER NOT NULL REFERENCES dim_product(product_key),
  -- Executive health & risk attribution fields (for Churn & Accounts Explorer)
  health_score     SMALLINT NOT NULL CHECK (health_score BETWEEN 0 AND 100),
  account_status   VARCHAR(16) NOT NULL CHECK (account_status IN ('ACTIVE', 'AT_RISK', 'CHURNED')),
  risk_reason      VARCHAR(160),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_dim_customer_risk_reason CHECK (
    (account_status = 'AT_RISK' AND risk_reason IS NOT NULL)
    OR (account_status <> 'AT_RISK')
  )
);
