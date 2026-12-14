import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/cloud",
  snapshotPathTemplate: "{testDir}/../baseline/{arg}{ext}",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3000",
    channel: "chrome",
    locale: "cs-CZ",
    reducedMotion: "reduce",
  },
  webServer: [
    {
      command: "node scripts/supabase-test-server.mjs",
      url: "http://127.0.0.1:54329/health",
    },
    {
      command: process.env.PLAYWRIGHT_PRODUCTION ? "npm start" : "npm run dev",
      url: "http://127.0.0.1:3000/login",
      timeout: 120000,
      env: {
        BUSINESS_HUB_STORAGE_MODE: "supabase",
        SUPABASE_URL: "http://127.0.0.1:54329",
        SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
        BUSINESS_HUB_AI_DEMO_ENABLED: "false",
      },
    },
  ],
});
