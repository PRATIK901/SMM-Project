// Vitest config for tests that hit the LIVE database (`npm run test:db`).
// Kept separate so `npm test` never needs a database. Each DB test runs in a
// transaction that is rolled back.
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/db/**/*.db.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
