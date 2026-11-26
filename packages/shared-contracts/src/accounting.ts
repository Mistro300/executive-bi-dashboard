import type { MetricAggregationKind } from "./enums.js";

/**
 * Authoritative semantic & accounting rules enforced by apps/api/src/semantic-layer.
 * Prevents Fan-Out joins and enforces Semi-Additive & Ratio-of-Sums math.
 */
export interface MetricAccountingDefinition {
  key: string;
  aggregation: MetricAggregationKind;
  formulaDescription: string;
  neverAveragePercentages: boolean;
}

export const METRIC_ACCOUNTING_REGISTRY: Record<string, MetricAccountingDefinition> = {
  total_revenue: {
    key: "total_revenue",
    aggregation: "ADDITIVE",
    formulaDescription: "SUM(mrr_amount + services_revenue)",
    neverAveragePercentages: true,
  },
  cogs_amount: {
    key: "cogs_amount",
    aggregation: "ADDITIVE",
    formulaDescription: "SUM(cogs_amount)",
    neverAveragePercentages: true,
  },
  gross_profit: {
    key: "gross_profit",
    aggregation: "ADDITIVE",
    formulaDescription: "SUM(total_revenue - cogs_amount)",
    neverAveragePercentages: true,
  },
  mrr: {
    key: "mrr",
    aggregation: "SEMI_ADDITIVE_LAST_MONTH",
    formulaDescription: "SUM(mrr_amount) WHERE date_key = MAX(selected_date_key)",
    neverAveragePercentages: true,
  },
  active_accounts: {
    key: "active_accounts",
    aggregation: "SEMI_ADDITIVE_LAST_MONTH",
    formulaDescription: "COUNT(DISTINCT customer_key) WHERE is_active_flag = 1 AND date_key = MAX(selected_date_key)",
    neverAveragePercentages: true,
  },
  gross_margin_pct: {
    key: "gross_margin_pct",
    aggregation: "RATIO_OF_SUMS",
    formulaDescription: "CASE WHEN SUM(total_revenue) = 0 THEN 0 ELSE (SUM(gross_profit) / SUM(total_revenue)) * 100 END",
    neverAveragePercentages: true,
  },
  logo_churn_pct: {
    key: "logo_churn_pct",
    aggregation: "RATIO_OF_SUMS",
    formulaDescription: "(SUM(churned_accounts) / NULLIF(SUM(starting_active_accounts), 0)) * 100",
    neverAveragePercentages: true,
  },
  gross_revenue_churn_pct: {
    key: "gross_revenue_churn_pct",
    aggregation: "RATIO_OF_SUMS",
    formulaDescription: "(SUM(churned_mrr + contraction_mrr) / NULLIF(SUM(beginning_mrr), 0)) * 100",
    neverAveragePercentages: true,
  },
  nrr_pct: {
    key: "nrr_pct",
    aggregation: "RATIO_OF_SUMS",
    formulaDescription: "(SUM(beginning_mrr + expansion_mrr - contraction_mrr - churned_mrr) / NULLIF(SUM(beginning_mrr), 0)) * 100",
    neverAveragePercentages: true,
  },
};

/**
 * Verifies the MRR Bridge Accounting Identity within 1-cent tolerance.
 */
export function verifyMrrBridgeBalance(bridge: {
  beginning_mrr: number;
  new_mrr: number;
  expansion_mrr: number;
  contraction_mrr: number;
  churned_mrr: number;
  ending_mrr: number;
}): boolean {
  const computed =
    bridge.beginning_mrr +
    bridge.new_mrr +
    bridge.expansion_mrr -
    bridge.contraction_mrr -
    bridge.churned_mrr;
  return Math.abs(computed - bridge.ending_mrr) <= 0.01;
}

/**
 * Protects exported CSV cells against Spreadsheet Formula Injection (CWE-1236)
 * by prefixing dangerous leading characters (=, +, -, @, Tab, CR) with a single quote
 * and applying standard RFC 4180 CSV quoting.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const raw = String(value);
  const needsFormulaNeutralization = /^[=+\-@\t\r]/.test(raw);
  const safe = needsFormulaNeutralization ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
