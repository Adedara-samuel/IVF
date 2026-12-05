import type postgres from "postgres";
import { APP_CONFIG } from "@/lib/config";
import type { Tenant } from "@/lib/schemas/platform";
import { composeHospitalSeed, provisionSeed } from "@/lib/seed/compose";
import { hospitalProfile } from "@/lib/seed/hospitals";
import type { SeedData } from "@/lib/seed/types";
import { PLATFORM_KEY } from "@/lib/sync/registry";
import { sql } from "@/server/db";

type Db = postgres.Sql | postgres.TransactionSql;

/** Where each part of the seed lives: [store, collection]. */
export const SEED_TARGETS: Record<Exclude<keyof SeedData, "anchor">, [string, string]> = {
  audit: ["audit", "events"],
  persons: ["persons", "persons"],
  staff: ["staff", "staff"],
  episodes: ["episodes", "episodes"],
  cycles: ["cycles", "cycles"],
  notes: ["clinical", "notes"],
  stimulation: ["clinical", "stimulation"],
  vitals: ["clinical", "vitals"],
  histories: ["clinical", "histories"],
  documents: ["clinical", "documents"],
  procedures: ["procedures", "procedures"],
  embryos: ["embryology", "embryos"],
  storage: ["embryology", "storage"],
  cultureLogs: ["embryology", "cultureLogs"],
  custody: ["embryology", "custody"],
  orders: ["orders", "orders"],
  batches: ["orders", "batches"],
  movements: ["orders", "movements"],
  charges: ["billing", "charges"],
  payments: ["billing", "payments"],
  refunds: ["billing", "refunds"],
  claims: ["billing", "claims"],
  donors: ["programme", "donors"],
  surrogates: ["programme", "surrogates"],
  counselling: ["counselling", "records"],
  consents: ["consents", "consents"],
  requests: ["requests", "requests"],
  notifications: ["notifications", "notifications"],
  waiting: ["waiting", "entries"],
  wallets: ["wallet", "wallets"],
  ledger: ["wallet", "entries"],
  settlements: ["wallet", "settlements"],
  walletMessages: ["wallet", "messages"],
};

/** Insert many records in insertion order (which becomes the display order). */
export async function insertRecords(
  db: Db,
  hospital: string,
  store: string,
  collection: string,
  records: { id: string }[],
  actor = "seed",
): Promise<void> {
  for (let i = 0; i < records.length; i += 1000) {
    const rows = records.slice(i, i + 1000).map((r) => ({
      hospital,
      store,
      collection,
      id: r.id,
      data: r as unknown,
      updated_by: actor,
    }));
    await db`
      INSERT INTO records ${db(rows as never, "hospital", "store", "collection", "id", "data", "updated_by")}
      ON CONFLICT (hospital, store, collection, id) DO UPDATE
        SET data = EXCLUDED.data, deleted = false, updated_at = now(), rev = nextval('record_rev_seq')`;
  }
}

async function writeMeta(db: Db, hospital: string, store: string, data: unknown): Promise<void> {
  await db`
    INSERT INTO store_meta (hospital, store, data, updated_by)
    VALUES (${hospital}, ${store}, ${db.json(data as never)}, 'seed')
    ON CONFLICT (hospital, store) DO UPDATE SET data = EXCLUDED.data, updated_at = now(), rev = nextval('record_rev_seq')`;
}

/** Account names and SMS text carry the hospital's own name. */
function brandSeed(seed: SeedData, tenant: Pick<Tenant, "name">): SeedData {
  const upper = tenant.name.toUpperCase().replace(/[^A-Z0-9 &]/g, "");
  seed.wallets.forEach((w) => {
    if (w.virtualAccount)
      w.virtualAccount.accountName = w.virtualAccount.accountName.replace(/^OVERCARE IVF/, upper).slice(0, 40);
  });
  seed.walletMessages.forEach((m) => {
    m.body = m.body.replace(/^Overcare IVF/, tenant.name);
  });
  return seed;
}

/** Replace everything a hospital has with the given seed (inside one transaction). */
export async function writeHospitalSeed(tenant: Tenant, seed: SeedData): Promise<number> {
  const slug = tenant.slug;
  const profile = hospitalProfile(slug);
  const branded = brandSeed(seed, tenant);
  let count = 0;
  await sql().begin(async (tx) => {
    await tx`DELETE FROM records WHERE hospital = ${slug}`;
    await tx`DELETE FROM store_meta WHERE hospital = ${slug}`;
    await tx`DELETE FROM credentials WHERE hospital = ${slug}`;
    await tx`DELETE FROM sessions WHERE hospital = ${slug}`;
    for (const [key, [store, collection]] of Object.entries(SEED_TARGETS)) {
      const records = branded[key as keyof typeof SEED_TARGETS] as { id: string }[];
      await insertRecords(tx, slug, store, collection, records);
      count += records.length;
    }
    await writeMeta(tx, slug, "settings", {
      clinic: {
        clinicName: tenant.name,
        currencySymbol: APP_CONFIG.currencySymbol,
        receiptPrefix: "RCP",
        ivfPrefix: `IVF-${branded.anchor.slice(0, 4)}`,
      },
      branches: [
        profile
          ? { id: "BR-01", ...profile.branch }
          : { id: "BR-01", name: `${tenant.name}, ${tenant.city}`, short: tenant.city, address: tenant.address },
      ],
    });
    await tx`
      INSERT INTO hospitals (slug, name, seeded_at) VALUES (${slug}, ${tenant.name}, now())
      ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, seeded_at = now()`;
  });
  return count;
}

/** Seed one of the known hospitals (RHV, Medicare, Lagoon) with years of history. */
export async function seedKnownHospital(tenant: Tenant, anchor = new Date()): Promise<number> {
  return writeHospitalSeed(tenant, composeHospitalSeed(tenant.slug, anchor));
}

/** A hospital onboarded from the platform console: empty register or sample data. */
export async function provisionNewHospital(tenant: Tenant): Promise<number> {
  return writeHospitalSeed(tenant, provisionSeed(tenant.dataMode, tenant.admin));
}

/** Reset a hospital to its starting data (demo reset). */
export async function resetHospital(tenant: Tenant): Promise<number> {
  return hospitalProfile(tenant.slug) ? seedKnownHospital(tenant) : provisionNewHospital(tenant);
}

export async function writePlatform(data: {
  tenants: Tenant[];
  invoices: { id: string }[];
  tickets: { id: string }[];
  audit: { id: string }[];
  gatewayFees: unknown;
}): Promise<void> {
  await sql().begin(async (tx) => {
    await tx`DELETE FROM records WHERE hospital = ${PLATFORM_KEY}`;
    await insertRecords(tx, PLATFORM_KEY, "platform", "tenants", data.tenants);
    await insertRecords(tx, PLATFORM_KEY, "platform", "invoices", data.invoices);
    await insertRecords(tx, PLATFORM_KEY, "platform", "tickets", data.tickets);
    await insertRecords(tx, PLATFORM_KEY, "platform", "audit", data.audit);
    await writeMeta(tx, PLATFORM_KEY, "platform", { gatewayFees: data.gatewayFees });
  });
}
