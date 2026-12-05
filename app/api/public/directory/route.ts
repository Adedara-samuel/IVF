import type { NextRequest } from "next/server";
import { allTenants, customPasswordIds, publicTenant } from "@/server/auth";
import { SERVER_CONFIG } from "@/server/config";
import { sql } from "@/server/db";
import { handle } from "@/server/http";
import type { Staff } from "@/lib/schemas/admin";

/**
 * Public data the sign-in page needs before anyone is signed in: every hospital's branding and subscription
 * state, and (demo mode only) the quick-pick list of users for the requested hospital.
 */
export const GET = handle(async (req: NextRequest) => {
  const slug = req.nextUrl.searchParams.get("hospital") ?? "";
  const tenants = (await allTenants()).map(publicTenant);
  let users: Pick<Staff, "id" | "name" | "role" | "email" | "active" | "branchId" | "phone">[] = [];
  let customPasswords: string[] = [];
  if (SERVER_CONFIG.demoMode && tenants.some((t) => t.slug === slug)) {
    const rows = await sql()<{ data: Staff }[]>`
      SELECT data FROM records
      WHERE hospital = ${slug} AND store = 'staff' AND collection = 'staff' AND NOT deleted ORDER BY ord`;
    users = rows.map(({ data: s }) => ({
      id: s.id,
      name: s.name,
      role: s.role,
      email: s.email,
      active: s.active,
      branchId: s.branchId,
      phone: s.phone,
    }));
    customPasswords = await customPasswordIds(slug);
  }
  return {
    tenants,
    users,
    customPasswords,
    demo: SERVER_CONFIG.demoMode ? { password: SERVER_CONFIG.demoPassword, code: SERVER_CONFIG.twoFactorCode } : null,
  };
});
