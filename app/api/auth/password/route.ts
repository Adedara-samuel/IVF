import { changePassword, resetPassword } from "@/server/auth";
import { body, handle } from "@/server/http";
import { requireSession } from "@/server/session";

/**
 * { next } changes the signed-in user's password.
 * { resetStaffId } (admin/HR) issues that user a one-time password, returned once as `temporaryPassword`.
 */
export const POST = handle(async (req: Request) => {
  const session = await requireSession();
  const input = await body<{ next?: string; resetStaffId?: string }>(req);
  if (input.resetStaffId) return { ok: true, temporaryPassword: await resetPassword(session, input.resetStaffId) };
  await changePassword(session, String(input.next ?? ""));
  return { ok: true };
});
