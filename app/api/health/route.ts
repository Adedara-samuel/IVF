import { sql } from "@/server/db";
import { handle } from "@/server/http";

export const GET = handle(async () => {
  const rows = await sql()<{ records: number }[]>`SELECT count(*)::int AS records FROM records WHERE NOT deleted`;
  return { ok: true, database: "up", records: rows[0]?.records ?? 0, time: new Date().toISOString() };
});
