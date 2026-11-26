import { z } from "zod";
import {
  AccountStatusSchema,
  BreakdownDimensionSchema,
  ChurnReasonSchema,
  ComparisonModeSchema,
  ExportScopeSchema,
  GranularitySchema,
  PlanSchema,
  RegionSchema,
  SegmentSchema,
} from "./enums.js";

/**
 * Strictly enforces YYYY-MM monthly boundary to match the Star Schema monthly grain.
 */
export const YearMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Expected monthly boundary in YYYY-MM format");

export type YearMonth = z.infer<typeof YearMonthSchema>;

/**
 * Parses comma-separated or repeated query params into a deduplicated, sorted array.
 */
function csvEnumArray<T extends z.ZodTypeAny>(itemSchema: T) {
  return z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((raw) => {
      if (!raw) return [] as z.infer<T>[];
      const parts = (Array.isArray(raw) ? raw : [raw])
        .flatMap((entry) => entry.split(","))
        .map((s) => s.trim())
        .filter(Boolean);
      return Array.from(new Set(parts)).sort();
    })
    .pipe(z.array(itemSchema));
}

export const BaseGlobalFilterSchema = z.object({
  from: YearMonthSchema,
  to: YearMonthSchema,
  compare: ComparisonModeSchema.default("target"),
  granularity: GranularitySchema.default("month"),
  regions: csvEnumArray(RegionSchema).default([]),
  segments: csvEnumArray(SegmentSchema).default([]),
  plans: csvEnumArray(PlanSchema).default([]),
});

export const GlobalFilterQuerySchema = BaseGlobalFilterSchema.refine(
  (val) => val.from <= val.to,
  {
    message: "'from' month must be less than or equal to 'to' month",
    path: ["from"],
  }
);

export type GlobalFilterQuery = z.infer<typeof GlobalFilterQuerySchema>;

export const BreakdownQuerySchema = BaseGlobalFilterSchema.extend({
  group_by: BreakdownDimensionSchema.default("region"),
  include_plan_subdivision: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .optional()
    .transform((v) => v === true || v === "true")
    .default(false),
}).refine((val) => val.from <= val.to, {
  message: "'from' month must be less than or equal to 'to' month",
  path: ["from"],
});

export type BreakdownQuery = z.infer<typeof BreakdownQuerySchema>;

export const AccountsSortBySchema = z.enum([
  "account_name",
  "region",
  "segment",
  "plan_name",
  "mrr_amount",
  "gross_margin_pct",
  "health_score",
  "account_status",
]);

export const SortDirectionSchema = z.enum(["asc", "desc"]);

export const AccountsQuerySchema = BaseGlobalFilterSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(5).max(100).default(25),
  search: z.string().trim().max(120).optional().default(""),
  status: csvEnumArray(AccountStatusSchema).default([]),
  churn_reason: ChurnReasonSchema.optional(),
  movement_filter: z.enum(["all", "expansion", "contraction", "churned"]).optional().default("all"),
  sort_by: AccountsSortBySchema.default("mrr_amount"),
  sort_dir: SortDirectionSchema.default("desc"),
}).refine((val) => val.from <= val.to, {
  message: "'from' month must be less than or equal to 'to' month",
  path: ["from"],
});

export type AccountsQuery = z.infer<typeof AccountsQuerySchema>;

export const AccountDetailParamsSchema = z.object({
  customerKey: z.coerce.number().int().positive(),
});

export type AccountDetailParams = z.infer<typeof AccountDetailParamsSchema>;

export const ExportQuerySchema = BaseGlobalFilterSchema.extend({
  scope: ExportScopeSchema.default("accounts"),
  search: z.string().trim().max(120).optional().default(""),
  status: csvEnumArray(AccountStatusSchema).default([]),
}).refine((val) => val.from <= val.to, {
  message: "'from' month must be less than or equal to 'to' month",
  path: ["from"],
});

export type ExportQuery = z.infer<typeof ExportQuerySchema>;

/**
 * Converts YYYY-MM to integer YYYYMM date_key used in dim_date and Fact tables.
 */
export function yearMonthToDateKey(ym: YearMonth): number {
  const [year, month] = ym.split("-");
  return Number(`${year}${month}`);
}

/**
 * Converts integer YYYYMM date_key back to YYYY-MM.
 */
export function dateKeyToYearMonth(dateKey: number): YearMonth {
  const str = String(dateKey);
  return `${str.slice(0, 4)}-${str.slice(4, 6)}`;
}

/**
 * Produces a deterministic, alphabetically sorted canonical query payload string
 * ready for SHA-256 hashing in Redis cache keys (prefixed with dataset_version).
 */
export function buildCanonicalCachePayload(
  namespace: string,
  datasetVersion: string,
  params: Record<string, unknown>
): string {
  const sortedKeys = Object.keys(params).sort();
  const normalizedPairs: string[] = [];

  for (const key of sortedKeys) {
    const val = params[key];
    if (val === undefined || val === null || val === "") continue;
    if (Array.isArray(val)) {
      const cleaned = Array.from(new Set(val.map(String))).sort();
      if (cleaned.length === 0) continue;
      normalizedPairs.push(`${key}=${cleaned.join(",")}`);
    } else {
      normalizedPairs.push(`${key}=${String(val)}`);
    }
  }

  return `v=${datasetVersion}|ns=${namespace}|${normalizedPairs.join("&")}`;
}
