import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  oxc: {
    jsx: { runtime: "automatic" },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    testTimeout: 20000,
    globalSetup: "tests/global-setup.ts",
    // DB tests run inside an isolated schema — never the shared dev data
    env: { SPACEBOOK_DB_SCHEMA: "spacebook_test" },
  },
});
