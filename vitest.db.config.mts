// Vitest config for tests that hit the LIVE database (`npm run test:db`).
// Kept separate so `npm test` never needs a database. Each DB test runs in a
// transaction that is rolled back.
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// "server-only" throws unless bundled for React Server Components. Tests run
// server modules directly, so use the package's own empty server build.
const serverOnlyStub = fileURLToPath(
  new URL("./node_modules/server-only/empty.js", import.meta.url),
);

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: { "server-only": serverOnlyStub },
  },
  test: {
    environment: "node",
    include: ["tests/db/**/*.db.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
