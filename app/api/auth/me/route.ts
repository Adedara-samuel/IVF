import { passwordChangedAt, staffById } from "@/server/auth";
import { handle } from "@/server/http";
import { readSession } from "@/server/session";

/** Who is signed in on this browser (null when nobody, or when the 2-step code is still pending). */
export const GET = handle(async () => {
  const s = await readSession();
  if (!s || !s.verified) return { session: null };
  if (s.kind === "platform") return { session: { kind: "platform", email: s.email } };
  const staff = s.hospital && s.staffId ? await staffById(s.hospital, s.staffId) : null;
  if (!staff || !staff.active) return { session: null };
  return {
    session: {
      kind: "staff",
      hospital: s.hospital,
      staff,
      passwordChangedAt: await passwordChangedAt(s.hospital ?? "", staff.id),
    },
  };
});
