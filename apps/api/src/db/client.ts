import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import type { Database } from "./types.js";
import { getEnv } from "../config/env.js";
import { PGliteDialect } from "./pglite-dialect.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API_ROOT = path.resolve(__dirname, "../..");

export interface DbRuntime {
  db: Kysely<Database>;
  driver: "postgres" | "pglite";
  execRawSql: (sql: string) => Promise<void>;
  close: () => Promise<void>;
}

export function isPGliteUrl(url: string): boolean {
  return url.startsWith("pglite://");
}

function resolvePGliteDataDir(url: string): string {
  const rawPath = url.replace(/^pglite:\/\//, "");
  if (rawPath === ":memory:" || rawPath === "memory") {
    return "memory://";
  }
  const resolved = path.isAbsolute(rawPath)
    ? rawPath
    : path.resolve(API_ROOT, rawPath);
  mkdirSync(resolved, { recursive: true });
  return resolved;
}

export function createDbPool(connectionString?: string): Pool {
  const env = getEnv();
  return new Pool({
    connectionString: connectionString ?? env.DATABASE_URL,
    max: 15,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
}

export async function createDbRuntime(connectionString?: string): Promise<DbRuntime> {
  const env = getEnv();
  const url = connectionString ?? env.DATABASE_URL;

  if (isPGliteUrl(url)) {
    const dataDir = resolvePGliteDataDir(url);
    const pglite = dataDir === "memory://" ? new PGlite() : new PGlite(dataDir);
    await pglite.waitReady;
    const db = new Kysely<Database>({
      dialect: new PGliteDialect(pglite),
    });
    return {
      db,
      driver: "pglite",
      execRawSql: async (sqlText: string) => {
        await pglite.exec(sqlText);
      },
      close: async () => {
        await db.destroy();
      },
    };
  }

  const pool = createDbPool(url);
  const db = new Kysely<Database>({
    dialect: new PostgresDialect({ pool }),
  });

  return {
    db,
    driver: "postgres",
    execRawSql: async (sqlText: string) => {
      const client = await pool.connect();
      try {
        await client.query(sqlText);
      } finally {
        client.release();
      }
    },
    close: async () => {
      await db.destroy();
    },
  };
}
