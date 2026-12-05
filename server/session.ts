import { cookies, headers } from "next/headers";
import { SERVER_CONFIG } from "@/server/config";
import { sql } from "@/server/db";
import { newToken, sha256 } from "@/server/passwords";

export interface Session {
  tokenHash: string;
  kind: "staff" | "platform";
  hospital: string | null;
  staffId: string | null;
  email: string;
  role: string | null;
  verified: boolean;
}

interface SessionRow {
  token_hash: string;
  kind: "staff" | "platform";
  hospital: string | null;
  staff_id: string | null;
  email: string;
  role: string | null;
  verified: boolean;
}

function toSession(r: SessionRow): Session {
  return {
    tokenHash: r.token_hash,
    kind: r.kind,
    hospital: r.hospital,
    staffId: r.staff_id,
    email: r.email,
    role: r.role,
    verified: r.verified,
  };
}

export async function createSession(input: Omit<Session, "tokenHash">): Promise<Session> {
  const token = newToken();
  const tokenHash = sha256(token);
  const h = await headers();
  const expires = new Date(Date.now() + SERVER_CONFIG.sessionHours * 3_600_000);
  await sql()`
    INSERT INTO sessions (token_hash, kind, hospital, staff_id, email, role, verified, expires_at, ip, user_agent)
    VALUES (${tokenHash}, ${input.kind}, ${input.hospital}, ${input.staffId}, ${input.email}, ${input.role},
            ${input.verified}, ${expires}, ${h.get("x-forwarded-for") ?? null}, ${h.get("user-agent") ?? null})`;
  const jar = await cookies();
  jar.set(SERVER_CONFIG.sessionCookie, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "true",
    path: "/",
    expires,
  });
  return { tokenHash, ...input };
}

/** The current request's session (verified or awaiting the 2-step code), or null. */
export async function readSession(): Promise<Session | null> {
  const jar = await cookies();
  const token = jar.get(SERVER_CONFIG.sessionCookie)?.value;
  if (!token) return null;
  const rows = await sql()<SessionRow[]>`
    UPDATE sessions SET last_seen_at = now()
    WHERE token_hash = ${sha256(token)} AND expires_at > now()
    RETURNING token_hash, kind, hospital, staff_id, email, role, verified`;
  return rows[0] ? toSession(rows[0]) : null;
}

export async function markVerified(tokenHash: string): Promise<void> {
  await sql()`UPDATE sessions SET verified = true WHERE token_hash = ${tokenHash}`;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SERVER_CONFIG.sessionCookie)?.value;
  if (token) await sql()`DELETE FROM sessions WHERE token_hash = ${sha256(token)}`;
  jar.delete(SERVER_CONFIG.sessionCookie);
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A verified session, or throws 401. */
export async function requireSession(): Promise<Session> {
  const s = await readSession();
  if (!s || !s.verified) throw new HttpError(401, "Please sign in again.");
  return s;
}
