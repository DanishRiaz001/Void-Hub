import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const settings = readFileSync(".env.example", "utf8")
  .split("\n")
  .filter((line) => line && !line.startsWith("#"));

test(".env.example lists every setting in section 4 of the plan", () => {
  expect(settings.map((line) => line.split("=")[0]).sort()).toEqual(
    [
      "AI_MODEL_SMALL",
      "AI_MODEL_WRITING",
      "ANTHROPIC_API_KEY",
      "APOLLO_API_KEY",
      "BRAVE_API_KEY",
      "CRON_SECRET",
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
      "GOOGLE_REFRESH_TOKEN",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "NEXT_PUBLIC_SUPABASE_URL",
      "SERPER_API_KEY",
      "SITE_URL",
      "STOP_LINK_SECRET",
      "SUPABASE_SERVICE_ROLE_KEY",
      "TEST_INBOX",
    ].sort(),
  );
});

test(".env.example contains no values", () => {
  for (const line of settings) expect(line).toMatch(/^[A-Z_]+=$/);
});
