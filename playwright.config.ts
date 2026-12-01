import { defineConfig } from "@playwright/test";

// Only `tests/*.e2e.ts` are browser tests. Vitest's default discovery would
// otherwise pick them up too, and Playwright must not pick up Vitest suites.
export default defineConfig({
  testDir: "./tests",
  testMatch: /.*\.e2e\.ts$/,
  workers: 1,
  timeout: 90_000,
  use: {
    baseURL: process.env.FLANK_DEV_URL ?? "http://localhost:1420",
    trace: "retain-on-failure",
  },
  webServer: process.env.FLANK_DEV_URL
    ? undefined
    : {
        command: "npm run dev",
        url: "http://localhost:1420",
        reuseExistingServer: true,
        timeout: 60_000,
      },
});
