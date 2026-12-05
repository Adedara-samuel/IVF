/**
 * Applies the SQL files in db/migrations in name order, each once (tracked in schema_migrations).
 * Usage: pnpm db:migrate
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { closeDb, sql } from "@/server/db";

export async function migrate(log = console.log): Promise<void> {
  const db = sql();
  await db`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
  const dir = join(process.cwd(), "db", "migrations");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const done = new Set((await db<{ name: string }[]>`SELECT name FROM schema_migrations`).map((r) => r.name));
  for (const file of files) {
    if (done.has(file)) continue;
    const body = readFileSync(join(dir, file), "utf8");
    await db.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`INSERT INTO schema_migrations (name) VALUES (${file})`;
    });
    log(`applied ${file}`);
  }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/migrate.ts")) {
  migrate()
    .then(() => console.log("migrations up to date"))
    .catch((e: unknown) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => closeDb());
}
