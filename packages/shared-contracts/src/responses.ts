import { z } from "zod";
import {
  AccountStatusSchema,
  BreakdownDimensionSchema,
  ChurnEventTypeSchema,
  ChurnReasonSchema,
  ComparisonModeSchema,
  ContractTypeSchema,
  GranularitySchema,
  KpiKeySchema,
  PlanSchema,
  RegionSchema,
  SegmentSchema,
} from "./enums.js";
import { YearMonthSchema } from "./filters.js";

/**
 * Shared response envelope metadata for observability, freshness display, and cache version.
 */
export const ResponseMetaSchema = z.object({
  dataset_version: z.string(),
  last_refreshed_at: z.string().datetime(),
  from: YearMonthSchema,
  to: YearMonthSchema,
  compare: ComparisonModeSchema,
  granularity: GranularitySchema,
  comparison_available: z.boolean(),
  comparison_range: z
    .object({
      from: YearMonthSchema,
      to: YearMonthSchema,
    })
    .nullable(),
  cache_hit: z.boolean().optional(),
});

export type ResponseMeta = z.infer<typeof ResponseMetaSchema>;

/* -------------------------------------------------------------------------- */
/* 1. GET /api/v1/filters/options                                             */
/* -------------------------------------------------------------------------- */
export const FilterOptionsResponseSchema = z.object({
  dataset_version: z.string(),
  last_refreshed_at: z.string().datetime(),
  min_month: YearMonthSchema,
  max_month: YearMonthSchema,
  regions: z.array(RegionSchema),
  segments: z.array(SegmentSchema),
  plans: z.array(PlanSchema),
  account_statuses: z.array(AccountStatusSchema),
  churn_reasons: z.array(ChurnReasonSchema),
  cascading_matrix: z.array(
    z.object({
      region: RegionSchema,
      segment: SegmentSchema,
      plan: PlanSchema,
      account_count: z.number().int().nonnegative(),
    })
  ),
});

export type FilterOptionsResponse = z.infer<typeof FilterOptionsResponseSchema>;

/* -------------------------------------------------------------------------- */
/* 2. GET /api/v1/analytics/kpis                                              */
/* -------------------------------------------------------------------------- */
export const SparklinePointSchema = z.object({
  period: z.string(),
  value: z.number(),
});

export const KpiCardItemSchema = z.object({
  key: KpiKeySchema,
  value: z.number(),
  unit: z.enum(["currency", "percent"]),
  direction: z.enum(["higher_is_better", "lower_is_better"]),
  target_value: z.number().nullable(),
  target_attainment_pct: z.number().nullable(),
  comparison_value: z.number().nullable(),
  comparison_available: z.boolean(),
  variance_abs: z.number().nullable(),
  variance_pct: z.number().nullable(),
  semantic_status: z.enum(["positive", "negative", "neutral"]),
  secondary_metric: z
    .object({
      key: z.string(),
      value: z.number(),
      unit: z.enum(["currency", "count", "percent"]),
    })
    .nullable(),
  reference_threshold: z.number().nullable(),
  sparkline: z.array(SparklinePointSchema),
});

export const KpisResponseSchema = z.object({
  meta: ResponseMetaSchema,
  cards: z.array(KpiCardItemSchema),
});

export type KpiCardItem = z.infer<typeof KpiCardItemSchema>;
export type KpisResponse = z.infer<typeof KpisResponseSchema>;

/* -------------------------------------------------------------------------- */
/* 3. GET /api/v1/analytics/trends                                            */
/* -------------------------------------------------------------------------- */
export const TrendPointSchema = z.object({
  period: z.string(), // YYYY-MM or YYYY-Q#
  actual_revenue: z.number(),
  target_revenue: z.number().nullable(),
  revenue_variance_abs: z.number().nullable(),
  revenue_variance_pct: z.number().nullable(),
  cogs_amount: z.number(),
  gross_profit: z.number(),
  gross_margin_pct: z.number(),
  target_gross_margin_pct: z.number().nullable(),
  ending_mrr: z.number(),
  target_mrr: z.number().nullable(),
  logo_churn_pct: z.number(),
  gross_revenue_churn_pct: z.number(),
  nrr_pct: z.number(),
});

export const MrrWaterfallSchema = z.object({
  beginning_mrr: z.number(),
  new_mrr: z.number(),
  expansion_mrr: z.number(),
  contraction_mrr: z.number(), // positive magnitude; subtracted in bridge
  churned_mrr: z.number(), // positive magnitude; subtracted in bridge
  ending_mrr: z.number(),
  net_new_mrr: z.number(),
  is_balanced: z.boolean(),
});

export const TrendsResponseSchema = z.object({
  meta: ResponseMetaSchema,
  series: z.array(TrendPointSchema),
  mrr_waterfall: MrrWaterfallSchema,
});

export type TrendPoint = z.infer<typeof TrendPointSchema>;
export type MrrWaterfall = z.infer<typeof MrrWaterfallSchema>;
export type TrendsResponse = z.infer<typeof TrendsResponseSchema>;

/* -------------------------------------------------------------------------- */
/* 4. GET /api/v1/analytics/breakdown                                         */
/* -------------------------------------------------------------------------- */
export const BreakdownChildSchema = z.object({
  key: z.string(),
  label: z.string(),
  actual_revenue: z.number(),
  ending_mrr: z.number(),
  gross_profit: z.number(),
  gross_margin_pct: z.number(),
  share_of_total_pct: z.number(),
});

export const BreakdownItemSchema = z.object({
  key: z.string(),
  label: z.string(),
  actual_revenue: z.number(),
  target_revenue: z.number().nullable(),
  target_attainment_pct: z.number().nullable(),
  variance_abs: z.number().nullable(),
  variance_pct: z.number().nullable(),
  ending_mrr: z.number(),
  cogs_amount: z.number(),
  gross_profit: z.number(),
  gross_margin_pct: z.number(),
  logo_churn_pct: z.number(),
  active_accounts: z.number().int().nonnegative(),
  at_risk_accounts: z.number().int().nonnegative(),
  share_of_total_pct: z.number(),
  children: z.array(BreakdownChildSchema).optional(),
});

export const BreakdownResponseSchema = z.object({
  meta: ResponseMetaSchema,
  dimension: BreakdownDimensionSchema,
  items: z.array(BreakdownItemSchema),
  totals: z.object({
    actual_revenue: z.number(),
    target_revenue: z.number().nullable(),
    ending_mrr: z.number(),
    gross_profit: z.number(),
    gross_margin_pct: z.number(),
  }),
});

export type BreakdownItem = z.infer<typeof BreakdownItemSchema>;
export type BreakdownResponse = z.infer<typeof BreakdownResponseSchema>;

/* -------------------------------------------------------------------------- */
/* 5. GET /api/v1/analytics/churn-cohorts                                     */
/* -------------------------------------------------------------------------- */
export const CohortCellSchema = z.object({
  month_offset: z.number().int().min(0).max(12),
  retained_accounts: z.number().int().nonnegative(),
  retention_pct: z.number(),
  retained_mrr: z.number(),
  mrr_retention_pct: z.number(),
});

export const CohortRowSchema = z.object({
  cohort_month: YearMonthSchema,
  initial_accounts: z.number().int().nonnegative(),
  initial_mrr: z.number(),
  cells: z.array(CohortCellSchema),
});

export const ChurnReasonItemSchema = z.object({
  reason: ChurnReasonSchema,
  lost_mrr: z.number(),
  event_count: z.number().int().nonnegative(),
  affected_customers: z.number().int().nonnegative(),
  share_of_lost_mrr_pct: z.number(),
});

export const ChurnCohortsResponseSchema = z.object({
  meta: ResponseMetaSchema,
  cohorts: z.array(CohortRowSchema),
  reasons: z.array(ChurnReasonItemSchema),
  summary: z.object({
    total_lost_mrr: z.number(),
    total_churn_events: z.number().int().nonnegative(),
    at_risk_accounts: z.number().int().nonnegative(),
    at_risk_mrr: z.number(),
  }),
});

export type CohortRow = z.infer<typeof CohortRowSchema>;
export type ChurnReasonItem = z.infer<typeof ChurnReasonItemSchema>;
export type ChurnCohortsResponse = z.infer<typeof ChurnCohortsResponseSchema>;

/* -------------------------------------------------------------------------- */
/* 6. GET /api/v1/analytics/accounts                                          */
/* -------------------------------------------------------------------------- */
export const AccountRowSchema = z.object({
  customer_key: z.number().int().positive(),
  account_code: z.string(),
  account_name: z.string(),
  region: RegionSchema,
  country: z.string(),
  segment: SegmentSchema,
  plan_name: PlanSchema,
  contract_type: ContractTypeSchema,
  rep_name: z.string(),
  cohort_month: YearMonthSchema,
  mrr_amount: z.number(),
  total_revenue_in_period: z.number(),
  gross_margin_pct: z.number(),
  health_score: z.number().int().min(0).max(100),
  account_status: AccountStatusSchema,
  risk_reason: z.string().nullable(),
  last_movement_type: z.enum(["NEW", "EXPANSION", "CONTRACTION", "CHURNED", "STABLE"]),
});

export const AccountsResponseSchema = z.object({
  meta: ResponseMetaSchema,
  pagination: z.object({
    page: z.number().int().min(1),
    page_size: z.number().int().min(1),
    total_rows: z.number().int().nonnegative(),
    total_pages: z.number().int().nonnegative(),
  }),
  status_counts: z.object({
    ACTIVE: z.number().int().nonnegative(),
    AT_RISK: z.number().int().nonnegative(),
    CHURNED: z.number().int().nonnegative(),
  }),
  rows: z.array(AccountRowSchema),
});

export type AccountRow = z.infer<typeof AccountRowSchema>;
export type AccountsResponse = z.infer<typeof AccountsResponseSchema>;

/* -------------------------------------------------------------------------- */
/* 7. GET /api/v1/analytics/accounts/:customerKey (Slide-over Detail Drawer)  */
/* -------------------------------------------------------------------------- */
export const AccountMonthlyHistoryPointSchema = z.object({
  year_month: YearMonthSchema,
  plan_name: PlanSchema,
  beginning_mrr: z.number(),
  new_mrr: z.number(),
  expansion_mrr: z.number(),
  contraction_mrr: z.number(),
  churned_mrr: z.number(),
  ending_mrr: z.number(),
  services_revenue: z.number(),
  total_revenue: z.number(),
  cogs_amount: z.number(),
  gross_profit: z.number(),
  gross_margin_pct: z.number(),
  health_score: z.number().int().min(0).max(100),
  account_status: AccountStatusSchema,
});

export const AccountChurnEventSchema = z.object({
  churn_event_id: z.number().int().positive(),
  year_month: YearMonthSchema,
  event_date: z.string(),
  event_type: ChurnEventTypeSchema,
  lost_mrr: z.number(),
  churn_reason: ChurnReasonSchema,
  notes: z.string().nullable(),
});

export const AccountDetailResponseSchema = z.object({
  dataset_version: z.string(),
  last_refreshed_at: z.string().datetime(),
  profile: z.object({
    customer_key: z.number().int().positive(),
    account_code: z.string(),
    account_name: z.string(),
    segment: SegmentSchema,
    industry: z.string(),
    region: RegionSchema,
    country: z.string(),
    plan_name: PlanSchema,
    contract_type: ContractTypeSchema,
    cohort_month: YearMonthSchema,
    rep_name: z.string(),
    sales_team: z.string(),
    current_mrr: z.number(),
    lifetime_revenue: z.number(),
    current_gross_margin_pct: z.number(),
    health_score: z.number().int().min(0).max(100),
    account_status: AccountStatusSchema,
    risk_reason: z.string().nullable(),
  }),
  monthly_history: z.array(AccountMonthlyHistoryPointSchema),
  events: z.array(AccountChurnEventSchema),
});

export type AccountDetailResponse = z.infer<typeof AccountDetailResponseSchema>;
