import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: { "server-only": fileURLToPath(new URL("./node_modules/server-only/empty.js", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/mail/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
      USE_FAKES: "true",
      TEST_INBOX: "owner@test-inbox.example",
      SITE_URL: "https://void-hub.example",
      STOP_LINK_SECRET: "only-for-tests-only-for-tests-only-for-tests",
    },
  },
});
