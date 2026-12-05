import type { Tenant } from "@/lib/schemas/platform";
import { effectiveStatus } from "@/lib/platform/subscription";
import { isSyncedStore, PLATFORM_KEY, SYNCED_STORES, type RemoteChange, type StorePatch } from "@/lib/sync/registry";
import { todayIso } from "@/lib/utils/dates";
import { sql } from "@/server/db";
import { HttpError, type Session } from "@/server/session";

type Row = Record<string, unknown>;

/** Tenant fields only the platform (super admin) may change. */
const PLATFORM_ONLY_TENANT_FIELDS = [
  "id",
  "slug",
  "plan",
  "feePercent",
  "feeCap",
  "aiEnabled",
  "suspended",
  "suspendReason",
  "subaccountCode",
  "dataMode",
  "createdAt",
] as const;

/** Stores that may still be written while a hospital is read-only or suspended. */
const ALWAYS_WRITABLE = new Set(["audit", "notifications", "platform"]);

function hospitalKey(session: Session, store: string): string {
  if (store === "platform") return PLATFORM_KEY;
  if (session.kind !== "staff" || !session.hospital) throw new HttpError(403, "Hospital data needs a hospital sign-in.");
  return session.hospital;
}

/** Platform rows a hospital user may see: their own hospital's profile, invoices, tickets and log. */
function platformRowVisible(session: Session, collection: string, data: Row): boolean {
  if (session.kind === "platform") return true;
  const slug = collection === "tenants" ? data.slug : data.tenantSlug;
  return slug === session.hospital;
}

export async function tenantRecord(slug: string): Promise<Tenant | null> {
  const rows = await sql()<{ data: Tenant }[]>`
    SELECT data FROM records
    WHERE hospital = ${PLATFORM_KEY} AND store = 'platform' AND collection = 'tenants' AND NOT deleted
      AND data->>'slug' = ${slug}`;
  return rows[0]?.data ?? null;
}

/** Full state of one store for the signed-in user, or null when nothing is saved yet. */
export async function loadStore(
  session: Session,
  store: string,
): Promise<{ state: Row | null; cursor: number }> {
  if (!isSyncedStore(store)) throw new HttpError(404, "Unknown store");
  const def = SYNCED_STORES[store];
  const hospital = hospitalKey(session, store);
  const db = sql();
  const [rows, meta, clock] = await Promise.all([
    db<{ collection: string; data: Row }[]>`
      SELECT collection, data FROM records
      WHERE hospital = ${hospital} AND store = ${store} AND NOT deleted
      ORDER BY ord`,
    db<{ data: Row }[]>`SELECT data FROM store_meta WHERE hospital = ${hospital} AND store = ${store}`,
    db<{ now: Date }[]>`SELECT now() AS now`,
  ]);
  const cursor = clock[0]?.now.getTime() ?? Date.now();
  if (rows.length === 0 && meta.length === 0) return { state: null, cursor };
  const state: Row = { ...(store === "platform" && session.kind !== "platform" ? {} : (meta[0]?.data ?? {})) };
  if (store === "platform" && session.kind !== "platform") state.gatewayFees = meta[0]?.data.gatewayFees;
  Object.keys(def.collections).forEach((c) => (state[c] = []));
  for (const r of rows) {
    if (store === "platform" && !platformRowVisible(session, r.collection, r.data)) continue;
    (state[r.collection] as Row[] | undefined)?.push(r.data);
  }
  return { state, cursor };
}

/** Validates and applies one batch of changes from a client. */
export async function applyPatch(session: Session, patch: StorePatch): Promise<void> {
  const { store } = patch;
  if (!isSyncedStore(store)) throw new HttpError(404, "Unknown store");
  const def = SYNCED_STORES[store];
  const hospital = hospitalKey(session, store);
  const actor = session.staffId ?? session.email;

  if (session.kind === "staff") {
    if (def.writers && !def.writers.includes(session.role ?? ""))
      throw new HttpError(403, "Your role cannot change this information.");
    if (!ALWAYS_WRITABLE.has(store) && session.hospital) {
      const tenant = await tenantRecord(session.hospital);
      const status = tenant ? effectiveStatus(tenant, todayIso()) : "active";
      if (status === "read-only" || status === "suspended")
        throw new HttpError(423, "This hospital is read-only until its subscription is renewed.");
    }
  }

  // validate every record before writing anything
  const upserts: { collection: string; id: string; data: Row }[] = [];
  for (const u of patch.upserts) {
    const schema = def.collections[u.collection];
    if (!schema) throw new HttpError(400, `Unknown collection ${store}.${u.collection}`);
    const parsed = schema.safeParse(u.record);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new HttpError(422, `Invalid ${u.collection} record: ${issue?.path.join(".")} ${issue?.message ?? ""}`);
    }
    const data = parsed.data as Row;
    const id = String(data.id ?? "");
    if (!id) throw new HttpError(422, `A ${u.collection} record has no id`);
    upserts.push({ collection: u.collection, id, data });
  }

  const db = sql();
  if (store === "platform" && session.kind === "staff") {
    for (const u of upserts) {
      if (!platformRowVisible(session, u.collection, u.data))
        throw new HttpError(403, "You can only change your own hospital's subscription and tickets.");
      if (u.collection === "tenants") {
        const current = await tenantRecord(session.hospital ?? "");
        if (!current) throw new HttpError(404, "Hospital not found");
        PLATFORM_ONLY_TENANT_FIELDS.forEach((f) => {
          (u.data as Row)[f] = (current as unknown as Row)[f];
        });
      }
    }
    if (patch.deletes.length > 0) throw new HttpError(403, "Hospitals cannot delete platform records.");
    patch.meta = undefined;
  }

  await db.begin(async (tx) => {
    if (upserts.length > 0) {
      const values = upserts.map((u) => ({
        hospital,
        store,
        collection: u.collection,
        id: u.id,
        data: u.data,
        updated_by: actor,
      }));
      for (let i = 0; i < values.length; i += 500) {
        const chunk = values.slice(i, i + 500);
        await tx`
          INSERT INTO records ${tx(chunk as never, "hospital", "store", "collection", "id", "data", "updated_by")}
          ON CONFLICT (hospital, store, collection, id) DO UPDATE
            SET data = EXCLUDED.data, deleted = false, updated_at = now(),
                updated_by = EXCLUDED.updated_by, rev = nextval('record_rev_seq')`;
      }
    }
    for (const d of patch.deletes) {
      await tx`
        UPDATE records SET deleted = true, updated_at = now(), updated_by = ${actor}, rev = nextval('record_rev_seq')
        WHERE hospital = ${hospital} AND store = ${store} AND collection = ${d.collection} AND id = ${d.id}`;
    }
    if (patch.meta) {
      const meta = { ...patch.meta };
      def.local?.forEach((f) => delete meta[f]);
      await tx`
        INSERT INTO store_meta (hospital, store, data, updated_by)
        VALUES (${hospital}, ${store}, ${tx.json(meta as never)}, ${actor})
        ON CONFLICT (hospital, store) DO UPDATE
          SET data = EXCLUDED.data, updated_at = now(), updated_by = EXCLUDED.updated_by,
              rev = nextval('record_rev_seq')`;
    }
    const log = [
      ...upserts.map((u) => ({ hospital, store, collection: u.collection, record_id: u.id, op: "upsert", actor })),
      ...patch.deletes.map((d) => ({ hospital, store, collection: d.collection, record_id: d.id, op: "delete", actor })),
      ...(patch.meta ? [{ hospital, store, collection: null, record_id: null, op: "meta", actor }] : []),
    ];
    for (let i = 0; i < log.length; i += 500)
      await tx`INSERT INTO change_log ${tx(log.slice(i, i + 500) as never, "hospital", "store", "collection", "record_id", "op", "actor")}`;
  });
}

/** Records changed by anyone since `cursor` (ms). Applying a change twice is harmless, so windows overlap. */
export async function changesSince(
  session: Session,
  cursor: number,
  overlap = true,
): Promise<{ changes: RemoteChange[]; cursor: number; more: boolean }> {
  const db = sql();
  const since = new Date(Math.max(0, overlap ? cursor - 15_000 : cursor));
  const hospitals = session.kind === "platform" ? [PLATFORM_KEY] : [session.hospital ?? "", PLATFORM_KEY];
  const LIMIT = 5000;
  const [rows, metas, clock] = await Promise.all([
    db<{ store: string; collection: string; id: string; data: Row; deleted: boolean; updated_at: Date }[]>`
      SELECT store, collection, id, data, deleted, updated_at FROM records
      WHERE hospital IN ${db(hospitals)} AND updated_at >= ${since}
      ORDER BY updated_at LIMIT ${LIMIT}`,
    db<{ hospital: string; store: string; data: Row }[]>`
      SELECT hospital, store, data FROM store_meta WHERE hospital IN ${db(hospitals)} AND updated_at >= ${since}`,
    db<{ now: Date }[]>`SELECT now() AS now`,
  ]);
  const changes: RemoteChange[] = [];
  for (const r of rows) {
    if (r.store === "platform" && !platformRowVisible(session, r.collection, r.data)) continue;
    changes.push({ store: r.store, collection: r.collection, id: r.id, data: r.data, deleted: r.deleted });
  }
  for (const m of metas) {
    if (m.store === "platform" && session.kind !== "platform") continue;
    changes.push({ store: m.store, collection: null, id: null, data: m.data, deleted: false });
  }
  const more = rows.length === LIMIT;
  const next = more ? (rows[rows.length - 1]?.updated_at.getTime() ?? cursor) : (clock[0]?.now.getTime() ?? Date.now());
  return { changes, cursor: next, more };
}
