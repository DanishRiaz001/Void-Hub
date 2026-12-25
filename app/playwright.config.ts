import { defineConfig, devices } from "@playwright/test";

// E2E_PORT moves the test website when another program already uses port 3100.
const port = process.env.E2E_PORT?.trim() || "3100";
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: true,
  use: { baseURL, screenshot: "only-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run start -- --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
  },
});
