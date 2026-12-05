/**
 * Moves the seeded activity forward so it stays current: every date in records created by the seed is shifted by
 * the number of days since the last seed/roll-forward (today's waiting room, cycles in progress, appointments…).
 * Records created or edited by staff are never touched.
 *
 * Usage: pnpm db:roll-forward        (safe to run daily, e.g. from cron at 00:30 Africa/Lagos)
 */
import { PLATFORM_KEY } from "@/lib/sync/registry";
import { closeDb, sql } from "@/server/db";

const DAY = 86_400_000;
const DATE_TIME = /^(\d{4}-\d{2}-\d{2})(T[\d:.]+(?:Z|[+-]\d{2}:\d{2}))?$/;

function shiftValue(v: unknown, days: number): unknown {
  if (typeof v === "string") {
    const m = DATE_TIME.exec(v);
    if (!m) return v;
    if (m[2]) return new Date(Date.parse(v) + days * DAY).toISOString();
    return new Date(Date.parse(`${m[1]}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
  }
  if (Array.isArray(v)) return v.map((x) => shiftValue(x, days));
  if (v && typeof v === "object")
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shiftValue(x, days)]));
  return v;
}

async function main(): Promise<void> {
  const db = sql();
  const hospitals = await db<{ slug: string; seeded_at: Date }[]>`SELECT slug, seeded_at FROM hospitals WHERE seeded_at IS NOT NULL`;
  const today = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  for (const h of hospitals) {
    const from = Date.parse(`${h.seeded_at.toISOString().slice(0, 10)}T00:00:00Z`);
    const days = Math.round((today - from) / DAY);
    if (days <= 0) {
      console.log(`${h.slug}: up to date`);
      continue;
    }
    const keys = h.slug === hospitals[0]?.slug ? [h.slug, PLATFORM_KEY] : [h.slug];
    let n = 0;
    await db.begin(async (tx) => {
      for (const key of keys) {
        const rows = await tx<{ store: string; collection: string; id: string; data: unknown }[]>`
          SELECT store, collection, id, data FROM records WHERE hospital = ${key} AND updated_by = 'seed' AND NOT deleted`;
        for (let i = 0; i < rows.length; i += 1000) {
          const chunk = rows.slice(i, i + 1000).map((r) => ({
            hospital: key,
            store: r.store,
            collection: r.collection,
            id: r.id,
            data: shiftValue(r.data, days),
          }));
          await tx`
            UPDATE records AS r SET data = c.data::jsonb, updated_at = now(), rev = nextval('record_rev_seq')
            FROM (SELECT * FROM jsonb_to_recordset(${tx.json(chunk as never)})
                  AS x(hospital text, store text, collection text, id text, data jsonb)) AS c
            WHERE r.hospital = c.hospital AND r.store = c.store AND r.collection = c.collection AND r.id = c.id
              AND r.updated_by = 'seed'`;
          n += chunk.length;
        }
      }
      await tx`UPDATE hospitals SET seeded_at = seeded_at + make_interval(days => ${days}) WHERE slug = ${h.slug}`;
    });
    console.log(`${h.slug}: moved ${n.toLocaleString()} seeded records forward ${days} day(s)`);
  }
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
