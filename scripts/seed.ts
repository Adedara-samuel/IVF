/**
 * Creates the platform (hospitals, subscriptions, support tickets, super admin) and fills each hospital with its
 * patients, treatment history, billing and staff activity from its go-live date until today.
 *
 * Usage:
 *   pnpm db:seed                 # everything (replaces existing data)
 *   pnpm db:seed --only=medicare # one hospital
 *   pnpm db:seed --if-empty      # only when the database has no hospitals yet (used by the Docker entrypoint)
 */
import { seedInvoicesFor, seedPlatformAuditFor, seedTenantsFor, seedTicketsFor } from "@/lib/seed/platform";
import { DEFAULT_GATEWAY_FEES } from "@/lib/wallet/fees";
import { SERVER_CONFIG } from "@/server/config";
import { closeDb, sql } from "@/server/db";
import { hashPassword } from "@/server/passwords";
import { seedKnownHospital, writePlatform } from "@/server/provision";
import { migrate } from "./migrate";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const only = args.find((a) => a.startsWith("--only="))?.slice(7);
  await migrate();
  if (args.includes("--if-empty")) {
    const [row] = await sql()<{ n: number }[]>`SELECT count(*)::int AS n FROM hospitals`;
    if ((row?.n ?? 0) > 0) {
      console.log("database already seeded — skipping");
      return;
    }
  }

  const tenants = seedTenantsFor();
  if (!only) {
    await writePlatform({
      tenants,
      invoices: seedInvoicesFor(tenants),
      tickets: seedTicketsFor(),
      audit: seedPlatformAuditFor(),
      gatewayFees: { ...DEFAULT_GATEWAY_FEES },
    });
    const hash = await hashPassword(SERVER_CONFIG.superAdminPassword);
    await sql()`
      INSERT INTO platform_users (email, name, password_hash)
      VALUES (${SERVER_CONFIG.superAdminEmail}, 'Platform Admin', ${hash})
      ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash`;
    console.log(`platform: ${tenants.length} hospitals, super admin ${SERVER_CONFIG.superAdminEmail}`);
  }

  for (const tenant of tenants) {
    if (only && tenant.slug !== only) continue;
    const started = Date.now();
    const n = await seedKnownHospital(tenant);
    console.log(`${tenant.name}: ${n.toLocaleString()} records (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  }
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
