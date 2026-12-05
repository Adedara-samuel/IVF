/**
 * Moves the seeded activity forward so it stays current (see server/roll-forward.ts).
 *
 * Usage: pnpm db:roll-forward        (safe to run daily; on Vercel the cron job in vercel.json does this)
 */
import { closeDb } from "@/server/db";
import { rollForward } from "@/server/roll-forward";

rollForward()
  .then((log) => log.forEach((line) => console.log(line)))
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
