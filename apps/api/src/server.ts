import Fastify from "fastify";
import cors from "@fastify/cors";
import { ZodError } from "zod";
import {
  AccountDetailParamsSchema,
  AccountsQuerySchema,
  BreakdownQuerySchema,
  ExportQuerySchema,
  GlobalFilterQuerySchema,
} from "@novacloud/shared-contracts";
import { getEnv } from "./config/env.js";
import { createDbRuntime } from "./db/client.js";
import { AnalyticsCacheManager } from "./cache/cache-manager.js";
import { BiSemanticService } from "./semantic-layer/analytics.service.js";
import { getDatasetMeta } from "./semantic-layer/helpers.js";

async function startServer() {
  const env = getEnv();
  const runtime = await createDbRuntime();
  const cache = new AnalyticsCacheManager();
  await cache.init();

  const semantic = new BiSemanticService(runtime.db);

  const app = Fastify({
    logger: {
      level: "info",
    },
  });

  await app.register(cors, {
    origin: env.CORS_ORIGIN === "*" ? true : env.CORS_ORIGIN.split(","),
    methods: ["GET", "OPTIONS"],
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: "INVALID_FILTER_PARAMETERS",
        message: "One or more filter parameters failed validation.",
        details: error.flatten(),
      });
    }
    app.log.error(error);
    return reply.status(500).send({
      error: "INTERNAL_SERVER_ERROR",
      message: "An unexpected analytics query error occurred.",
    });
  });

  // Health & Live Accounting Reconciliation Endpoint
  app.get("/health", async () => {
    const meta = await getDatasetMeta(runtime.db);
    const rec = await runtime.db
      .selectFrom("vw_accounting_reconciliation")
      .selectAll()
      .executeTakeFirst();
    return {
      status: "ok",
      driver: runtime.driver,
      dataset_version: meta.dataset_version,
      last_refreshed_at: meta.last_refreshed_at,
      reconciliation: {
        mrr_bridge_balanced: rec?.mrr_bridge_balanced ?? false,
        churn_events_reconciled: rec?.churn_events_reconciled ?? false,
      },
    };
  });

  // 1. GET /api/v1/filters/options
  app.get("/api/v1/filters/options", async () => {
    const meta = await getDatasetMeta(runtime.db);
    const { data } = await cache.getOrSet(
      "filters-options",
      meta.dataset_version,
      {},
      () => semantic.getFilterOptions()
    );
    return data;
  });

  // 2. GET /api/v1/analytics/kpis
  app.get("/api/v1/analytics/kpis", async (req) => {
    const query = GlobalFilterQuerySchema.parse(req.query);
    const meta = await getDatasetMeta(runtime.db);
    const { data, cacheHit } = await cache.getOrSet(
      "kpis",
      meta.dataset_version,
      query,
      () => semantic.getExecutiveKpis(query)
    );
    return { ...data, meta: { ...data.meta, cache_hit: cacheHit } };
  });

  // 3. GET /api/v1/analytics/trends
  app.get("/api/v1/analytics/trends", async (req) => {
    const query = GlobalFilterQuerySchema.parse(req.query);
    const meta = await getDatasetMeta(runtime.db);
    const { data, cacheHit } = await cache.getOrSet(
      "trends",
      meta.dataset_version,
      query,
      () => semantic.getTrendsAndWaterfall(query)
    );
    return { ...data, meta: { ...data.meta, cache_hit: cacheHit } };
  });

  // 4. GET /api/v1/analytics/breakdown
  app.get("/api/v1/analytics/breakdown", async (req) => {
    const query = BreakdownQuerySchema.parse(req.query);
    const meta = await getDatasetMeta(runtime.db);
    const { data, cacheHit } = await cache.getOrSet(
      "breakdown",
      meta.dataset_version,
      query,
      () => semantic.getBreakdown(query)
    );
    return { ...data, meta: { ...data.meta, cache_hit: cacheHit } };
  });

  // 5. GET /api/v1/analytics/churn-cohorts
  app.get("/api/v1/analytics/churn-cohorts", async (req) => {
    const query = GlobalFilterQuerySchema.parse(req.query);
    const meta = await getDatasetMeta(runtime.db);
    const { data, cacheHit } = await cache.getOrSet(
      "churn-cohorts",
      meta.dataset_version,
      query,
      () => semantic.getChurnAndCohorts(query)
    );
    return { ...data, meta: { ...data.meta, cache_hit: cacheHit } };
  });

  // 6. GET /api/v1/analytics/accounts
  app.get("/api/v1/analytics/accounts", async (req) => {
    const query = AccountsQuerySchema.parse(req.query);
    const meta = await getDatasetMeta(runtime.db);
    const { data, cacheHit } = await cache.getOrSet(
      "accounts",
      meta.dataset_version,
      query,
      () => semantic.getAccountsExplorer(query)
    );
    return { ...data, meta: { ...data.meta, cache_hit: cacheHit } };
  });

  // 7. GET /api/v1/analytics/accounts/:customerKey
  app.get("/api/v1/analytics/accounts/:customerKey", async (req, reply) => {
    const { customerKey } = AccountDetailParamsSchema.parse(req.params);
    const meta = await getDatasetMeta(runtime.db);
    const { data } = await cache.getOrSet(
      "account-detail",
      meta.dataset_version,
      { customerKey },
      () => semantic.getAccountDetail(customerKey)
    );
    if (!data) {
      return reply.status(404).send({
        error: "ACCOUNT_NOT_FOUND",
        message: `No account found for customer_key=${customerKey}`,
      });
    }
    return data;
  });

  // 8. GET /api/v1/analytics/export
  app.get("/api/v1/analytics/export", async (req, reply) => {
    const query = ExportQuerySchema.parse(req.query);
    const { filename, csv } = await semantic.generateCsvExport(query);
    return reply
      .header("Content-Type", "text/csv; charset=utf-8")
      .header("Content-Disposition", `attachment; filename="${filename}"`)
      .header("Cache-Control", "no-store")
      .send(csv);
  });

  const shutdown = async () => {
    await app.close();
    await cache.close();
    await runtime.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  await app.listen({ port: env.API_PORT, host: env.API_HOST });
  console.log(`[api] NovaCloud BI API listening on http://localhost:${env.API_PORT}`);
}

startServer().catch((err) => {
  console.error("[api] Fatal startup error:", err);
  process.exit(1);
});
