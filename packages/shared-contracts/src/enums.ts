import { z } from "zod";

export const REGIONS = ["MENA", "Europe", "North America", "APAC"] as const;
export const RegionSchema = z.enum(REGIONS);
export type Region = z.infer<typeof RegionSchema>;

export const SEGMENTS = ["SMB", "Mid-Market", "Enterprise"] as const;
export const SegmentSchema = z.enum(SEGMENTS);
export type Segment = z.infer<typeof SegmentSchema>;

export const PLANS = ["Starter", "Growth", "Enterprise"] as const;
export const PlanSchema = z.enum(PLANS);
export type Plan = z.infer<typeof PlanSchema>;

export const CONTRACT_TYPES = ["Monthly", "Annual"] as const;
export const ContractTypeSchema = z.enum(CONTRACT_TYPES);
export type ContractType = z.infer<typeof ContractTypeSchema>;

export const ACCOUNT_STATUSES = ["ACTIVE", "AT_RISK", "CHURNED"] as const;
export const AccountStatusSchema = z.enum(ACCOUNT_STATUSES);
export type AccountStatus = z.infer<typeof AccountStatusSchema>;

export const COMPARISON_MODES = ["target", "prev_period", "yoy"] as const;
export const ComparisonModeSchema = z.enum(COMPARISON_MODES);
export type ComparisonMode = z.infer<typeof ComparisonModeSchema>;

export const GRANULARITIES = ["month", "quarter"] as const;
export const GranularitySchema = z.enum(GRANULARITIES);
export type Granularity = z.infer<typeof GranularitySchema>;

export const CHURN_EVENT_TYPES = ["FULL_CHURN", "DOWNGRADE"] as const;
export const ChurnEventTypeSchema = z.enum(CHURN_EVENT_TYPES);
export type ChurnEventType = z.infer<typeof ChurnEventTypeSchema>;

export const CHURN_REASONS = [
  "Pricing & Budget",
  "Missing Features",
  "Switched to Competitor",
  "Support & Onboarding",
  "Business Closure / Downsizing",
] as const;
export const ChurnReasonSchema = z.enum(CHURN_REASONS);
export type ChurnReason = z.infer<typeof ChurnReasonSchema>;

export const BREAKDOWN_DIMENSIONS = ["region", "segment", "plan"] as const;
export const BreakdownDimensionSchema = z.enum(BREAKDOWN_DIMENSIONS);
export type BreakdownDimension = z.infer<typeof BreakdownDimensionSchema>;

export const KPI_KEYS = [
  "total_revenue",
  "mrr",
  "gross_margin_pct",
  "logo_churn_pct",
  "nrr_pct",
] as const;
export const KpiKeySchema = z.enum(KPI_KEYS);
export type KpiKey = z.infer<typeof KpiKeySchema>;

export const METRIC_AGGREGATION_KINDS = [
  "ADDITIVE",
  "SEMI_ADDITIVE_LAST_MONTH",
  "RATIO_OF_SUMS",
] as const;
export const MetricAggregationKindSchema = z.enum(METRIC_AGGREGATION_KINDS);
export type MetricAggregationKind = z.infer<typeof MetricAggregationKindSchema>;

export const EXPORT_SCOPES = ["accounts", "kpis_summary", "trends", "churn_events"] as const;
export const ExportScopeSchema = z.enum(EXPORT_SCOPES);
export type ExportScope = z.infer<typeof ExportScopeSchema>;
