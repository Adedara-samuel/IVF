/** Server-side settings, read from the environment. */
export const SERVER_CONFIG = {
  /** Sandbox conveniences (shared password, quick-pick users on the sign-in page). Off in production. */
  demoMode: process.env.DEMO_MODE === "true",
  demoPassword: process.env.DEMO_PASSWORD ?? "Demo@1234",
  /** 2-step code for doctors, accountants and admins; empty = 2-step verification off. */
  twoFactorCode: process.env.TWO_FACTOR_CODE?.trim() ?? "",
  sessionCookie: "ovc_session",
  sessionHours: Number(process.env.SESSION_HOURS ?? 12),
  superAdminEmail: (process.env.SUPER_ADMIN_EMAIL ?? "admin@admin.com").toLowerCase(),
  superAdminPassword: process.env.SUPER_ADMIN_PASSWORD ?? "Platform@2026",
  staffInitialPassword: process.env.STAFF_INITIAL_PASSWORD ?? "Welcome@2026",
};
