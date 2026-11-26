import type { Generated } from "kysely";
import type {
  AccountStatus,
  ChurnEventType,
  ChurnReason,
  ContractType,
  Plan,
  Region,
  Segment,
} from "@novacloud/shared-contracts";

/**
 * Type-Safe Kysely Database Schema matching Migrations 001–003.
 * Note: PostgreSQL NUMERIC columns are returned as string by node-postgres;
 * semantic-layer parsers convert them cleanly to finite numbers after SQL aggregation.
 */

export interface BiDatasetMetaTable {
  id: number;
  dataset_version: string;
  last_refreshed_at: Date;
  min_year_month: string;
  max_year_month: string;
}

export interface DimDateTable {
  date_key: number;
  year_month: string;
  full_date: Date;
  year_num: number;
  month_num: number;
  month_name: string;
  quarter_num: number;
  quarter_label: string;
  fiscal_year: number;
  is_ytd: boolean;
}

export interface DimGeographyTable {
  geo_key: Generated<number>;
  region: Region;
  country: string;
  currency_code: string;
}

export interface DimProductTable {
  product_key: Generated<number>;
  plan_name: Plan;
  product_line: string;
  pricing_tier: number;
  base_mrr_usd: string;
}

export interface DimSalesRepTable {
  rep_key: Generated<number>;
  rep_name: string;
  sales_team: string;
  manager_name: string;
  region: Region;
}

export interface DimCustomerTable {
  customer_key: Generated<number>;
  account_code: string;
  account_name: string;
  segment: Segment;
  industry: string;
  cohort_date_key: number;
  cohort_month: string;
  contract_type: ContractType;
  geo_key: number;
  rep_key: number;
  current_plan_key: number;
  health_score: number;
  account_status: AccountStatus;
  risk_reason: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface FactRevenueMonthlyTable {
  revenue_fact_id: Generated<number>;
  date_key: number;
  customer_key: number;
  product_key: number;
  geo_key: number;
  rep_key: number;
  beginning_mrr: string;
  new_mrr: string;
  expansion_mrr: string;
  contraction_mrr: string;
  churned_mrr: string;
  mrr_amount: string;
  services_revenue: string;
  total_revenue: Generated<string>;
  cogs_amount: string;
  gross_profit: Generated<string>;
  is_starting_active_flag: number;
  is_active_flag: number;
  is_churned_flag: number;
  health_score: number;
  account_status: AccountStatus;
  risk_reason: string | null;
}

export interface FactTargetsTable {
  target_fact_id: Generated<number>;
  date_key: number;
  geo_key: number;
  segment: Segment;
  product_key: number;
  target_revenue: string;
  target_mrr: string;
  target_cogs: string;
  target_gross_profit: Generated<string>;
  target_gross_margin_pct: string;
  target_churn_rate_pct: string;
  target_nrr_pct: string;
}

export interface FactChurnEventsTable {
  churn_event_id: Generated<number>;
  date_key: number;
  customer_key: number;
  product_key: number;
  geo_key: number;
  rep_key: number;
  event_date: Date;
  event_type: ChurnEventType;
  lost_mrr: string;
  churn_reason: ChurnReason;
  notes: string | null;
}

/* --- Pre-Aggregated Materialized Views --- */

export interface MvMonthlyRevenueCubeView {
  date_key: number;
  year_month: string;
  quarter_label: string;
  fiscal_year: number;
  geo_key: number;
  region: Region;
  segment: Segment;
  product_key: number;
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
  starting_active_accounts: number;
  active_accounts: number;
  churned_accounts: number;
  at_risk_accounts: number;
  at_risk_mrr: string;
}

export interface MvMonthlyTargetsCubeView {
  date_key: number;
  year_month: string;
  quarter_label: string;
  fiscal_year: number;
  geo_key: number;
  region: Region;
  segment: Segment;
  product_key: number;
  plan_name: Plan;
  target_revenue: string;
  target_mrr: string;
  target_cogs: string;
  target_gross_profit: string;
  target_churn_weighted_num: string;
  target_nrr_weighted_num: string;
}

export interface MvChurnReasonsCubeView {
  date_key: number;
  year_month: string;
  geo_key: number;
  region: Region;
  segment: Segment;
  product_key: number;
  plan_name: Plan;
  event_type: ChurnEventType;
  churn_reason: ChurnReason;
  lost_mrr: string;
  event_count: number;
  affected_customers: number;
}

export interface MvCohortRetentionCubeView {
  cohort_date_key: number;
  cohort_month: string;
  month_offset: number;
  geo_key: number;
  region: Region;
  segment: Segment;
  product_key: number;
  plan_name: Plan;
  cohort_initial_accounts: number;
  retained_accounts: number;
  cohort_initial_mrr: string;
  retained_mrr: string;
}

export interface MvAccountCurrentSnapshotView {
  customer_key: number;
  account_code: string;
  account_name: string;
  segment: Segment;
  industry: string;
  cohort_date_key: number;
  cohort_month: string;
  contract_type: ContractType;
  geo_key: number;
  region: Region;
  country: string;
  product_key: number;
  plan_name: Plan;
  rep_key: number;
  rep_name: string;
  sales_team: string;
  latest_date_key: number;
  mrr_amount: string;
  gross_margin_pct: string;
  health_score: number;
  account_status: AccountStatus;
  risk_reason: string | null;
  last_movement_type: "NEW" | "EXPANSION" | "CONTRACTION" | "CHURNED" | "STABLE";
}

export interface VwAccountingReconciliationView {
  sum_beginning_mrr: string;
  sum_new_mrr: string;
  sum_expansion_mrr: string;
  sum_contraction_mrr: string;
  sum_churned_mrr: string;
  sum_ending_mrr: string;
  computed_ending_mrr: string;
  mrr_bridge_balanced: boolean;
  fact_lost_mrr_total: string;
  event_lost_mrr_total: string;
  churn_events_reconciled: boolean;
}

export interface Database {
  bi_dataset_meta: BiDatasetMetaTable;
  dim_date: DimDateTable;
  dim_geography: DimGeographyTable;
  dim_product: DimProductTable;
  dim_sales_rep: DimSalesRepTable;
  dim_customer: DimCustomerTable;
  fact_revenue_monthly: FactRevenueMonthlyTable;
  fact_targets: FactTargetsTable;
  fact_churn_events: FactChurnEventsTable;
  mv_monthly_revenue_cube: MvMonthlyRevenueCubeView;
  mv_monthly_targets_cube: MvMonthlyTargetsCubeView;
  mv_churn_reasons_cube: MvChurnReasonsCubeView;
  mv_cohort_retention_cube: MvCohortRetentionCubeView;
  mv_account_current_snapshot: MvAccountCurrentSnapshotView;
  vw_accounting_reconciliation: VwAccountingReconciliationView;
}
