/** Server-side settings, read from the environment. */
export const SERVER_CONFIG = {
  /** Demo conveniences: default staff password, fixed 2-step code, quick-pick user list on the login page. */
  demoMode: (process.env.DEMO_MODE ?? "true") === "true",
  demoPassword: process.env.DEMO_PASSWORD ?? "Demo@1234",
  twoFactorCode: process.env.TWO_FACTOR_CODE ?? "123456",
  sessionCookie: "ovc_session",
  sessionHours: Number(process.env.SESSION_HOURS ?? 12),
  superAdminEmail: (process.env.SUPER_ADMIN_EMAIL ?? "admin@admin.com").toLowerCase(),
  superAdminPassword: process.env.SUPER_ADMIN_PASSWORD ?? "Platform@2026",
};
