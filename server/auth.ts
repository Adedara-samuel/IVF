import { randomBytes } from "node:crypto";
import { TWO_FACTOR_ROLES } from "@/lib/permissions";
import type { Staff } from "@/lib/schemas/admin";
import type { Tenant } from "@/lib/schemas/platform";
import { effectiveStatus } from "@/lib/platform/subscription";
import { PLATFORM_KEY } from "@/lib/sync/registry";
import { todayIso } from "@/lib/utils/dates";
import { SERVER_CONFIG } from "@/server/config";
import { tenantRecord } from "@/server/data";
import { sql } from "@/server/db";
import { hashPassword, verifyPasswordHash } from "@/server/passwords";
import { createSession, HttpError, markVerified, type Session } from "@/server/session";

export const PASSWORD_POLICY = [
  { test: (v: string) => v.length >= 8 && v.length <= 64, message: "Use 8–64 characters" },
  { test: (v: string) => /[A-Z]/.test(v), message: "Include an uppercase letter" },
  { test: (v: string) => /[a-z]/.test(v), message: "Include a lowercase letter" },
  { test: (v: string) => /\d/.test(v), message: "Include a number" },
  { test: (v: string) => /[^A-Za-z0-9]/.test(v), message: "Include a symbol" },
];

async function staffByEmail(hospital: string, email: string): Promise<Staff | null> {
  const rows = await sql()<{ data: Staff }[]>`
    SELECT data FROM records
    WHERE hospital = ${hospital} AND store = 'staff' AND collection = 'staff' AND NOT deleted
      AND lower(data->>'email') = ${email.trim().toLowerCase()}`;
  return rows[0]?.data ?? null;
}

export async function staffById(hospital: string, id: string): Promise<Staff | null> {
  const rows = await sql()<{ data: Staff }[]>`
    SELECT data FROM records
    WHERE hospital = ${hospital} AND store = 'staff' AND collection = 'staff' AND id = ${id} AND NOT deleted`;
  return rows[0]?.data ?? null;
}

async function checkStaffPassword(hospital: string, staffId: string, password: string): Promise<boolean> {
  const rows = await sql()<{ password_hash: string }[]>`
    SELECT password_hash FROM credentials WHERE hospital = ${hospital} AND staff_id = ${staffId}`;
  const stored = rows[0]?.password_hash;
  if (stored) return verifyPasswordHash(password, stored);
  return SERVER_CONFIG.demoMode && password === SERVER_CONFIG.demoPassword;
}

export type LoginResult =
  | { status: "ok"; kind: "staff" | "platform"; hospital?: string }
  | { status: "verify"; name: string; hospital: string };

const INVALID = "Email or password is incorrect.";

export async function login(requestedHospital: string, email: string, password: string): Promise<LoginResult> {
  let hospital = requestedHospital;
  const normalized = email.trim().toLowerCase();

  // platform owner
  const admins = await sql()<{ name: string; password_hash: string }[]>`
    SELECT name, password_hash FROM platform_users WHERE email = ${normalized}`;
  if (admins[0]) {
    if (!(await verifyPasswordHash(password, admins[0].password_hash))) throw new HttpError(401, INVALID);
    await createSession({
      kind: "platform",
      hospital: null,
      staffId: null,
      email: normalized,
      role: "super-admin",
      verified: true,
    });
    return { status: "ok", kind: "platform" };
  }

  // staff sign in with their work email; the hospital is the one on the link, or the one that email belongs to
  let member = hospital ? await staffByEmail(hospital, normalized) : null;
  if (!member) {
    const found = await sql()<{ hospital: string; data: Staff }[]>`
      SELECT hospital, data FROM records
      WHERE store = 'staff' AND collection = 'staff' AND NOT deleted AND hospital <> ${PLATFORM_KEY}
        AND lower(data->>'email') = ${normalized}`;
    if (found.length === 1 && found[0]) {
      hospital = found[0].hospital;
      member = found[0].data;
    }
  }
  const tenant = await tenantRecord(hospital);
  if (!tenant) throw new HttpError(401, INVALID);
  const key = `${hospital}:${normalized}`;
  if (lockedOut(key))
    throw new HttpError(429, "Too many failed attempts. Wait 15 minutes or ask an administrator to reset your password.");
  if (!member || !(await checkStaffPassword(hospital, member.id, password))) {
    noteFailure(key);
    await recordAudit(hospital, "access-denied", "session", `Failed sign-in attempt for ${normalized}`);
    throw new HttpError(401, INVALID);
  }
  failures.delete(key);
  if (!member.active) throw new HttpError(403, "This account has been deactivated. Ask an administrator to reactivate it.");
  if (effectiveStatus(tenant, todayIso()) === "suspended" && member.role !== "admin")
    throw new HttpError(
      403,
      `${tenant.name} is suspended. Only the hospital administrator can sign in to renew or contact support.`,
    );
  const needsCode = SERVER_CONFIG.twoFactorCode !== "" && TWO_FACTOR_ROLES.includes(member.role);
  await createSession({
    kind: "staff",
    hospital,
    staffId: member.id,
    email: member.email,
    role: member.role,
    verified: !needsCode,
  });
  return needsCode ? { status: "verify", name: member.name, hospital } : { status: "ok", kind: "staff", hospital };
}

export async function verifyCode(session: Session | null, code: string): Promise<void> {
  if (!session) throw new HttpError(401, "Your sign-in has expired. Start again.");
  if (code.trim() !== SERVER_CONFIG.twoFactorCode) throw new HttpError(401, "That code is not correct.");
  await markVerified(session.tokenHash);
}

export async function changePassword(session: Session, next: string): Promise<void> {
  if (session.kind !== "staff" || !session.hospital || !session.staffId)
    throw new HttpError(400, "Platform passwords are changed by the server administrator.");
  const failed = PASSWORD_POLICY.find((r) => !r.test(next));
  if (failed) throw new HttpError(422, failed.message);
  if (await checkStaffPassword(session.hospital, session.staffId, next))
    throw new HttpError(422, "Choose a password different from your current one");
  await setStaffPassword(session.hospital, session.staffId, next, false);
}

/** Gives a staff member a new one-time password (shown once to the administrator who reset it). */
export async function resetPassword(session: Session, staffId: string): Promise<string> {
  if (session.kind !== "staff" || !session.hospital || !["admin", "hr"].includes(session.role ?? ""))
    throw new HttpError(403, "Only an administrator can reset passwords.");
  const member = await staffById(session.hospital, staffId);
  if (!member) throw new HttpError(404, "Staff member not found");
  const temp = temporaryPassword();
  await setStaffPassword(session.hospital, staffId, temp);
  failures.delete(`${session.hospital}:${member.email.toLowerCase()}`);
  return temp;
}

/** `mustChange`: the password was issued by someone else (initial account or reset) and must be replaced. */
export async function setStaffPassword(hospital: string, staffId: string, password: string, mustChange = true): Promise<void> {
  const hash = await hashPassword(password);
  await sql()`
    INSERT INTO credentials (hospital, staff_id, password_hash, must_change)
    VALUES (${hospital}, ${staffId}, ${hash}, ${mustChange})
    ON CONFLICT (hospital, staff_id) DO UPDATE
      SET password_hash = EXCLUDED.password_hash, must_change = EXCLUDED.must_change, changed_at = now()`;
}

/** Readable one-time password that satisfies the password policy, e.g. "Kite-4821-Moss!". */
export function temporaryPassword(): string {
  const words = ["Kite", "Moss", "Reef", "Palm", "Dune", "Lake", "Fern", "Opal", "Sage", "Wren", "Iris", "Jade"];
  const bytes = randomBytes(4);
  const w = (i: number) => words[(bytes[i] ?? 0) % words.length] ?? "Kite";
  return `${w(0)}-${1000 + (bytes.readUInt16BE(1) % 9000)}-${w(3).toLowerCase()}!`;
}

// --- brute-force protection: 5 failed attempts per account lock it for 15 minutes (per server instance)
const failures = new Map<string, { count: number; until: number }>();
function lockedOut(key: string): boolean {
  const f = failures.get(key);
  return Boolean(f && f.count >= 5 && f.until > Date.now());
}
function noteFailure(key: string): void {
  const f = failures.get(key);
  const fresh = !f || f.until < Date.now();
  failures.set(key, { count: fresh ? 1 : f.count + 1, until: Date.now() + 15 * 60_000 });
}

export async function customPasswordIds(hospital: string): Promise<string[]> {
  const rows = await sql()<{ staff_id: string }[]>`SELECT staff_id FROM credentials WHERE hospital = ${hospital}`;
  return rows.map((r) => r.staff_id);
}

export async function passwordChangedAt(hospital: string, staffId: string): Promise<string | null> {
  const rows = await sql()<{ changed_at: Date; must_change: boolean }[]>`
    SELECT changed_at, must_change FROM credentials WHERE hospital = ${hospital} AND staff_id = ${staffId}`;
  const row = rows[0];
  return row && !row.must_change ? row.changed_at.toISOString() : null;
}

/** Server-originated entry in the hospital's audit log (e.g. failed sign-ins). */
export async function recordAudit(hospital: string, action: string, entity: string, summary: string): Promise<void> {
  const at = new Date().toISOString();
  const id = `AUD-srv${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  const event = { id, at, actorId: "system", action, entity, summary };
  await sql()`
    INSERT INTO records (hospital, store, collection, id, data, updated_by)
    VALUES (${hospital}, 'audit', 'events', ${id}, ${sql().json(event)}, 'system')`;
}

/** Public hospital profile for the sign-in page: branding and subscription state, no bank or fee details. */
export function publicTenant(t: Tenant): Tenant {
  return {
    ...t,
    settlement: { bankName: t.settlement.bankName, accountNumber: "0000000000", accountName: "—" },
    subaccountCode: "hidden",
    feePercent: 0,
    feeCap: 0,
    admin: { name: t.admin.name, email: t.admin.email, phone: t.admin.phone },
  };
}

export async function allTenants(): Promise<Tenant[]> {
  const rows = await sql()<{ data: Tenant }[]>`
    SELECT data FROM records
    WHERE hospital = ${PLATFORM_KEY} AND store = 'platform' AND collection = 'tenants' AND NOT deleted ORDER BY ord`;
  return rows.map((r) => r.data);
}
