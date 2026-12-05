import postgres from "postgres";

/**
 * Single PostgreSQL connection pool per server process (reused across hot reloads in development).
 * DATABASE_URL points at the hospital's own database (on-premise) or the hosted database (cloud).
 */
type Sql = postgres.Sql<Record<string, never>>;

const globalForDb = globalThis as unknown as { __overcareSql?: Sql };

export function sql(): Sql {
  if (!globalForDb.__overcareSql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and start the database.");
    // Serverless (Vercel): each function instance keeps only a couple of connections and goes through the provider's
    // pooler (Neon/Supabase "-pooler" URL, PgBouncer transaction mode), which does not support prepared statements.
    const serverless = Boolean(process.env.VERCEL);
    const pooled = /-pooler\.|pgbouncer=true|:6543\//.test(url);
    globalForDb.__overcareSql = postgres(url, {
      max: Number(process.env.DB_POOL_SIZE ?? (serverless ? 3 : 10)),
      idle_timeout: serverless ? 10 : 30,
      connect_timeout: 15,
      onnotice: () => {},
      prepare: !pooled,
      ssl: process.env.DATABASE_SSL === "true" || /sslmode=require/.test(url) ? "require" : undefined,
    });
  }
  return globalForDb.__overcareSql;
}

export async function closeDb(): Promise<void> {
  await globalForDb.__overcareSql?.end({ timeout: 5 });
  globalForDb.__overcareSql = undefined;
}
