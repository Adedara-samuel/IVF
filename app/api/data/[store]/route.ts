import type { StorePatch } from "@/lib/sync/registry";
import { applyPatch, loadStore } from "@/server/data";
import { body, handle } from "@/server/http";
import { requireSession } from "@/server/session";

type Ctx = { params: Promise<{ store: string }> };

/** The full current state of one store for the signed-in user. */
export const GET = handle(async (_req: Request, ctx: Ctx) => {
  const { store } = await ctx.params;
  return loadStore(await requireSession(), store);
});

/** Apply a batch of record changes to one store. */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { store } = await ctx.params;
  const patch = await body<Omit<StorePatch, "store">>(req);
  await applyPatch(await requireSession(), {
    store,
    upserts: Array.isArray(patch.upserts) ? patch.upserts : [],
    deletes: Array.isArray(patch.deletes) ? patch.deletes : [],
    meta: patch.meta && typeof patch.meta === "object" ? patch.meta : undefined,
  });
  return { ok: true };
});
