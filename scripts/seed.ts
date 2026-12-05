/**
 * Creates the platform (hospitals, subscriptions, support tickets, super admin) and fills each hospital with its
 * patients, treatment history, billing and staff activity from its go-live date until today.
 *
 * Usage:
 *   pnpm db:seed                 # everything (replaces existing data)
 *   pnpm db:seed --only=medicare # one hospital
 *   pnpm db:seed --if-empty      # only when the database has no hospitals yet (used by the Docker entrypoint)
 */
import { writeFileSync } from "node:fs";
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

  const staffOf = (hospital: string) => sql()<{ id: string; name: string; role: string; email: string }[]>`
    SELECT id, data->>'name' AS name, data->>'role' AS role, data->>'email' AS email FROM records
    WHERE hospital = ${hospital} AND store = 'staff' AND collection = 'staff' AND NOT deleted ORDER BY ord`;
  const initial = SERVER_CONFIG.staffInitialPassword;
  const initialHash = await hashPassword(initial);
  for (const tenant of tenants) {
    if (only && tenant.slug !== only) continue;
    const started = Date.now();
    const n = await seedKnownHospital(tenant);
    // every staff member gets the initial password (same salted hash; each user changes it on first sign-in)
    const staff = await staffOf(tenant.slug);
    await sql()`
      INSERT INTO credentials ${sql()(
        staff.map((s) => ({ hospital: tenant.slug, staff_id: s.id, password_hash: initialHash, must_change: true })),
        "hospital",
        "staff_id",
        "password_hash",
        "must_change",
      )}
      ON CONFLICT (hospital, staff_id) DO UPDATE
        SET password_hash = EXCLUDED.password_hash, must_change = true, changed_at = now()`;
    console.log(`${tenant.name}: ${n.toLocaleString()} records (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  }

  // the account list always covers every hospital, even after a partial (--only) reseed
  const accounts: string[] = [
    "Overcare IVF — seeded accounts (keep private; ask every user to change their password after first sign-in)",
    "",
    `Platform console: ${SERVER_CONFIG.superAdminEmail} / ${SERVER_CONFIG.superAdminPassword}`,
    `Initial password for every staff account: ${initial} (until the user changes it)`,
    "",
  ];
  for (const tenant of tenants) {
    accounts.push(`${tenant.name} — sign in at /h/${tenant.slug}`);
    (await staffOf(tenant.slug)).forEach((s) => accounts.push(`  ${s.role.padEnd(13)} ${s.name.padEnd(26)} ${s.email}`));
    accounts.push("");
  }
  writeFileSync("seed-accounts.local.txt", accounts.join("\n"), "utf8");
  console.log("account list written to seed-accounts.local.txt");
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
