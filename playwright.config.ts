import { defineConfig, devices } from "@playwright/test";
import { config as loadEnv } from "dotenv";

// Load the same env files Next.js uses so the dev server gets real values.
loadEnv({ path: [".env.local", ".env"], quiet: true });

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3000);
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  // Deletes the accounts the auth tests create (see tests/e2e/test-users.ts).
  globalTeardown: "./tests/e2e/global-teardown.ts",
  fullyParallel: true,
  // The dev server compiles each page on first visit, which can take ~20s.
  timeout: process.env.PLAYWRIGHT_BASE_URL ? 30_000 : 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Starts the app unless PLAYWRIGHT_BASE_URL points at an already running one.
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: `npm run dev -- --port ${port}`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
});
