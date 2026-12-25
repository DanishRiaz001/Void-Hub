import { spawnSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { requiredSettings } from "../../lib/settings";

for (const name of requiredSettings) {
  test(`the app refuses to start without ${name}`, () => {
    const result = spawnSync("node_modules/.bin/next", ["start", "--port", "3199"], {
      env: { ...process.env, [name]: "" },
      encoding: "utf8",
      timeout: 20_000,
    });
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toContain(`Missing settings: ${name}`);
  });
}
