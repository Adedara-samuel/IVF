import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);

/**
 * Records a full tour of the clinic application, without the /platform console (`pnpm demo:tour`).
 * The finished video is copied to demo-video/overcare-app-tour.webm,
 * with chapter timestamps in demo-video/overcare-app-tour-chapters.txt.
 */
export default defineConfig({
  testDir: "./tests/app-tour",
  timeout: 30 * 60_000,
  retries: 0,
  reporter: "line",
  outputDir: "demo-video/raw-tour",
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1920, height: 1080 },
    video: { mode: "on", size: { width: 1920, height: 1080 } },
    launchOptions: { slowMo: 60 },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1920, height: 1080 } } }],
  webServer: {
    command: `pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
