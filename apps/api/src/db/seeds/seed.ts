import { sql } from "kysely";
import type {
  AccountStatus,
  ChurnEventType,
  ChurnReason,
  ContractType,
  Plan,
  Region,
  Segment,
} from "@novacloud/shared-contracts";
import { createDbRuntime } from "../client.js";

/**
 * Deterministic PRNG (Mulberry32) so synthetic BI data is 100% reproducible.
 */
function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const GEOGRAPHIES: ReadonlyArray<{
  region: Region;
  country: string;
  currency_code: string;
}> = [
  { region: "MENA", country: "United Arab Emirates", currency_code: "USD" },
  { region: "MENA", country: "Saudi Arabia", currency_code: "USD" },
  { region: "Europe", country: "United Kingdom", currency_code: "USD" },
  { region: "Europe", country: "Germany", currency_code: "USD" },
  { region: "North America", country: "United States", currency_code: "USD" },
  { region: "North America", country: "Canada", currency_code: "USD" },
  { region: "APAC", country: "Singapore", currency_code: "USD" },
  { region: "APAC", country: "Australia", currency_code: "USD" },
];

const PRODUCTS: ReadonlyArray<{
  plan_name: Plan;
  product_line: string;
  pricing_tier: number;
  base_mrr_usd: number;
  cogsRatio: number;
}> = [
  { plan_name: "Starter", product_line: "Core Cloud Ops", pricing_tier: 1, base_mrr_usd: 550, cogsRatio: 0.31 },
  { plan_name: "Growth", product_line: "Automation Suite", pricing_tier: 2, base_mrr_usd: 1950, cogsRatio: 0.23 },
  { plan_name: "Enterprise", product_line: "Enterprise ERP Cloud", pricing_tier: 3, base_mrr_usd: 6800, cogsRatio: 0.17 },
];

const SALES_REPS: ReadonlyArray<{
  rep_name: string;
  sales_team: string;
  manager_name: string;
  region: Region;
}> = [
  { rep_name: "Tariq Al-Mansoor", sales_team: "MENA Enterprise", manager_name: "Layla Haddad", region: "MENA" },
  { rep_name: "Nadia Mansour", sales_team: "MENA Commercial", manager_name: "Layla Haddad", region: "MENA" },
  { rep_name: "Hannah Weber", sales_team: "EMEA Strategic", manager_name: "Oliver Bennett", region: "Europe" },
  { rep_name: "Lucas Meyer", sales_team: "EMEA Growth", manager_name: "Oliver Bennett", region: "Europe" },
  { rep_name: "Rachel Dawson", sales_team: "NA Enterprise", manager_name: "Marcus Vance", region: "North America" },
  { rep_name: "Ethan Brooks", sales_team: "NA Mid-Market", manager_name: "Marcus Vance", region: "North America" },
  { rep_name: "Mei-Ling Tan", sales_team: "APAC Enterprise", manager_name: "Kenji Sato", region: "APAC" },
  { rep_name: "Liam O'Connor", sales_team: "APAC Commercial", manager_name: "Kenji Sato", region: "APAC" },
];

const INDUSTRIES = [
  "FinTech",
  "Logistics & Supply Chain",
  "Healthcare Tech",
  "Industrial Manufacturing",
  "Retail & Commerce",
  "Clean Energy",
  "Telecommunications",
  "PropTech & Real Estate",
];

const COMPANY_PREFIXES = [
  "Al-Noor", "Apex", "Meridian", "Crescent", "Helios", "Vanguard", "Atlas", "Cobalt",
  "Stratos", "Keystone", "Oasis", "Solstice", "Nordic", "Zenith", "Pinnacle", "Aegis",
  "Falcon", "Vertex", "Lumina", "Orion", "Harbor", "Cedar", "Sovereign", "Quantum",
  "Pacific", "Bosphorus", "RedSea", "Alpine", "Emerald", "Titan", "Polaris", "Sierra",
  "Nexus", "Summit", "Sterling", "Kestrel", "Horizon", "Catalyst", "Arbor", "Monarch",
];

const COMPANY_SUFFIXES = [
  "Holdings", "Logistics", "Technologies", "Systems", "Industries",
  "Ventures", "Healthcare", "Capital", "Cloudworks", "Enterprises",
  "Networks", "Dynamics", "Solutions", "Group", "Labs",
];

const RISK_REASONS = [
  "Declining weekly active usage (-34% MoM)",
  "Executive sponsor transitioned out",
  "3 unresolved P1 support escalations",
  "Upcoming annual renewal budget scrutiny",
  "Low core module adoption (<42%)",
  "Competitor evaluation reported in QBR",
];

const CHURN_REASON_WEIGHTS: ReadonlyArray<{ reason: ChurnReason; weight: number }> = [
  { reason: "Pricing & Budget", weight: 0.30 },
  { reason: "Switched to Competitor", weight: 0.24 },
  { reason: "Missing Features", weight: 0.20 },
  { reason: "Support & Onboarding", weight: 0.14 },
  { reason: "Business Closure / Downsizing", weight: 0.12 },
];

function pickWeightedChurnReason(rng: () => number): ChurnReason {
  const r = rng();
  let acc = 0;
  for (const item of CHURN_REASON_WEIGHTS) {
    acc += item.weight;
    if (r <= acc) return item.reason;
  }
  return "Pricing & Budget";
}

interface MonthDescriptor {
  index: number;
  year: number;
  month: number;
  date_key: number;
  year_month: string;
  full_date: string;
  quarter_num: number;
  quarter_label: string;
  seasonality: number;
}

function build36Months(): MonthDescriptor[] {
  // 36 consecutive months ending at 2026-11 (2023-12 through 2026-11)
  const months: MonthDescriptor[] = [];
  let year = 2023;
  let month = 12;

  for (let i = 0; i < 36; i++) {
    const ym = `${year}-${String(month).padStart(2, "0")}`;
    const quarterNum = Math.floor((month - 1) / 3) + 1;
    // Realistic B2B SaaS seasonality: strong Q4/Q1 bookings, softer summer
    const seasonalityByMonth: Record<number, number> = {
      1: 1.05, 2: 0.99, 3: 1.07,
      4: 1.01, 5: 1.00, 6: 1.06,
      7: 0.94, 8: 0.93, 9: 1.04,
      10: 1.06, 11: 1.11, 12: 1.14,
    };
    months.push({
      index: i,
      year,
      month,
      date_key: year * 100 + month,
      year_month: ym,
      full_date: `${ym}-01`,
      quarter_num: quarterNum,
      quarter_label: `${year}-Q${quarterNum}`,
      seasonality: seasonalityByMonth[month] ?? 1.0,
    });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

async function seed(): Promise<void> {
  const rng = createRng(20261126);
  const runtime = await createDbRuntime();
  const { db } = runtime;

  try {
    console.log(`[seed] Starting NovaCloud Systems 36-month BI seed (driver=${runtime.driver})...`);

    // Clean existing data cleanly so seeding is idempotent
    await runtime.execRawSql(`
      TRUNCATE TABLE
        fact_churn_events,
        fact_targets,
        fact_revenue_monthly,
        dim_customer,
        dim_sales_rep,
        dim_product,
        dim_geography,
        dim_date,
        bi_dataset_meta
      RESTART IDENTITY CASCADE;
    `);

    // 1. Seed dim_date (36 months: 2023-12 .. 2026-11)
    const months = build36Months();
    await db
      .insertInto("dim_date")
      .values(
        months.map((m) => ({
          date_key: m.date_key,
          year_month: m.year_month,
          full_date: new Date(`${m.full_date}T00:00:00Z`),
          year_num: m.year,
          month_num: m.month,
          month_name: MONTH_NAMES[m.month - 1]!,
          quarter_num: m.quarter_num,
          quarter_label: m.quarter_label,
          fiscal_year: m.year,
          is_ytd: m.year === 2026,
        }))
      )
      .execute();

    // 2. Seed dim_geography
    const insertedGeos = await db
      .insertInto("dim_geography")
      .values(GEOGRAPHIES.map((g) => ({ ...g })))
      .returning(["geo_key", "region", "country"])
      .execute();

    // 3. Seed dim_product
    const insertedProducts = await db
      .insertInto("dim_product")
      .values(
        PRODUCTS.map((p) => ({
          plan_name: p.plan_name,
          product_line: p.product_line,
          pricing_tier: p.pricing_tier,
          base_mrr_usd: p.base_mrr_usd.toFixed(2),
        }))
      )
      .returning(["product_key", "plan_name", "pricing_tier"])
      .execute();

    const productByPlan = new Map<Plan, { product_key: number; base_mrr: number; cogsRatio: number }>();
    for (const prod of insertedProducts) {
      const def = PRODUCTS.find((p) => p.plan_name === prod.plan_name)!;
      productByPlan.set(prod.plan_name, {
        product_key: prod.product_key,
        base_mrr: def.base_mrr_usd,
        cogsRatio: def.cogsRatio,
      });
    }

    // 4. Seed dim_sales_rep
    const insertedReps = await db
      .insertInto("dim_sales_rep")
      .values(SALES_REPS.map((r) => ({ ...r })))
      .returning(["rep_key", "region"])
      .execute();

    const repsByRegion = new Map<Region, number[]>();
    for (const r of insertedReps) {
      const list = repsByRegion.get(r.region) ?? [];
      list.push(r.rep_key);
      repsByRegion.set(r.region, list);
    }

    // 5. Generate ~195 realistic customers with cohort dates distributed across 36 months
    interface CustomerState {
      customer_key: number;
      account_code: string;
      account_name: string;
      segment: Segment;
      industry: string;
      cohort_idx: number;
      cohort_date_key: number;
      cohort_month: string;
      contract_type: ContractType;
      geo_key: number;
      region: Region;
      rep_key: number;
      plan: Plan;
      product_key: number;
      current_mrr: number;
      active: boolean;
      churned: boolean;
      health_score: number;
      account_status: AccountStatus;
      risk_reason: string | null;
    }

    const TOTAL_CUSTOMERS = 196;
    const customerDrafts: CustomerState[] = [];
    const usedNames = new Set<string>();

    for (let i = 0; i < TOTAL_CUSTOMERS; i++) {
      // 52 founding accounts in month 0 (2023-12); remaining ~4 new accounts/month
      const cohortIdx = i < 52 ? 0 : Math.min(35, Math.floor(((i - 52) / (TOTAL_CUSTOMERS - 52)) * 35) + 1);
      const cohort = months[cohortIdx]!;

      // Pick geo with realistic regional weights (NA 32%, Europe 28%, MENA 22%, APAC 18%)
      const rGeo = rng();
      const targetRegion: Region =
        rGeo < 0.32 ? "North America" : rGeo < 0.60 ? "Europe" : rGeo < 0.82 ? "MENA" : "APAC";
      const regionGeos = insertedGeos.filter((g) => g.region === targetRegion);
      const geo = regionGeos[Math.floor(rng() * regionGeos.length)]!;
      const regionReps = repsByRegion.get(targetRegion)!;
      const repKey = regionReps[Math.floor(rng() * regionReps.length)]!;

      // Segment & correlated Plan
      const rSeg = rng();
      const segment: Segment = rSeg < 0.44 ? "SMB" : rSeg < 0.78 ? "Mid-Market" : "Enterprise";
      let plan: Plan;
      if (segment === "SMB") {
        plan = rng() < 0.76 ? "Starter" : "Growth";
      } else if (segment === "Mid-Market") {
        plan = rng() < 0.20 ? "Starter" : rng() < 0.86 ? "Growth" : "Enterprise";
      } else {
        plan = rng() < 0.22 ? "Growth" : "Enterprise";
      }

      const prodInfo = productByPlan.get(plan)!;
      const segMultiplier = segment === "SMB" ? 0.92 : segment === "Mid-Market" ? 1.15 : 1.48;
      const initialMrr = round2(prodInfo.base_mrr * segMultiplier * (0.82 + rng() * 0.42));

      const contractType: ContractType =
        segment === "Enterprise" ? "Annual" : segment === "Mid-Market" ? (rng() < 0.7 ? "Annual" : "Monthly") : rng() < 0.35 ? "Annual" : "Monthly";

      // Unique realistic company name
      let name = "";
      let attempt = 0;
      do {
        const prefix = COMPANY_PREFIXES[(i + attempt * 7) % COMPANY_PREFIXES.length]!;
        const suffix = COMPANY_SUFFIXES[(Math.floor(rng() * COMPANY_SUFFIXES.length) + attempt) % COMPANY_SUFFIXES.length]!;
        name = attempt > 3 ? `${prefix} ${suffix} ${i + 1}` : `${prefix} ${suffix}`;
        attempt++;
      } while (usedNames.has(name));
      usedNames.add(name);

      customerDrafts.push({
        customer_key: i + 1,
        account_code: `NC-${String(1001 + i)}`,
        account_name: name,
        segment,
        industry: INDUSTRIES[Math.floor(rng() * INDUSTRIES.length)]!,
        cohort_idx: cohortIdx,
        cohort_date_key: cohort.date_key,
        cohort_month: cohort.year_month,
        contract_type: contractType,
        geo_key: geo.geo_key,
        region: targetRegion,
        rep_key: repKey,
        plan,
        product_key: prodInfo.product_key,
        current_mrr: initialMrr,
        active: false,
        churned: false,
        health_score: Math.round(70 + rng() * 25),
        account_status: "ACTIVE",
        risk_reason: null,
      });
    }

    // 6. Simulate all 36 months for every customer and collect fact rows + churn events
    const revenueRows: Array<{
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
      cogs_amount: string;
      is_starting_active_flag: number;
      is_active_flag: number;
      is_churned_flag: number;
      health_score: number;
      account_status: AccountStatus;
      risk_reason: string | null;
    }> = [];

    const churnEventRows: Array<{
      date_key: number;
      customer_key: number;
      product_key: number;
      geo_key: number;
      rep_key: number;
      event_date: Date;
      event_type: ChurnEventType;
      lost_mrr: string;
      churn_reason: ChurnReason;
      notes: string;
    }> = [];

    // Accumulator to calibrate realistic monthly targets per (date_key, geo_key, segment, product_key)
    const sliceActuals = new Map<string, { revenue: number; mrr: number; cogs: number }>();

    for (const m of months) {
      for (const c of customerDrafts) {
        if (m.index < c.cohort_idx || c.churned) continue;

        let beginningMrr = 0;
        let newMrr = 0;
        let expansionMrr = 0;
        let contractionMrr = 0;
        let churnedMrr = 0;
        let endingMrr = 0;
        let servicesRev = 0;
        let isStartingActive = 0;
        let isActive = 1;
        let isChurned = 0;

        if (m.index === c.cohort_idx) {
          // Brand new acquisition month
          newMrr = c.current_mrr;
          endingMrr = newMrr;
          c.active = true;
          // Onboarding/implementation services fee on Enterprise & Mid-Market
          if (c.segment === "Enterprise") {
            servicesRev = round2(newMrr * (0.45 + rng() * 0.35));
          } else if (c.segment === "Mid-Market" && rng() < 0.65) {
            servicesRev = round2(newMrr * (0.20 + rng() * 0.20));
          }
          c.health_score = Math.round(74 + rng() * 22);
          c.account_status = "ACTIVE";
          c.risk_reason = null;
        } else {
          // Existing active customer at start of month
          isStartingActive = 1;
          beginningMrr = c.current_mrr;

          // Segment-specific monthly churn & expansion probabilities
          const baseChurnProb =
            c.segment === "SMB" ? 0.031 : c.segment === "Mid-Market" ? 0.018 : 0.008;
          // Slightly higher pressure in Europe mid-2026 to create a realistic executive insight
          const regionalFactor =
            c.region === "Europe" && m.year === 2026 ? 1.25 : c.region === "MENA" ? 0.85 : 1.0;
          const churnProb = baseChurnProb * regionalFactor * (c.account_status === "AT_RISK" ? 2.4 : 1.0);
          const contractionProb = c.segment === "SMB" ? 0.025 : 0.022;
          const expansionProb =
            (c.segment === "Enterprise" ? 0.095 : c.segment === "Mid-Market" ? 0.08 : 0.055) *
            m.seasonality;

          const roll = rng();
          if (roll < churnProb) {
            // FULL CHURN
            churnedMrr = beginningMrr;
            endingMrr = 0;
            isActive = 0;
            isChurned = 1;
            c.active = false;
            c.churned = true;
            c.current_mrr = 0;
            c.health_score = Math.round(8 + rng() * 16);
            c.account_status = "CHURNED";
            c.risk_reason = null;

            const reason = pickWeightedChurnReason(rng);
            const day = String(Math.min(28, 3 + Math.floor(rng() * 24))).padStart(2, "0");
            churnEventRows.push({
              date_key: m.date_key,
              customer_key: c.customer_key,
              product_key: c.product_key,
              geo_key: c.geo_key,
              rep_key: c.rep_key,
              event_date: new Date(`${m.year_month}-${day}T00:00:00Z`),
              event_type: "FULL_CHURN",
              lost_mrr: churnedMrr.toFixed(2),
              churn_reason: reason,
              notes: `Account ${c.account_code} cancelled ${c.plan} subscription (${reason}).`,
            });
          } else if (roll < churnProb + contractionProb && beginningMrr > 350) {
            // DOWNGRADE / CONTRACTION
            contractionMrr = round2(beginningMrr * (0.12 + rng() * 0.18));
            endingMrr = round2(beginningMrr - contractionMrr);
            c.current_mrr = endingMrr;
            c.health_score = Math.max(24, Math.min(54, Math.round(c.health_score - (12 + rng() * 14))));
            c.account_status = "AT_RISK";
            c.risk_reason = RISK_REASONS[Math.floor(rng() * RISK_REASONS.length)]!;

            const reason = pickWeightedChurnReason(rng);
            const day = String(Math.min(28, 3 + Math.floor(rng() * 24))).padStart(2, "0");
            churnEventRows.push({
              date_key: m.date_key,
              customer_key: c.customer_key,
              product_key: c.product_key,
              geo_key: c.geo_key,
              rep_key: c.rep_key,
              event_date: new Date(`${m.year_month}-${day}T00:00:00Z`),
              event_type: "DOWNGRADE",
              lost_mrr: contractionMrr.toFixed(2),
              churn_reason: reason,
              notes: `Account ${c.account_code} contracted seat volume (${reason}).`,
            });
          } else if (roll < churnProb + contractionProb + expansionProb) {
            // EXPANSION (seat expansion or tier upgrade)
            expansionMrr = round2(beginningMrr * (0.10 + rng() * 0.22));
            endingMrr = round2(beginningMrr + expansionMrr);
            c.current_mrr = endingMrr;
            if (c.segment === "Enterprise" && rng() < 0.35) {
              servicesRev = round2(expansionMrr * 0.30);
            }
            c.health_score = Math.min(99, Math.round(c.health_score + 4 + rng() * 8));
            c.account_status = "ACTIVE";
            c.risk_reason = null;
          } else {
            // STABLE
            endingMrr = beginningMrr;
            // Subtle health score drift -> ~13% of active accounts enter AT_RISK
            const drift = Math.round((rng() - 0.49) * 14);
            c.health_score = Math.max(25, Math.min(98, c.health_score + drift));
            if (c.health_score < 55) {
              c.account_status = "AT_RISK";
              if (!c.risk_reason) {
                c.risk_reason = RISK_REASONS[Math.floor(rng() * RISK_REASONS.length)]!;
              }
            } else {
              c.account_status = "ACTIVE";
              c.risk_reason = null;
            }
          }
        }

        // Compute realistic direct COGS based on plan tier + small cloud variance
        const prodDef = productByPlan.get(c.plan)!;
        const totalRev = round2(endingMrr + servicesRev);
        // Infrastructure scales slightly more efficiently over time (margin improves ~1.5% across 3 yrs)
        const efficiencyGain = 1 - m.index * 0.0012;
        const cogsAmount = round2(
          totalRev * prodDef.cogsRatio * efficiencyGain * (0.94 + rng() * 0.12)
        );

        // Enforce exact penny precision for MRR bridge before insert
        endingMrr = round2(beginningMrr + newMrr + expansionMrr - contractionMrr - churnedMrr);

        revenueRows.push({
          date_key: m.date_key,
          customer_key: c.customer_key,
          product_key: c.product_key,
          geo_key: c.geo_key,
          rep_key: c.rep_key,
          beginning_mrr: beginningMrr.toFixed(2),
          new_mrr: newMrr.toFixed(2),
          expansion_mrr: expansionMrr.toFixed(2),
          contraction_mrr: contractionMrr.toFixed(2),
          churned_mrr: churnedMrr.toFixed(2),
          mrr_amount: endingMrr.toFixed(2),
          services_revenue: servicesRev.toFixed(2),
          cogs_amount: cogsAmount.toFixed(2),
          is_starting_active_flag: isStartingActive,
          is_active_flag: isActive,
          is_churned_flag: isChurned,
          health_score: c.health_score,
          account_status: c.account_status,
          risk_reason: c.risk_reason,
        });

        const sliceKey = `${m.date_key}|${c.geo_key}|${c.segment}|${c.product_key}`;
        const acc = sliceActuals.get(sliceKey) ?? { revenue: 0, mrr: 0, cogs: 0 };
        acc.revenue = round2(acc.revenue + totalRev);
        acc.mrr = round2(acc.mrr + endingMrr);
        acc.cogs = round2(acc.cogs + cogsAmount);
        sliceActuals.set(sliceKey, acc);
      }
    }

    // 7. Insert dim_customer with their FINAL latest health_score / account_status / risk_reason
    await db
      .insertInto("dim_customer")
      .values(
        customerDrafts.map((c) => ({
          customer_key: c.customer_key,
          account_code: c.account_code,
          account_name: c.account_name,
          segment: c.segment,
          industry: c.industry,
          cohort_date_key: c.cohort_date_key,
          cohort_month: c.cohort_month,
          contract_type: c.contract_type,
          geo_key: c.geo_key,
          rep_key: c.rep_key,
          current_plan_key: c.product_key,
          health_score: c.health_score,
          account_status: c.account_status,
          risk_reason: c.risk_reason,
        }))
      )
      .execute();

    // 8. Batch-insert fact_revenue_monthly
    const BATCH_SIZE = 350;
    for (let i = 0; i < revenueRows.length; i += BATCH_SIZE) {
      await db
        .insertInto("fact_revenue_monthly")
        .values(revenueRows.slice(i, i + BATCH_SIZE))
        .execute();
    }

    // 9. Batch-insert fact_churn_events
    for (let i = 0; i < churnEventRows.length; i += BATCH_SIZE) {
      await db
        .insertInto("fact_churn_events")
        .values(churnEventRows.slice(i, i + BATCH_SIZE))
        .execute();
    }

    // 10. Generate & insert fact_targets at grain (date_key, geo_key, segment, product_key)
    const targetRows: Array<{
      date_key: number;
      geo_key: number;
      segment: Segment;
      product_key: number;
      target_revenue: string;
      target_mrr: string;
      target_cogs: string;
      target_gross_margin_pct: string;
      target_churn_rate_pct: string;
      target_nrr_pct: string;
    }> = [];

    const geoRegionMap = new Map(insertedGeos.map((g) => [g.geo_key, g.region]));
    for (const [key, actual] of sliceActuals.entries()) {
      const [dateKeyStr, geoKeyStr, segment, prodKeyStr] = key.split("|");
      const dateKey = Number(dateKeyStr);
      const geoKey = Number(geoKeyStr);
      const productKey = Number(prodKeyStr);
      const region = geoRegionMap.get(geoKey)!;

      // Regional variance profile so Executive Dashboard tells a rich story:
      // MENA & North America outperform slightly; Europe & APAC have modest gaps to inspect.
      const regionalBias =
        region === "MENA"
          ? 0.94
          : region === "North America"
            ? 0.97
            : region === "Europe"
              ? 1.06
              : 1.03;
      const noise = 0.95 + rng() * 0.10;
      const targetRevenue = round2(actual.revenue * regionalBias * noise);
      const targetMrr = round2(actual.mrr * regionalBias * noise);
      const targetMarginPct =
        segment === "Enterprise" ? 81.5 : segment === "Mid-Market" ? 76.0 : 69.5;
      const targetCogs = round2(targetRevenue * (1 - targetMarginPct / 100));
      const targetChurnPct = segment === "Enterprise" ? 1.0 : segment === "Mid-Market" ? 1.8 : 2.8;
      const targetNrrPct = segment === "Enterprise" ? 112.0 : segment === "Mid-Market" ? 106.0 : 101.0;

      targetRows.push({
        date_key: dateKey,
        geo_key: geoKey,
        segment: segment as Segment,
        product_key: productKey,
        target_revenue: targetRevenue.toFixed(2),
        target_mrr: targetMrr.toFixed(2),
        target_cogs: targetCogs.toFixed(2),
        target_gross_margin_pct: targetMarginPct.toFixed(2),
        target_churn_rate_pct: targetChurnPct.toFixed(2),
        target_nrr_pct: targetNrrPct.toFixed(2),
      });
    }

    for (let i = 0; i < targetRows.length; i += BATCH_SIZE) {
      await db
        .insertInto("fact_targets")
        .values(targetRows.slice(i, i + BATCH_SIZE))
        .execute();
    }

    // 11. Update dataset metadata & refresh all 5 Materialized Views
    const firstMonth = months[0]!.year_month;
    const lastMonth = months[months.length - 1]!.year_month;
    await db
      .insertInto("bi_dataset_meta")
      .values({
        id: 1,
        dataset_version: "nc-2026-11-v1",
        last_refreshed_at: new Date(),
        min_year_month: firstMonth,
        max_year_month: lastMonth,
      })
      .execute();

    console.log("[seed] Refreshing all 5 pre-aggregated Materialized Views...");
    await sql`SELECT refresh_bi_materialized_views(FALSE)`.execute(db);

    // 12. Mandatory Accounting Reconciliation Gate
    const rec = await db
      .selectFrom("vw_accounting_reconciliation")
      .selectAll()
      .executeTakeFirstOrThrow();

    console.log("[seed] Accounting Reconciliation Check:", rec);

    if (!rec.mrr_bridge_balanced || !rec.churn_events_reconciled) {
      throw new Error(
        `ACCOUNTING RECONCILIATION FAILED: mrr_bridge_balanced=${rec.mrr_bridge_balanced}, churn_events_reconciled=${rec.churn_events_reconciled}`
      );
    }

    console.log(
      `[seed] SUCCESS! Seeded ${customerDrafts.length} accounts, ${revenueRows.length} monthly revenue rows, ${targetRows.length} target rows, ${churnEventRows.length} churn/downgrade events (${firstMonth}..${lastMonth}).`
    );
  } finally {
    await runtime.close();
  }
}

seed().catch((err) => {
  console.error("[seed] Failed:", err);
  process.exit(1);
});
