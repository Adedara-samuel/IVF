import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [
      ".next/**",
      ".next-staging/**",
      "node_modules/**",
      "playwright-report/**",
      "test-results/**",
      "next-env.d.ts",
    ],
  },
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/ban-ts-comment": "error",
      "no-console": ["error", { allow: ["error"] }],
      // Images are user-captured data URLs (photos, signatures, QR codes); next/image adds nothing for these.
      "@next/next/no-img-element": "off",
    },
  },
  {
    // command-line tools (migrate / seed / verify / roll-forward) report progress on stdout
    files: ["scripts/**"],
    rules: { "no-console": "off" },
  },
  {
    // sign-out / session expiry deliberately do a full page load to drop all in-memory patient data
    files: ["lib/services/workflows.ts", "lib/sync/client.ts", "components/platform/platform-shell.tsx"],
    rules: { "@next/next/no-location-assign-relative-destination": "off" },
  },
];

export default config;
