import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "kysely";
import { createDbRuntime } from "./client.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../../..");
const OUTPUT_PATH = path.join(REPO_ROOT, "functions", "data", "bi-snapshot.json");

function num(v: string | number | null | undefined): number {
  if (v === null || v === undefined) return 0;
  return Math.round(Number(v) * 100) / 100;
}

async function exportSnapshot(): Promise<void> {
  const runtime = await createDbRuntime();
  const { db } = runtime;

  try {
    const rec = await db
      .selectFrom("vw_accounting_reconciliation")
      .selectAll()
      .executeTakeFirstOrThrow();

    if (!rec.mrr_bridge_balanced || !rec.churn_events_reconciled) {
      throw new Error("Refusing to export snapshot: accounting reconciliation failed!");
    }

    const meta = await db
      .selectFrom("bi_dataset_meta")
      .selectAll()
      .where("id", "=", 1)
      .executeTakeFirstOrThrow();

    const revCube = await db
      .selectFrom("mv_monthly_revenue_cube")
      .selectAll()
      .orderBy("date_key", "asc")
      .execute();

    const tgtCube = await db
      .selectFrom("mv_monthly_targets_cube")
      .selectAll()
      .orderBy("date_key", "asc")
      .execute();

    const churnCube = await db
      .selectFrom("mv_churn_reasons_cube")
      .selectAll()
      .orderBy("date_key", "asc")
      .execute();

    const cohortCube = await db
      .selectFrom("mv_cohort_retention_cube")
      .selectAll()
      .orderBy("cohort_date_key", "asc")
      .orderBy("month_offset", "asc")
      .execute();

    const accountsSnap = await db
      .selectFrom("mv_account_current_snapshot")
      .selectAll()
      .orderBy("customer_key", "asc")
      .execute();

    // Compact monthly customer history for Accounts Explorer period filtering & Detail Drawer
    const custHistoryRes = await sql<{
      customer_key: number;
      date_key: number;
      year_month: string;
      region: string;
      segment: string;
      plan_name: string;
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
      account_status: string;
      risk_reason: string | null;
    }>`
      SELECT
        f.customer_key,
        f.date_key,
        d.year_month,
        g.region,
        c.segment,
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
        f.account_status,
        f.risk_reason
      FROM fact_revenue_monthly f
      JOIN dim_date d      ON d.date_key = f.date_key
      JOIN dim_geography g ON g.geo_key = f.geo_key
      JOIN dim_customer c  ON c.customer_key = f.customer_key
      JOIN dim_product p   ON p.product_key = f.product_key
      ORDER BY f.customer_key ASC, f.date_key ASC
    `.execute(db);

    const churnEventsRes = await sql<{
      churn_event_id: number;
      customer_key: number;
      date_key: number;
      year_month: string;
      event_date: Date | string;
      event_type: string;
      lost_mrr: string;
      churn_reason: string;
      notes: string | null;
    }>`
      SELECT
        e.churn_event_id,
        e.customer_key,
        e.date_key,
        d.year_month,
        e.event_date,
        e.event_type,
        e.lost_mrr,
        e.churn_reason,
        e.notes
      FROM fact_churn_events e
      JOIN dim_date d ON d.date_key = e.date_key
      ORDER BY e.event_date DESC
    `.execute(db);

    const snapshot = {
      meta: {
        dataset_version: meta.dataset_version,
        last_refreshed_at:
          meta.last_refreshed_at instanceof Date
            ? meta.last_refreshed_at.toISOString()
            : new Date(meta.last_refreshed_at).toISOString(),
        min_year_month: meta.min_year_month,
        max_year_month: meta.max_year_month,
        reconciliation: {
          mrr_bridge_balanced: rec.mrr_bridge_balanced,
          churn_events_reconciled: rec.churn_events_reconciled,
        },
      },
      revCube: revCube.map((r) => ({
        dk: r.date_key,
        ym: r.year_month,
        q: r.quarter_label,
        reg: r.region,
        seg: r.segment,
        plan: r.plan_name,
        bm: num(r.beginning_mrr),
        nm: num(r.new_mrr),
        em: num(r.expansion_mrr),
        cm: num(r.contraction_mrr),
        chm: num(r.churned_mrr),
        endm: num(r.ending_mrr),
        tr: num(r.total_revenue),
        cogs: num(r.cogs_amount),
        gp: num(r.gross_profit),
        sa: Number(r.starting_active_accounts),
        aa: Number(r.active_accounts),
        ca: Number(r.churned_accounts),
        ara: Number(r.at_risk_accounts),
        arm: num(r.at_risk_mrr),
      })),
      tgtCube: tgtCube.map((t) => ({
        dk: t.date_key,
        ym: t.year_month,
        q: t.quarter_label,
        reg: t.region,
        seg: t.segment,
        plan: t.plan_name,
        tr: num(t.target_revenue),
        tm: num(t.target_mrr),
        tgp: num(t.target_gross_profit),
        tcw: num(t.target_churn_weighted_num),
        tnw: num(t.target_nrr_weighted_num),
      })),
      churnCube: churnCube.map((c) => ({
        dk: c.date_key,
        reg: c.region,
        seg: c.segment,
        plan: c.plan_name,
        rsn: c.churn_reason,
        lm: num(c.lost_mrr),
        ec: Number(c.event_count),
        ac: Number(c.affected_customers),
      })),
      cohortCube: cohortCube.map((c) => ({
        cdk: c.cohort_date_key,
        cm: c.cohort_month,
        off: Number(c.month_offset),
        reg: c.region,
        seg: c.segment,
        plan: c.plan_name,
        ia: Number(c.cohort_initial_accounts),
        ra: Number(c.retained_accounts),
        im: num(c.cohort_initial_mrr),
        rm: num(c.retained_mrr),
      })),
      accounts: accountsSnap.map((a) => ({
        ck: a.customer_key,
        code: a.account_code,
        name: a.account_name,
        seg: a.segment,
        ind: a.industry,
        cm: a.cohort_month,
        ct: a.contract_type,
        reg: a.region,
        ctry: a.country,
        plan: a.plan_name,
        rep: a.rep_name,
        team: a.sales_team,
        mrr: num(a.mrr_amount),
        gm: num(a.gross_margin_pct),
        hs: Number(a.health_score),
        st: a.account_status,
        rr: a.risk_reason,
        mv: a.last_movement_type,
      })),
      history: custHistoryRes.rows.map((h) => ({
        ck: h.customer_key,
        dk: h.date_key,
        ym: h.year_month,
        reg: h.region,
        seg: h.segment,
        plan: h.plan_name,
        bm: num(h.beginning_mrr),
        nm: num(h.new_mrr),
        em: num(h.expansion_mrr),
        cm: num(h.contraction_mrr),
        chm: num(h.churned_mrr),
        endm: num(h.ending_mrr),
        sr: num(h.services_revenue),
        tr: num(h.total_revenue),
        cogs: num(h.cogs_amount),
        gp: num(h.gross_profit),
        hs: Number(h.health_score),
        st: h.account_status,
        rr: h.risk_reason,
      })),
      events: churnEventsRes.rows.map((e) => ({
        id: e.churn_event_id,
        ck: e.customer_key,
        dk: e.date_key,
        ym: e.year_month,
        dt:
          e.event_date instanceof Date
            ? e.event_date.toISOString().slice(0, 10)
            : String(e.event_date).slice(0, 10),
        tp: e.event_type,
        lm: num(e.lost_mrr),
        rsn: e.churn_reason,
        nt: e.notes,
      })),
    };

    mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
    const json = JSON.stringify(snapshot);
    writeFileSync(OUTPUT_PATH, json, "utf-8");
    console.log(
      `[export-cf-snapshot] Exported reconciled snapshot to ${OUTPUT_PATH} (${(Buffer.byteLength(json) / 1024).toFixed(1)} KB)`
    );
  } finally {
    await runtime.close();
  }
}

exportSnapshot().catch((err) => {
  console.error("[export-cf-snapshot] Failed:", err);
  process.exit(1);
});
