// Vitest config, per the Next.js Vitest guide (node_modules/next/dist/docs/app/guides/testing/vitest.md).
// The `@/*` path alias is resolved by Vite's built-in `resolve.tsconfigPaths`
// (Vite 8 replaced the vite-tsconfig-paths plugin the guide mentions).
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  test: {
    environment: "jsdom",
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    // Make date tests independent of the machine's local time zone.
    env: { TZ: "UTC" },
  },
});
