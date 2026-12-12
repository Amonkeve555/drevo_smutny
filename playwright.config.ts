import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  snapshotPathTemplate: "{testDir}/../baseline/{arg}{ext}",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixelRatio: 0.001 } },
  use: {
    baseURL: "http://127.0.0.1:3000",
    browserName: "chromium",
    channel: "chrome",
    locale: "cs-CZ",
    timezoneId: "Europe/Prague",
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node scripts/prototype-server.mjs",
      url: "http://127.0.0.1:4174",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: process.env.PLAYWRIGHT_PRODUCTION ? "npm start" : "npm run dev",
      url: "http://127.0.0.1:3000",
      reuseExistingServer:
        !process.env.CI && !process.env.PLAYWRIGHT_PRODUCTION,
      timeout: 120_000,
    },
  ],
});
