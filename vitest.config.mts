import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      // server-only throws outside React Server Components; tests run the server code directly.
      "server-only": fileURLToPath(
        new URL("./registry/signup-campaigns/test/server-only-stub.ts", import.meta.url),
      ),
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
          include: ["registry/**/*.test.{ts,tsx}"],
          exclude: ["registry/**/*.integration.test.ts"],
        },
      },
      {
        // `pnpm test:integration`: needs MONGODB_TEST_URI (see registry/signup-campaigns/test/mongo.ts).
        extends: true,
        test: {
          name: "integration",
          include: ["registry/**/*.integration.test.ts"],
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});
