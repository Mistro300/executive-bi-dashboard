# NovaCloud BI — Executive Intelligence Dashboard

An end-to-end **B2B SaaS Executive BI Dashboard** built with a type-safe TypeScript Monorepo (`Next.js 15` + `Apache ECharts` + `TanStack Table v8` + `Fastify` + `Kysely` + `PostgreSQL Star Schema` + `Cloudflare Pages Functions`).

## Highlights
- **IBCS Boardroom Executive Theme:** Warm Alabaster Light (`#F7F6F2`) & Deep Slate Dark (`#0A0D12`) with Semantic Data Tokens, `IBM Plex Sans Arabic`, `DM Sans`, `Inter`, `JetBrains Mono`, mandatory `tabular-nums`, and full **Arabic RTL / English LTR** switching.
- **Accounting-Grade Semantic Layer:**
  - Zero Fan-Out joins (`fact_revenue_monthly` and `fact_targets` pre-aggregated in separate CTEs / cubes before `FULL OUTER JOIN`).
  - Strict Semi-Additive metrics (`MRR`, `Active Accounts` strictly from `MAX(date_key)`).
  - Strict Ratio-of-Sums percentages (`Gross Margin %`, `Logo Churn %`, `Gross Revenue Churn %`, `NRR %`, and MRR-weighted targets).
  - Database-enforced MRR Bridge identity (`Beginning + New + Expansion - Contraction - Churned = Ending MRR`) and `vw_accounting_reconciliation`.
- **4 Executive Screens, 5 KPI Cards, 9 Interactive Visuals:**
  1. **Executive Overview (`/`):** 5 KPI Cards + Actual vs. Target Combo Chart + Cross-Filter Attainment Bar + Dual-Axis Margin vs. Churn Trend.
  2. **Revenue & Margin (`/revenue`):** Reconciled MRR Waterfall Bridge + Stacked COGS/Profit & Margin Line + Revenue Mix Treemap / 100% Stacked Drill-down.
  3. **Churn & Retention (`/churn`):** M0–M12 Cohort Retention Heatmap + Ranked Churn Reasons Bar + At-Risk/Churned Accounts Table.
  4. **Accounts Explorer (`/accounts`):** Server-side paginated/sortable TanStack Table v8 + `560px` Account Detail Slide-over Drawer + Formula-Injection-Safe CSV Export & Executive Print View.

---

## Project Structure

```text
executive-bi-dashboard/
├── packages/shared-contracts/   # Zod schemas, API DTOs, canonical cache keys, CSV sanitizer
├── apps/api/                    # Fastify + Kysely + PostgreSQL Star Schema (Migrations 001-003 + 36-month Seeder)
├── apps/web/                    # Next.js 15 App Router + Tailwind + Apache ECharts + TanStack Table
├── functions/                   # Cloudflare Pages Functions (/api/v1/*) + reconciled BI snapshot
├── docker-compose.yml           # PostgreSQL 16 + Redis 7
└── wrangler.toml                # Cloudflare Pages configuration
```

---

## Local Development

```bash
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev:api   # Fastify API on http://localhost:4000
pnpm dev:web   # Next.js Dashboard on http://localhost:3000
```

> By default, local development uses embedded PostgreSQL (`PGlite`) with zero setup. To switch to **Docker PostgreSQL 16 + Redis 7**, copy `.env.example` to `.env`, set `DATABASE_URL=postgresql://...`, and run `pnpm db:up && pnpm db:migrate && pnpm db:seed`.

---

## Deploying to Cloudflare Pages (GitHub Integration)

1. Go to **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Select repository: **`Mistro300/executive-bi-dashboard`**.
3. Configure the build settings:
   - **Production branch:** `main`
   - **Framework preset:** `None` (or `Next.js (Static HTML Export)`)
   - **Build command:** `pnpm build:cf`
   - **Build output directory:** `apps/web/out`
   - **Root directory:** *(leave empty / `/`)*
   - **Environment Variable:** `NODE_VERSION` = `20` (or `22`)
4. Click **Save and Deploy** — Cloudflare Pages automatically deploys the static frontend from `apps/web/out` **and** compiles `functions/api/v1/[[path]].ts` into Cloudflare Workers serving `/api/v1/*` on the same domain!
