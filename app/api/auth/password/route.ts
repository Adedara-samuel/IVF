import { changePassword, resetPassword } from "@/server/auth";
import { body, handle } from "@/server/http";
import { requireSession } from "@/server/session";

/** { next } changes the signed-in user's password; { resetStaffId } returns a user to the default (admins). */
export const POST = handle(async (req: Request) => {
  const session = await requireSession();
  const input = await body<{ next?: string; resetStaffId?: string }>(req);
  if (input.resetStaffId) await resetPassword(session, input.resetStaffId);
  else await changePassword(session, String(input.next ?? ""));
  return { ok: true };
});
