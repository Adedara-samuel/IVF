import { setStaffPassword, temporaryPassword } from "@/server/auth";
import { tenantRecord } from "@/server/data";
import { sql } from "@/server/db";
import { body, handle } from "@/server/http";
import { provisionNewHospital } from "@/server/provision";
import { HttpError, requireSession } from "@/server/session";

/**
 * Platform owner: create the database side of a newly onboarded hospital (its first records and the admin's
 * sign-in). The hospital's profile itself is saved by the platform console's normal sync before this is called.
 * Returns the admin's one-time password, shown once in the console.
 */
export const POST = handle(async (req: Request) => {
  const session = await requireSession();
  if (session.kind !== "platform") throw new HttpError(403, "Platform access only");
  const { slug } = await body<{ slug?: string }>(req);
  const tenant = await tenantRecord(String(slug ?? ""));
  if (!tenant) throw new HttpError(404, "Save the hospital first, then provision it.");
  const [existing] = await sql()<{ n: number }[]>`SELECT count(*)::int AS n FROM hospitals WHERE slug = ${tenant.slug}`;
  if ((existing?.n ?? 0) > 0) throw new HttpError(409, "This hospital is already set up.");
  await provisionNewHospital(tenant);
  const [admin] = await sql()<{ id: string }[]>`
    SELECT id FROM records WHERE hospital = ${tenant.slug} AND store = 'staff' AND collection = 'staff'
      AND lower(data->>'email') = ${tenant.admin.email.toLowerCase()}`;
  if (!admin) throw new HttpError(500, "Admin account was not created");
  const password = temporaryPassword();
  await setStaffPassword(tenant.slug, admin.id, password);
  return { ok: true, adminEmail: tenant.admin.email, temporaryPassword: password };
});
