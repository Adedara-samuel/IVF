import { login } from "@/server/auth";
import { body, handle } from "@/server/http";
import { HttpError } from "@/server/session";

export const POST = handle(async (req: Request) => {
  const { hospital, email, password } = await body<{ hospital?: string; email?: string; password?: string }>(req);
  if (!email || !password) throw new HttpError(400, "Enter your email and password.");
  return login(String(hospital ?? ""), String(email), String(password));
});
