import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "kysely";
import { createDbRuntime } from "./client.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, "migrations");

async function runMigrations(): Promise<void> {
  const runtime = await createDbRuntime();

  try {
    console.log(`[migrate] Connected using driver: ${runtime.driver}`);

    await runtime.execRawSql(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename   VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const files = (await readdir(MIGRATIONS_DIR))
      .filter((file) => file.endsWith(".sql"))
      .sort();

    for (const filename of files) {
      const existing = await sql<{ filename: string }>`
        SELECT filename FROM schema_migrations WHERE filename = ${filename}
      `.execute(runtime.db);

      if (existing.rows.length > 0) {
        console.log(`[migrate] Skipping already applied: ${filename}`);
        continue;
      }

      const fullPath = path.join(MIGRATIONS_DIR, filename);
      const migrationSql = await readFile(fullPath, "utf-8");

      console.log(`[migrate] Applying ${filename}...`);
      await runtime.execRawSql(`BEGIN;\n${migrationSql}\nCOMMIT;`);
      await sql`
        INSERT INTO schema_migrations (filename) VALUES (${filename})
      `.execute(runtime.db);
      console.log(`[migrate] Applied ${filename}`);
    }

    console.log("[migrate] All Star Schema migrations are up to date.");
  } finally {
    await runtime.close();
  }
}

runMigrations().catch((err) => {
  console.error("[migrate] Migration failed:", err);
  process.exit(1);
});
