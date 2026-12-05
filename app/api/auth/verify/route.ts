import { verifyCode } from "@/server/auth";
import { body, handle } from "@/server/http";
import { readSession } from "@/server/session";

export const POST = handle(async (req: Request) => {
  const { code } = await body<{ code?: string }>(req);
  await verifyCode(await readSession(), String(code ?? ""));
  return { ok: true };
});
