import type { Kysely } from "kysely";
import type { ComparisonMode, YearMonth } from "@novacloud/shared-contracts";
import type { Database } from "../db/types.js";

export function toNum(val: string | number | null | undefined): number {
  if (val === null || val === undefined) return 0;
  const n = typeof val === "number" ? val : Number(val);
  return Number.isFinite(n) ? n : 0;
}

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function safeRatioPct(numerator: number, denominator: number): number {
  if (denominator === 0) return 0;
  return round2((numerator / denominator) * 100);
}

export function parseYearMonth(ym: YearMonth): { year: number; month: number } {
  const [y, m] = ym.split("-").map(Number);
  return { year: y!, month: m! };
}

export function shiftYearMonth(ym: YearMonth, deltaMonths: number): YearMonth {
  const { year, month } = parseYearMonth(ym);
  const total = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12) + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
}

export function diffMonthsInclusive(from: YearMonth, to: YearMonth): number {
  const a = parseYearMonth(from);
  const b = parseYearMonth(to);
  return (b.year - a.year) * 12 + (b.month - a.month) + 1;
}

export interface ComparisonResolution {
  comparison_available: boolean;
  comparison_range: { from: YearMonth; to: YearMonth } | null;
}

/**
 * Resolves comparison window for target / prev_period / yoy.
 * Gracefully returns comparison_available: false when the shifted window
 * extends earlier than min_year_month in bi_dataset_meta.
 */
export function resolveComparisonWindow(
  from: YearMonth,
  to: YearMonth,
  compare: ComparisonMode,
  minMonth: YearMonth
): ComparisonResolution {
  if (compare === "target") {
    return {
      comparison_available: true,
      comparison_range: null,
    };
  }

  if (compare === "yoy") {
    const prevFrom = shiftYearMonth(from, -12);
    const prevTo = shiftYearMonth(to, -12);
    if (prevFrom < minMonth) {
      return { comparison_available: false, comparison_range: null };
    }
    return {
      comparison_available: true,
      comparison_range: { from: prevFrom, to: prevTo },
    };
  }

  // prev_period: shift backward by exact length of selected period
  const span = diffMonthsInclusive(from, to);
  const prevFrom = shiftYearMonth(from, -span);
  const prevTo = shiftYearMonth(to, -span);
  if (prevFrom < minMonth) {
    return { comparison_available: false, comparison_range: null };
  }
  return {
    comparison_available: true,
    comparison_range: { from: prevFrom, to: prevTo },
  };
}

export function evaluateSemanticStatus(
  actual: number,
  baseline: number | null,
  direction: "higher_is_better" | "lower_is_better",
  neutralTolerance = 0.05
): "positive" | "negative" | "neutral" {
  if (baseline === null) return "neutral";
  const diff = actual - baseline;
  if (Math.abs(diff) <= neutralTolerance) return "neutral";
  if (direction === "higher_is_better") {
    return diff > 0 ? "positive" : "negative";
  }
  // Inverted semantic direction for Logo Churn % (lower is better = green)
  return diff < 0 ? "positive" : "negative";
}

export interface DatasetMetaSnapshot {
  dataset_version: string;
  last_refreshed_at: string;
  min_year_month: YearMonth;
  max_year_month: YearMonth;
}

export async function getDatasetMeta(db: Kysely<Database>): Promise<DatasetMetaSnapshot> {
  const row = await db
    .selectFrom("bi_dataset_meta")
    .selectAll()
    .where("id", "=", 1)
    .executeTakeFirstOrThrow();

  return {
    dataset_version: row.dataset_version,
    last_refreshed_at:
      row.last_refreshed_at instanceof Date
        ? row.last_refreshed_at.toISOString()
        : new Date(row.last_refreshed_at).toISOString(),
    min_year_month: row.min_year_month as YearMonth,
    max_year_month: row.max_year_month as YearMonth,
  };
}
