/**
 * Checks every stored record against the app's schemas and prints a per-hospital summary
 * (patients, treatment files per year, revenue per year). Usage: pnpm db:verify
 */
import { SYNCED_STORES, PLATFORM_KEY } from "@/lib/sync/registry";
import { closeDb, sql } from "@/server/db";

async function main(): Promise<void> {
  const db = sql();
  let invalid = 0;
  for (const [store, def] of Object.entries(SYNCED_STORES)) {
    for (const [collection, schema] of Object.entries(def.collections)) {
      const rows = await db<{ hospital: string; id: string; data: unknown }[]>`
        SELECT hospital, id, data FROM records WHERE store = ${store} AND collection = ${collection} AND NOT deleted`;
      for (const r of rows) {
        const res = schema.safeParse(r.data);
        if (!res.success) {
          invalid += 1;
          if (invalid <= 15) {
            const i = res.error.issues[0];
            console.log(`INVALID ${r.hospital} ${store}.${collection} ${r.id}: ${i?.path.join(".")} ${i?.message}`);
          }
        }
      }
    }
  }
  console.log(invalid === 0 ? "all records valid" : `${invalid} invalid records`);

  const summary = await db`
    SELECT hospital,
      count(*) FILTER (WHERE store = 'persons') AS persons,
      count(*) FILTER (WHERE store = 'episodes') AS episodes,
      count(*) FILTER (WHERE store = 'cycles') AS cycles,
      count(*) FILTER (WHERE collection = 'payments') AS payments
    FROM records WHERE hospital <> ${PLATFORM_KEY} AND NOT deleted GROUP BY hospital ORDER BY hospital`;
  console.table(summary);
  const perYear = await db`
    SELECT hospital, left(data->>'openedAt', 4) AS year, count(*)::int AS files
    FROM records WHERE store = 'episodes' AND NOT deleted GROUP BY 1, 2 ORDER BY 1, 2`;
  console.table(perYear);
  const revenue = await db`
    SELECT hospital, left(data->>'at', 4) AS year, to_char(sum((data->>'amount')::numeric), 'FM999,999,999,999') AS naira
    FROM records WHERE collection = 'payments' AND NOT deleted GROUP BY 1, 2 ORDER BY 1, 2`;
  console.table(revenue);
  const outcomes = await db`
    SELECT hospital, data->>'outcome' AS outcome, count(*)::int AS cycles
    FROM records WHERE store = 'cycles' AND NOT deleted GROUP BY 1, 2 ORDER BY 1, 3 DESC`;
  console.table(outcomes);
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
