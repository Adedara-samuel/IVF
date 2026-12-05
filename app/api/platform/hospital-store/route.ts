import type { NextRequest } from "next/server";
import { isSyncedStore } from "@/lib/sync/registry";
import { loadStore } from "@/server/data";
import { handle } from "@/server/http";
import { HttpError, requireSession } from "@/server/session";

/** Platform owner only: read one store of a hospital (used for revenue and settlement figures). */
export const GET = handle(async (req: NextRequest) => {
  const session = await requireSession();
  if (session.kind !== "platform") throw new HttpError(403, "Platform access only");
  const hospital = req.nextUrl.searchParams.get("hospital") ?? "";
  const store = req.nextUrl.searchParams.get("store") ?? "";
  if (!isSyncedStore(store) || store === "platform") throw new HttpError(400, "Unknown store");
  // read as a staff session of that hospital (read-only use)
  return loadStore({ ...session, kind: "staff", hospital, role: "admin" }, store);
});
