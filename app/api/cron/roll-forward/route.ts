import { NextResponse } from "next/server";
import { rollForward } from "@/server/roll-forward";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Daily job (Vercel Cron, see vercel.json). Vercel sends `Authorization: Bearer $CRON_SECRET`. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const log = await rollForward();
  return NextResponse.json({ ok: true, log });
}
