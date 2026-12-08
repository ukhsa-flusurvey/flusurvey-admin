import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
      // server-only throws outside React Server Components; tests run the server code directly.
      "server-only": fileURLToPath(new URL("./test/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    projects: [
      {
        // `pnpm test`: business logic only, no database.
        extends: true,
        test: {
          name: "unit",
          include: ["{lib,components}/signup-campaigns/**/*.test.{ts,tsx}"],
          exclude: ["**/*.integration.test.ts"],
        },
      },
      {
        // `pnpm test:integration`: needs MONGODB_TEST_URI (see lib/signup-campaigns/test/mongo.ts).
        extends: true,
        test: {
          name: "integration",
          include: ["lib/signup-campaigns/**/*.integration.test.ts"],
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});
