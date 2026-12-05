import type { NextRequest } from "next/server";
import { changesSince } from "@/server/data";
import { handle } from "@/server/http";
import { requireSession } from "@/server/session";

/** Everything other users changed since the client's cursor (milliseconds). */
export const GET = handle(async (req: NextRequest) => {
  const cursor = Number(req.nextUrl.searchParams.get("since") ?? 0);
  const overlap = req.nextUrl.searchParams.get("exact") !== "1";
  return changesSince(await requireSession(), Number.isFinite(cursor) ? cursor : 0, overlap);
});
